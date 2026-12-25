"use client";

import { useEffect, useState } from "react";
import { Bell, Check, Share, Smartphone } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiGet, apiPost, errorMessage } from "@/lib/client/api";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export function EnableNotificationsCard({ compact = false }: { compact?: boolean }) {
  const { toast } = useToast();
  const [supported, setSupported] = useState(true);
  const [isIosBrowser, setIsIosBrowser] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent || "";
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isIos && !isStandalone) {
      setIsIosBrowser(true);
    }

    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setSupported(false);
      return;
    }

    apiGet<{ subscribed: boolean }>("/api/push/subscribe")
      .then((res) => {
        if (res.data.subscribed && Notification.permission === "granted") {
          setSubscribed(true);
        }
      })
      .catch(() => {});
  }, []);

  async function enablePush() {
    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
    if (!vapidKey) {
      toast("Push notifications are not configured on this server yet.", "error");
      return;
    }
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        toast("Notification permission was not granted.", "error");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
        });
      }
      const json = sub.toJSON();
      await apiPost("/api/push/subscribe", {
        subscription: {
          endpoint: sub.endpoint,
          keys: {
            p256dh: json.keys?.p256dh ?? "",
            auth: json.keys?.auth ?? "",
          },
        },
        deviceLabel: navigator.userAgent.slice(0, 80),
      });
      setSubscribed(true);
      toast("Notifications enabled! You'll get trip updates here.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  if (isIosBrowser) {
    return (
      <Card className={compact ? "p-4 text-left" : "text-left"}>
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-blue/15 text-sky-300">
            <Smartphone className="h-4 w-4" />
          </span>
          <div className="text-xs leading-relaxed">
            <p className="font-display text-sm font-bold text-fg">Get trip notifications on iPhone</p>
            <p className="mt-0.5 text-muted">
              Tap <Share className="inline h-3.5 w-3.5 align-text-bottom text-fg" /> <strong>Share</strong> → <strong>Add to Home Screen</strong>, then open Contri from your home screen to enable notifications.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  if (!supported) return null;

  return (
    <Card className={compact ? "p-4 text-left" : "text-left"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${subscribed ? "bg-brand-lime/15 text-brand-lime" : "bg-brand-purple/20 text-violet-300"}`}>
            {subscribed ? <Check className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
          </span>
          <div>
            <p className="font-display text-sm font-bold">
              {subscribed ? "Notifications enabled on this device" : "Stay in the loop"}
            </p>
            <p className="text-xs text-muted">
              {subscribed
                ? "You'll get pinged on new expenses, chat messages & settlements."
                : "Get instant pings when friends add expenses, chat, or settle up."}
            </p>
          </div>
        </div>
        {!subscribed && (
          <Button size="sm" onClick={enablePush} loading={busy}>
            <Bell className="h-3.5 w-3.5" /> Enable notifications
          </Button>
        )}
      </div>
    </Card>
  );
}
