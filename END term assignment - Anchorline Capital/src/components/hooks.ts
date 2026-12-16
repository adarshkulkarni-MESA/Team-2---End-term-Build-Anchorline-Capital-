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
