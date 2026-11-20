"use client";

// ============================================================================
// CareerPilot AI — Footer
// ============================================================================
// Sticky-to-bottom footer (mt-auto inside the min-h-screen flex shell).
// Chips are derived from the real registries (modules / views), not invented.
// ============================================================================

import { APP_NAME, APP_VERSION } from "@/lib/config";
import { CORE_MODULES, CURRENT_PHASE_LABEL } from "@/lib/modules";
import { VIEW_META } from "@/lib/navigation";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-white/5 bg-white/[0.02] backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pt-4 md:px-8 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="text-xs text-slate-500">
          {APP_NAME} — Foundation build v{APP_VERSION}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] text-slate-400">
            {CORE_MODULES.length} modules · {Object.keys(VIEW_META).length} views
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-[11px] text-violet-300">
            <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-violet-400" />
            {CURRENT_PHASE_LABEL} · auth live
          </span>
        </div>
      </div>
    </footer>
  );
}
