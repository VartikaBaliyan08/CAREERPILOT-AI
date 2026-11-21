// ============================================================================
// CareerPilot AI — Authentication Contracts (Phase 2 module)
// ============================================================================
// Zod schemas are the single validation source for auth endpoints; the same
// schemas will be reused client-side with react-hook-form.
// Implementation lands with the Authentication module (Phase 2).
// ============================================================================

import { z } from "zod";

export const RegisterSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().email("A valid email is required").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters")
    .regex(/[a-zA-Z]/, "Password must contain a letter")
    .regex(/[0-9]/, "Password must contain a number"),
});

export const LoginSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export type RegisterInput = z.infer<typeof RegisterSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;

export interface AuthUserDto {
  id: string;
  email: string;
  name: string;
  role: string;
  onboardingCompleted: boolean;
}

export interface AuthResponseDto {
  token: string;
  user: AuthUserDto;
}
