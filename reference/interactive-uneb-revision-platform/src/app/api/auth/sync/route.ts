import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userProfiles } from "@/db/schema";
import {
  buildProfileCookieOptions,
  getOrCreateProfile,
  hashPassword,
  PROFILE_COOKIE_NAME,
  toSafeProfile,
  verifyPassword,
} from "@/lib/profile";

export const dynamic = "force-dynamic";

const syncSchema = z.object({
  mode: z.enum(["register", "login"]),
  email: z.string().trim().email().max(120),
  password: z.string().min(6).max(128),
  displayName: z.string().trim().min(1).max(40).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = syncSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid email and password (min 6 characters)." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();

    if (parsed.data.mode === "login") {
      const [found] = await db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.email, email))
        .limit(1);

      if (!found || !found.passwordHash || !verifyPassword(parsed.data.password, found.passwordHash)) {
        return NextResponse.json(
          { error: "Invalid email or password." },
          { status: 401 }
        );
      }

      const res = NextResponse.json({ profile: toSafeProfile(found) });
      res.cookies.set(buildProfileCookieOptions(found.id));
      return res;
    }

    // Register: attach email + hashed password to current local profile (keeping progress!)
    const [existingEmail] = await db
      .select({ id: userProfiles.id })
      .from(userProfiles)
      .where(eq(userProfiles.email, email))
      .limit(1);

    const { profile } = await getOrCreateProfile();
    if (existingEmail && existingEmail.id !== profile.id) {
      return NextResponse.json(
        { error: "An account with this email already exists. Use Sign In instead." },
        { status: 409 }
      );
    }

    const [updated] = await db
      .update(userProfiles)
      .set({
        email,
        passwordHash: hashPassword(parsed.data.password),
        displayName: parsed.data.displayName ?? profile.displayName,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.id, profile.id))
      .returning();

    const res = NextResponse.json({ profile: toSafeProfile(updated) }, { status: 201 });
    res.cookies.set(buildProfileCookieOptions(updated.id));
    return res;
  } catch (err) {
    console.error("POST /api/auth/sync error:", err);
    return NextResponse.json(
      { error: "Failed to sync account." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: PROFILE_COOKIE_NAME,
    value: "",
    path: "/",
    maxAge: 0,
    httpOnly: true,
    sameSite: "lax",
  });
  return res;
}
