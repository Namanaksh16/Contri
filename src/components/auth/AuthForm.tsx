"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Eye, EyeOff, MapPin, Ticket } from "lucide-react";
import { Button, FieldError, Input, Label } from "@/components/ui/primitives";
import { BrandMark } from "@/components/ui/BrandMark";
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
  const [showPassword, setShowPassword] = useState(false);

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
      toast("Welcome back.");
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
      toast("Account created. Start your first trip.");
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

  async function google() {
    setServerError(null);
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
    if (error) setServerError(error.message);
  }

  const isLogin = mode === "login";

  return (
    <main className="grid min-h-dvh bg-surface lg:grid-cols-[0.92fr_1.08fr]">
      {/* Editorial side panel (desktop) */}
      <aside className="relative hidden overflow-hidden bg-brand-forest p-10 text-paper lg:flex lg:flex-col lg:justify-between xl:p-14">
        <Link href="/" className="relative z-10 flex w-fit items-center gap-2.5">
          <BrandMark size="lg" className="ring-1 ring-brand-lime/35" />
          <span className="font-display text-2xl font-semibold">Contri</span>
        </Link>

        <div className="relative z-10 max-w-md">
          <p className="mono text-[11px] font-semibold uppercase tracking-[0.14em] text-paper/65">Travel journal · Shared ledger</p>
          <p className="mt-5 font-display text-[2.9rem] font-semibold leading-[1.02] tracking-[-0.03em] xl:text-[3.4rem]">
            Trips end.
            <br />
            Friendships shouldn&apos;t.
          </p>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-paper/75">
            Enjoy the trip. We&apos;ll handle the awkward money part.
          </p>

          {/* Boarding-pass style detail */}
          <div className="mt-10 max-w-sm rounded-xl border border-paper/20 bg-paper/[0.06]">
            <div className="flex items-center justify-between border-b border-dashed border-paper/25 px-4 py-3">
              <span className="flex items-center gap-2 mono text-[11px] uppercase tracking-[0.1em] text-paper/70">
                <Ticket className="h-3.5 w-3.5" /> Trip pass
              </span>
              <span className="mono text-[11px] text-paper/55">01 · Goa</span>
            </div>
            <div className="px-4 py-4">
              <p className="flex items-center gap-1.5 font-display text-2xl font-semibold">
                <MapPin className="h-4 w-4 text-brand-lime" /> Goa Gone Wild
              </p>
              <div className="mt-5 grid grid-cols-3 gap-3 border-t border-paper/15 pt-4 text-[12px]">
                <div>
                  <p className="text-paper/55">Crew</p>
                  <p className="mt-0.5 font-medium">5 friends</p>
                </div>
                <div>
                  <p className="text-paper/55">Budget used</p>
                  <p className="mt-0.5 font-medium">70%</p>
                </div>
                <div>
                  <p className="text-paper/55">Settles in</p>
                  <p className="mt-0.5 font-medium">4 payments</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="relative z-10 max-w-xs text-[13px] leading-relaxed text-paper/60">
          Contri tracks who owes whom. It never holds or moves your money.
        </p>
      </aside>

      {/* Form column */}
      <section className="flex flex-col px-5 py-8 sm:px-10 sm:py-12">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 lg:invisible" aria-label="Contri home">
            <BrandMark size="sm" />
            <span className="font-display text-lg font-semibold">Contri</span>
          </Link>
          <Link href="/" className="text-[13px] font-medium text-muted hover:text-fg">
            Back to home
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <p className="eyebrow">{isLogin ? "Welcome back" : "New account"}</p>
          <h1 className="mt-2 font-display text-[2rem] font-semibold leading-tight tracking-tight">
            {isLogin ? "Sign in to Contri" : "Make your account"}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            {isLogin ? "Your trips, balances and achievements are waiting." : "Good trips. Bad decisions. Clear accounts."}
          </p>

          {serverError && (
            <p className="mt-5 rounded-xl border border-brand-coral/40 bg-[var(--negative-soft)] px-4 py-3 text-sm text-brand-coral" role="alert">
              {serverError}
            </p>
          )}

          {isLogin ? (
            <form className="mt-6 space-y-4" onSubmit={login.handleSubmit(onSubmitLogin)} noValidate>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  aria-invalid={Boolean(login.formState.errors.email || fieldErrors.email) || undefined}
                  {...login.register("email")}
                />
                <FieldError>{login.formState.errors.email?.message ?? fieldErrors.email}</FieldError>
              </div>
              <div>
                <div className="flex items-baseline justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link href="/forgot-password" className="mb-1.5 text-[13px] font-medium text-brand-forest hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Your password"
                    className="pr-12"
                    aria-invalid={Boolean(login.formState.errors.password || fieldErrors.password) || undefined}
                    {...login.register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <FieldError>{login.formState.errors.password?.message ?? fieldErrors.password}</FieldError>
              </div>
              <Button type="submit" className="mt-2 w-full" size="lg" loading={login.formState.isSubmitting}>
                Sign in {!login.formState.isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden />}
              </Button>
            </form>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={signup.handleSubmit(onSubmitSignup)} noValidate>
              <div>
                <Label htmlFor="fullName">Full name</Label>
                <Input
                  id="fullName"
                  autoComplete="name"
                  placeholder="Aryan Sharma"
                  aria-invalid={Boolean(signup.formState.errors.fullName || fieldErrors.fullName) || undefined}
                  {...signup.register("fullName")}
                />
                <FieldError>{signup.formState.errors.fullName?.message ?? fieldErrors.fullName}</FieldError>
              </div>
              <div>
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  placeholder="aryan_125"
                  aria-invalid={Boolean(signup.formState.errors.username || fieldErrors.username) || undefined}
                  {...signup.register("username")}
                />
                <FieldError>{signup.formState.errors.username?.message ?? fieldErrors.username}</FieldError>
              </div>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  aria-invalid={Boolean(signup.formState.errors.email || fieldErrors.email) || undefined}
                  {...signup.register("email")}
                />
                <FieldError>{signup.formState.errors.email?.message ?? fieldErrors.email}</FieldError>
              </div>
              <div>
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    className="pr-12"
                    aria-invalid={Boolean(signup.formState.errors.password || fieldErrors.password) || undefined}
                    {...signup.register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <FieldError>{signup.formState.errors.password?.message ?? fieldErrors.password}</FieldError>
              </div>
              <Button type="submit" className="mt-2 w-full" size="lg" loading={signup.formState.isSubmitting}>
                Create account {!signup.formState.isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden />}
              </Button>
            </form>
          )}

          <div className="my-6 flex items-center gap-3 text-[12px] font-medium text-muted">
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>

          <div className="space-y-2.5">
            <Button variant="outline" className="w-full" onClick={tryDemo} loading={demoLoading} type="button">
              Open the demo (no account)
            </Button>
            <Button variant="ghost" className="w-full border border-line" type="button" onClick={google}>
              Continue with Google
            </Button>
            {oauthNote && (
              <p className="rounded-xl bg-surface-3 px-3.5 py-2.5 text-[13px] leading-relaxed text-muted">
                Google sign-in turns on when Supabase Auth is connected. Use email or the demo for now.
              </p>
            )}
          </div>

          <p className="mt-7 text-sm text-muted">
            {isLogin ? (
              <>New here? <Link href="/signup" className="font-medium text-brand-forest hover:underline">Make an account</Link></>
            ) : (
              <>Already have an account? <Link href="/login" className="font-medium text-brand-forest hover:underline">Sign in</Link></>
            )}
          </p>
        </div>
      </section>
    </main>
  );
}
