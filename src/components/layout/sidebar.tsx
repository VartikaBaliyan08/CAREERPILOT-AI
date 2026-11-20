"use client";

// ============================================================================
// CareerPilot AI — Sidebar
// ============================================================================
// Brand block, grouped navigation (from NAV_GROUPS / getNavViews) and the
// guest session footer. Rendered fixed-width on desktop by the app shell and
// reused inside the mobile Sheet drawer.
// ============================================================================

import { APP_NAME, APP_VERSION } from "@/lib/config";
import { CURRENT_PHASE } from "@/lib/modules";
import { NAV_GROUPS, getNavViews } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import { useAuthStore } from "@/stores/auth-store";
import { AppIcon } from "@/components/shared/icon-registry";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { BrainCircuit, LogOut } from "lucide-react";

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface SidebarProps {
  /** Called after navigation — closes the mobile drawer. */
  onNavigate?: () => void;
  /** Overrides the default responsive visibility (used by the mobile drawer). */
  className?: string;
}

export function Sidebar({ onNavigate, className }: SidebarProps) {
  const currentView = useAppStore((s) => s.currentView);
  const setView = useAppStore((s) => s.setView);
  const navViews = getNavViews();

  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

  return (
    <aside
      aria-label="Primary"
      className={cn(
        "hidden w-[264px] shrink-0 flex-col border-r border-white/10 bg-white/[0.03] backdrop-blur-xl lg:sticky lg:top-0 lg:flex lg:h-screen",
        className
      )}
    >
      {/* Brand block */}
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 shadow-lg shadow-violet-500/25">
          <BrainCircuit aria-hidden="true" className="size-5 text-white" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold tracking-tight text-slate-100">
            {APP_NAME}
          </span>
          <span className="block text-[11px] text-slate-500">
            AI Career Coach
          </span>
        </span>
      </div>

      {/* Grouped navigation */}
      <nav
        aria-label="Application views"
        className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-3 py-4"
      >
        <div className="space-y-6">
          {NAV_GROUPS.map((group) => {
            const items = navViews.filter((v) => v.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group}>
                <p className="mb-2 px-2 text-[11px] uppercase tracking-widest text-slate-500">
                  {group}
                </p>
                <ul className="space-y-1">
                  {items.map((item) => {
                    const isActive = item.id === currentView;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setView(item.id);
                            onNavigate?.();
                          }}
                          aria-current={isActive ? "page" : undefined}
                          className={cn(
                            "relative flex min-h-[44px] w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors duration-200 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                            isActive
                              ? "border-violet-400/20 bg-violet-500/10 text-slate-100"
                              : "border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200"
                          )}
                        >
                          {isActive ? (
                            <span
                              aria-hidden="true"
                              className="absolute top-1/2 left-0 h-5 w-0.5 -translate-y-1/2 rounded-full bg-violet-400"
                            />
                          ) : null}
                          <AppIcon
                            name={item.icon}
                            className={cn(
                              "shrink-0",
                              isActive ? "text-violet-300" : "text-slate-500"
                            )}
                            size={17}
                          />
                          <span className="truncate">{item.shortLabel}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </nav>

      {/* Session footer */}
      <div className="border-t border-white/10 p-3">
        {user ? (
          <>
            <div className="glass-card p-3">
              <div className="flex items-center gap-3">
                <Avatar className="size-9 border border-white/10">
                  <AvatarFallback className="bg-violet-500/15 text-xs font-semibold text-violet-200">
                    {initialsFor(user.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-200">{user.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{user.email}</p>
                </div>
              </div>
              {!user.onboardingCompleted ? (
                <button
                  type="button"
                  onClick={() => {
                    setView("onboarding");
                    onNavigate?.();
                  }}
                  className="mt-3 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-400/10 px-2 py-1.5 text-[11px] font-medium text-amber-300 transition-colors hover:bg-amber-400/[0.18] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  Complete profile setup
                </button>
              ) : null}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 min-h-[44px] w-full justify-center text-slate-400 hover:text-slate-200"
              onClick={() => {
                void signOut();
                onNavigate?.();
              }}
            >
              <LogOut aria-hidden="true" className="size-4" />
              Sign out
            </Button>
          </>
        ) : (
          <>
            <div className="glass-card flex items-center gap-3 p-3">
              <Avatar className="size-9 border border-white/10">
                <AvatarFallback className="bg-violet-500/15 text-xs font-semibold text-violet-200">
                  GU
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-200">Guest session</p>
                <p className="text-[11px] text-slate-500">Not signed in</p>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 min-h-[44px] w-full justify-center text-slate-400 hover:text-slate-200"
              onClick={() => {
                setView("login");
                onNavigate?.();
              }}
            >
              Sign in
            </Button>
          </>
        )}
        <div className="mt-1 flex items-center justify-between px-1">
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-500">
            v{APP_VERSION}
          </span>
          <span className="rounded-full border border-violet-400/20 bg-violet-500/10 px-2 py-0.5 text-[10px] text-violet-300">
            {CURRENT_PHASE}
          </span>
        </div>
      </div>
    </aside>
  );
}
