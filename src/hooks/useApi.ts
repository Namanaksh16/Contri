"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet, errorMessage } from "@/lib/client/api";

const CACHE_TTL_MS = 60_000;
const responseCache = new Map<string, { data: unknown; ts: number }>();
const inflightRequests = new Map<string, Promise<unknown>>();

export function clearFetchCache(prefix?: string) {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) responseCache.delete(key);
  }
}

export function useFetch<T>(url: string | null, deps: unknown[] = []) {
  const cached = url ? responseCache.get(url) : undefined;
  const hasFreshCache = Boolean(cached && Date.now() - cached.ts < CACHE_TTL_MS);

  const [data, setData] = useState<T | null>(() => (hasFreshCache ? (cached!.data as T) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(url && !hasFreshCache));
  const [tick, setTick] = useState(0);
  const urlRef = useRef(url);
  urlRef.current = url;

  useEffect(() => {
    if (!url) {
      setLoading(false);
      return;
    }
    let active = true;
    const hit = responseCache.get(url);
    if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
      setData(hit.data as T);
      setLoading(false);
    } else {
      setLoading(true);
    }

    let promise = tick === 0 ? inflightRequests.get(url) : undefined;
    if (!promise) {
      promise = apiGet<T>(url)
        .then((res) => {
          responseCache.set(url, { data: res.data, ts: Date.now() });
          return res.data;
        })
        .finally(() => {
          inflightRequests.delete(url);
        });
      inflightRequests.set(url, promise);
    }

    promise
      .then((resData) => {
        if (!active) return;
        setData(resData as T);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (!responseCache.has(url)) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, tick, ...deps]);

  const reload = useCallback(() => {
    if (urlRef.current) responseCache.delete(urlRef.current);
    setTick((t) => t + 1);
  }, []);

  return { data, error, loading, reload, setData };
}
