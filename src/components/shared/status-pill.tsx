// ============================================================================
// CareerPilot AI — Status Pill
// ============================================================================
// Pure presentational status indicator used across the system status panel,
// module cards and scaffold views. Colored dot + label, no logic.
// ============================================================================

import { cn } from "@/lib/utils";

export type PillState =
  | "up"
  | "down"
  | "ok"
  | "degraded"
  | "active"
  | "scaffold";

const PILL_CONFIG: Record<
  PillState,
  { label: string; dot: string; text: string; border: string; bg: string }
> = {
  up: {
    label: "Up",
    dot: "bg-emerald-400 animate-pulse",
    text: "text-emerald-300",
    border: "border-emerald-400/25",
    bg: "bg-emerald-400/10",
  },
  down: {
    label: "Down",
    dot: "bg-rose-400",
    text: "text-rose-300",
    border: "border-rose-400/25",
    bg: "bg-rose-400/10",
  },
  ok: {
    label: "Operational",
    dot: "bg-emerald-400 animate-pulse",
    text: "text-emerald-300",
    border: "border-emerald-400/25",
    bg: "bg-emerald-400/10",
  },
  degraded: {
    label: "Degraded",
    dot: "bg-amber-400",
    text: "text-amber-300",
    border: "border-amber-400/25",
    bg: "bg-amber-400/10",
  },
  active: {
    label: "Active",
    dot: "bg-emerald-400 animate-pulse",
    text: "text-emerald-300",
    border: "border-emerald-400/25",
    bg: "bg-emerald-400/10",
  },
  scaffold: {
    label: "Scaffolded",
    dot: "bg-slate-500",
    text: "text-slate-400",
    border: "border-white/10",
    bg: "bg-white/[0.04]",
  },
};

interface StatusPillProps {
  state: PillState;
  /** Optional label override; defaults to the state's canonical label. */
  label?: string;
  className?: string;
}

export function StatusPill({ state, label, className }: StatusPillProps) {
  const config = PILL_CONFIG[state];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        config.border,
        config.bg,
        config.text,
        className
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", config.dot)} />
      {label ?? config.label}
    </span>
  );
}
