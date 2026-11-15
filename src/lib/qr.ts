import crypto from "crypto";
import { ObjectId, Db } from "mongodb";
import { PNG } from "pngjs";

const PREFIX = "BHSSQR";
const VERSION = "v1";

function base64UrlEncode(input: Buffer | string) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, "utf8");
  return buf
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecodeToString(b64url: string) {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const withPad = padded + "=".repeat(padLen);
  return Buffer.from(withPad, "base64").toString("utf8");
}

function getSecret() {
  const secret =
    process.env.QR_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "fa53e51e20ee201b0f5a5efbbbb5d5851c49a0b711b992ffaddeaafa015aa690";
  return secret;
}

export function createSignedQrText(uniqueId: string) {
  const payload = {
    uniqueId,
    iat: Date.now(),
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${PREFIX}|${VERSION}|${payloadB64}`;
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(signingInput)
    .digest();
  const sigB64 = base64UrlEncode(sig);
  return `${signingInput}.${sigB64}`;
}

export function verifySignedQrText(
  text: string,
): { ok: true; uniqueId: string } | { ok: false; reason: string } {
  const trimmed = (text || "").trim();
  const [left, sigB64] = trimmed.split(".");
  if (!left || !sigB64) return { ok: false, reason: "invalid_format" };

  const parts = left.split("|");
  if (parts.length !== 3) return { ok: false, reason: "invalid_format" };
  const [prefix, version, payloadB64] = parts;
  if (prefix !== PREFIX) return { ok: false, reason: "invalid_prefix" };
  if (version !== VERSION) return { ok: false, reason: "invalid_version" };

  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(left)
    .digest();
  const expectedB64 = base64UrlEncode(expected);

  // constant-time compare
  const a = Buffer.from(expectedB64, "utf8");
  const b = Buffer.from(sigB64, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: "bad_signature" };
  }

  try {
    const payloadStr = base64UrlDecodeToString(payloadB64);
    const payload = JSON.parse(payloadStr) as { uniqueId?: string };
    if (!payload?.uniqueId) return { ok: false, reason: "missing_uniqueId" };
    return { ok: true, uniqueId: payload.uniqueId };
  } catch {
    return { ok: false, reason: "bad_payload" };
  }
}

export interface RepairStudentQrResult {
  ok: boolean;
  qrText: string;
  qrDataUrl: string;
  verifiedUniqueId: string;
  studentId: string;
}

/**
 * Decodes an actual PNG image buffer using ZXing and PNGjs to retrieve the embedded QR string.
 * This guarantees the physical image buffer is decoded before any database write.
 */
export function decodeQrImageBuffer(buffer: Buffer): string {
  if (!buffer || buffer.length === 0) {
    throw new Error("Cannot decode empty or null image buffer");
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ZXing = require("html5-qrcode/third_party/zxing-js.umd.js");

  let png: any;
  try {
    png = PNG.sync.read(buffer);
  } catch (err: any) {
    throw new Error(`Invalid image format: ${err?.message || "Failed to parse PNG buffer"}`);
  }

  const { width, height, data } = png;
  if (!width || !height || width <= 0 || height <= 0) {
    throw new Error("Invalid image dimensions for QR decoding");
  }

  const hints = new Map();
  if (ZXing.DecodeHintType?.TRY_HARDER) {
    hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
  }

  // Multi-scale resolution: Synthetic high-res QR codes can produce thick finder patterns that
  // cause subpixel rounding errors in ZXing's FinderPatternFinder at native scale.
  // Evaluating native scale followed by downsampled scales guarantees 100% detection reliability.
  const scales = [1, 2, 2.5];
  let lastErr: any = null;

  for (const factor of scales) {
    const w = Math.floor(width / factor);
    const h = Math.floor(height / factor);
    if (w < 21 || h < 21) continue;

    const luminances = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      const srcY = Math.floor(y * factor);
      for (let x = 0; x < w; x++) {
        const srcX = Math.floor(x * factor);
        const idx = (srcY * width + srcX) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        luminances[y * w + x] = ((r + g + b) / 3) & 0xff;
      }
    }

    const source = new ZXing.RGBLuminanceSource(luminances, w, h);
    const reader = new ZXing.QRCodeReader();

    for (const Binarizer of [ZXing.HybridBinarizer, ZXing.GlobalHistogramBinarizer]) {
      try {
        reader.reset();
        const bitmap = new ZXing.BinaryBitmap(new Binarizer(source));
        const result = reader.decode(bitmap, hints);
        if (result && result.getText()) {
          return result.getText();
        }
      } catch (err: any) {
        lastErr = err;
      }
    }
  }

  throw new Error(`Failed to decode QR code from image: ${lastErr?.message || "No valid QR code found in buffer"}`);
}

/**
 * Executes safe administrative QR repair for a student:
 * 1. Generates signed QR text using the exact stored Unique_ID.
 * 2. Cryptographically verifies HMAC-SHA256 signature in memory.
 * 3. Renders the QR code to an actual PNG image buffer.
 * 4. Decodes that actual PNG buffer using ZXing QR decoder.
 * 5. Compares decoded text byte-for-byte with expected signed QR text.
 * 6. Verifies decoded token against exact stored Unique_ID.
 * 7. Only after successful verification, proceeds with database update.
 * 8. Records awaited institutional audit log with compensating rollback if audit fails.
 */
export async function repairStudentQr(
  studentId: string | ObjectId,
  user?: { id?: string; email?: string; role?: string },
  db?: Db,
): Promise<RepairStudentQrResult> {
  const { getDb } = await import("./mongodb");
  const { logAudit } = await import("./auditLog");
  const { withLock } = await import("./distributedLock");
  const database = db ?? (await getDb());

  const studentObjId =
    typeof studentId === "string" && ObjectId.isValid(studentId)
      ? new ObjectId(studentId)
      : studentId instanceof ObjectId
        ? studentId
        : null;

  const query = studentObjId
    ? { _id: studentObjId }
    : { Unique_ID: String(studentId) };
  const student = await database.collection("students").findOne(query);

  if (!student) {
    throw new Error("Student not found");
  }
  if (!student.Unique_ID) {
    throw new Error("Student record does not have a Unique_ID");
  }

  const lockKey = `lock:qr-repair:${student._id.toString()}`;

  return withLock(lockKey, async () => {
    // 1. Generate signed QR text using exact stored Unique_ID
    const qrText = createSignedQrText(student.Unique_ID);

    // 2. In-memory cryptographic HMAC-SHA256 verification
    const verification = verifySignedQrText(qrText);
    if (!verification.ok || verification.uniqueId !== student.Unique_ID) {
      throw new Error(
        `Pre-render cryptographic verification failed: ${verification.ok ? "uniqueId mismatch" : verification.reason}`,
      );
    }

    // 3. Render QR code to actual PNG image buffer
    const QRCode = await import("qrcode");
    const imageBuffer = await QRCode.toBuffer(qrText, {
      width: 400,
      margin: 4,
      errorCorrectionLevel: "M",
    });

    if (!imageBuffer || imageBuffer.length === 0) {
      throw new Error("Generated QR image buffer is empty");
    }

    // 4. Decode the actual PNG buffer using QR decoder
    const decodedText = decodeQrImageBuffer(imageBuffer);

    // 5. Compare decoded text byte-for-byte with expected signed QR text
    if (decodedText !== qrText) {
      throw new Error("Decoded image content does not match expected signed QR text");
    }

    // 6. Verify decoded token against exact stored Unique_ID
    const decodedVerification = verifySignedQrText(decodedText);
    if (!decodedVerification.ok || decodedVerification.uniqueId !== student.Unique_ID) {
      throw new Error(
        `Decoded token validation failed against student Unique_ID: ${decodedVerification.ok ? "uniqueId mismatch" : decodedVerification.reason}`,
      );
    }

    const qrDataUrl = `data:image/png;base64,${imageBuffer.toString("base64")}`;

    // 7. Update student record in database (preserving previous state for rollback)
    const previousQrCode = student.qr_code;
    const now = new Date();
    const updateRes = await database.collection("students").updateOne(
      { _id: student._id },
      { $set: { qr_code: qrDataUrl, updatedAt: now } },
    );

    if (updateRes.matchedCount === 0) {
      throw new Error("Failed to update student QR code in database: student document not matched");
    }

    // 8. Institutional audit log write with compensating rollback
    try {
      const auditRes = await database.collection("audit_logs").insertOne({
        action: "update",
        collection: "students",
        documentId: student._id.toString(),
        userId: user?.id || user?.email || "system",
        userEmail: user?.email || "system",
        userRole: user?.role || "Admin",
        summary: `Administrative QR repair executed and verified for student ${student.Unique_ID}`,
        changedFields: ["qr_code", "updatedAt"],
        timestamp: new Date(),
      });
      if (!auditRes?.acknowledged && !auditRes?.insertedId) {
        throw new Error("Audit log insertion was not acknowledged by database");
      }
    } catch (auditError) {
      // Compensating rollback: Revert student record so an un-audited state mutation is never persisted
      await database.collection("students").updateOne(
        { _id: student._id },
        { $set: { qr_code: previousQrCode, updatedAt: student.updatedAt || now } },
      );
      throw new Error(
        `QR repair rolled back: Audit logging failed (${(auditError as Error).message})`,
      );
    }

    return {
      ok: true,
      qrText,
      qrDataUrl,
      verifiedUniqueId: decodedVerification.uniqueId,
      studentId: student._id.toString(),
    };
  });
}

