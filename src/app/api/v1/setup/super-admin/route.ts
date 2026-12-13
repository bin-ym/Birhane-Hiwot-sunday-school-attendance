import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { enforceRateLimit } from "@/lib/rateLimit";
import { sanitizeError } from "@/lib/apiAuth";

const SETUP_LOCK_DURATION_MS = 5 * 60_000;

interface SuperAdminSetupLock {
  _id: "super-admin";
  token: string;
  state: "creating" | "completed";
  expiresAt: Date;
}

function isValidSetupToken(providedToken: string | null, expectedToken: string | undefined) {
  if (!providedToken || !expectedToken || expectedToken.length < 32) return false;
  const provided = Buffer.from(providedToken, "utf8");
  const expected = Buffer.from(expectedToken, "utf8");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

export async function POST(req: NextRequest) {
  const rl = await enforceRateLimit(req, { maxRequests: 10, windowMs: 15 * 60_000, keyPrefix: "setup" });
  if (rl) return rl;

  const expectedSetupToken = process.env.SUPER_ADMIN_SETUP_TOKEN;
  if (!expectedSetupToken || expectedSetupToken.length < 32) {
    return NextResponse.json(
      { error: "Super Admin setup is not configured." },
      { status: 503 },
    );
  }
  if (!isValidSetupToken(req.headers.get("x-super-admin-setup-token"), expectedSetupToken)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const name = String(body?.name || "Super Admin");
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    // Stronger password policy: min 8 chars, uppercase, lowercase, number
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      return NextResponse.json(
        { error: "Password must include uppercase, lowercase, and a number" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const users = db.collection("users");

    const superAdminExists = await users.findOne({ role: "Super Admin" });
    if (superAdminExists) {
      return NextResponse.json(
        { message: "Super Admin already exists", created: false },
        { status: 409 }
      );
    }

    const emailExists = await users.findOne({ email });
    if (emailExists) {
      return NextResponse.json(
        {
          error:
            "Email already exists with another account. Use a different email.",
        },
        { status: 409 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const setupLocks = db.collection<SuperAdminSetupLock>("setup_locks");
    const setupToken = randomUUID();
    const lockNow = new Date();
    let setupLock: SuperAdminSetupLock | null;
    try {
      setupLock = await setupLocks.findOneAndUpdate(
        { _id: "super-admin", expiresAt: { $lt: lockNow } },
        {
          $set: {
            token: setupToken,
            state: "creating",
            expiresAt: new Date(lockNow.getTime() + SETUP_LOCK_DURATION_MS),
          },
        },
        { upsert: true, returnDocument: "after" },
      );
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
      ) {
        return NextResponse.json(
          { error: "Super Admin setup is already in progress or completed." },
          { status: 409 },
        );
      }
      throw error;
    }

    if (setupLock?.token !== setupToken) {
      return NextResponse.json(
        { error: "Super Admin setup is already in progress or completed." },
        { status: 409 },
      );
    }

    const superAdminCreatedDuringSetup = await users.findOne({ role: "Super Admin" });
    if (superAdminCreatedDuringSetup) {
      await setupLocks.updateOne(
        { _id: "super-admin", token: setupToken },
        { $set: { state: "completed", expiresAt: new Date("9999-12-31T23:59:59.999Z") } },
      );
      return NextResponse.json(
        { message: "Super Admin already exists", created: false },
        { status: 409 },
      );
    }

    const result = await users.insertOne({
      name,
      email,
      password: hashedPassword,
      role: "Super Admin",
      createdAt: new Date().toISOString(),
    });

    await setupLocks.updateOne(
      { _id: "super-admin", token: setupToken },
      { $set: { state: "completed", expiresAt: new Date("9999-12-31T23:59:59.999Z") } },
    );

    return NextResponse.json(
      {
        message: "Super Admin created successfully",
        created: true,
        userId: result.insertedId.toString(),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Super Admin setup failed:", err);
    return NextResponse.json(
      { error: sanitizeError(err) },
      { status: 500 }
    );
  }
}
