// ============================================================================
// CareerPilot AI — JWT Signing & Verification (jose, HS256)
// ============================================================================
// The JWT_SECRET comes from lib/config.ts which reads process.env.JWT_SECRET.
// A clearly labeled development fallback keeps the foundation bootable, but
// production deployments MUST set JWT_SECRET (see .env.example).
// ============================================================================

import { SignJWT, jwtVerify } from "jose";
import { JWT_EXPIRES_IN, JWT_SECRET } from "@/lib/config";

export interface JwtPayload {
  sub: string; // user id
  email: string;
  name: string;
  role: string;
}

const encodedSecret = () => new TextEncoder().encode(JWT_SECRET);

export async function signAuthToken(payload: JwtPayload): Promise<string> {
  return new SignJWT({ email: payload.email, name: payload.name, role: payload.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setIssuer("careerpilot-api")
    .setAudience("careerpilot-web")
    .setExpirationTime(JWT_EXPIRES_IN)
    .sign(encodedSecret());
}

export async function verifyAuthToken(token: string): Promise<JwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, encodedSecret(), {
      issuer: "careerpilot-api",
      audience: "careerpilot-web",
    });
    if (!payload.sub) return null;
    return {
      sub: payload.sub,
      email: String(payload.email ?? ""),
      name: String(payload.name ?? ""),
      role: String(payload.role ?? "CANDIDATE"),
    };
  } catch {
    return null;
  }
}
