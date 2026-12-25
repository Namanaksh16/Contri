"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import { apiPost, errorMessage } from "@/lib/client/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiPost<{ sent: boolean }>("/api/auth/forgot-password", { email });
      setMessage(res.message ?? "Check your email for the reset link.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <h1 className="font-display text-3xl font-bold">Forgot password?</h1>
        <p className="mt-1.5 text-sm text-muted">Enter your email and we will help you get back in.</p>
        <form className="mt-6 space-y-4" onSubmit={submit}>
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" />
          </div>
          {message && <p className="rounded-2xl bg-brand-lime/10 px-4 py-3 text-sm text-brand-lime">{message}</p>}
          {error && <p className="rounded-2xl bg-brand-coral/10 px-4 py-3 text-sm text-brand-coral">{error}</p>}
          <Button type="submit" className="w-full" size="lg" loading={loading}>Send reset link</Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted">
          <Link href="/login" className="font-semibold text-brand-lime hover:underline">Back to sign in</Link>
        </p>
      </Card>
    </main>
  );
}
