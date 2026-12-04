// src/app/api/category-periods/route.ts

import { getDb } from "@/lib/mongodb";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { CategoryPeriod } from "@/lib/models";
import { requireAuth, requireSuperAdmin } from "@/lib/apiAuth";
import { logAudit } from "@/lib/auditLog";

// GET — fetch all periods (optionally filtered by academicYear)
export async function GET(req: NextRequest) {
  const { error } = await requireAuth(req);
  if (error) return error;

  try {
    const db = await getDb();
    const { searchParams } = new URL(req.url);
    const academicYear = searchParams.get("academicYear");

    const filter: any = {};
    if (academicYear) filter.academicYear = academicYear;

    const periods = await db
      .collection<CategoryPeriod>("category_periods")
      .find(filter)
      .sort({ classification: 1 })
      .toArray();

    return NextResponse.json(periods, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to fetch category periods" },
      { status: 500 },
    );
  }
}

function validatePeriodDates(
  startDate?: string,
  endDate?: string,
  registrationClosedDate?: string,
  classification?: string,
): string | null {
  const s = String(startDate || "").trim();
  const e = String(endDate || "").trim();
  const c = String(registrationClosedDate || "").trim();

  if (s && e && s > e) {
    return `${classification ? `${classification}: ` : ""}Start Date must be on or before End Date`;
  }
  if (e && c && e > c) {
    return `${classification ? `${classification}: ` : ""}Registration Closed Date must be on or after End Date`;
  }
  if (s && c && s > c) {
    return `${classification ? `${classification}: ` : ""}Start Date must be on or before Registration Closed Date`;
  }
  return null;
}

// POST — create or update period(s) for a classification + academicYear
// Supports single object (backward-compatible) or an array of periods (atomic batch update)
export async function POST(req: NextRequest) {
  const { token, error } = await requireSuperAdmin(req);
  if (error) return error;

  try {
    const rawBody: any = await req.json();

    // Check if updating by ID directly
    const targetId = rawBody?._id || rawBody?.id;
    if (targetId && ObjectId.isValid(targetId)) {
      const db = await getDb();
      const collection = db.collection<CategoryPeriod>("category_periods");
      const now = new Date();
      const result = await collection.findOneAndUpdate(
        { _id: new ObjectId(targetId) },
        {
          $set: {
            classification: rawBody.classification,
            academicYear: String(rawBody.academicYear).trim(),
            startDate: rawBody.startDate || "",
            endDate: rawBody.endDate || "",
            registrationClosedDate: rawBody.registrationClosedDate || "",
            isActive: rawBody.isActive ?? true,
            updatedAt: now,
          },
        },
        { returnDocument: "after" },
      );

      if (token) {
        logAudit({
          action: "update",
          collection: "category_periods",
          documentId: targetId.toString(),
          userId: String(token.id || ""),
          userEmail: String(token.email || ""),
          userRole: String(token.role || "Super Admin"),
          summary: `Updated registration period for ${rawBody.classification} (${rawBody.academicYear})`,
        });
      }

      return NextResponse.json(result, { status: 200 });
    }

    const items: Array<Omit<CategoryPeriod, "_id" | "createdAt" | "updatedAt">> =
      Array.isArray(rawBody)
        ? rawBody
        : Array.isArray(rawBody?.periods)
        ? rawBody.periods
        : [rawBody];

    if (items.length === 0) {
      return NextResponse.json(
        { error: "No period data provided" },
        { status: 400 },
      );
    }

    // Validate all items before writing
    for (const item of items) {
      if (!item.classification || !item.academicYear) {
        return NextResponse.json(
          { error: "classification and academicYear are required" },
          { status: 400 },
        );
      }

      const dateError = validatePeriodDates(
        item.startDate,
        item.endDate,
        item.registrationClosedDate,
        item.classification,
      );
      if (dateError) {
        return NextResponse.json({ error: dateError }, { status: 400 });
      }
    }

    const db = await getDb();
    const collection = db.collection<CategoryPeriod>("category_periods");
    const now = new Date();

    // Single item handling (backward-compatible return format)
    if (items.length === 1 && !Array.isArray(rawBody) && !Array.isArray(rawBody?.periods)) {
      const body = items[0];
      const result = await collection.findOneAndUpdate(
        {
          classification: body.classification,
          academicYear: String(body.academicYear).trim(),
        },
        {
          $set: {
            startDate: body.startDate || "",
            endDate: body.endDate || "",
            registrationClosedDate: body.registrationClosedDate || "",
            isActive: body.isActive ?? true,
            updatedAt: now,
          },
          $setOnInsert: {
            classification: body.classification,
            academicYear: body.academicYear,
            createdAt: now,
          },
        },
        { upsert: true, returnDocument: "after" },
      );

      if (token && result) {
        logAudit({
          action: "update",
          collection: "category_periods",
          documentId: result._id ? result._id.toString() : "upsert",
          userId: String(token.id || ""),
          userEmail: String(token.email || ""),
          userRole: String(token.role || "Super Admin"),
          summary: `Upserted registration period for ${body.classification} (${body.academicYear})`,
        });
      }

      return NextResponse.json(result, { status: 200 });
    }

    // Atomic batch upsert with bulkWrite
    const operations = items.map((body) => ({
      updateOne: {
        filter: {
          classification: body.classification,
          academicYear: body.academicYear,
        },
        update: {
          $set: {
            startDate: body.startDate || "",
            endDate: body.endDate || "",
            registrationClosedDate: body.registrationClosedDate || "",
            isActive: body.isActive ?? true,
            updatedAt: now,
          },
          $setOnInsert: {
            classification: body.classification,
            academicYear: body.academicYear,
            createdAt: now,
          },
        },
        upsert: true,
      },
    }));

    await collection.bulkWrite(operations);

    if (token) {
      logAudit({
        action: "update",
        collection: "category_periods",
        documentId: `batch-${items.length}`,
        userId: String(token.id || ""),
        userEmail: String(token.email || ""),
        userRole: String(token.role || "Super Admin"),
        summary: `Batch upserted ${items.length} registration periods`,
      });
    }

    return NextResponse.json(
      {
        message: `Successfully saved ${items.length} category periods`,
        count: items.length,
      },
      { status: 200 },
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to save category period(s)" },
      { status: 500 },
    );
  }
}

// DELETE — delete a registration period by ID
export async function DELETE(req: NextRequest) {
  const { token, error } = await requireSuperAdmin(req);
  if (error) return error;

  try {
    const { searchParams } = new URL(req.url);
    let id = searchParams.get("id");
    if (!id) {
      try {
        const body = await req.json();
        id = body?.id || body?._id;
      } catch {
        // body parsing optional
      }
    }

    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json(
        { error: "Valid registration period ID is required" },
        { status: 400 },
      );
    }

    const db = await getDb();
    const result = await db
      .collection<CategoryPeriod>("category_periods")
      .deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) {
      return NextResponse.json(
        { error: "Registration period not found" },
        { status: 404 },
      );
    }

    if (token) {
      logAudit({
        action: "delete",
        collection: "category_periods",
        documentId: id,
        userId: String(token.id || ""),
        userEmail: String(token.email || ""),
        userRole: String(token.role || "Super Admin"),
        summary: `Deleted registration period ${id}`,
      });
    }

    return NextResponse.json(
      { success: true, message: "Registration period deleted successfully" },
      { status: 200 },
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to delete category period" },
      { status: 500 },
    );
  }
}
