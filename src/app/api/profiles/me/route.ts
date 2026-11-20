// ============================================================================
// CareerPilot AI — GET/PATCH /api/profiles/me
// ============================================================================
// GET   → { profile | null }
// PATCH → upsert candidate profile; body carries an optional
//         completeOnboarding flag that marks the account onboarded.
//         Returns { profile, user } so clients can refresh onboarding state.
// Ownership by construction: both handlers scope to the JWT subject.
// ============================================================================

import { handleRouteError } from "@/lib/api/errors";
import { ok } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/session";
import {
  UpsertProfileRequestSchema,
  type CandidateProfileDto,
  type ProfileBundleDto,
} from "@/lib/services/profiles";
import { getProfile, upsertProfile } from "@/lib/services/profiles-service";
import { parseJsonBody } from "@/lib/api/validate";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const profile: CandidateProfileDto | null = await getProfile(auth.sub);
    return ok({ profile });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    const input = await parseJsonBody(request, UpsertProfileRequestSchema);
    const { completeOnboarding, ...profileInput } = input;
    const bundle: ProfileBundleDto = await upsertProfile(
      auth.sub,
      profileInput,
      completeOnboarding === true
    );
    return ok(bundle);
  } catch (error) {
    return handleRouteError(error);
  }
}
