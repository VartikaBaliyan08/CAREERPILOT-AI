"use client";

// ============================================================================
// CareerPilot AI — Footer
// ============================================================================
// Sticky-to-bottom footer (mt-auto inside the min-h-screen flex shell).
// Chips are derived from the real registries (modules / views), not invented.
// ============================================================================

import { APP_NAME, APP_VERSION } from "@/lib/config";
import { VIEW_META } from "@/lib/navigation";
import { CORE_MODULES } from "@/lib/modules";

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
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-[11px] text-emerald-300">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400" />
            Phase 1 complete
          </span>
        </div>
      </div>
    </footer>
  );
}
