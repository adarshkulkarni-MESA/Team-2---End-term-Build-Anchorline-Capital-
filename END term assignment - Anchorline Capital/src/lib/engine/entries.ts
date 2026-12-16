import { alpaca, alpacaConfigured } from "../alpaca";
import { q, num, one } from "../db";
import { audit } from "../audit";
import { HARD, getRules } from "../rules";
import { addTradingDays, etParts } from "../time";
import { buildExplanation } from "./explain";
import { riskGate } from "./gate";
import { computeScore } from "./score";
import { round2, sizePosition } from "./sizing";

const PENDING_CODES = new Set(["MARKET_CLOSED", "TOO_EARLY"]);
const CHECKS = 17;
const tradableCache = new Map<string, boolean>();

/** A trade's audit trail is worthless if its source link is dead. Dead = 404/410 or unreachable; 401/403/429 are bot walls that open fine in a browser. */
async function linkOpens(url: string): Promise<{ ok: boolean; why?: string }> {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 (compatible; AnchorlineLinkCheck/1.0)" } });
    if (res.status === 404 || res.status === 410 || res.status >= 500) return { ok: false, why: `source link answered HTTP ${res.status}` };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, why: `source link unreachable (${String(e?.cause?.code ?? e?.name ?? "error")})` };
  }
}

async function tradable(sym: string): Promise<boolean> {
  if (tradableCache.has(sym)) return tradableCache.get(sym)!;
  try {
    const a = await alpaca.asset(sym);
    const ok = a.tradable === true && a.status === "active";
    tradableCache.set(sym, ok);
    return ok;
  } catch { return false; }
}

export interface EntryResult { considered: number; executed: number; rejected: number; waiting: number; notes: string[] }

export async function runEntries(): Promise<EntryResult> {
  const res: EntryResult = { considered: 0, executed: 0, rejected: 0, waiting: 0, notes: [] };
  if (!alpacaConfigured()) { res.notes.push("Alpaca not configured"); return res; }
  const rules = await getRules();

  // expire signals whose news is too old to act on
  await q(`update signals s set status='expired', decision_code='EXPIRED', decision_reason='News older than 20 hours; too stale to act on', decided_at=now()
            from news_items n where n.id = s.news_id and s.status='pending' and coalesce(n.published_at, n.fetched_at) < now() - interval '20 hours'`);

  const pendingSignals = await q<any>(
    `select s.*, n.url, n.title, n.published_at, n.source_id, n.analysis, n.analysis_engine, src.name as source_name, src.trust as source_trust
       from signals s join news_items n on n.id = s.news_id join sources src on src.id = n.source_id
      where s.status = 'pending' order by s.score desc limit 25`);
  if (!pendingSignals.length) return res;

  const [clock, acct, positions] = await Promise.all([alpaca.clock(), alpaca.account(), alpaca.positions()]);
  const now = new Date();
  const et = etParts(now);
  const openTrades = await q<any>("select symbol, status from trades where status in ('open','pending')");
  const entriesToday = (await one<{ c: string }>("select count(*) c from trades where status <> 'cancelled' and (created_at at time zone 'America/New_York')::date = $1::date", [et.date]))?.c ?? 0;
  const dayPnlPct = acct.last_equity ? ((acct.equity - acct.last_equity) / acct.last_equity) * 100 : 0;
  const held = new Map(positions.map((p) => [p.symbol, p]));

  let cash = acct.cash;
  let openCount = new Set([...positions.map((p) => p.symbol), ...openTrades.map((t) => t.symbol)]).size;
  let entries = Number(entriesToday);
  const pendingSyms = new Set<string>(openTrades.filter((t) => t.status === "pending").map((t) => t.symbol));

  for (const sig of pendingSignals) {
    res.considered++;
    // re-score now: freshness decays while a signal waits for the open
    const sc = computeScore({
      magnitude: num(sig.magnitude), confidence: num(sig.confidence), pricedIn: num(sig.priced_in),
      llmCredibility: num(sig.analysis?.source_credibility, 0.5), sourceTrust: num(sig.source_trust),
      publishedAt: sig.published_at ? new Date(sig.published_at) : null, now,
    });
    const reject = async (code: string, reason: string) => {
      await q("update signals set status='rejected', decision_code=$2, decision_reason=$3, score=$4, freshness=$5, decided_at=now() where id=$1", [sig.id, code, reason, sc.score, sc.freshness]);
      res.rejected++;
    };

    const verdict = riskGate(
      { symbol: sig.symbol, direction: sig.direction, score: sc.score, confidence: num(sig.confidence), sector: sig.sector, quoteVerified: !!sig.analysis?.quote_verified, engine: sig.analysis_engine ?? "llm", newsUrl: sig.url },
      { rules, nowEtMinutes: et.minutes, etDate: et.date, marketOpen: clock.is_open, equity: acct.equity, cash, openCount, entriesToday: entries,
        heldSymbols: new Set(held.keys()), pendingSymbols: pendingSyms, dayPnlPct, halted: rules.halted });
    if (!verdict.ok) {
      if (PENDING_CODES.has(verdict.code)) { res.waiting++; continue; }
      await reject(verdict.code, verdict.reason);
      continue;
    }

    // live market checks: tradability, price floor, spread, "already moved"
    { const l = await linkOpens(String(sig.url ?? "")); if (!l.ok) { await reject("LINK_DEAD", `The news link does not open (${l.why}); a trade needs a working source for its audit trail.`); continue; } }
    if (!(await tradable(sig.symbol))) { await reject("NOT_TRADABLE", `${sig.symbol} is not an active, tradable asset on Alpaca.`); continue; }
    const snap = (await alpaca.snapshots([sig.symbol]))[sig.symbol];
    if (!snap || !snap.price) { await reject("NO_QUOTE", "No live price available from Alpaca market data."); continue; }
    if (snap.price < rules.min_price) { await reject("PENNY_STOCK", `Price $${snap.price.toFixed(2)} is under the $${rules.min_price} floor.`); continue; }
    if (snap.ask && snap.bid && (snap.ask - snap.bid) / ((snap.ask + snap.bid) / 2) > 0.006) { await reject("WIDE_SPREAD", "Bid/ask spread above 0.6%; execution cost too high."); continue; }
    const move = snap.prevClose ? ((snap.price - snap.prevClose) / snap.prevClose) * 100 : 0;
    if (move > rules.max_chase_pct) { await reject("ALREADY_MOVED", `Already up ${move.toFixed(1)}% today (limit ${rules.max_chase_pct}%); the news looks priced in.`); continue; }

    const size = sizePosition({
      equity: acct.equity, cash, price: snap.price, ask: snap.ask, score: sc.score, maxPositionPct: rules.max_position_pct,
      minCashPct: Math.max(rules.min_cash_pct, HARD.minCashPctFloor), existingValue: held.get(sig.symbol)?.market_value ?? 0,
      hardCapPct: HARD.maxPositionPct, slippagePct: 0.25,
    });
    if (size.qty < 1) { await reject("SIZE", `Cannot size a position: ${size.reason}.`); continue; }

    const stop = round2(size.limitPrice * (1 - rules.stop_loss_pct / 100));
    const target = round2(size.limitPrice * (1 + rules.take_profit_pct / 100));
    const deadline0 = addTradingDays(et.date, rules.max_hold_days - 1);
    const deadline = deadline0 > rules.pilot_end ? rules.pilot_end : deadline0;
    const explanation = buildExplanation({
      side: "BUY", qty: size.qty, symbol: sig.symbol, limitPrice: size.limitPrice, weightPct: size.weightPct, equity: acct.equity,
      headline: sig.title, sourceName: sig.source_name, url: sig.url, publishedAt: sig.published_at ? new Date(sig.published_at) : null,
      thesis: sig.thesis, quote: sig.evidence_quote, eventType: sig.event_type ?? "other",
      magnitude: num(sig.magnitude), confidence: num(sig.confidence), pricedIn: num(sig.priced_in), freshness: sc.freshness,
      credibility: sc.credibility, score: sc.score, sourceTrust: num(sig.source_trust), stop, target,
      stopPct: rules.stop_loss_pct, targetPct: rules.take_profit_pct, deadline, maxHold: rules.max_hold_days,
      engine: sig.analysis_engine === "heuristic" ? "keyword fallback reader" : `AI reader ${sig.analysis?.model ?? ""}`.trim(), checks: CHECKS,
    });

    const body = {
      symbol: sig.symbol, qty: String(size.qty), side: "buy", type: "limit", time_in_force: "day", limit_price: String(size.limitPrice),
      order_class: "bracket", take_profit: { limit_price: String(target) }, stop_loss: { stop_price: String(stop) },
      client_order_id: `anchorline-${sig.id}-${Date.now()}`,
    };
    try {
      const order = await alpaca.placeOrder(body);
      const ins = await q<{ id: number }>(
        `insert into trades(symbol, status, signal_id, news_id, source_id, news_url, headline, explanation, sector, qty, limit_price, entry_order_id,
                            deadline_date, stop_price, target_price, equity_at_entry, weight_at_entry)
         values ($1,'pending',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id`,
        [sig.symbol, sig.id, sig.news_id, sig.source_id, sig.url, sig.title, explanation, sig.sector, size.qty, size.limitPrice, order.id,
          deadline, stop, target, acct.equity, size.weightPct / 100]);
      await q("insert into order_log(trade_id, alpaca_order_id, action, request, response) values ($1,$2,'entry',$3::jsonb,$4::jsonb)",
        [ins[0].id, order.id, JSON.stringify(body), JSON.stringify({ status: order.status })]);
      await q("update signals set status='executed', decision_code='OK', decision_reason=$2, score=$3, freshness=$4, decided_at=now() where id=$1",
        [sig.id, `Order placed: ${size.qty} @ ≤$${size.limitPrice}`, sc.score, sc.freshness]);
      await audit("trade", `Placed paper BUY ${size.qty} ${sig.symbol} (limit $${size.limitPrice}) on "${String(sig.title).slice(0, 90)}"`, { trade: ins[0].id, order: order.id, score: sc.score });
      cash -= size.notional; openCount++; entries++; pendingSyms.add(sig.symbol); res.executed++;
    } catch (e: any) {
      await q("insert into order_log(action, request, response, ok) values ('entry_failed',$1::jsonb,$2::jsonb,false)", [JSON.stringify(body), JSON.stringify({ error: e.message })]);
      await reject("BROKER_REJECTED", `Alpaca refused the order: ${String(e.message).slice(0, 160)}`);
      await audit("trade", `Order for ${sig.symbol} refused by broker: ${e.message}`, undefined, "error");
    }
  }
  if (res.executed || res.rejected) await audit("entries", `Entry pass: ${res.executed} placed, ${res.rejected} rejected, ${res.waiting} waiting`, res);
  return res;
}
