"use client";
import useSWR from "swr";

const fetcher = async (url: string) => {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { window.location.href = "/login"; throw new Error("Signed out"); }
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j as { data: any; at: string };
};

/** Live data: refetches every `every` ms, on focus, and on reconnect. */
export function useLive<T = any>(path: string | null, every = 15_000) {
  const { data, error, isLoading, isValidating, mutate } = useSWR(path, fetcher, { refreshInterval: every, revalidateOnFocus: true, keepPreviousData: true, dedupingInterval: 2_000 });
  return { data: data?.data as T | undefined, at: data?.at, error: error as Error | undefined, loading: isLoading, refreshing: isValidating, refresh: () => mutate() };
}

/** POST to an admin endpoint. If Karthik's controls are locked, asks for the control code once and retries. */
export async function adminFetch(url: string, body: unknown): Promise<Response> {
  const send = () => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  let r = await send();
  if (r.status === 403) {
    const j = await r.clone().json().catch(() => ({}));
    if (j.locked) {
      const ok = await new Promise<boolean>((resolve) => window.dispatchEvent(new CustomEvent("al:unlock", { detail: resolve })));
      if (ok) r = await send();
    }
  }
  return r;
}
