"use client";

// ============================================================================
// CareerPilot AI — Module Placeholder (scaffold view)
// ============================================================================
// The elegant, explicitly-labeled scaffold rendered by every view whose
// backend module ships in a later phase. Reads the real VIEW_META contract
// for icon, label, description and phase — no fake data anywhere.
// ============================================================================

import { motion } from "framer-motion";
import { CheckCircle2, CircleDashed, Info } from "lucide-react";
import { VIEW_META } from "@/lib/navigation";
import type { ViewId } from "@/lib/types";
import { AppIcon } from "@/components/shared/icon-registry";
import { GlassCard } from "@/components/shared/glass-card";
import { StatusPill } from "@/components/shared/status-pill";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface ModulePlaceholderProps {
  viewId: ViewId;
  features: string[];
}

export function ModulePlaceholder({ viewId, features }: ModulePlaceholderProps) {
  const meta = VIEW_META[viewId];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="mx-auto flex w-full max-w-2xl flex-col items-center text-center"
    >
      {/* Icon medallion */}
      <div className="panel-glow-violet relative flex size-20 items-center justify-center rounded-full border border-violet-400/25 bg-violet-500/10">
        <div
          aria-hidden="true"
          className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/60 to-transparent"
        />
        <AppIcon name={meta.icon} className="text-violet-300" size={34} />
      </div>

      {/* Title + description */}
      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-100 md:text-3xl">
        {meta.label}
      </h1>
      <p className="mt-2 max-w-xl text-sm text-slate-400 md:text-base">
        {meta.description}
      </p>

      {/* Phase chip + status pill */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-400">
          <CircleDashed aria-hidden="true" className="size-3 text-slate-500" />
          Ships in {meta.phase}
        </span>
        <StatusPill state="scaffold" />
      </div>

      {/* Planned feature set — real contract, no mock numbers */}
      <GlassCard className="mt-8 w-full p-6 text-left">
        <p className="mb-3 text-[11px] uppercase tracking-widest text-slate-500">
          Planned feature set
        </p>
        <ul className="custom-scrollbar max-h-96 space-y-3 overflow-y-auto pr-1">
          {features.map((feature) => (
            <li key={feature} className="flex items-start gap-3">
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-violet-400"
              />
              <span className="text-sm leading-relaxed text-slate-300">
                {feature}
              </span>
            </li>
          ))}
        </ul>
      </GlassCard>

      {/* Foundation notice */}
      <Alert className="mt-6 w-full border-blue-400/20 bg-blue-500/[0.06] [&>svg]:text-blue-400">
        <Info className="size-4" />
        <AlertTitle className="text-slate-200">Foundation build</AlertTitle>
        <AlertDescription className="text-slate-400">
          This view&apos;s backend module and data wiring land in {meta.phase}.
          The full contract already exists in the API service registry.
        </AlertDescription>
      </Alert>

      {/* Disabled action — unlocks with the module */}
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="mt-6 inline-block cursor-not-allowed">
            <Button disabled variant="secondary" className="min-h-[44px] px-6">
              Open module
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>Unlocks in {meta.phase}</TooltipContent>
      </Tooltip>
    </motion.div>
  );
}
