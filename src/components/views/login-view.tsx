"use client";

// ============================================================================
// CareerPilot AI — Login View (Phase 2, ACTIVE)
// ============================================================================
// Real sign-in flow: react-hook-form + zod validation against the shared
// LoginSchema, submission through the auth store (POST /api/auth/login) and
// redirect to onboarding or to the view the guest was originally heading for.
// ============================================================================

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { VIEW_META } from "@/lib/navigation";
import { ApiClientError } from "@/lib/http";
import { LoginSchema, type LoginInput } from "@/lib/services/auth";
import { useAppStore } from "@/stores/app-store";
import { useAuthStore } from "@/stores/auth-store";
import { AppIcon } from "@/components/shared/icon-registry";
import { GlassCard } from "@/components/shared/glass-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const SUBMIT_BUTTON_CLASS =
  "min-h-[44px] w-full bg-gradient-to-r from-violet-500 to-blue-500 text-white shadow-lg shadow-violet-500/25 hover:from-violet-400 hover:to-blue-400";

export function LoginView() {
  const setView = useAppStore((s) => s.setView);
  const signIn = useAuthStore((s) => s.signIn);
  const meta = VIEW_META.login;

  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(LoginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const user = await signIn(values.email, values.password);
      toast({ title: "Welcome back", description: `Signed in as ${user.name}.` });
      if (!user.onboardingCompleted) {
        setView("onboarding");
      } else {
        setView(useAuthStore.getState().pendingView ?? "dashboard");
      }
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : "Something went wrong. Please try again.";
      setServerError(message);
      toast({ title: "Sign in failed", description: message, variant: "destructive" });
    }
  };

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

      {serverError ? (
        <Alert variant="destructive" className="mt-6 border-rose-400/30 bg-rose-500/[0.08]">
          <AlertCircle className="size-4" />
          <AlertTitle>Sign in failed</AlertTitle>
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      <form
        className={cn("space-y-4", serverError ? "mt-4" : "mt-6")}
        noValidate
        onSubmit={handleSubmit(onSubmit)}
      >
        <div className="space-y-2">
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? "login-email-error" : undefined}
            {...register("email")}
          />
          {errors.email ? (
            <p id="login-email-error" className="text-xs text-rose-400">
              {errors.email.message}
            </p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="login-password">Password</Label>
          <div className="relative">
            <Input
              id="login-password"
              type={showPassword ? "text" : "password"}
              placeholder="Your password"
              autoComplete="current-password"
              className="pr-11"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? "login-password-error" : undefined}
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors hover:text-slate-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {showPassword ? (
                <EyeOff aria-hidden="true" className="size-4" />
              ) : (
                <Eye aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>
          {errors.password ? (
            <p id="login-password-error" className="text-xs text-rose-400">
              {errors.password.message}
            </p>
          ) : null}
        </div>
        <Button type="submit" className={SUBMIT_BUTTON_CLASS} disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              Signing in...
            </>
          ) : (
            "Sign in"
          )}
        </Button>
      </form>

      <div className="mt-4 flex items-center justify-center gap-2">
        <span className="text-sm text-slate-500">New here?</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-slate-400 hover:text-slate-200"
          onClick={() => setView("register")}
        >
          Create an account
        </Button>
      </div>
    </GlassCard>
  );
}
