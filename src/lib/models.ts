//src/lib/models.ts

import { ObjectId } from "mongodb";
import { GRADES, DepartmentName } from "./constants";
export type StudentClassification =
  | "Regular"
  | "Extension"
  | "SignLanguage"
  | "Summer"
  | "begena";

export type StudentLifecycleStatus =
  | "active"
  | "inactive"
  | "transferred"
  | "completed"
  | "withdrawn"
  | "dropped"
  | "archived";

export type StudentImportStatus =
  | "completed"
  | "pending_review"
  | "quarantined"
  | "cancelled";

export interface Student {
  _id: ObjectId;
  Unique_ID: string;
  First_Name: string;
  Father_Name: string;
  Grandfather_Name: string;
  Mothers_Name: string;
  Christian_Name: string;
  photo_data_url?: string;
  DOB_Date: string;
  DOB_Month: string;
  DOB_Year: string;
  Age: number;
  Sex: string;
  Phone_Number: string;
  Class: string;
  Occupation: string;
  School?: string;
  School_Other?: string;
  Educational_Background?: string;
  Place_of_Work?: string;
  Address: string;
  Address_Other?: string;
  Academic_Year: string;
  Grade: (typeof GRADES)[number];
  Classification?: StudentClassification;
  classSessionId?: ObjectId | string;
  classSessionName?: string;
  qr_code?: string;
  status?: StudentLifecycleStatus;
  statusEffectiveDate?: string;
  statusReason?: string;
  statusChangedBy?: string;
  statusChangedByRole?: string;
  statusUpdatedAt?: Date;
  completionDate?: string;
  importStatus?: StudentImportStatus;
  importQuarantineReason?: string;
  importReviewedBy?: string;
  importReviewedAt?: Date;
}

export type EnrollmentStatus =
  | "active"
  | "completed"
  | "withdrawn"
  | "dropped"
  | "historical"
  | "repeated"
  | "transferred";

export type InsufficientDataPolicy =
  | "block"
  | "manual_review"
  | "auto_approve";

export type PromotionDecisionType =
  | "promote"
  | "repeat"
  | "complete"
  | "withdraw"
  | "exception"
  | "review_required";

export type PromotionDecisionStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "auto_approved";

export interface Enrollment {
  _id?: ObjectId;
  studentId: ObjectId;
  academicYear: string;
  classification: StudentClassification;
  programCode?: string;
  grade: string;
  gradeNumber?: number;
  section?: string | null;
  classSessionId?: ObjectId | string;
  classSessionName?: string;
  uniqueId: string;
  status: EnrollmentStatus;
  isCurrent: boolean;
  previousEnrollmentId?: ObjectId;
  nextEnrollmentId?: ObjectId;
  promotionDecisionId?: ObjectId;
  qrCode?: string;
  startDate?: Date;
  endDate?: Date;
  ambiguousGrade?: boolean;
  requiresStreamResolution?: boolean;
  requiresReview?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PromotionPolicy {
  _id?: ObjectId;
  classification: StudentClassification;
  active: boolean;
  effectiveFrom: Date;
  effectiveTo?: Date;
  academicWeight: number;
  attendanceWeight: number;
  minimumPromotionScore: number;
  minimumAcademicScore: number;
  minimumAttendanceScore: number;
  insufficientDataPolicy: InsufficientDataPolicy;
  allowRepeat: boolean;
  allowException: boolean;
  terminalLevels?: Array<string | number>;
  gradeProgression?: Array<{
    from: string;
    to: string | null;
    isTerminal?: boolean;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

export interface PromotionDecision {
  _id?: ObjectId;
  studentId: ObjectId;
  fromEnrollmentId: ObjectId;
  toEnrollmentId?: ObjectId;
  academicYear: string;
  classification: StudentClassification;
  decisionType: PromotionDecisionType;
  status: PromotionDecisionStatus;
  academicScore?: number;
  attendanceScore?: number;
  weightedScore?: number;
  policyId?: ObjectId;
  minimumPromotionScore?: number;
  minimumAcademicScore?: number;
  minimumAttendanceScore?: number;
  isEligible: boolean;
  reason?: string;
  reviewerUserId?: string;
  reviewDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface StudentRequest {
  _id?: ObjectId;
  studentData: Omit<Student, "_id">;
  requestedBy: string; // UserRole
  requestedByName: string; // User's name
  status: "pending" | "approved" | "rejected";
  createdAt: Date;
  updatedAt: Date;
  approvedBy?: string;
  rejectionReason?: string;
}
export interface Attendance {
  _id?: ObjectId;
  studentId: string;
  date: string;
  calendar?: "ethiopian" | "gregorian";
  isoUtcDate?: string;
  timestamp?: string;
  present: boolean;
  hasPermission: boolean;
  reason?: string;
  markedBy?: string;
  markedByRole?: string;
  Grade?: string;
  classSessionId?: ObjectId | string;
  scheduleSessionId?: ObjectId | string;
}

export interface Payment {
  _id?: ObjectId;
  studentId: string;
  amount: number;
  date: string;
  status: "Paid" | "Pending" | "Overdue";
  description?: string;
}

export type UserRole =
  | "Super Admin"
  | "HR Admin"
  | "HR Facilitator"
  | "Education Admin"
  | "Educational Facilitator"
  | "Attendance Facilitator"
  | "Education Facilitator"
  | "Schedule Manager"
  | "Teacher"
  | "Student";

export interface RoleDocument {
  _id?: ObjectId;
  name: string;
  description: string;
  isBuiltIn: boolean;
  isActive: boolean;
  permissions: string[];
  createdAt?: string;
  updatedAt?: string;
}

/** Category registration period settings — managed by Super Admin */
export interface CategoryPeriod {
  _id?: ObjectId;
  classification: StudentClassification;
  academicYear: string;
  startDate: string; // ISO date string or Ethiopian date
  endDate: string; // ISO date string or Ethiopian date
  registrationClosedDate: string; // When registration closes
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface User {
  _id?: ObjectId;
  email: string;
  password: string;
  name?: string;
  role: UserRole;
  studentId?: string;
  uniqueId?: string;
  grade?: string | string[]; // for Attendance Facilitator/Education Facilitator
  assignedSubjects?: string[]; // Arrays of _ids or names of subjects assigned to a Teacher
  canAddStudent?: boolean; // Determines if the HR Facilitator has allowed them to create students
  createdAt?: string;
  updatedAt?: string;
}
export interface Facilitator extends User {
  grade: string | string[];
  canAddStudent?: boolean;
}

export interface Subject {
  _id?: ObjectId;
  name: string;
  grade: string;
  gradeNumber?: number;
  academicYear: string;
  description?: string;
  teacherId?: string;
  students?: Student[];
}

/** Grouped subject document — one per academicYear + grade. */
export interface SubjectGroup {
  _id?: ObjectId;
  academicYear: string;
  grade: string;
  gradeNumber?: number;
  subjects: string[];
}
export interface Result {
  _id: ObjectId;
  studentId: string;
  studentName: string;
  subjectId: string;
  subjectName: string;
  academicYear: string;
  assignment1: number;
  assignment2: number;
  midTest: number;
  finalExam: number;
  totalScore: number;
  grade: string;
  remarks?: string;
  recordedDate: string;
}

export interface StudentResult {
  _id?: ObjectId;
  studentId: string;
  studentName: string;
  subjectId: string;
  subjectName: string;
  academicYear: string;
  assignment1?: number; // 0–10
  assignment2?: number; // 0–10
  midTest?: number; // 0–30
  finalExam?: number; // 0–50
  totalScore?: number; // 0–100
  average?: number;
  grade?: string;
  remarks?: string;
  recordedDate: string; // Ethiopian ISO
}

export type ScheduleStatus = "scheduled" | "completed" | "cancelled" | "unscheduled";

export interface ScheduleSession {
  _id?: ObjectId;
  academicYear: string | number;
  semester: string;
  department: string;
  classification?: StudentClassification | "All";
  grade: string;
  grades?: string[];
  classSessionId?: string;
  section?: string | null;
  date: string;
  sundayNumber?: number;
  sundayName?: string;
  startTime: string;
  endTime: string;
  room?: string;
  status: ScheduleStatus;
  topic?: string;
  assignedTeacherId?: string;
  assignedTeacherName?: string;
  teacherIds?: string[];
  primaryTeacherId?: string;
  assignedSchedulerId?: string;
  assignedSchedulerName?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export type WithStringId<T> = Omit<T, "_id"> & { _id: string };

export type ClassSessionDay =
  | "Saturday"
  | "Sunday"
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday";

export type ClassSessionPeriod = "Morning" | "Afternoon" | "Evening";

export interface ClassSession {
  _id?: ObjectId;
  academicYear: string; // e.g. "2018"
  name: string; // e.g. "Saturday Afternoon Children"
  nameAmharic: string; // e.g. "ከሰዓት ህጻናት"
  dayOfWeek: ClassSessionDay;
  session: ClassSessionPeriod;
  startTime?: string; // e.g. "14:00"
  endTime?: string; // e.g. "17:00"
  grades: string[]; // List of canonical Amharic grade names assigned to this class
  classification?: StudentClassification; // default "Regular"
  department?: DepartmentName | string;
  teacherIds?: string[];
  primaryTeacherId?: string;
  description?: string;
  capacity?: number;
  enrolledCount?: number;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

