"use client";

// ============================================================================
// CareerPilot AI — Icon Registry
// ============================================================================
// Central client-side mapping from the string icon keys used in VIEW_META
// (and across views) to lucide-react components. Adding an icon anywhere in
// the app means registering it here once.
// ============================================================================

import {
  Activity,
  ArrowRight,
  AudioLines,
  BarChart3,
  Bot,
  BrainCircuit,
  CheckCircle2,
  CircleDashed,
  Clock,
  Compass,
  Cpu,
  Database,
  FileSearch,
  FileText,
  GraduationCap,
  History,
  Info,
  LayoutDashboard,
  ListChecks,
  LogIn,
  Menu,
  MessagesSquare,
  RefreshCw,
  Route,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingUp,
  UserPlus,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP = {
  LogIn,
  UserPlus,
  Compass,
  LayoutDashboard,
  History,
  FileSearch,
  Target,
  ListChecks,
  SlidersHorizontal,
  MessagesSquare,
  BarChart3,
  AudioLines,
  Route,
  Sparkles,
  Bot,
  FileText,
  BrainCircuit,
  ShieldCheck,
  Cpu,
  Database,
  Server,
  Activity,
  Zap,
  GraduationCap,
  TrendingUp,
  Clock,
  CheckCircle2,
  CircleDashed,
  ArrowRight,
  RefreshCw,
  Menu,
  X,
  Info,
} satisfies Record<string, LucideIcon>;

export type IconKey = keyof typeof ICON_MAP;

interface AppIconProps {
  name: string;
  className?: string;
  size?: number;
  strokeWidth?: number;
}

/**
 * Renders a registered lucide icon by string key. Falls back to `Sparkles`
 * when the key is unknown. Icons are decorative by default (aria-hidden).
 */
export function AppIcon({
  name,
  className,
  size = 16,
  strokeWidth = 2,
}: AppIconProps) {
  const Icon = ICON_MAP[name as IconKey] ?? Sparkles;
  return (
    <Icon
      aria-hidden="true"
      className={className}
      size={size}
      strokeWidth={strokeWidth}
    />
  );
}
