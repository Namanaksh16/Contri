"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button, FieldError, Input, Label } from "@/components/ui/primitives";
import { BrandMark } from "@/components/ui/BrandMark";
import { apiPost, errorMessage } from "@/lib/client/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) {
      setError("Enter your email address.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiPost<{ sent: boolean }>("/api/auth/forgot-password", { email });
      setMessage(res.message ?? "If an account exists for that email, you will get a password reset link.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col bg-surface">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8 sm:py-12">
        <Link href="/" className="flex w-fit items-center gap-2.5" aria-label="Contri home">
          <BrandMark size="md" />
          <span className="font-display text-xl font-semibold">Contri</span>
        </Link>

        <div className="flex flex-1 flex-col justify-center py-10">
          <p className="eyebrow">Account help</p>
          <h1 className="mt-2 font-display text-[2rem] font-semibold leading-tight tracking-tight">Forgot password?</h1>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
            Enter your email. If an account exists for it, we&apos;ll send a reset link when email delivery is connected.
          </p>

          <form className="mt-7 space-y-4" onSubmit={submit} noValidate>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                aria-invalid={Boolean(error) || undefined}
              />
              <FieldError>{error}</FieldError>
            </div>
            {message && (
              <p className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm leading-relaxed" role="status">
                {message}
              </p>
            )}
            <Button type="submit" className="w-full" size="lg" loading={loading}>
              Send reset link
            </Button>
          </form>

          <div className="mt-7 space-y-2 border-t border-line pt-5 text-sm">
            <p className="text-[13px] leading-relaxed text-muted">
              This build does not send email on its own. Email reset works when Supabase Auth is connected.
            </p>
            <Link href="/login" className="inline-flex items-center gap-1.5 font-medium text-brand-forest hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to sign in
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
