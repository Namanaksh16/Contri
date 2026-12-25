"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Sparkles } from "lucide-react";
import { Button, Card, FieldError, Input, Label, Sticker } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiPost, errorMessage, ApiClientError } from "@/lib/client/api";

const loginFormSchema = z.object({
  email: z.string().email("Enter a valid email."),
  password: z.string().min(1, "Enter your password."),
});

const signupFormSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name."),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,20}$/, "3-20 characters: letters, numbers or underscore."),
  email: z.string().email("Enter a valid email."),
  password: z.string().min(8, "Use at least 8 characters."),
});

type LoginValues = z.infer<typeof loginFormSchema>;
type SignupValues = z.infer<typeof signupFormSchema>;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const { toast } = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [demoLoading, setDemoLoading] = useState(false);
  const [oauthNote, setOauthNote] = useState(false);

  const login = useForm<LoginValues>({ resolver: zodResolver(loginFormSchema), defaultValues: { email: "", password: "" } });
  const signup = useForm<SignupValues>({ resolver: zodResolver(signupFormSchema), defaultValues: { fullName: "", username: "", email: "", password: "" } });

  function getNextPath(): string {
    if (typeof window === "undefined") return "/dashboard";
    const next = new URLSearchParams(window.location.search).get("next");
    return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  }

  async function onSubmitLogin(values: LoginValues) {
    setServerError(null);
    setFieldErrors({});
    try {
      await apiPost("/api/auth/login", values);
      toast("Welcome back!");
      router.push(getNextPath());
      router.refresh();
    } catch (err) {
      setServerError(errorMessage(err));
      if (err instanceof ApiClientError && err.fields) setFieldErrors(err.fields);
    }
  }

  async function onSubmitSignup(values: SignupValues) {
    setServerError(null);
    setFieldErrors({});
    try {
      await apiPost("/api/auth/signup", values);
      toast("Account created. Adventure unlocked!");
      router.push(getNextPath());
      router.refresh();
    } catch (err) {
      setServerError(errorMessage(err));
      if (err instanceof ApiClientError && err.fields) setFieldErrors(err.fields);
    }
  }

  async function tryDemo() {
    setDemoLoading(true);
    setServerError(null);
    try {
      await apiPost("/api/auth/demo");
      toast("Demo mode on. Four sample trips are ready.");
      router.push("/dashboard");
    } catch (err) {
      setServerError(errorMessage(err));
      setDemoLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-5 py-12">
      <div aria-hidden className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-brand-purple/25 blur-[120px]" />
      <div className="relative w-full max-w-md">
        <Link href="/" className="mx-auto mb-7 flex w-fit items-center gap-2.5 font-display text-2xl font-bold">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand-lime text-xl text-ink -rotate-6">C</span>
          Contri
        </Link>
        <Card className="p-6 sm:p-8">
          <Sticker className="mb-4" rotate={-3}>{mode === "login" ? "👋 Welcome back" : "🚀 Join the squad"}</Sticker>
          <h1 className="font-display text-3xl font-bold">{mode === "login" ? "Sign in to Contri" : "Create your account"}</h1>
          <p className="mt-1.5 text-sm text-muted">
            {mode === "login" ? "Your trips, balances and achievements are waiting." : "Good trips. Bad decisions. Clear accounts."}
          </p>

          {serverError && (
            <p className="mt-4 rounded-2xl border border-brand-coral/40 bg-brand-coral/10 px-4 py-3 text-sm text-brand-coral" role="alert">
              {serverError}
            </p>
          )}

          {mode === "login" ? (
            <form className="mt-6 space-y-4" onSubmit={login.handleSubmit(onSubmitLogin)} noValidate>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" {...login.register("email")} />
                <FieldError>{login.formState.errors.email?.message ?? fieldErrors.email}</FieldError>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link href="/forgot-password" className="mb-1.5 text-xs font-semibold text-brand-lime hover:underline">Forgot password?</Link>
                </div>
                <Input id="password" type="password" autoComplete="current-password" placeholder="••••••••" {...login.register("password")} />
                <FieldError>{login.formState.errors.password?.message ?? fieldErrors.password}</FieldError>
              </div>
              <Button type="submit" className="w-full" size="lg" loading={login.formState.isSubmitting}>
                Sign In <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={signup.handleSubmit(onSubmitSignup)} noValidate>
              <div>
                <Label htmlFor="fullName">Full name</Label>
                <Input id="fullName" autoComplete="name" placeholder="Aryan Sharma" {...signup.register("fullName")} />
                <FieldError>{signup.formState.errors.fullName?.message ?? fieldErrors.fullName}</FieldError>
              </div>
              <div>
                <Label htmlFor="username">Username</Label>
                <Input id="username" autoComplete="username" placeholder="aryan_125" {...signup.register("username")} />
                <FieldError>{signup.formState.errors.username?.message ?? fieldErrors.username}</FieldError>
              </div>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" {...signup.register("email")} />
                <FieldError>{signup.formState.errors.email?.message ?? fieldErrors.email}</FieldError>
              </div>
              <div>
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" autoComplete="new-password" placeholder="At least 8 characters" {...signup.register("password")} />
                <FieldError>{signup.formState.errors.password?.message ?? fieldErrors.password}</FieldError>
              </div>
              <Button type="submit" className="w-full" size="lg" loading={signup.formState.isSubmitting}>
                Create Account <Sparkles className="h-4 w-4" />
              </Button>
            </form>
          )}

          <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-muted">
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>

          <div className="space-y-2.5">
            <Button variant="outline" className="w-full" onClick={tryDemo} loading={demoLoading} type="button">
              🎮 Explore the demo (no account)
            </Button>
            <Button
              variant="soft"
              className="w-full"
              type="button"
              onClick={async () => {
                if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
                  setOauthNote(true);
                  return;
                }
                const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
                const supabase = createSupabaseBrowserClient();
                const nextPath = getNextPath();
                const callbackUrl = nextPath !== "/dashboard"
                  ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`
                  : `${window.location.origin}/auth/callback`;
                const { error } = await supabase.auth.signInWithOAuth({
                  provider: "google",
                  options: { redirectTo: callbackUrl },
                });
                if (error) {
                  setServerError(error.message);
                }
              }}
            >
              Continue with Google
            </Button>
            {oauthNote && (
              <p className="text-xs text-muted">
                Google sign-in is available when Supabase Auth is connected. Set the Supabase keys from README to enable it. Use email or demo mode for now.
              </p>
            )}
          </div>

          <p className="mt-6 text-center text-sm text-muted">
            {mode === "login" ? (
              <>New to Contri? <Link href="/signup" className="font-semibold text-brand-lime hover:underline">Create an account</Link></>
            ) : (
              <>Already have an account? <Link href="/login" className="font-semibold text-brand-lime hover:underline">Sign in</Link></>
            )}
          </p>
        </Card>
      </div>
    </main>
  );
}
