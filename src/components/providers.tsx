"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Info, X, AlertTriangle } from "lucide-react";

interface Toast {
  id: number;
  message: string;
  tone: "success" | "error" | "info";
}

const ToastContext = createContext<{ toast: (message: string, tone?: Toast["tone"]) => void }>({ toast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const toast = useCallback((message: string, tone: Toast["tone"] = "success") => {
    const id = ++counter.current;
    setToasts((list) => [...list.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200);
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="fixed inset-x-0 top-4 z-[120] flex flex-col items-center gap-2 px-4 pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              className="pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl border border-line bg-surface-2/95 px-4 py-3 text-sm shadow-soft backdrop-blur"
              role="status"
            >
              {t.tone === "success" && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-lime" aria-hidden />}
              {t.tone === "error" && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-brand-coral" aria-hidden />}
              {t.tone === "info" && <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-blue" aria-hidden />}
              <span className="leading-snug">{t.message}</span>
              <button
                aria-label="Dismiss message"
                className="ml-1 rounded-lg p-0.5 text-muted hover:text-fg"
                onClick={() => setToasts((list) => list.filter((x) => x.id !== t.id))}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    try {
      const stored = localStorage.getItem("contri-theme");
      const root = document.documentElement;
      if (stored === "light") {
        root.classList.add("light");
      } else {
        root.classList.remove("light");
      }
    } catch {
      /* ignore */
    }
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return <>{children}</>;
}

export function useTheme() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    setTheme(document.documentElement.classList.contains("light") ? "light" : "dark");
  }, []);
  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("light", next === "light");
      try {
        localStorage.setItem("contri-theme", next);
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  return { theme, toggleTheme };
}
