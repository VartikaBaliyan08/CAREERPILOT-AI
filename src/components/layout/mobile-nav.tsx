"use client";

// ============================================================================
// CareerPilot AI — Mobile Navigation Drawer
// ============================================================================
// Sheet-driven drawer that reuses the full Sidebar content. Visibility is
// controlled by sidebarOpen in the global store.
// ============================================================================

import { useAppStore } from "@/stores/app-store";
import { Sidebar } from "@/components/layout/sidebar";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export function MobileNav() {
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);

  return (
    <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
      <SheetContent
        side="left"
        className="w-[300px] border-white/10 bg-[#070D1D] p-0"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Navigation</SheetTitle>
          <SheetDescription>CareerPilot AI application views</SheetDescription>
        </SheetHeader>
        <Sidebar
          className="flex w-full border-r-0 bg-transparent"
          onNavigate={() => setSidebarOpen(false)}
        />
      </SheetContent>
    </Sheet>
  );
}
