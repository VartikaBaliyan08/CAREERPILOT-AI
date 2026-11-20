// ============================================================================
// CareerPilot AI — Profiles Service (Phase 2)
// ============================================================================
// Candidate profile reads and upserts, including the onboarding completion
// flag. All access is scoped to the authenticated user id from the JWT.
// ============================================================================

import type { CandidateProfile, User } from "@prisma/client";
import { db } from "@/lib/db";
import { Errors } from "@/lib/api/errors";
import { toAuthUserDto } from "@/lib/services/auth-service";
import type { AuthUserDto } from "@/lib/services/auth";
import type {
  CandidateProfileDto,
  ProfileBundleDto,
  UpsertProfileInput,
} from "@/lib/services/profiles";

export function toProfileDto(profile: CandidateProfile): CandidateProfileDto {
  return {
    id: profile.id,
    userId: profile.userId,
    headline: profile.headline,
    targetRole: profile.targetRole,
    experienceYears: profile.experienceYears,
    location: profile.location,
    summary: profile.summary,
    preferredInterviewMode: profile.preferredInterviewMode,
    currentLevel: profile.currentLevel,
    targetLevel: profile.targetLevel,
  };
}

function profileWriteData(input: UpsertProfileInput) {
  return {
    headline: input.headline ?? null,
    targetRole: input.targetRole ?? null,
    experienceYears: input.experienceYears ?? null,
    location: input.location ?? null,
    summary: input.summary ?? null,
    phone: input.phone ?? null,
    linkedinUrl: input.linkedinUrl ? input.linkedinUrl : null,
    githubUrl: input.githubUrl ? input.githubUrl : null,
    portfolioUrl: input.portfolioUrl ? input.portfolioUrl : null,
    preferredInterviewMode: input.preferredInterviewMode,
    currentLevel: input.currentLevel ?? null,
    targetLevel: input.targetLevel ?? null,
  };
}

export async function getProfile(userId: string): Promise<CandidateProfileDto | null> {
  const profile = await db.candidateProfile.findUnique({ where: { userId } });
  return profile ? toProfileDto(profile) : null;
}

export async function upsertProfile(
  userId: string,
  input: UpsertProfileInput,
  completeOnboarding: boolean
): Promise<ProfileBundleDto> {
  const data = profileWriteData(input);
  const profile = await db.candidateProfile.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });

  let user: User | null;
  if (completeOnboarding) {
    user = await db.user.update({
      where: { id: userId },
      data: { onboardingCompleted: true },
    });
  } else {
    user = await db.user.findUnique({ where: { id: userId } });
  }
  if (!user) throw Errors.notFound("User not found");

  return { profile: toProfileDto(profile), user: toAuthUserDto(user) };
}
