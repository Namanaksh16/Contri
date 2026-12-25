"use client";

import { useEffect, useRef, useState } from "react";
import { QrCode, Upload } from "lucide-react";
import { Button, FieldError, Input, Label, Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiPatch, errorMessage } from "@/lib/client/api";

const UPI_REGEX = /^[\w.\-]{2,}@[a-zA-Z]{2,}$/;

interface BarcodeDetectorImageLike {
  detect(source: ImageBitmap): Promise<Array<{ rawValue?: string }>>;
}

export function extractUpiIdFromText(raw: string): string | null {
  const trimmed = raw.trim();
  if (UPI_REGEX.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const pa = url.searchParams.get("pa")?.trim();
    if (pa && UPI_REGEX.test(pa)) return pa;
  } catch {
    /* not a URL */
  }
  return null;
}

export function UpiSetupModal({
  open,
  onClose,
  displayName,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  displayName: string;
  onSaved?: () => void;
}) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [upiId, setUpiId] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const id = upiId.trim();
    if (!open || !UPI_REGEX.test(id)) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    const upiUrl = `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(displayName || "Contri User")}&cu=INR`;
    import("qrcode")
      .then((mod) => mod.toDataURL(upiUrl, { width: 300, margin: 1, color: { dark: "#101014", light: "#FFFFFF" } }))
      .then((url) => { if (active) setQrDataUrl(url); })
      .catch(() => { if (active) setQrDataUrl(null); });
    return () => { active = false; };
  }, [open, upiId, displayName]);

  async function handleQrUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    const Detector = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorImageLike }).BarcodeDetector;
    if (!Detector) {
      setError("QR image reading isn't supported in this browser. Type your UPI ID above.");
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new Detector({ formats: ["qr_code"] });
      const codes = await detector.detect(bitmap);
      bitmap.close?.();
      const raw = codes.find((c) => c.rawValue)?.rawValue ?? "";
      const extracted = extractUpiIdFromText(raw);
      if (!extracted) {
        setError("Could not find a valid UPI ID in that QR image.");
        return;
      }
      setUpiId(extracted);
      toast("UPI ID extracted from QR code!");
    } catch {
      setError("Could not read that QR image. Type your UPI ID manually.");
    }
  }

  async function save() {
    setError(null);
    const trimmed = upiId.trim();
    if (!UPI_REGEX.test(trimmed)) {
      setError("Enter a valid UPI ID like name@bank.");
      return;
    }
    setSaving(true);
    try {
      await apiPatch("/api/users/me", { upiId: trimmed });
      toast("UPI ID saved to your profile!");
      onSaved?.();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add your UPI ID (Optional)"
      subtitle="Make it easy for friends to pay you back. You can skip this and add or update it anytime in Profile."
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div>
          <Label htmlFor="welcome-upi-id">Your UPI ID</Label>
          <div className="flex gap-2">
            <Input
              id="welcome-upi-id"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="name@okicici"
              autoComplete="off"
            />
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleQrUpload(e.target.files?.[0])}
            />
            <Button type="button" variant="soft" onClick={() => fileRef.current?.click()} title="Extract UPI ID from QR screenshot">
              <Upload className="h-4 w-4" /> QR
            </Button>
          </div>
          <FieldError>{error}</FieldError>
        </div>

        {qrDataUrl && (
          <div className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface-3/60 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrDataUrl} alt="Your UPI QR code preview" className="h-36 w-36 rounded-xl bg-white p-1.5" />
            <p className="flex items-center gap-1 text-[11px] text-muted">
              <QrCode className="h-3.5 w-3.5" /> Live UPI QR generated from {upiId.trim()}
            </p>
          </div>
        )}

        <div className="flex gap-3">
          <Button type="button" variant="ghost" className="flex-1" onClick={onClose}>
            Skip for now
          </Button>
          <Button type="button" className="flex-1" onClick={save} loading={saving}>
            Save UPI
          </Button>
        </div>
        <p className="text-[11px] text-muted">
          Your UPI ID only lets others send money to you — it cannot be used to withdraw money, and Contri never asks for UPI PINs or OTPs.
        </p>
      </div>
    </Modal>
  );
}
