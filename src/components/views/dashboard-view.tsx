"use client";

// ============================================================================
// CareerPilot AI — Dashboard View (Phase 1, ACTIVE)
// ============================================================================
// The only fully live view in the foundation build. Renders REAL system data
// from GET /api/health (polled every 20s) plus the real module registry.
// No fake charts, no invented numbers.
// ============================================================================

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Cpu,
  Database,
  RefreshCw,
  Server,
} from "lucide-react";
import { APP_TAGLINE } from "@/lib/config";
import { CORE_MODULES, type ModuleAccent } from "@/lib/modules";
import type { HealthResponse, ServiceStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import { useAuthStore } from "@/stores/auth-store";
import { AppIcon } from "@/components/shared/icon-registry";
import { GlassCard } from "@/components/shared/glass-card";
import { SectionHeading } from "@/components/shared/section-heading";
import { StatusPill } from "@/components/shared/status-pill";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const ACCENT_TAGLINE: Record<ModuleAccent, string> = {
  violet: "text-violet-300/80",
  blue: "text-blue-300/80",
  cyan: "text-cyan-300/80",
  fuchsia: "text-fuchsia-300/80",
};

const STACK_CHIPS = [
  "TypeScript",
  "Tailwind 4",
  "shadcn/ui",
  "Framer Motion",
  "JWT (jose + bcryptjs)",
  "Zod",
  "Zustand",
  "Axios",
  "pydantic",
] as const;

const SERVICE_ROWS = [
  {
    icon: "LayoutDashboard",
    name: "Web App",
    detail: "Next.js 16 · port 3000 · SPA + REST API",
  },
  {
    icon: "Cpu",
    name: "AI Service",
    detail: "FastAPI · port 8000 · NLP microservice",
  },
  {
    icon: "Database",
    name: "Database",
    detail: "Prisma ORM · 16 tables · SQLite/MySQL-ready",
  },
] as const;

function CommandText({ children }: { children: string }) {
  return (
    <code className="rounded-md bg-violet-500/10 px-1.5 py-0.5 font-mono text-xs text-violet-300">
      {children}
    </code>
  );
}

function ServiceCard({
  icon,
  label,
  subLabel,
  status,
}: {
  icon: string;
  label: string;
  subLabel: string;
  status: ServiceStatus;
}) {
  const isUp = status.status === "up";
  return (
    <GlassCard className="p-6">
      <div className="flex items-start justify-between gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06]">
          <AppIcon name={icon} className="text-slate-300" size={18} />
        </span>
        <StatusPill state={isUp ? "up" : "down"} />
      </div>
      <p className="mt-4 text-sm font-semibold tracking-tight text-slate-100">
        {label}
      </p>
      <p className="text-xs text-slate-500">{subLabel}</p>
      {status.latencyMs !== null ? (
        <p className="mt-2 font-mono text-xs text-slate-500">
          {status.latencyMs} ms
        </p>
      ) : null}
      {status.detail && !isUp ? (
        <p className="mt-2 line-clamp-3 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-2.5 py-1.5 text-[11px] leading-relaxed text-rose-300/90">
          {status.detail}
        </p>
      ) : null}
    </GlassCard>
  );
}

function ServiceCardSkeleton() {
  return (
    <div className="glass-card p-6">
      <div className="flex items-start justify-between">
        <Skeleton className="size-10 rounded-lg" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <Skeleton className="mt-4 h-4 w-28" />
      <Skeleton className="mt-2 h-3 w-36" />
      <Skeleton className="mt-2 h-3 w-16" />
    </div>
  );
}

export function DashboardView() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const user = useAuthStore((s) => s.user);
  const setView = useAppStore((s) => s.setView);
  const firstName = user ? user.name.trim().split(/\s+/)[0] ?? user.name : "";

  const fetchHealth = useCallback(async (mode: "initial" | "refresh") => {
    if (mode === "initial") {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    try {
      const res = await axios.get<HealthResponse>("/api/health");
      setHealth(res.data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The health probe could not be reached."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Initial fetch + 20s polling interval, cleared on unmount.
  useEffect(() => {
    void fetchHealth("initial");
    const id = setInterval(() => void fetchHealth("refresh"), 20000);
    return () => clearInterval(id);
  }, [fetchHealth]);

  return (
    <div className="space-y-10">
      {/* Hero — personalized when signed in */}
      <section>
        <p className="text-[11px] uppercase tracking-widest text-slate-500">
          CareerPilot AI · Foundation
        </p>
        <h1 className="mt-2 max-w-3xl text-2xl font-semibold tracking-tight text-slate-100 md:text-3xl">
          {user ? (
            <>
              Welcome back, <span className="text-gradient-brand">{firstName}</span>
            </>
          ) : (
            <>
              Welcome to your <span className="text-gradient-brand">AI Career Coach</span>
            </>
          )}
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-400">
          {APP_TAGLINE} — all services provisioned; modules land phase by phase.
        </p>
      </section>

      {/* Onboarding nudge — real account state, not an invented banner */}
      {user && !user.onboardingCompleted ? (
        <GlassCard className="border-amber-400/20 p-6 shadow-[0_0_40px_-12px_rgba(251,191,36,0.25)]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-400/10">
                <Compass aria-hidden="true" className="size-5 text-amber-300" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-100">Finish setting up your profile</p>
                <p className="mt-1 max-w-lg text-sm leading-relaxed text-slate-400">
                  Complete onboarding to unlock personalized question generation and a career
                  roadmap tuned to your target role.
                </p>
              </div>
            </div>
            <Button
              className="min-h-[44px] shrink-0 bg-gradient-to-r from-violet-500 to-blue-500 text-white shadow-lg shadow-violet-500/25 hover:from-violet-400 hover:to-blue-400"
              onClick={() => setView("onboarding")}
            >
              Complete onboarding
              <ArrowRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </GlassCard>
      ) : null}

      {/* System status — real /api/health data */}
      <section aria-label="System status">
        <SectionHeading
          eyebrow="Live probe"
          title="System Status"
          description="Polls GET /api/health every 20 seconds."
          action={
            <Button
              variant="outline"
              size="sm"
              className="min-h-[36px] border-white/10 bg-white/[0.04] text-slate-300 hover:text-slate-100"
              onClick={() => void fetchHealth("refresh")}
              disabled={refreshing}
              aria-label="Refresh system status"
            >
              <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
              Refresh
            </Button>
          }
        />

        {health ? (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            {health.status === "ok" ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
                <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
                All systems operational
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-400" />
                Degraded — see details
              </span>
            )}
            <span className="text-[11px] text-slate-500">
              API v{health.version} · last probe{" "}
              {new Date(health.timestamp).toLocaleTimeString()}
            </span>
          </div>
        ) : null}

        {loading && !health ? (
          <div className="grid gap-4 md:grid-cols-3">
            <ServiceCardSkeleton />
            <ServiceCardSkeleton />
            <ServiceCardSkeleton />
          </div>
        ) : null}

        {error ? (
          <Alert variant="destructive" className="border-rose-400/30 bg-rose-500/[0.08]">
            <AlertCircle className="size-4" />
            <AlertTitle>Health check failed</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <p>{error}</p>
              <Button
                variant="outline"
                size="sm"
                className="border-rose-400/30 bg-transparent text-rose-200 hover:bg-rose-500/10 hover:text-rose-100"
                onClick={() => void fetchHealth("refresh")}
              >
                <RefreshCw className="size-4" />
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        {health ? (
          <div className="grid gap-4 md:grid-cols-3">
            <ServiceCard
              icon="Server"
              label="Main API"
              subLabel="Next.js route handlers"
              status={health.services.api}
            />
            <ServiceCard
              icon="Database"
              label="Database"
              subLabel="Prisma + SQLite"
              status={health.services.database}
            />
            <ServiceCard
              icon="Cpu"
              label="AI Service"
              subLabel="FastAPI microservice"
              status={health.services.aiService}
            />
          </div>
        ) : null}
      </section>

      {/* Module roadmap — real CORE_MODULES registry */}
      <section aria-label="Module roadmap">
        <SectionHeading
          eyebrow="Delivery plan"
          title="Module Roadmap"
          description="Six core modules, delivered phase by phase on top of this foundation."
        />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {CORE_MODULES.map((module) => (
            <GlassCard key={module.id} accent={module.accent} hover className="flex flex-col p-6">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                  Module {String(module.index).padStart(2, "0")}
                </span>
                <StatusPill
                  state={
                    module.status === "LIVE"
                      ? "up"
                      : module.status === "PARTIAL"
                        ? "degraded"
                        : "scaffold"
                  }
                  label={
                    module.status === "LIVE"
                      ? "Live"
                      : module.status === "PARTIAL"
                        ? "Partial"
                        : module.status === "SCAFFOLDED"
                          ? "Scaffolded"
                          : "Planned"
                  }
                />
              </div>
              <p className="mt-4 text-sm font-semibold tracking-tight text-slate-100">
                {module.name}
              </p>
              <p className={cn("text-xs", ACCENT_TAGLINE[module.accent])}>
                {module.tagline}
              </p>
              <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-400">
                {module.description}
              </p>
              <ul className="mt-3 space-y-2">
                {module.features.slice(0, 3).map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 size-3.5 shrink-0 text-violet-400"
                    />
                    <span className="text-xs leading-relaxed text-slate-300">
                      {feature}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex items-center justify-between border-t border-white/5 pt-4">
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-400">
                  {module.phase}
                </span>
                {module.status === "LIVE" ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-violet-300 hover:text-violet-200"
                    aria-label={`Open ${module.name}`}
                    onClick={() => setView(module.views[0])}
                  >
                    Open
                    <ArrowRight aria-hidden="true" className="size-3.5" />
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled
                    className="text-slate-500"
                    aria-label={`${module.name} — ships in ${module.phase}`}
                  >
                    View
                    <ArrowRight aria-hidden="true" className="size-3.5" />
                  </Button>
                )}
              </div>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* Architecture */}
      <section aria-label="Architecture">
        <SectionHeading
          eyebrow="Under the hood"
          title="Architecture"
          description="How the foundation is wired before any module lands."
        />
        <GlassCard className="p-6">
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              {SERVICE_ROWS.map((row, index) => (
                <div key={row.name}>
                  <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06]">
                      <AppIcon name={row.icon} className="text-violet-300" size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-200">{row.name}</p>
                      <p className="truncate text-xs text-slate-500">{row.detail}</p>
                    </div>
                  </div>
                  {index < SERVICE_ROWS.length - 1 ? (
                    <ArrowRight
                      aria-hidden="true"
                      className="mx-auto my-1 size-4 rotate-90 text-slate-600"
                    />
                  ) : null}
                </div>
              ))}
            </div>
            <div className="flex flex-col justify-between gap-4">
              <p className="text-sm leading-relaxed text-slate-400">
                A single-route Next.js App Router shell with hash-based view
                switching, backed by typed REST route handlers and a FastAPI
                NLP microservice. Every module plugs into the same health
                probe, response envelope and validation layer you see above.
              </p>
              <div className="flex flex-wrap gap-2">
                {STACK_CHIPS.map((chip) => (
                  <span
                    key={chip}
                    className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-slate-300"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </GlassCard>
      </section>

      {/* Getting started */}
      <section aria-label="Getting started">
        <SectionHeading
          eyebrow="Setup"
          title="Getting Started"
          description="Four commands between this foundation and a running stack."
        />
        <GlassCard className="p-6">
          <ol className="space-y-4">
            <li className="flex items-start gap-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-violet-400/30 bg-violet-500/10 text-xs font-semibold text-violet-200">
                1
              </span>
              <p className="pt-1 text-sm text-slate-400">
                Copy <CommandText>.env.example</CommandText> to{" "}
                <CommandText>.env</CommandText> and set{" "}
                <CommandText>JWT_SECRET</CommandText>
              </p>
            </li>
            <li className="flex items-start gap-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-violet-400/30 bg-violet-500/10 text-xs font-semibold text-violet-200">
                2
              </span>
              <p className="pt-1 text-sm text-slate-400">
                <CommandText>bun run db:push</CommandText> — sync all 16 tables
              </p>
            </li>
            <li className="flex items-start gap-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-violet-400/30 bg-violet-500/10 text-xs font-semibold text-violet-200">
                3
              </span>
              <p className="pt-1 text-sm text-slate-400">
                <CommandText>bun run dev</CommandText> — web app on :3000
              </p>
            </li>
            <li className="flex items-start gap-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-violet-400/30 bg-violet-500/10 text-xs font-semibold text-violet-200">
                4
              </span>
              <p className="pt-1 text-sm text-slate-400">
                <CommandText>cd mini-services/ai-service && bun run dev</CommandText>{" "}
                — AI service on :8000
              </p>
            </li>
          </ol>
        </GlassCard>
      </section>
    </div>
  );
}
