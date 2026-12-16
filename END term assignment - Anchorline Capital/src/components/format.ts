export const usd = (n: number | null | undefined, opts: { sign?: boolean; dp?: number; compact?: boolean } = {}) => {
  if (n == null || !Number.isFinite(n)) return "—";
  const dp = opts.dp ?? 2;
  const s = Math.abs(n).toLocaleString("en-US", opts.compact && Math.abs(n) >= 10000 ? { notation: "compact", maximumFractionDigits: 1 } : { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return `${n < 0 ? "−" : opts.sign && n > 0 ? "+" : ""}$${s}`;
};
export const pct = (n: number | null | undefined, opts: { sign?: boolean; dp?: number } = {}) => {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${n < 0 ? "−" : opts.sign !== false && n > 0 ? "+" : ""}${Math.abs(n).toFixed(opts.dp ?? 2)}%`;
};
export const tone = (n: number | null | undefined) => (n == null ? "" : n > 0 ? "up-text" : n < 0 ? "down-text" : "");
export const ago = (iso?: string | null) => {
  if (!iso) return "—";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.floor(s)}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
export const when = (iso?: string | null, tz: "ET" | "IST" = "IST") =>
  iso ? new Intl.DateTimeFormat("en-GB", { timeZone: tz === "ET" ? "America/New_York" : "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)) + ` ${tz}` : "—";
export const day = (iso?: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" }).format(new Date(iso)) : "—");
export const label = (s?: string | null) => (s ? s.replace(/_/g, " ") : "—");
