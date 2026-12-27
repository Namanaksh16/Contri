"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet, errorMessage } from "@/lib/client/api";

const CACHE_TTL_MS = 60_000;
const STORAGE_PREFIX = "contri-api-cache:";
const responseCache = new Map<string, { data: unknown; ts: number }>();
const inflightRequests = new Map<string, Promise<unknown>>();

function readStoredCache<T>(url: string): { data: T; ts: number } | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${url}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { data: T; ts: number };
    if (parsed && typeof parsed.ts === "number") return parsed;
  } catch {
    // Ignore storage read errors
  }
  return undefined;
}

function writeStoredCache(url: string, entry: { data: unknown; ts: number }) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${url}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearFetchCache(prefix?: string) {
  if (!prefix) {
    responseCache.clear();
    if (typeof window !== "undefined") {
      try {
        for (let i = localStorage.length - 1; i >= 0; i -= 1) {
          const k = localStorage.key(i);
          if (k && k.startsWith(STORAGE_PREFIX)) localStorage.removeItem(k);
        }
      } catch {
        // Ignore storage errors
      }
    }
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) responseCache.delete(key);
  }
  if (typeof window !== "undefined") {
    try {
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith(`${STORAGE_PREFIX}${prefix}`)) localStorage.removeItem(k);
      }
    } catch {
      // Ignore storage errors
    }
  }
}

export function useFetch<T>(url: string | null, deps: unknown[] = []) {
  const cached = url ? responseCache.get(url) ?? readStoredCache<T>(url) : undefined;
  const hasFreshCache = Boolean(cached && Date.now() - cached.ts < CACHE_TTL_MS);

  const [data, setData] = useState<T | null>(() => (cached ? (cached.data as T) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(url && !cached));
  const [tick, setTick] = useState(0);
  const urlRef = useRef(url);
  urlRef.current = url;

  useEffect(() => {
    if (!url) {
      setLoading(false);
      return;
    }
    let active = true;
    const hit = responseCache.get(url) ?? readStoredCache<T>(url);
    if (hit) {
      responseCache.set(url, hit);
      setData(hit.data as T);
      setLoading(false);
    } else {
      setLoading(true);
    }

    let promise = tick === 0 ? inflightRequests.get(url) : undefined;
    if (!promise) {
      promise = apiGet<T>(url)
        .then((res) => {
          const entry = { data: res.data, ts: Date.now() };
          responseCache.set(url, entry);
          writeStoredCache(url, entry);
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
        const fallback = responseCache.get(url) ?? readStoredCache<T>(url);
        if (fallback) {
          setData(fallback.data as T);
          setError(null);
        } else {
          setError(errorMessage(err));
        }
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
