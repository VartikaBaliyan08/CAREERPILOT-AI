// ============================================================================
// CareerPilot AI — Users Service (Phase 2)
// ============================================================================
// Account bundle reads and account field updates. All access is scoped to the
// authenticated user id from the JWT — ownership by construction.
// ============================================================================

import type { User } from "@prisma/client";
import { db } from "@/lib/db";
import { Errors } from "@/lib/api/errors";
import { toAuthUserDto } from "@/lib/services/auth-service";
import type { AuthUserDto } from "@/lib/services/auth";
import type { CandidateProfileDto, UpdateUserInput, UserDto } from "@/lib/services/profiles";

export interface UserBundleDto {
  user: AuthUserDto;
  profile: CandidateProfileDto | null;
}

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    onboardingCompleted: user.onboardingCompleted,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function getUserBundle(userId: string): Promise<UserBundleDto> {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });
  if (!user) throw Errors.notFound("User not found");

  const { profile, ...userRecord } = user;
  return {
    user: toAuthUserDto(userRecord),
    profile: profile
      ? {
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
        }
      : null,
  };
}

export async function updateUser(userId: string, input: UpdateUserInput): Promise<AuthUserDto> {
  const user = await db.user.update({
    where: { id: userId },
    data: { name: input.name },
  });
  return toAuthUserDto(user);
}
