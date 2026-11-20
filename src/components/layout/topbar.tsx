"use client";

// ============================================================================
// CareerPilot AI — Topbar
// ============================================================================
// Sticky glass header for the app chrome: mobile menu trigger, current view
// label, and a compact live systems chip that polls /api/health.
// ============================================================================

import { useEffect, useState } from "react";
import axios from "axios";
import { LogOut, Menu } from "lucide-react";
import { VIEW_META } from "@/lib/navigation";
import type { HealthResponse } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import { useAuthStore } from "@/stores/auth-store";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type SystemTone = "ok" | "degraded" | "error" | "unknown";

const TONE_DOT: Record<SystemTone, string> = {
  ok: "bg-emerald-400 animate-pulse",
  degraded: "bg-amber-400 animate-pulse",
  error: "bg-rose-400 animate-pulse",
  unknown: "bg-slate-500",
};

export function Topbar() {
  const currentView = useAppStore((s) => s.currentView);
  const setView = useAppStore((s) => s.setView);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);
  const meta = VIEW_META[currentView];
  const [tone, setTone] = useState<SystemTone>("unknown");

  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

  const nameInitial = user ? user.name.trim().charAt(0).toUpperCase() || "U" : "U";

  // Lightweight live probe for the systems chip. Renders exactly what the
  // health endpoint returns — never invents a state.
  useEffect(() => {
    let cancelled = false;
    const probe = async () => {
      try {
        const res = await axios.get<HealthResponse>("/api/health");
        if (!cancelled) setTone(res.data.status);
      } catch {
        if (!cancelled) setTone("error");
      }
    };
    void probe();
    const id = setInterval(probe, 30000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-[#060B1A]/70 px-4 backdrop-blur-xl md:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-slate-300 lg:hidden"
          aria-label="Open navigation menu"
          onClick={() => setSidebarOpen(true)}
        >
          <Menu className="size-5" />
        </Button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-slate-100 md:text-base">
            {meta.label}
          </p>
          <p className="hidden truncate text-xs text-slate-500 sm:block">
            {meta.description}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setView("dashboard")}
          aria-label="View system status"
          className="inline-flex min-h-[36px] items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-violet-400/30 hover:text-slate-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <span aria-hidden="true" className={cn("size-2 rounded-full", TONE_DOT[tone])} />
          Systems
        </button>
        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Account menu"
                className="inline-flex min-h-[36px] items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pl-1 pr-3 transition-colors hover:border-violet-400/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Avatar className="size-7 border border-white/10">
                  <AvatarFallback className="bg-violet-500/15 text-[10px] font-semibold text-violet-200">
                    {nameInitial}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden max-w-[120px] truncate text-xs text-slate-300 sm:block">
                  {user.name}
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="border-white/10 bg-[#0A1226]/95 text-slate-200 backdrop-blur-xl"
            >
              <DropdownMenuLabel className="max-w-[220px]">
                <p className="truncate text-sm font-medium text-slate-100">{user.name}</p>
                <p className="truncate text-xs font-normal text-slate-500">{user.email}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="bg-white/10" />
              <DropdownMenuItem
                className="gap-2 text-slate-300 focus:bg-white/5 focus:text-slate-100"
                onSelect={() => void signOut()}
              >
                <LogOut aria-hidden="true" className="size-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="min-h-[36px] text-slate-400 hover:text-slate-200 sm:inline-flex lg:hidden"
            onClick={() => setView("login")}
          >
            Sign in
          </Button>
        )}
      </div>
    </header>
  );
}
