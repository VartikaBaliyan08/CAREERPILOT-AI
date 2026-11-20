// ============================================================================
// CareerPilot AI — Users & Profiles Contracts (Phase 2 module)
// ============================================================================
// Shared DTOs and validation schemas for user account and candidate profile
// management. Implementation lands with the Users/Profiles module (Phase 2).
// ============================================================================

import { z } from "zod";
import type { AuthUserDto } from "@/lib/services/auth";

export interface UserDto {
  id: string;
  email: string;
  name: string;
  role: string;
  onboardingCompleted: boolean;
  createdAt: string;
}

export const UpdateUserSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(80),
});

export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

export const UpsertProfileSchema = z.object({
  headline: z.string().max(120).optional(),
  targetRole: z.string().max(120).optional(),
  experienceYears: z.number().min(0).max(50).optional(),
  location: z.string().max(120).optional(),
  summary: z.string().max(2000).optional(),
  phone: z.string().max(30).optional(),
  linkedinUrl: z.string().url().optional().or(z.literal("")),
  githubUrl: z.string().url().optional().or(z.literal("")),
  portfolioUrl: z.string().url().optional().or(z.literal("")),
  preferredInterviewMode: z.enum(["TEXT", "VOICE"]).default("TEXT"),
  currentLevel: z.enum(["STUDENT", "JUNIOR", "MID", "SENIOR", "LEAD"]).optional(),
  targetLevel: z.enum(["JUNIOR", "MID", "SENIOR", "LEAD", "PRINCIPAL"]).optional(),
});

export type UpsertProfileInput = z.infer<typeof UpsertProfileSchema>;

/** PATCH /api/profiles/me — profile fields + optional onboarding completion flag. */
export const UpsertProfileRequestSchema = UpsertProfileSchema.extend({
  completeOnboarding: z.boolean().optional(),
});

export type UpsertProfileRequest = z.infer<typeof UpsertProfileRequestSchema>;

export interface ProfileBundleDto {
  profile: CandidateProfileDto;
  user: AuthUserDto;
}

export interface CandidateProfileDto {
  id: string;
  userId: string;
  headline: string | null;
  targetRole: string | null;
  experienceYears: number | null;
  location: string | null;
  summary: string | null;
  preferredInterviewMode: string;
  currentLevel: string | null;
  targetLevel: string | null;
}
