"use client";

// ============================================================================
// CareerPilot AI — GlassCard
// ============================================================================
// The core surface primitive: glassmorphism panel with an optional accent
// glow (faint top-edge gradient line + colored halo) and optional hover
// lift driven by Framer Motion.
// ============================================================================

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export type GlassAccent = "violet" | "blue" | "cyan" | "fuchsia";

const ACCENT_LINE: Record<GlassAccent, string> = {
  violet: "via-violet-400/60",
  blue: "via-blue-400/60",
  cyan: "via-cyan-400/60",
  fuchsia: "via-fuchsia-400/60",
};

const ACCENT_GLOW: Record<GlassAccent, string> = {
  violet: "panel-glow-violet",
  blue: "panel-glow-blue",
  cyan: "panel-glow-cyan",
  fuchsia: "panel-glow-fuchsia",
};

interface GlassCardProps {
  accent?: GlassAccent;
  hover?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function GlassCard({
  accent,
  hover = false,
  className,
  children,
}: GlassCardProps) {
  return (
    <motion.div
      whileHover={hover ? { y: -2 } : undefined}
      transition={{ type: "spring", stiffness: 320, damping: 26 }}
      className={cn(
        "glass-card",
        hover && "glass-card-hover",
        accent && ACCENT_GLOW[accent],
        className
      )}
    >
      {accent ? (
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent",
            ACCENT_LINE[accent]
          )}
        />
      ) : null}
      {children}
    </motion.div>
  );
}
