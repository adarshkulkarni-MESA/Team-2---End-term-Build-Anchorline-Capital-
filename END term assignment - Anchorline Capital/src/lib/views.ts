import { alpaca, alpacaConfigured } from "./alpaca";
import { q, one, num } from "./db";
import { env, integrationFlags } from "./env";
import { HARD, getRules } from "./rules";
import { etParts, tradingDaysBetween } from "./time";
import { portfolioNow } from "./report";

const iso = (v: any) => (v ? new Date(v).toISOString() : null);
const d10 = (v: any) => (v ? String(v).slice(0, 10) : null);

export async function tradeRows(where = "", params: unknown[] = [], limit = 500) {
  const rows = await q<any>(
    `select t.*, s.name as source_name, s.trust as source_trust, sg.score, sg.confidence, sg.magnitude, sg.priced_in, sg.event_type
       from trades t left join sources s on s.id = t.source_id left join signals sg on sg.id = t.signal_id
      ${where} order by coalesce(t.entry_at, t.created_at) desc limit ${limit}`, params);
  return rows.map(mapTrade);
}
function mapTrade(t: any) {
  return {
    id: Number(t.id), symbol: t.symbol, status: t.status, qty: num(t.qty), entryPrice: t.entry_price == null ? null : num(t.entry_price),
    entryAt: iso(t.entry_at), createdAt: iso(t.created_at), exitPrice: t.exit_price == null ? null : num(t.exit_price), exitAt: iso(t.exit_at),
    exitReason: t.exit_reason, exitNote: t.exit_note, pnl: t.pnl == null ? null : num(t.pnl), pnlPct: t.pnl_pct == null ? null : num(t.pnl_pct),
    spyReturnPct: t.spy_return_pct == null ? null : num(t.spy_return_pct), outcome: t.outcome, headline: t.headline, newsUrl: t.news_url,
    explanation: t.explanation, sector: t.sector, sourceId: t.source_id, sourceName: t.source_name, sourceTrust: t.source_trust == null ? null : num(t.source_trust),
    deadline: d10(t.deadline_date), stop: t.stop_price == null ? null : num(t.stop_price), target: t.target_price == null ? null : num(t.target_price),
    weight: t.weight_at_entry == null ? null : num(t.weight_at_entry) * 100, score: t.score == null ? null : num(t.score),
    confidence: t.confidence == null ? null : num(t.confidence), magnitude: t.magnitude == null ? null : num(t.magnitude),
    pricedIn: t.priced_in == null ? null : num(t.priced_in), eventType: t.event_type,
  };
}

export async function overview() {
  const flags = integrationFlags();
  const rules = await getRules();
  const [pf, trades] = await Promise.all([portfolioNow().catch((e) => ({ error: e.message }) as any), tradeRows("", [], 500)]);
  const closed = trades.filter((t) => t.status === "closed");
  const open = trades.filter((t) => t.status === "open");
  const wins = closed.filter((t) => (t.pnl ?? 0) > 0).length;
  const realised = closed.reduce((s, t) => s + (t.pnl ?? 0), 0);
  const holdDays = closed.filter((t) => t.entryAt && t.exitAt).map((t) => (new Date(t.exitAt!).getTime() - new Date(t.entryAt!).getTime()) / 86_400_000);
  const equity = pf && !pf.error ? pf.account.equity : null;
  const positions = pf && !pf.error ? pf.positions : [];
  const byWeight = positions.map((p: any) => ({ symbol: p.symbol, weight: equity ? (p.market_value / equity) * 100 : 0, value: p.market_value, pl: p.unrealized_pl, plPct: p.unrealized_plpc * 100, price: p.current_price, qty: p.qty, entry: p.avg_entry_price, changeToday: p.change_today * 100 }));
  const spySnap = await one<any>("select spy_price, ts from portfolio_snapshots where spy_price is not null order by ts asc limit 1");
  let spyPct: number | null = null;
  if (spySnap && alpacaConfigured()) { try { const s = (await alpaca.snapshots(["SPY"])).SPY?.price; if (s) spyPct = ((s - num(spySnap.spy_price)) / num(spySnap.spy_price)) * 100; } catch { /* ignore */ } }
  const today = etParts().date;
  const daysLeft = Math.max(0, tradingDaysBetween(today, rules.pilot_end) + (today <= rules.pilot_end ? 1 : 0));
  let clock: any = null;
  if (alpacaConfigured()) { try { clock = await alpaca.clock(); } catch { /* ignore */ } }
  const lastHb = await one<any>("select last_finished from job_state where name = 'heartbeat'");
  return {
    flags, alpacaError: pf?.error ?? null, rules,
    account: equity == null ? null : {
      equity, cash: pf.account.cash, lastEquity: pf.account.last_equity, dayPl: equity - pf.account.last_equity,
      dayPlPct: pf.account.last_equity ? ((equity - pf.account.last_equity) / pf.account.last_equity) * 100 : 0,
      totalPl: pf.totalPl, totalPlPct: pf.totalPlPct, cashPct: (pf.account.cash / equity) * 100, start: HARD.startEquity,
      investedPct: 100 - (pf.account.cash / equity) * 100, status: pf.account.status,
    },
    positions: byWeight, maxWeight: byWeight.reduce((m: number, p: any) => Math.max(m, p.weight), 0),
    stats: {
      completed: closed.length, open: open.length, pending: trades.filter((t) => t.status === "pending").length, target: 20,
      winRate: closed.length ? (wins / closed.length) * 100 : null, realised,
      avgHoldDays: holdDays.length ? holdDays.reduce((a, b) => a + b, 0) / holdDays.length : null,
      best: closed.length ? closed.reduce((a, b) => ((b.pnl ?? 0) > (a.pnl ?? 0) ? b : a)) : null,
      worst: closed.length ? closed.reduce((a, b) => ((b.pnl ?? 0) < (a.pnl ?? 0) ? b : a)) : null,
      avgReturnPct: closed.length ? closed.reduce((s, t) => s + (t.pnlPct ?? 0), 0) / closed.length : null,
    },
    spyPct, daysLeft, today,
    market: clock ? { open: clock.is_open, nextOpen: clock.next_open, nextClose: clock.next_close } : null,
    heartbeat: iso(lastHb?.last_finished),
  };
}

export async function equitySeries(range: string) {
  const out: { t: number; equity: number; spy?: number }[] = [];
  let source = "none";
  const cfg: Record<string, [string, string]> = { "1D": ["1D", "5Min"], "1W": ["1W", "15Min"], "1M": ["1M", "1D"], ALL: ["1M", "1H"] };
  const [period, tf] = cfg[range] ?? cfg["1W"];
  if (alpacaConfigured()) {
    try {
      const h = await alpaca.portfolioHistory(period, tf);
      h.timestamp.forEach((ts, i) => { const e = h.equity[i]; if (e && e > 0) out.push({ t: ts * 1000, equity: e }); });
      source = "alpaca";
    } catch { /* fall through to snapshots */ }
  }
  const snaps = await q<any>("select ts, equity, spy_price from portfolio_snapshots order by ts asc limit 5000");
  if (!out.length) { for (const s of snaps) out.push({ t: new Date(s.ts).getTime(), equity: num(s.equity) }); if (out.length) source = "snapshots"; }
  const first = out[0];
  const spyPts = snaps.filter((s: any) => s.spy_price);
  if (first && spyPts.length > 1) {
    const base = spyPts.find((s: any) => new Date(s.ts).getTime() >= first.t) ?? spyPts[0];
    const b = num(base.spy_price);
    for (const p of out) {
      let best: any = null;
      for (const s of spyPts) { if (new Date(s.ts).getTime() <= p.t) best = s; else break; }
      if (best) p.spy = first.equity * (num(best.spy_price) / b);
    }
  }
  const lo = first?.t ?? 0;
  const markers = (await q<any>("select id, symbol, entry_at, exit_at, pnl from trades where entry_at is not null order by entry_at"))
    .flatMap((t) => [
      { t: new Date(t.entry_at).getTime(), kind: "buy", symbol: t.symbol, trade: Number(t.id) },
      ...(t.exit_at ? [{ t: new Date(t.exit_at).getTime(), kind: "sell", symbol: t.symbol, trade: Number(t.id), pnl: num(t.pnl) }] : []),
    ]).filter((m) => m.t >= lo);
  return { range, source, points: out, markers, base: HARD.startEquity };
}

export async function tradesList(f: { status?: string; symbol?: string; from?: string; to?: string; q?: string; outcome?: string; source?: string }) {
  const w: string[] = [], p: unknown[] = [];
  const add = (cond: string, v: unknown) => { p.push(v); w.push(cond.replace("?", `$${p.length}`)); };
  if (f.status && f.status !== "all") add("t.status = ?", f.status);
  if (f.symbol) add("t.symbol = ?", f.symbol.toUpperCase());
  if (f.from) add("coalesce(t.entry_at, t.created_at) >= ?::date", f.from);
  if (f.to) add("coalesce(t.entry_at, t.created_at) < (?::date + 1)", f.to);
  if (f.outcome && f.outcome !== "all") add("t.outcome = ?", f.outcome);
  if (f.source) add("t.source_id = ?", f.source);
  if (f.q) { p.push(`%${f.q}%`); const i = p.length; w.push(`(t.headline ilike $${i} or t.symbol ilike $${i} or t.explanation ilike $${i})`); }
  const sqlQ = w.join(" and ");
  return tradeRows(sqlQ ? `where ${sqlQ}` : "", p, 500);
}

export async function tradeDetail(id: number) {
  const t = (await tradeRows("where t.id = $1", [id], 1))[0];
  if (!t) return null;
  const news = await one<any>("select n.*, s.name as source_name from news_items n join sources s on s.id = n.source_id join trades t on t.news_id = n.id where t.id = $1", [id]);
  const signal = await one<any>("select s.* from signals s join trades t on t.signal_id = s.id where t.id = $1", [id]);
  const orders = await q<any>("select action, alpaca_order_id, ok, ts, request, response from order_log where trade_id = $1 order by ts", [id]);
  const audit = await q<any>("select ts, level, kind, message from audit_log where data->>'trade' = $1 order by ts", [String(id)]);
  const trust = await q<any>("select h.*, s.name from source_trust_history h join sources s on s.id = h.source_id where h.trade_id = $1", [id]);
  return {
    trade: t,
    news: news && { title: news.title, url: news.url, summary: news.summary, source: news.source_name, publishedAt: iso(news.published_at), analysis: news.analysis, engine: news.analysis_engine },
    signal: signal && { score: num(signal.score), freshness: num(signal.freshness), credibility: num(signal.credibility), thesis: signal.thesis, quote: signal.evidence_quote },
    orders: orders.map((o) => ({ action: o.action, id: o.alpaca_order_id, ok: o.ok, ts: iso(o.ts), request: o.request })),
    audit: audit.map((a) => ({ ts: iso(a.ts), level: a.level, kind: a.kind, message: a.message })),
    learning: trust.map((h) => ({ source: h.name, trust: num(h.trust), delta: num(h.delta), note: h.note, at: iso(h.at) })),
  };
}

export async function symbolCards() {
  const rows = await q<any>(
    `select symbol, count(*)::int as n, count(*) filter (where status='open')::int as open, count(*) filter (where status='closed')::int as closed,
            count(*) filter (where pnl > 0)::int as wins, coalesce(sum(pnl),0) as pnl, max(sector) as sector,
            (array_agg(headline order by coalesce(entry_at, created_at) desc))[1] as last_headline,
            max(coalesce(entry_at, created_at)) as last_at, avg(pnl_pct) as avg_pct
       from trades where status <> 'cancelled' group by symbol order by max(coalesce(entry_at, created_at)) desc`);
  const live = new Map<string, any>();
  if (alpacaConfigured()) { try { for (const p of await alpaca.positions()) live.set(p.symbol, p); } catch { /* ignore */ } }
  return rows.map((r) => {
    const p = live.get(r.symbol);
    return {
      symbol: r.symbol, trades: r.n, open: r.open, closed: r.closed, wins: r.wins, pnl: num(r.pnl), sector: r.sector, lastHeadline: r.last_headline,
      lastAt: iso(r.last_at), avgPct: r.avg_pct == null ? null : num(r.avg_pct),
      live: p ? { price: p.current_price, unrealised: p.unrealized_pl, unrealisedPct: p.unrealized_plpc * 100, value: p.market_value } : null,
    };
  });
}

export async function symbolDetail(symbol: string) {
  const sym = symbol.toUpperCase();
  const trades = await tradeRows("where t.symbol = $1", [sym], 100);
  const news = await q<any>(
    `select n.id, n.title, n.url, n.published_at, n.status, n.skip_reason, s.name as source_name from news_items n join sources s on s.id = n.source_id
      where $1 = any(n.symbols) order by n.published_at desc nulls last limit 15`, [sym]);
  let bars: any[] = [];
  if (alpacaConfigured()) {
    try { bars = await alpaca.bars(sym, "1Hour", new Date(Date.now() - 12 * 86_400_000).toISOString(), 200); } catch { /* ignore */ }
  }
  return { symbol: sym, trades, news: news.map((n) => ({ id: Number(n.id), title: n.title, url: n.url, at: iso(n.published_at), status: n.status, skip: n.skip_reason, source: n.source_name })), bars: bars.map((b) => ({ t: new Date(b.t).getTime(), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })) };
}

export async function newsFeed(f: { status?: string; source?: string; q?: string; limit?: number }) {
  const w: string[] = [], p: unknown[] = [];
  if (f.status && f.status !== "all") { p.push(f.status); w.push(`n.status = $${p.length}`); }
  if (f.source) { p.push(f.source); w.push(`n.source_id = $${p.length}`); }
  if (f.q) { p.push(`%${f.q}%`); w.push(`(n.title ilike $${p.length} or $${p.length + 1} = any(n.symbols))`); p.push(f.q.toUpperCase()); }
  const rows = await q<any>(
    `select n.id, n.title, n.url, n.summary, n.published_at, n.fetched_at, n.symbols, n.status, n.skip_reason, n.analysis, n.analysis_engine, s.name as source_name, s.trust,
            (select json_agg(json_build_object('id', g.id, 'symbol', g.symbol, 'direction', g.direction, 'score', g.score, 'status', g.status, 'code', g.decision_code, 'reason', g.decision_reason) order by g.score desc)
               from signals g where g.news_id = n.id) as signals
       from news_items n join sources s on s.id = n.source_id ${w.length ? "where " + w.join(" and ") : ""}
      order by coalesce(n.published_at, n.fetched_at) desc limit ${Math.min(f.limit ?? 60, 200)}`, p);
  const counts = await one<any>(`select count(*)::int total, count(*) filter (where status='analyzed')::int analyzed, count(*) filter (where status='skipped')::int skipped,
    count(*) filter (where status='new')::int pending, count(*) filter (where status='error')::int errors from news_items where fetched_at > now() - interval '3 days'`);
  const funnel = await one<any>(`select (select count(*) from news_items)::int items, (select count(*) from news_items where analysis is not null)::int analysed,
    (select count(*) from signals)::int signals, (select count(*) from signals where status='executed')::int traded`);
  return {
    counts, funnel,
    items: rows.map((r) => ({
      id: Number(r.id), title: r.title, url: r.url, summary: r.summary, at: iso(r.published_at ?? r.fetched_at), symbols: r.symbols, status: r.status, skip: r.skip_reason,
      engine: r.analysis_engine, source: r.source_name, sourceTrust: num(r.trust),
      analysis: r.analysis && { relevant: r.analysis.relevant, direction: r.analysis.direction, event: r.analysis.event_type, magnitude: r.analysis.magnitude, confidence: r.analysis.confidence, pricedIn: r.analysis.priced_in, credibility: r.analysis.source_credibility, thesis: r.analysis.thesis, quote: r.analysis.evidence_quote, verified: r.analysis.quote_verified, sector: r.analysis.sector, flags: r.analysis.risk_flags },
      signals: r.signals ?? [],
    })),
  };
}

export async function sourcesView() {
  const rows = await q<any>("select * from sources order by trust desc");
  const hist = await q<any>("select source_id, trust, delta, outcome, note, at from source_trust_history order by at asc");
  return rows.map((s) => ({
    id: s.id, name: s.name, kind: s.kind, baseTrust: num(s.base_trust), trust: num(s.trust), trades: s.trades, wins: s.wins, losses: s.losses, pnl: num(s.total_pnl),
    items: s.items_seen, lastItemAt: iso(s.last_item_at), lastFetchAt: iso(s.last_fetch_at), fetchOk: s.last_fetch_ok, error: s.last_error,
    history: [{ at: iso(s.updated_at), trust: num(s.base_trust), outcome: "prior", note: "Starting prior" } as any].slice(0, 0)
      .concat(hist.filter((h: any) => h.source_id === s.id).map((h: any) => ({ at: iso(h.at), trust: num(h.trust), delta: num(h.delta), outcome: h.outcome, note: h.note }))),
  }));
}

export async function rulesView() {
  const rules = await getRules(true);
  const changes = await q<any>("select * from rule_changes order by effective_at desc limit 40");
  const emails = await q<any>("select id, direction, from_addr, to_addr, subject, body, kind, status, authenticated, error, created_at, parsed from emails order by created_at desc limit 40");
  return {
    rules, hard: HARD, authorizedSender: env.authorizedSender, reportTo: env.reportTo, mailbox: env.mailUser ? env.mailUser.replace(/(.).+(@.+)/, "$1•••$2") : null,
    changes: changes.map((c) => ({ id: Number(c.id), param: c.param, old: c.old_value, next: c.new_value, status: c.status, reason: c.reason, at: iso(c.effective_at) })),
    emails: emails.map((e) => ({ id: Number(e.id), dir: e.direction, from: e.from_addr, to: e.to_addr, subject: e.subject, body: String(e.body ?? "").slice(0, 600), kind: e.kind, status: e.status, authenticated: e.authenticated, error: e.error, at: iso(e.created_at), intent: e.parsed?.summary ?? null })),
  };
}

export async function costsView() {
  const days = await q<any>(`select day, sum(usd) usd, sum(tokens_in) tin, sum(tokens_out) tout, count(*)::int calls from cost_log group by day order by day desc limit 30`);
  const purposes = await q<any>(`select purpose, sum(usd) usd, count(*)::int calls from cost_log group by purpose`);
  const tradesN = Number((await one<any>("select count(*) c from trades where status in ('open','closed')"))?.c ?? 0);
  const total = days.reduce((s, d) => s + num(d.usd), 0);
  return {
    days: days.map((d) => ({ day: d86(d.day), usd: num(d.usd), tokensIn: Number(d.tin), tokensOut: Number(d.tout), calls: d.calls })),
    purposes: purposes.map((p) => ({ purpose: p.purpose, usd: num(p.usd), calls: p.calls })), total, perTrade: tradesN ? total / tradesN : null,
    budget: env.llmBudgetUsd, model: env.anthropicKey ? env.analystModel : "keyword fallback (no AI key)",
    infra: [
      { name: "Vercel (Hobby)", usd: 0, note: "Free tier, not metered here" },
      { name: "Neon Postgres (Free)", usd: 0, note: "Free tier, not metered here" },
      { name: "GitHub Actions scheduler", usd: 0, note: "Free tier, not metered here" },
      { name: "Alpaca paper trading + data", usd: 0, note: "Free paper account" },
    ],
  };
}
const d86 = (v: any) => String(v instanceof Date ? v.toISOString() : v).slice(0, 10);

export async function auditView(limit = 120, level?: string) {
  const rows = await q<any>(`select id, ts, level, kind, message from audit_log ${level && level !== "all" ? "where level = $1" : ""} order by ts desc limit ${Math.min(limit, 500)}`, level && level !== "all" ? [level] : []);
  return rows.map((r) => ({ id: Number(r.id), ts: iso(r.ts), level: r.level, kind: r.kind, message: r.message }));
}

export async function healthView() {
  const flags = integrationFlags();
  const jobs = await q<any>("select name, last_started, last_finished, last_ok, last_error, runs from job_state order by name");
  const sources = await q<any>("select id, name, last_fetch_at, last_fetch_ok, last_error from sources order by id");
  let alpacaOk: boolean | null = null, alpacaMsg: string | null = null;
  if (flags.alpaca) { try { const a = await alpaca.account(); alpacaOk = a.status === "ACTIVE"; alpacaMsg = `account ${a.status}`; } catch (e: any) { alpacaOk = false; alpacaMsg = e.message; } }
  const hb = jobs.find((j) => j.name === "heartbeat");
  const age = hb?.last_finished ? (Date.now() - new Date(hb.last_finished).getTime()) / 1000 : null;
  const lastMail = await one<any>("select created_at, status, error from emails where direction='out' order by created_at desc limit 1");
  return {
    flags, paperOnly: env.alpacaBase === "https://paper-api.alpaca.markets", alpaca: { ok: alpacaOk, message: alpacaMsg },
    heartbeatAgeSec: age, healthy: age != null && age < 15 * 60 && (!flags.alpaca || alpacaOk !== false),
    jobs: jobs.map((j) => ({ name: j.name, lastStarted: iso(j.last_started), lastFinished: iso(j.last_finished), ok: j.last_ok, error: j.last_error, runs: Number(j.runs) })),
    sources: sources.map((s) => ({ id: s.id, name: s.name, at: iso(s.last_fetch_at), ok: s.last_fetch_ok, error: s.last_error })),
    lastMail: lastMail && { at: iso(lastMail.created_at), status: lastMail.status, error: lastMail.error },
    model: env.anthropicKey ? env.analystModel : null,
  };
}

export async function familyView(id: number) {
  const fam = await one<any>("select * from families where id = $1", [id]);
  if (!fam) return null;
  const ov = await overview();
  const share = num(fam.share_pct) / 100;
  const equity = ov.account?.equity ?? null;
  const events = await q<any>(
    `select t.symbol, t.status, t.headline, t.news_url, t.entry_at, t.exit_at, t.pnl, t.pnl_pct, t.exit_reason, t.created_at from trades t where t.status <> 'cancelled' order by coalesce(t.exit_at, t.entry_at, t.created_at) desc limit 12`);
  const contributed = HARD.startEquity * share;
  return {
    family: { id: Number(fam.id), code: fam.code, name: fam.name, contact: fam.contact, sharePct: num(fam.share_pct) },
    contributed, value: equity == null ? null : equity * share, pl: equity == null ? null : (equity - HARD.startEquity) * share,
    plPct: ov.account?.totalPlPct ?? null, cash: ov.account ? ov.account.cash * share : null,
    dayPl: ov.account ? ov.account.dayPl * share : null,
    safety: {
      maxWeight: ov.maxWeight, maxAllowed: HARD.maxPositionPct, cashPct: ov.account?.cashPct ?? null, minCash: ov.rules.min_cash_pct,
      oldestHoldDays: null as number | null, holdLimit: ov.rules.max_hold_days, halted: ov.rules.halted, paused: !ov.rules.entries_enabled,
    },
    stats: ov.stats, spyPct: ov.spyPct, daysLeft: ov.daysLeft,
    holdings: ov.positions.map((p: any) => ({ symbol: p.symbol, value: p.value * share, pl: p.pl * share, plPct: p.plPct, weight: p.weight })),
    events: events.map((e) => ({ symbol: e.symbol, status: e.status, headline: e.headline, url: e.news_url, at: iso(e.exit_at ?? e.entry_at ?? e.created_at), pnl: e.pnl == null ? null : num(e.pnl) * share, pnlPct: e.pnl_pct == null ? null : num(e.pnl_pct), reason: e.exit_reason })),
    market: ov.market, today: ov.today,
  };
}

export async function publicSummary() {
  const pf = await portfolioNow().catch(() => null);
  const s = await one<any>("select count(*) filter (where status='closed')::int closed, count(*) filter (where status='open')::int open from trades");
  const rules = await getRules();
  const hb = await one<any>("select last_finished from job_state where name='heartbeat'");
  return {
    equity: pf?.account.equity ?? null, returnPct: pf?.totalPlPct ?? null, closed: s?.closed ?? 0, open: s?.open ?? 0,
    halted: rules.halted, entries: rules.entries_enabled, heartbeat: iso(hb?.last_finished), flags: integrationFlags(), window: [rules.pilot_start, rules.pilot_end],
  };
}

export async function familiesList() {
  const rows = await q<any>("select * from families order by id");
  return rows.map((f) => ({ id: Number(f.id), code: f.code, name: f.name, sharePct: num(f.share_pct) }));
}
