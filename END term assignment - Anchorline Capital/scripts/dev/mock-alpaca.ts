/**
 * OFFLINE DEVELOPMENT MOCK of the Alpaca endpoints this app uses. It exists only so the trading engine can be
 * exercised end-to-end without keys. All numbers it returns are SYNTHETIC. It is never deployed: the app refuses
 * any non-paper broker URL in production, and the loopback exception is disabled when NODE_ENV=production.
 */
import { createServer } from "node:http";

const prices: Record<string, number> = { AAPL: 231.4, MSFT: 438.2, NVDA: 141.9, JPM: 247.5, XOM: 108.3, LLY: 812.6, AMD: 128.7, SPY: 604.2, CRM: 331.0, PFE: 26.4 };
const prevClose: Record<string, number> = { ...prices };
let cash = 100_000;
type Pos = { symbol: string; qty: number; avg: number };
const positions = new Map<string, Pos>();
type Ord = any;
const orders: Ord[] = [];
let seq = 1;
const now = () => new Date().toISOString();
const mv = () => [...positions.values()].reduce((s, p) => s + p.qty * prices[p.symbol], 0);
const hist: { t: number; e: number }[] = [];
setInterval(() => { for (const k of Object.keys(prices)) prices[k] = +(prices[k] * (1 + (Math.random() - 0.5) * 0.002)).toFixed(2); hist.push({ t: Date.now(), e: cash + mv() }); checkBrackets(); }, 5_000);

function fill(o: Ord, price: number) { o.status = "filled"; o.filled_qty = String(o.qty); o.filled_avg_price = String(price); o.filled_at = now(); }
function checkBrackets() {
  for (const o of orders) {
    if (o.status !== "new" || !o.parent_order_id) continue;
    const p = positions.get(o.symbol); if (!p) { o.status = "canceled"; continue; }
    const px = prices[o.symbol];
    if (o.type === "stop" && px <= Number(o.stop_price)) { fill(o, px); sell(o.symbol, Number(o.qty), px); cancelSiblings(o); }
    if (o.type === "limit" && px >= Number(o.limit_price)) { fill(o, px); sell(o.symbol, Number(o.qty), px); cancelSiblings(o); }
  }
}
function cancelSiblings(o: Ord) { for (const s of orders) if (s.parent_order_id === o.parent_order_id && s.id !== o.id && s.status === "new") s.status = "canceled"; }
function sell(sym: string, qty: number, px: number) { const p = positions.get(sym); if (!p) return; cash += qty * px; p.qty -= qty; if (p.qty <= 0) positions.delete(sym); }
const posJson = (p: Pos) => { const px = prices[p.symbol]; return { symbol: p.symbol, qty: String(p.qty), avg_entry_price: String(p.avg), market_value: String(p.qty * px), current_price: String(px), unrealized_pl: String((px - p.avg) * p.qty), unrealized_plpc: String((px - p.avg) / p.avg), cost_basis: String(p.avg * p.qty), change_today: String((px - prevClose[p.symbol]) / prevClose[p.symbol]) }; };

const NEWS = [
  ["Apple raises full-year guidance after record quarterly revenue", ["AAPL"], "Apple Inc. (NASDAQ: AAPL) today raises its full-year outlook after record revenue of $124 billion, exceeding expectations."],
  ["Eli Lilly receives FDA approval for new obesity treatment", ["LLY"], "Eli Lilly and Company (NYSE: LLY) announced FDA approval of its new obesity therapy, expanding its portfolio."],
  ["Pfizer lowers full-year guidance as demand weakens", ["PFE"], "Pfizer (NYSE: PFE) lowers its full-year guidance citing weaker demand."],
  ["Salesforce announces $20 billion share repurchase program", ["CRM"], "Salesforce (NYSE: CRM) announced a new $20 billion share repurchase program authorization."],
  ["AMD awarded multi-year contract to supply data center chips", ["AMD"], "AMD (NASDAQ: AMD) wins a $4 billion contract to supply data center processors."],
];

createServer((req, res) => {
  const u = new URL(req.url!, "http://x"); const p = u.pathname;
  const send = (j: unknown, s = 200) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(j)); };
  checkBrackets();
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    const m = req.method;
    if (p === "/v2/account") return send({ status: "ACTIVE", equity: String(cash + mv()), last_equity: "100000", cash: String(cash), buying_power: String(cash), portfolio_value: String(cash + mv()), trading_blocked: false, account_blocked: false, multiplier: "1", pattern_day_trader: false });
    if (p === "/v2/clock") return send({ is_open: true, timestamp: now(), next_open: now(), next_close: new Date(Date.now() + 3 * 3600e3).toISOString() });
    if (p === "/v2/positions" && m === "GET") return send([...positions.values()].map(posJson));
    if (p.startsWith("/v2/positions/") && m === "DELETE") { const sym = p.split("/").pop()!; const pos = positions.get(sym); if (!pos) return send({ message: "position not found" }, 404); const o = { id: `mock-${seq++}`, symbol: sym, side: "sell", type: "market", status: "filled", qty: String(pos.qty), filled_qty: String(pos.qty), filled_avg_price: String(prices[sym]), filled_at: now(), submitted_at: now(), limit_price: null }; orders.push(o); sell(sym, pos.qty, prices[sym]); for (const x of orders) if (x.symbol === sym && x.status === "new") x.status = "canceled"; return send(o); }
    if (p.startsWith("/v2/assets/")) return send({ symbol: p.split("/").pop(), tradable: true, status: "active" });
    if (p === "/v2/orders" && m === "POST") {
      const b = JSON.parse(body); const px = prices[b.symbol]; if (!px) return send({ message: "asset not found" }, 422);
      const qty = Number(b.qty); const lim = Number(b.limit_price);
      if (qty * Math.min(lim, px) > cash) return send({ message: "insufficient buying power" }, 403);
      const o: Ord = { id: `mock-${seq++}`, client_order_id: b.client_order_id, symbol: b.symbol, side: "buy", type: "limit", status: "new", qty: String(qty), filled_qty: "0", filled_avg_price: null, limit_price: String(lim), submitted_at: now(), filled_at: null, order_class: "bracket", legs: [] };
      if (px <= lim) { fill(o, px); cash -= qty * px; const ex = positions.get(b.symbol); positions.set(b.symbol, { symbol: b.symbol, qty: (ex?.qty ?? 0) + qty, avg: px }); }
      const stop = { id: `mock-${seq++}`, symbol: b.symbol, side: "sell", type: "stop", status: o.status === "filled" ? "new" : "held", qty: String(qty), stop_price: b.stop_loss.stop_price, filled_qty: "0", parent_order_id: o.id, submitted_at: now() };
      const tp = { id: `mock-${seq++}`, symbol: b.symbol, side: "sell", type: "limit", status: o.status === "filled" ? "new" : "held", qty: String(qty), limit_price: b.take_profit.limit_price, filled_qty: "0", parent_order_id: o.id, submitted_at: now() };
      o.legs = [stop, tp]; orders.push(o, stop, tp); return send(o);
    }
    if (p === "/v2/orders" && m === "GET") { const st = u.searchParams.get("status"); const sy = u.searchParams.get("symbols"); let l = orders.filter((o) => (st === "open" ? ["new", "held", "accepted"].includes(o.status) : st === "closed" ? ["filled", "canceled", "expired"].includes(o.status) : true) && (!sy || sy.split(",").includes(o.symbol))); const after = u.searchParams.get("after"); if (after) l = l.filter((o) => o.submitted_at >= after); return send(l); }
    if (p.startsWith("/v2/orders/")) { const id = p.split("/").pop()!; const o = orders.find((x) => x.id === id); if (!o) return send({ message: "not found" }, 404); if (m === "DELETE") { if (o.status === "new" || o.status === "held") o.status = "canceled"; res.writeHead(204); return res.end(); } return send(o); }
    if (p === "/v2/account/portfolio/history") { const pts = hist.length > 2 ? hist : [{ t: Date.now() - 60000, e: 100000 }, { t: Date.now(), e: cash + mv() }]; return send({ timestamp: pts.map((x) => Math.floor(x.t / 1000)), equity: pts.map((x) => x.e), profit_loss: [], profit_loss_pct: [], base_value: 100000 }); }
    if (p === "/v2/stocks/snapshots") { const out: any = {}; for (const s of (u.searchParams.get("symbols") ?? "").split(",")) if (prices[s]) out[s] = { latestTrade: { p: prices[s] }, latestQuote: { bp: prices[s] - 0.02, ap: prices[s] + 0.02 }, dailyBar: { o: prevClose[s], c: prices[s], v: 1e6 }, prevDailyBar: { c: prevClose[s] } }; return send(out); }
    if (/^\/v2\/stocks\/[^/]+\/bars$/.test(p)) { const s = p.split("/")[3]; const px = prices[s] ?? 100; const bars = Array.from({ length: 120 }, (_, i) => ({ t: new Date(Date.now() - (120 - i) * 3600e3).toISOString(), o: px, h: px, l: px, c: +(px * (1 + Math.sin(i / 9) * 0.015)).toFixed(2), v: 1e5 })); return send({ bars }); }
    if (p === "/v1beta1/news") return send({ news: NEWS.map((n, i) => ({ id: 9000 + i, headline: n[0], summary: n[2], created_at: new Date(Date.now() - i * 60e3).toISOString(), url: `https://example.invalid/mock-news/${i}`, symbols: n[1], source: i % 2 ? "benzinga" : "mockwire" })) });
    if (p === "/__move") { const s = u.searchParams.get("s")!; prices[s] = +(prices[s] * (1 + Number(u.searchParams.get("pct")) / 100)).toFixed(2); checkBrackets(); return send({ ok: true, price: prices[s] }); }
    send({ message: "not found: " + p }, 404);
  });
}).listen(4010, "127.0.0.1", () => console.log("mock-alpaca on :4010 (SYNTHETIC DATA, dev only)"));
