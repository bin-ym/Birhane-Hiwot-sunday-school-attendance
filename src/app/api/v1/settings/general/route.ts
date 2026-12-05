import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireSuperAdmin, sanitizeError } from "@/lib/apiAuth";
import { getDb } from "@/lib/mongodb";

const DEFAULT_SETTINGS = {
  institutionName: "Birhane Hiwot Sunday School",
  logoUrl: "",
  contactEmail: "",
  contactPhone: "",
  atRiskAbsenceThreshold: 2,
  notificationsEnabled: true,
};

interface GeneralSettings {
  _id: string;
  institutionName: string;
  logoUrl: string;
  contactEmail: string;
  contactPhone: string;
  atRiskAbsenceThreshold: number;
  notificationsEnabled: boolean;
  updatedAt?: Date;
  updatedBy?: string;
}

export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req);
  if (error) return error;

  try {
    const db = await getDb();
    const settings = await db
      .collection<GeneralSettings>("system_settings")
      .findOne({ _id: "general" });

    return NextResponse.json({
      ...DEFAULT_SETTINGS,
      ...settings,
      updatedAt: settings?.updatedAt?.toISOString() || null,
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const { token, error } = await requireSuperAdmin(req);
  if (error) return error;

  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Settings payload must be an object." }, { status: 400 });
    }
    const institutionName = typeof body.institutionName === "string"
      ? body.institutionName.trim()
      : "";
    const logoUrl = typeof body.logoUrl === "string" ? body.logoUrl.trim() : "";
    const contactEmail = typeof body.contactEmail === "string"
      ? body.contactEmail.trim()
      : "";
    const contactPhone = typeof body.contactPhone === "string"
      ? body.contactPhone.trim()
      : "";
    const threshold = body.atRiskAbsenceThreshold;

    if (!institutionName || institutionName.length > 120) {
      return NextResponse.json(
        { error: "Institution name is required and must be 120 characters or fewer." },
        { status: 400 },
      );
    }
    if (logoUrl.length > 2048 || contactEmail.length > 254 || contactPhone.length > 40) {
      return NextResponse.json({ error: "A settings field exceeds its maximum length." }, { status: 400 });
    }
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      return NextResponse.json({ error: "Enter a valid contact email address." }, { status: 400 });
    }
    if (!Number.isInteger(threshold) || threshold < 0) {
      return NextResponse.json(
        { error: "The at-risk absence threshold must be a non-negative whole number." },
        { status: 400 },
      );
    }
    if (typeof body.notificationsEnabled !== "boolean") {
      return NextResponse.json({ error: "Notification setting must be enabled or disabled." }, { status: 400 });
    }

    const db = await getDb();
    const settings = {
      institutionName,
      logoUrl,
      contactEmail,
      contactPhone,
      atRiskAbsenceThreshold: threshold,
      notificationsEnabled: body.notificationsEnabled,
      updatedAt: new Date(),
      updatedBy: String(token.email || token.username || "Super Admin"),
    };
    await db.collection<GeneralSettings>("system_settings").updateOne(
      { _id: "general" },
      { $set: settings, $setOnInsert: { _id: "general" } },
      { upsert: true },
    );

    return NextResponse.json({ ...settings, _id: "general" });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err) }, { status: 500 });
  }
}
