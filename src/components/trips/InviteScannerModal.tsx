"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, QrCode } from "lucide-react";
import { Button, Input, Label, Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiPost, errorMessage } from "@/lib/client/api";

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

function extractJoinParams(raw: string): { tripId: string; token: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = trimmed.startsWith("http")
      ? new URL(trimmed)
      : new URL(trimmed.startsWith("/") ? trimmed : `/${trimmed}`, "https://contri.local");
    const match = url.pathname.match(/\/trips\/([^/]+)\/join/);
    const token = url.searchParams.get("token");
    if (match?.[1] && token) {
      return { tripId: match[1], token };
    }
  } catch {
    return null;
  }
  return null;
}

export function InviteScannerModal({
  open,
  onClose,
  onJoined,
}: {
  open: boolean;
  onClose: () => void;
  onJoined?: () => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const joiningRef = useRef(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorSupported, setDetectorSupported] = useState(true);
  const [manualLink, setManualLink] = useState("");
  const [busy, setBusy] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
  };

  async function handleJoinRaw(raw: string) {
    if (joiningRef.current) return;
    const parsed = extractJoinParams(raw);
    if (!parsed) {
      toast("Not a valid Contri invite QR or link.", "error");
      return;
    }
    joiningRef.current = true;
    setBusy(true);
    try {
      const res = await apiPost<{ tripId: string; alreadyMember: boolean }>(
        `/api/trips/${parsed.tripId}/join`,
        { token: parsed.token },
      );
      stopCamera();
      toast(res.data.alreadyMember ? "You're already in this trip!" : "Joined the trip! 🎉");
      onJoined?.();
      onClose();
      router.push(`/trips/${parsed.tripId}`);
    } catch (err) {
      toast(errorMessage(err), "error");
      joiningRef.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCameraError(null);
      setManualLink("");
      setBusy(false);
      joiningRef.current = false;
      return;
    }

    let active = true;
    let rafId = 0;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera is not available in this browser. Paste the invite link below.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (!active) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (!window.BarcodeDetector) {
          setDetectorSupported(false);
          return;
        }

        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        const scanLoop = async () => {
          if (!active || joiningRef.current) return;
          if (videoRef.current && videoRef.current.readyState >= 2) {
            try {
              const codes = await detector.detect(videoRef.current);
              const raw = codes.find((c) => c.rawValue)?.rawValue;
              if (raw && extractJoinParams(raw)) {
                await handleJoinRaw(raw);
                return;
              }
            } catch {
              /* ignore single frame errors */
            }
          }
          rafId = requestAnimationFrame(scanLoop);
        };
        rafId = requestAnimationFrame(scanLoop);
      } catch {
        if (active) {
          setCameraError("Camera permission denied or unavailable. Paste the invite link below.");
        }
      }
    }

    startCamera();

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scan Trip Invite QR"
      subtitle="Point your camera at a friend's Contri QR code to join their trip."
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-2xl border border-line bg-surface-3/60">
          {cameraError ? (
            <div className="flex h-56 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-muted">
              <Camera className="h-7 w-7 text-muted" />
              <p>{cameraError}</p>
            </div>
          ) : (
            <>
              <video ref={videoRef} playsInline muted className="h-64 w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-40 w-40 rounded-2xl border-2 border-brand-lime/90 shadow-[0_0_0_9999px_rgba(16,16,20,0.45)]" />
              </div>
            </>
          )}
        </div>

        {!cameraError && !detectorSupported && (
          <p className="text-xs text-amber-300">
            Live QR auto-detection isn&apos;t supported in this browser. Paste the invite link below to join.
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleJoinRaw(manualLink);
          }}
          className="space-y-2"
        >
          <Label htmlFor="manual-invite-link">Or paste invite link</Label>
          <div className="flex gap-2">
            <Input
              id="manual-invite-link"
              value={manualLink}
              onChange={(e) => setManualLink(e.target.value)}
              placeholder="https://contri-drab.vercel.app/trips/.../join?token=..."
            />
            <Button type="submit" loading={busy} disabled={!manualLink.trim()}>
              <QrCode className="h-4 w-4" /> Join
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
