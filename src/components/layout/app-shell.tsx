"use client";

// ============================================================================
// CareerPilot AI — App Shell
// ============================================================================
// Root client shell: ambient background, hash routing sync, view transitions
// and the two chrome layouts — full app chrome (sidebar + topbar + footer)
// for "app" views and a minimal centered chrome for "auth"/"onboarding" views.
// ============================================================================

import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BrainCircuit, Loader2 } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { VIEW_META } from "@/lib/navigation";
import { useAppStore } from "@/stores/app-store";
import { useAuthStore } from "@/stores/auth-store";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { Footer } from "@/components/layout/footer";
import { VIEW_COMPONENTS } from "@/components/views";

/** Fixed ambient layer: deep navy base + violet/blue radial glows + grid/noise. */
function AmbientBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#060B1A]"
    >
      <div className="absolute -top-48 -left-48 size-[620px] rounded-full bg-violet-500/[0.08] blur-[140px]" />
      <div className="absolute -right-48 -bottom-52 size-[660px] rounded-full bg-blue-500/[0.06] blur-[150px]" />
      <div className="ambient-grid absolute inset-0" />
      <div className="ambient-noise absolute inset-0 opacity-[0.03]" />
    </div>
  );
}

const VIEW_MOTION = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.25, ease: "easeOut" as const },
};

export function AppShell() {
  const currentView = useAppStore((s) => s.currentView);
  const setView = useAppStore((s) => s.setView);
  const syncFromHash = useAppStore((s) => s.syncFromHash);

  const authStatus = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const refreshAuth = useAuthStore((s) => s.refresh);
  const setPendingView = useAuthStore((s) => s.setPendingView);
  const onboardingDismissed = useAuthStore((s) => s.onboardingDismissed);

  // Keep the active view in sync with the URL hash (SSR-safe).
  useEffect(() => {
    syncFromHash();
    const onHashChange = () => syncFromHash();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [syncFromHash]);

  // Resolve the session once on boot (HttpOnly cookie via /api/auth/me).
  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  // Reset scroll when switching views.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [currentView]);

  const meta = VIEW_META[currentView];

  // Authentication + onboarding guards.
  useEffect(() => {
    if (authStatus === "loading") return;

    if (authStatus === "guest") {
      if (meta.chrome !== "auth") {
        // Remember where the guest was heading so login can return there.
        if (meta.chrome === "app") {
          setPendingView(currentView);
        }
        setView("login");
      }
      return;
    }

    // Authenticated: keep users out of auth chrome and route fresh accounts
    // through onboarding (unless dismissed for this session).
    if (meta.chrome === "auth") {
      setView("dashboard");
      return;
    }
    if (
      user &&
      !user.onboardingCompleted &&
      !onboardingDismissed &&
      currentView !== "onboarding"
    ) {
      setView("onboarding");
    }
  }, [authStatus, user, currentView, meta.chrome, onboardingDismissed, setView, setPendingView]);

  const ViewComponent = VIEW_COMPONENTS[currentView];

  if (authStatus === "loading") {
    return (
      <div className="relative min-h-screen">
        <AmbientBackground />
        <div
          role="status"
          aria-live="polite"
          className="flex min-h-screen flex-col items-center justify-center gap-4"
        >
          <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-blue-500 shadow-xl shadow-violet-500/25">
            <BrainCircuit aria-hidden="true" className="size-6 text-white" />
          </span>
          <Loader2 aria-hidden="true" className="size-5 animate-spin text-violet-300" />
          <p className="text-sm text-slate-500">Preparing your cockpit...</p>
        </div>
      </div>
    );
  }

  if (meta.chrome === "app") {
    return (
      <div className="relative min-h-screen">
        <AmbientBackground />
        <div className="flex min-h-screen flex-col">
          <div className="flex flex-1">
            <Sidebar />
            <MobileNav />
            <div className="flex min-w-0 flex-1 flex-col">
              <Topbar />
              <main className="flex-1">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={currentView} {...VIEW_MOTION}>
                    <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8 md:py-10">
                      <ViewComponent />
                    </div>
                  </motion.div>
                </AnimatePresence>
              </main>
              <Footer />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Minimal centered chrome for auth / onboarding views.
  return (
    <div className="relative min-h-screen">
      <AmbientBackground />
      <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
        <button
          type="button"
          onClick={() => setView("dashboard")}
          aria-label="CareerPilot AI — back to dashboard"
          className="mb-8 flex items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-white/5 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 shadow-lg shadow-violet-500/25">
            <BrainCircuit aria-hidden="true" className="size-5 text-white" />
          </span>
          <span className="text-sm font-semibold tracking-tight text-slate-100">
            {APP_NAME}
          </span>
        </button>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={currentView} {...VIEW_MOTION} className="w-full max-w-md">
            <ViewComponent />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
