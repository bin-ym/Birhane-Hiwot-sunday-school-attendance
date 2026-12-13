import { getDb } from '@/lib/mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requirePermission } from '@/lib/apiAuth';
import { normalizeRole } from '@/lib/rbac';
import { getStudentIdentifiers, ownsStudentRecord } from '@/lib/studentAccess';

export async function GET(req: NextRequest, { params }: { params: Promise<{ studentId: string }> }) {
  const { token, error } = await requireAuth(req);
  if (error) return error;

  try {
    const { studentId } = await params;
    if (!studentId) {
      return NextResponse.json({ error: 'Student ID is required' }, { status: 400 });
    }

    let query: Record<string, unknown> = { studentId };
    if (normalizeRole(token.role) === 'Student') {
      if (!ownsStudentRecord(token, studentId)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      query = { studentId: { $in: getStudentIdentifiers(token) } };
    } else {
      const permission = await requirePermission(req, 'payment:view');
      if (permission.error) return permission.error;
    }

    const db = await getDb();
    const payments = await db
      .collection('payments')
      .find(query)
      .toArray();
    return NextResponse.json(payments, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch payments' }, { status: 500 });
  }
}