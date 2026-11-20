// ============================================================================
// CareerPilot AI — Auth Store (zustand)
// ============================================================================
// Session state for the SPA. The JWT lives in an HttpOnly cookie set by the
// API; the store keeps the resolved user and drives shell guards.
// ============================================================================

import { create } from "zustand";
import { apiRequest } from "@/lib/http";
import type { AuthUserDto } from "@/lib/services/auth";
import type { ViewId } from "@/lib/types";

export type AuthStatus = "loading" | "authenticated" | "guest";

interface AuthState {
  status: AuthStatus;
  user: AuthUserDto | null;
  /** App view the guest tried to open before being sent to login. */
  pendingView: ViewId | null;
  /** Guest/unfinished-onboarding users may skip the wizard for this session. */
  onboardingDismissed: boolean;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<AuthUserDto>;
  register: (name: string, email: string, password: string) => Promise<AuthUserDto>;
  signOut: () => Promise<void>;
  setUser: (user: AuthUserDto) => void;
  setPendingView: (view: ViewId | null) => void;
  dismissOnboarding: () => void;
}

interface AuthResponse {
  token: string;
  user: AuthUserDto;
}

export const useAuthStore = create<AuthState>((set) => ({
  status: "loading",
  user: null,
  pendingView: null,
  onboardingDismissed: false,

  refresh: async () => {
    try {
      const { user } = await apiRequest<{ user: AuthUserDto }>({
        url: "/api/auth/me",
        method: "GET",
      });
      set({ status: "authenticated", user });
    } catch {
      set({ status: "guest", user: null });
    }
  },

  signIn: async (email, password) => {
    const { user } = await apiRequest<AuthResponse>({
      url: "/api/auth/login",
      method: "POST",
      data: { email, password },
    });
    set({ status: "authenticated", user });
    return user;
  },

  register: async (name, email, password) => {
    const { user } = await apiRequest<AuthResponse>({
      url: "/api/auth/register",
      method: "POST",
      data: { name, email, password },
    });
    set({ status: "authenticated", user, onboardingDismissed: false });
    return user;
  },

  signOut: async () => {
    try {
      await apiRequest<{ signedOut: boolean }>({
        url: "/api/auth/logout",
        method: "POST",
      });
    } catch {
      // Cookie may already be gone; treat as signed out regardless.
    }
    set({ status: "guest", user: null, pendingView: null, onboardingDismissed: false });
  },

  setUser: (user) => set({ user }),
  setPendingView: (view) => set({ pendingView: view }),
  dismissOnboarding: () => set({ onboardingDismissed: true }),
}));
