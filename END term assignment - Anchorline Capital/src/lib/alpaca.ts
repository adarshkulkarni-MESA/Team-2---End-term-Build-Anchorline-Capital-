import { env, assertPaperOnly } from "./env";

export class AlpacaError extends Error {
  constructor(message: string, public status: number, public body?: unknown) {
    super(message);
  }
}

export interface Account {
  status: string; equity: number; last_equity: number; cash: number; buying_power: number;
  portfolio_value: number; trading_blocked: boolean; account_blocked: boolean; multiplier: string; pattern_day_trader: boolean;
}
export interface Position {
  symbol: string; qty: number; avg_entry_price: number; market_value: number; current_price: number;
  unrealized_pl: number; unrealized_plpc: number; cost_basis: number; change_today: number;
}
export interface AlpacaOrder {
  id: string; client_order_id: string; symbol: string; side: string; type: string; status: string;
  qty: string | null; filled_qty: string; filled_avg_price: string | null; limit_price: string | null;
  submitted_at: string; filled_at: string | null; canceled_at: string | null; expired_at: string | null;
  order_class?: string; legs?: AlpacaOrder[] | null; parent_order_id?: string | null;
}
export interface Clock { is_open: boolean; next_open: string; next_close: string; timestamp: string }
export interface Snapshot { symbol: string; price: number; bid: number; ask: number; prevClose: number; dayOpen: number; dayVolume: number }

export function alpacaConfigured(): boolean {
  return !!(env.alpacaKey && env.alpacaSecret);
}

function headers(): Record<string, string> {
  if (!alpacaConfigured()) throw new AlpacaError("Alpaca paper keys are not configured", 0);
  return { "APCA-API-KEY-ID": env.alpacaKey!, "APCA-API-SECRET-KEY": env.alpacaSecret!, accept: "application/json" };
}

async function call<T>(base: string, path: string, init: RequestInit & { query?: Record<string, string | number | undefined> } = {}): Promise<T> {
  assertPaperOnly();
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: init.method ?? "GET",
        headers: { ...headers(), ...(init.body ? { "content-type": "application/json" } : {}) },
        body: init.body,
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new AlpacaError(`Alpaca ${res.status} on ${path}`, res.status);
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }
      const text = await res.text();
      const json = text ? safeJson(text) : null;
      if (!res.ok) throw new AlpacaError(`Alpaca ${res.status} on ${path}: ${(json as any)?.message ?? text.slice(0, 200)}`, res.status, json);
      return json as T;
    } catch (e) {
      if (e instanceof AlpacaError && e.status > 0 && e.status < 500 && e.status !== 429) throw e;
      lastErr = e;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

const safeJson = (t: string) => { try { return JSON.parse(t); } catch { return t; } };
const f = (v: unknown) => (v == null ? 0 : Number(v));

const trade = <T,>(path: string, init?: Parameters<typeof call>[2]) => call<T>(env.alpacaBase, path, init);
const data = <T,>(path: string, init?: Parameters<typeof call>[2]) => call<T>(env.alpacaData, path, init);

export const alpaca = {
  async account(): Promise<Account> {
    const a = await trade<any>("/v2/account");
    return {
      status: a.status, equity: f(a.equity), last_equity: f(a.last_equity), cash: f(a.cash), buying_power: f(a.buying_power),
      portfolio_value: f(a.portfolio_value), trading_blocked: !!a.trading_blocked, account_blocked: !!a.account_blocked,
      multiplier: a.multiplier, pattern_day_trader: !!a.pattern_day_trader,
    };
  },
  clock: () => trade<Clock>("/v2/clock"),
  calendar: (start: string, end: string) => trade<{ date: string; open: string; close: string }[]>("/v2/calendar", { query: { start, end } }),
  async positions(): Promise<Position[]> {
    const rows = await trade<any[]>("/v2/positions");
    return rows.map((p) => ({
      symbol: p.symbol, qty: f(p.qty), avg_entry_price: f(p.avg_entry_price), market_value: f(p.market_value),
      current_price: f(p.current_price), unrealized_pl: f(p.unrealized_pl), unrealized_plpc: f(p.unrealized_plpc),
      cost_basis: f(p.cost_basis), change_today: f(p.change_today),
    }));
  },
  asset: (symbol: string) => trade<any>(`/v2/assets/${encodeURIComponent(symbol)}`),
  getOrder: (id: string) => trade<AlpacaOrder>(`/v2/orders/${id}`, { query: { nested: "true" } }),
  orders: (query: Record<string, string | number | undefined>) => trade<AlpacaOrder[]>("/v2/orders", { query: { direction: "asc", limit: 100, ...query } }),
  placeOrder: (body: Record<string, unknown>) => trade<AlpacaOrder>("/v2/orders", { method: "POST", body: JSON.stringify(body) }),
  cancelOrder: (id: string) => trade<null>(`/v2/orders/${id}`, { method: "DELETE" }),
  closePosition: (symbol: string, qty?: number) =>
    trade<AlpacaOrder>(`/v2/positions/${encodeURIComponent(symbol)}`, { method: "DELETE", query: qty ? { qty } : undefined }),
  portfolioHistory: (period: string, timeframe: string) =>
    trade<{ timestamp: number[]; equity: (number | null)[]; profit_loss: (number | null)[]; profit_loss_pct: (number | null)[]; base_value: number }>(
      "/v2/account/portfolio/history", { query: { period, timeframe, extended_hours: "false" } }),

  async snapshots(symbols: string[]): Promise<Record<string, Snapshot>> {
    if (!symbols.length) return {};
    const raw = await data<Record<string, any>>("/v2/stocks/snapshots", { query: { symbols: symbols.join(","), feed: "iex" } });
    const out: Record<string, Snapshot> = {};
    for (const [sym, s] of Object.entries(raw ?? {})) {
      const price = f(s.latestTrade?.p) || f(s.minuteBar?.c) || f(s.dailyBar?.c);
      out[sym] = {
        symbol: sym, price,
        bid: f(s.latestQuote?.bp), ask: f(s.latestQuote?.ap),
        prevClose: f(s.prevDailyBar?.c), dayOpen: f(s.dailyBar?.o), dayVolume: f(s.dailyBar?.v),
      };
    }
    return out;
  },
  async bars(symbol: string, timeframe: string, start: string, limit = 500): Promise<{ t: string; o: number; h: number; l: number; c: number; v: number }[]> {
    const r = await data<any>(`/v2/stocks/${encodeURIComponent(symbol)}/bars`, { query: { timeframe, start, limit, feed: "iex", adjustment: "raw", sort: "asc" } });
    return (r?.bars ?? []) as any[];
  },
  async news(params: { symbols?: string; start?: string; limit?: number }): Promise<any[]> {
    const r = await data<any>("/v1beta1/news", { query: { sort: "desc", limit: params.limit ?? 50, start: params.start, symbols: params.symbols, include_content: "false" } });
    return (r?.news ?? []) as any[];
  },
};
