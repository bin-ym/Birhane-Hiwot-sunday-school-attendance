import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import type { Student, User } from "@/lib/models";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const uniqueId = String(body.uniqueId || "").trim();
    const phone = String(body.phone || "").replace(/\D/g, "");
    const birthYear = String(body.birthYear || "").trim();
    const password = String(body.password || "");

    if (!uniqueId || !phone || !birthYear || !password) {
      return NextResponse.json(
        { error: "Student ID, phone, birth year, and password are required." },
        { status: 400 },
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 },
      );
    }

    const db = await getDb();
    const student = await db.collection<Student>("students").findOne({
      Unique_ID: { $regex: new RegExp(`^${uniqueId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
    });

    if (!student) {
      return NextResponse.json({ error: "Student record not found." }, { status: 404 });
    }

    const studentPhone = String(student.Phone_Number || "").replace(/\D/g, "");
    if (!studentPhone || studentPhone !== phone) {
      return NextResponse.json({ error: "The provided details do not match this student." }, { status: 400 });
    }
    if (String(student.DOB_Year || "").trim() !== birthYear) {
      return NextResponse.json({ error: "The provided details do not match this student." }, { status: 400 });
    }

    const users = db.collection<User>("users");
    const existing = await users.findOne({
      $or: [
        { uniqueId: { $regex: new RegExp(`^${uniqueId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") } },
        { studentId: student._id.toString() },
      ],
    });
    if (existing) {
      return NextResponse.json({ error: "This student account is already activated." }, { status: 409 });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const name = [student.First_Name, student.Father_Name, student.Grandfather_Name].filter(Boolean).join(" ");
    const account = {
      email: uniqueId,
      password: hashedPassword,
      name,
      role: "Student" as const,
      studentId: student._id.toString(),
      uniqueId: student.Unique_ID,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await users.insertOne(account);
    return NextResponse.json(
      { message: "Student account activated successfully.", uniqueId: student.Unique_ID },
      { status: 201 },
    );
  } catch (error) {
    console.error("Student account activation failed:", error);
    return NextResponse.json({ error: "Unable to activate student account." }, { status: 500 });
  }
}
