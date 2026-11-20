"use client";

// ============================================================================
// CareerPilot AI — Register View (Phase 2 scaffold, dedicated auth chrome)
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

export function RegisterView() {
  const setView = useAppStore((s) => s.setView);
  const meta = VIEW_META.register;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const emailInvalid = email.length > 0 && !EMAIL_PATTERN.test(email);
  const passwordTooShort = password.length > 0 && password.length < 8;
  const confirmMismatch =
    confirm.length > 0 && confirm !== password;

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
          <Label htmlFor="register-name">Full name</Label>
          <Input
            id="register-name"
            type="text"
            placeholder="Ada Lovelace"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-email">Email</Label>
          <Input
            id="register-email"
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
          <Label htmlFor="register-password">Password</Label>
          <Input
            id="register-password"
            type="password"
            placeholder="At least 8 characters"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={passwordTooShort}
          />
          {passwordTooShort ? (
            <p className="text-xs text-amber-300">
              Use at least 8 characters.
            </p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-confirm">Confirm password</Label>
          <Input
            id="register-confirm"
            type="password"
            placeholder="Repeat your password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            aria-invalid={confirmMismatch}
          />
          {confirmMismatch ? (
            <p className="text-xs text-rose-300">Passwords do not match.</p>
          ) : null}
        </div>
        <Button type="submit" disabled className="min-h-[44px] w-full">
          Create account
        </Button>
        <p className="text-center text-xs text-slate-500">
          Account creation unlocks with the Authentication module.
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

      <div className="mt-4 flex items-center justify-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="text-slate-400 hover:text-slate-200"
          onClick={() => setView("login")}
        >
          Already have an account? Sign in
        </Button>
        <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-500">
          Next: Onboarding
        </span>
      </div>
    </GlassCard>
  );
}
