// ============================================================================
// CareerPilot AI — Authentication Service (Phase 2)
// ============================================================================
// Registration, login and JWT issuance. Passwords are hashed with bcryptjs;
// tokens are signed HS256 via lib/auth/jwt. Route handlers stay thin.
// ============================================================================

import type { User } from "@prisma/client";
import { db } from "@/lib/db";
import { Errors } from "@/lib/api/errors";
import { signAuthToken } from "@/lib/auth/jwt";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import type {
  AuthResponseDto,
  AuthUserDto,
  LoginInput,
  RegisterInput,
} from "@/lib/services/auth";

export function toAuthUserDto(user: User): AuthUserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    onboardingCompleted: user.onboardingCompleted,
  };
}

async function issueToken(user: User): Promise<string> {
  return signAuthToken({
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  });
}

export async function registerUser(input: RegisterInput): Promise<AuthResponseDto> {
  const existing = await db.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw Errors.conflict("An account with this email already exists. Try signing in instead.");
  }

  const passwordHash = await hashPassword(input.password);
  let user: User;
  try {
    user = await db.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
      },
    });
  } catch (error) {
    // Unique constraint race (concurrent registration with same email).
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      throw Errors.conflict("An account with this email already exists. Try signing in instead.");
    }
    throw error;
  }

  const token = await issueToken(user);
  return { token, user: toAuthUserDto(user) };
}

export async function loginUser(input: LoginInput): Promise<AuthResponseDto> {
  const user = await db.user.findUnique({ where: { email: input.email } });
  if (!user) {
    // Same message for unknown email and wrong password (no account enumeration).
    throw Errors.unauthorized("Invalid email or password.");
  }
  const passwordMatches = await verifyPassword(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw Errors.unauthorized("Invalid email or password.");
  }
  const token = await issueToken(user);
  return { token, user: toAuthUserDto(user) };
}
