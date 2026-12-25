"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, RotateCcw, Send, X } from "lucide-react";
import { Button, Input, Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";

const MAX_BYTES = 300 * 1024;

async function compressToUnder300Kb(video: HTMLVideoElement): Promise<{ blob: Blob; previewUrl: string }> {
  const maxDim = 1280;
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const w = Math.max(1, Math.round(vw * scale));
  const h = Math.max(1, Math.round(vh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available.");
  ctx.drawImage(video, 0, 0, w, h);

  const toBlob = (q: number) =>
    new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Compression failed."))), "image/jpeg", q);
    });

  let quality = 0.82;
  let blob = await toBlob(quality);
  while (blob.size > MAX_BYTES && quality > 0.25) {
    quality -= 0.12;
    blob = await toBlob(quality);
  }
  if (blob.size > MAX_BYTES) {
    const small = document.createElement("canvas");
    small.width = Math.round(w * 0.7);
    small.height = Math.round(h * 0.7);
    small.getContext("2d")?.drawImage(canvas, 0, 0, small.width, small.height);
    blob = await new Promise<Blob>((resolve, reject) => {
      small.toBlob((b) => (b ? resolve(b) : reject(new Error("Compression failed."))), "image/jpeg", 0.65);
    });
  }

  return { blob, previewUrl: URL.createObjectURL(blob) };
}

export function QuickCaptureModal({
  open,
  onClose,
  tripId,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  tripId: string;
  onSent: (capture: { id: string; undoUntil: string; caption: string }) => void;
}) {
  const { toast } = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [sending, setSending] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) t.stop();
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopStream();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setCapturedBlob(null);
      setCaption("");
      setCameraError(null);
      return;
    }
    if (previewUrl) {
      stopStream();
      return;
    }

    let active = true;
    async function start() {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera is not available in this browser.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing } },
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
      } catch {
        if (active) setCameraError("Allow camera access to take a Quick Capture.");
      }
    }
    start();

    return () => {
      active = false;
      stopStream();
    };
  }, [open, facing, previewUrl]);

  async function takePhoto() {
    if (!videoRef.current) return;
    try {
      const { blob, previewUrl: url } = await compressToUnder300Kb(videoRef.current);
      setCapturedBlob(blob);
      setPreviewUrl(url);
      stopStream();
    } catch {
      toast("Could not capture photo.", "error");
    }
  }

  function retake() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setCapturedBlob(null);
  }

  async function send() {
    if (!capturedBlob || sending) return;
    setSending(true);
    try {
      const fd = new FormData();
      fd.append("file", capturedBlob, "capture.jpg");
      fd.append("caption", caption.trim());
      const res = await fetch(`/api/trips/${tripId}/captures`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to send capture.");
      }
      onSent(json.data);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to send capture.", "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Quick Capture"
      subtitle="Camera-only · disappears after each friend views it (max 24h)."
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-2xl border border-line bg-surface-3/60">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="Quick Capture preview" className="h-80 w-full object-cover" />
          ) : cameraError ? (
            <div className="flex h-72 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-muted">
              <Camera className="h-7 w-7" />
              <p>{cameraError}</p>
            </div>
          ) : (
            <>
              <video ref={videoRef} playsInline muted className="h-80 w-full object-cover" />
              <button
                type="button"
                onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
                aria-label="Switch camera"
                className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-ink/70 text-paper backdrop-blur transition hover:bg-ink"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        {previewUrl ? (
          <>
            <Input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Optional short caption…"
              maxLength={120}
            />
            <div className="flex gap-2">
              <Button type="button" variant="soft" className="flex-1" onClick={retake} disabled={sending}>
                <RotateCcw className="h-4 w-4" /> Retake
              </Button>
              <Button type="button" className="flex-1" onClick={send} loading={sending}>
                <Send className="h-4 w-4" /> Send
              </Button>
            </div>
          </>
        ) : (
          <div className="flex gap-2">
            <Button type="button" variant="ghost" className="flex-1" onClick={onClose}>
              <X className="h-4 w-4" /> Cancel
            </Button>
            <Button type="button" className="flex-1" onClick={takePhoto} disabled={Boolean(cameraError)}>
              <Camera className="h-4 w-4" /> Capture
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
