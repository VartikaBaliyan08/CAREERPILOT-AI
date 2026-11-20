"use client";

// ============================================================================
// CareerPilot AI — Login View (Phase 2 scaffold, dedicated auth chrome)
// ============================================================================
// Real input controls with local state and lightweight visual validation.
// Submission is intentionally disabled until the Authentication module lands.
// ============================================================================

import { useState } from "react";
import { Info } from "lucide-react";
import { VIEW_META } from "@/lib/navigation";
import { useAppStore } from "@/stores/app-store";
import { AppIcon } from "@/components/shared/icon-registry";
import { GlassCard } from "@/components/shared/glass-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginView() {
  const setView = useAppStore((s) => s.setView);
  const meta = VIEW_META.login;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const emailInvalid = email.length > 0 && !EMAIL_PATTERN.test(email);

  return (
    <GlassCard className="w-full p-8">
      <div className="flex flex-col items-center text-center">
        <span className="flex size-12 items-center justify-center rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/15 to-blue-500/15">
          <AppIcon name={meta.icon} className="text-violet-300" size={22} />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight text-slate-100">
          {meta.label}
        </h1>
        <p className="mt-1 text-sm text-slate-400">{meta.description}</p>
      </div>

      <form className="mt-6 space-y-4" onSubmit={(e) => e.preventDefault()} noValidate>
        <div className="space-y-2">
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={emailInvalid}
          />
          {emailInvalid ? (
            <p className="text-xs text-rose-300">Enter a valid email address.</p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="login-password">Password</Label>
          <Input
            id="login-password"
            type="password"
            placeholder="Your password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" disabled className="min-h-[44px] w-full">
          Sign in
        </Button>
        <p className="text-center text-xs text-slate-500">
          Sign-in wiring lands with the Authentication module.
        </p>
      </form>

      <Alert className="mt-6 border-blue-400/20 bg-blue-500/[0.06] [&>svg]:text-blue-400">
        <Info className="size-4" />
        <AlertTitle className="text-slate-200">
          Authentication &amp; onboarding ship in Phase 2
        </AlertTitle>
        <AlertDescription className="text-slate-400">
          The foundation already includes the JWT libraries (jose + bcryptjs),
          schema contracts and validation schemas; wiring lands with the
          Authentication module.
        </AlertDescription>
      </Alert>

      <div className="mt-4 text-center">
        <Button
          variant="ghost"
          size="sm"
          className="text-slate-400 hover:text-slate-200"
          onClick={() => setView("register")}
        >
          New here? Create an account
        </Button>
      </div>
    </GlassCard>
  );
}
