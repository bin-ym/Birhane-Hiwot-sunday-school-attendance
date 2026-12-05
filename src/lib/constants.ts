//src/lib/constants.ts

export type AttendanceCalendarMode = "sundays_only" | "all_days";
export const DEFAULT_ATTENDANCE_CALENDAR_MODE: AttendanceCalendarMode = "sundays_only";

/** Legacy/fallback mode (production default is sundays_only). */
export const ATTENDANCE_CALENDAR_MODE: AttendanceCalendarMode = "sundays_only";

/** A grade option: canonical Amharic value (what is stored in the DB), a display label, and its numeric grade. */
export interface GradeOption {
  value: string;
  label: string;
  number: number;
}

/** Full grade definition including stream and classification grouping. */
export interface GradeDefinition {
  value: string;
  label: string;
  number: number;
  stream?: "7-1" | "7-2" | "8-1" | "8-2";
  amharicName: string;
  classificationGroup: "Children" | "Adults" | "Common";
}

/**
 * Canonical 15 grade definitions for the BHSS Sunday School curriculum.
 * - Grades 7 and 8 have distinct morning (ጥዋት) and afternoon (ከሰዓት) cohorts.
 * - Children stream: ቅድመ መደበኛ through ስድስተኛ ክፍል, ሰባተኛ ክፍል ጥዋት, ስምንተኛ ክፍል ጥዋት.
 * - Adults stream: ሰባተኛ ክፍል ከሰዓት, ስምንተኛ ክፍል ከሰዓት, ዘጠነኛ ክፍል through አስራ ሁለተኛ ክፍል.
 */
export const GRADE_DEFINITIONS: GradeDefinition[] = [
  { value: "ቅድመ መደበኛ", label: "ቅድመ መደበኛ · Grade 0", number: 0, amharicName: "ቅድመ መደበኛ", classificationGroup: "Children" },
  { value: "አንደኛ ክፍል", label: "አንደኛ ክፍል · Grade 1", number: 1, amharicName: "አንደኛ ክፍል", classificationGroup: "Children" },
  { value: "ሁለተኛ ክፍል", label: "ሁለተኛ ክፍል · Grade 2", number: 2, amharicName: "ሁለተኛ ክፍል", classificationGroup: "Children" },
  { value: "ሦስተኛ ክፍል", label: "ሦስተኛ ክፍል · Grade 3", number: 3, amharicName: "ሦስተኛ ክፍል", classificationGroup: "Children" },
  { value: "አራተኛ ክፍል", label: "አራተኛ ክፍል · Grade 4", number: 4, amharicName: "አራተኛ ክፍል", classificationGroup: "Children" },
  { value: "አምስተኛ ክፍል", label: "አምስተኛ ክፍል · Grade 5", number: 5, amharicName: "አምስተኛ ክፍል", classificationGroup: "Children" },
  { value: "ስድስተኛ ክፍል", label: "ስድስተኛ ክፍል · Grade 6", number: 6, amharicName: "ስድስተኛ ክፍል", classificationGroup: "Children" },
  { value: "ሰባተኛ ክፍል ጥዋት", label: "ሰባተኛ ክፍል ጠዋት · 7-1", number: 7, stream: "7-1", amharicName: "ሰባተኛ ክፍል ጥዋት", classificationGroup: "Children" },
  { value: "ሰባተኛ ክፍል ከሰዓት", label: "ሰባተኛ ክፍል ከሰዓት · 7-2", number: 7, stream: "7-2", amharicName: "ሰባተኛ ክፍል ከሰዓት", classificationGroup: "Adults" },
  { value: "ስምንተኛ ክፍል ጥዋት", label: "ስምንተኛ ክፍል ጠዋት · 8-1", number: 8, stream: "8-1", amharicName: "ስምንተኛ ክፍል ጥዋት", classificationGroup: "Children" },
  { value: "ስምንተኛ ክፍል ከሰዓት", label: "ስምንተኛ ክፍል ከሰዓት · 8-2", number: 8, stream: "8-2", amharicName: "ስምንተኛ ክፍል ከሰዓት", classificationGroup: "Adults" },
  { value: "ዘጠነኛ ክፍል", label: "ዘጠነኛ ክፍል · Grade 9", number: 9, amharicName: "ዘጠነኛ ክፍል", classificationGroup: "Adults" },
  { value: "አስረኛ ክፍል", label: "አስረኛ ክፍል · Grade 10", number: 10, amharicName: "አስረኛ ክፍል", classificationGroup: "Adults" },
  { value: "አስራ አንደኛ ክፍል", label: "አስራ አንደኛ ክፍል · Grade 11", number: 11, amharicName: "አስራ አንደኛ ክፍል", classificationGroup: "Adults" },
  { value: "አስራ ሁለተኛ ክፍል", label: "አስራ ሁለተኛ ክፍል · Grade 12", number: 12, amharicName: "አስራ ሁለተኛ ክፍል", classificationGroup: "Adults" },
];

/**
 * All grades with English labels and numeric grade numbers.
 * Derived from canonical GRADE_DEFINITIONS.
 */
export const GRADE_OPTIONS: GradeOption[] = GRADE_DEFINITIONS.map((g) => ({
  value: g.value,
  label: g.label,
  number: g.number,
}));

/** Canonical Amharic grade names, in the same order as GRADE_OPTIONS. Kept as the stored value / type source. */
export const GRADES: string[] = GRADE_OPTIONS.map((g) => g.value);

export function getClassSessionGradeOptions(
  dayOfWeek: string,
  session: string,
): GradeOption[] {
  return GRADE_OPTIONS.filter((option) => {
    const identity = resolveGradeIdentity(option.value);
    if (dayOfWeek === "Saturday" && identity.gradeNumber === 7) {
      return identity.stream === "7-1";
    }
    if (dayOfWeek === "Sunday" && session === "Afternoon" && identity.gradeNumber === 7) {
      return identity.stream === "7-2";
    }
    return true;
  });
}

/** Grade options specific to each student classification */
export const CLASSIFICATION_GRADE_OPTIONS: Record<
  StudentClassification,
  GradeOption[]
> = {
  Regular: GRADE_OPTIONS,
  Extension: [
    { value: "1ኛ ዓመት", label: "1ኛ ዓመት · Level 1", number: 1 },
    { value: "2ኛ ዓመት", label: "2ኛ ዓመት · Level 2", number: 2 },
  ],
  SignLanguage: [
    { value: "ምልክት ቋንቋ", label: "ምልክት ቋንቋ · Sign Language Class", number: 1 },
  ],
  Summer: [
    { value: "ሰባተኛ ክፍል ጥዋት", label: "ሰባተኛ ክፍል ጥዋት · 7-1", number: 7 },
    { value: "ሰባተኛ ክፍል ከሰዓት", label: "ሰባተኛ ክፍል ከሰዓት · 7-2", number: 7 },
    { value: "ስምንተኛ ክፍል ጥዋት", label: "ስምንተኛ ክፍል ጥዋት · 8-1", number: 8 },
    { value: "ስምንተኛ ክፍል ከሰዓት", label: "ስምንተኛ ክፍል ከሰዓት · 8-2", number: 8 },
  ],
  begena: [{ value: "በገና", label: "በገና · BeGena", number: 1 }],
};

export const CLASSIFICATION_PREFIXES: Record<StudentClassification, string> = {
  Regular: "",
  Extension: "ር/",
  SignLanguage: "ም/",
  Summer: "ክ/",
  begena: "በ/",
};

export type GradeStream = "7-1" | "7-2" | "8-1" | "8-2" | null;

export interface ResolvedGrade {
  gradeNumber: number;
  stream: GradeStream;
  canonicalLabel: string;
}

/**
 * Resolves any grade identifier (canonical label, UI label, or historical label)
 * to its underlying numeric grade and stable stream identity (7-1, 7-2, 8-1, 8-2).
 *
 * Examples:
 * - "ሰባተኛ ክፍል ቅዳሜ" and "ሰባተኛ ክፍል ጥዋት" both resolve to gradeNumber: 7, stream: "7-1"
 * - "ሰባተኛ ክፍል እሁድ" and "ሰባተኛ ክፍል ከሰዓት" both resolve to gradeNumber: 7, stream: "7-2"
 * - "ስምንተኛ ክፍል ቅዳሜ" and "ስምንተኛ ክፍል ጥዋት" both resolve to gradeNumber: 8, stream: "8-1"
 * - "ስምንተኛ ክፍል እሁድ" and "ስምንተኛ ክፍል ከሰዓት" both resolve to gradeNumber: 8, stream: "8-2"
 */
export function resolveGradeIdentity(grade: string): ResolvedGrade {
  const trimmed = String(grade || "").trim();
  if (!trimmed) {
    return { gradeNumber: -1, stream: null, canonicalLabel: "" };
  }

  // 1. Grade 7 Stream 1 (Saturday / Morning Cohort)
  if (
    trimmed === "ሰባተኛ ክፍል ቅዳሜ" ||
    trimmed === "ሰባተኛ ክፍል ጥዋት" ||
    trimmed === "7-1" ||
    trimmed === "07-1" ||
    /^Grade\s*7-1$/i.test(trimmed)
  ) {
    return { gradeNumber: 7, stream: "7-1", canonicalLabel: "ሰባተኛ ክፍል ቅዳሜ" };
  }

  // 2. Grade 7 Stream 2 (Sunday / Afternoon Cohort)
  if (
    trimmed === "ሰባተኛ ክፍል እሁድ" ||
    trimmed === "ሰባተኛ ክፍል ከሰዓት" ||
    trimmed === "7-2" ||
    trimmed === "07-2" ||
    /^Grade\s*7-2$/i.test(trimmed)
  ) {
    return { gradeNumber: 7, stream: "7-2", canonicalLabel: "ሰባተኛ ክፍል እሁድ" };
  }

  // 3. Grade 8 Stream 1 (Saturday / Morning Cohort)
  if (
    trimmed === "ስምንተኛ ክፍል ቅዳሜ" ||
    trimmed === "ስምንተኛ ክፍል ጥዋት" ||
    trimmed === "8-1" ||
    trimmed === "08-1" ||
    /^Grade\s*8-1$/i.test(trimmed)
  ) {
    return { gradeNumber: 8, stream: "8-1", canonicalLabel: "ስምንተኛ ክፍል ቅዳሜ" };
  }

  // 4. Grade 8 Stream 2 (Sunday / Afternoon Cohort)
  if (
    trimmed === "ስምንተኛ ክፍል እሁድ" ||
    trimmed === "ስምንተኛ ክፍል ከሰዓት" ||
    trimmed === "8-2" ||
    trimmed === "08-2" ||
    /^Grade\s*8-2$/i.test(trimmed)
  ) {
    return { gradeNumber: 8, stream: "8-2", canonicalLabel: "ስምንተኛ ክፍል እሁድ" };
  }

  // 5. Generic Grade 7 (unstreamed)
  if (
    trimmed === "ሰባተኛ ክፍል" ||
    trimmed === "7" ||
    trimmed === "7ኛ ክፍል" ||
    trimmed === "7ኛ" ||
    /^Grade\s*7$/i.test(trimmed)
  ) {
    return { gradeNumber: 7, stream: null, canonicalLabel: "ሰባተኛ ክፍል" };
  }

  // 6. Generic Grade 8 (unstreamed)
  if (
    trimmed === "ስምንተኛ ክፍል" ||
    trimmed === "8" ||
    trimmed === "8ኛ ክፍል" ||
    trimmed === "8ኛ" ||
    /^Grade\s*8$/i.test(trimmed)
  ) {
    return { gradeNumber: 8, stream: null, canonicalLabel: "ስምንተኛ ክፍል" };
  }

  // 7. Preschool / Grade 0
  if (
    trimmed === "ቅድመ መደበኛ" ||
    trimmed === "0" ||
    trimmed.toLowerCase() === "preschool" ||
    /^Grade\s*0$/i.test(trimmed)
  ) {
    return { gradeNumber: 0, stream: null, canonicalLabel: "ቅድመ መደበኛ" };
  }

  // 8. Other Regular Grades (1 to 6, 9 to 12)
  const amharicGrades: Record<string, number> = {
    "አንደኛ ክፍል": 1,
    "ሁለተኛ ክፍል": 2,
    "ሦስተኛ ክፍል": 3,
    "አራተኛ ክፍል": 4,
    "አምስተኛ ክፍል": 5,
    "ስድስተኛ ክፍል": 6,
    "ዘጠነኛ ክፍል": 9,
    "አስረኛ ክፍል": 10,
    "አስራ አንደኛ ክፍል": 11,
    "አስራ ሁለተኛ ክፍል": 12,
  };

  if (trimmed in amharicGrades) {
    return {
      gradeNumber: amharicGrades[trimmed],
      stream: null,
      canonicalLabel: trimmed,
    };
  }

  const digitAmharicMatch = trimmed.match(/^([0-9]|1[0-2])(?:ኛ)?(?:\s*ክፍል)?$/);
  if (digitAmharicMatch) {
    const num = parseInt(digitAmharicMatch[1], 10);
    const revLookup = Object.entries(amharicGrades).find(([, n]) => n === num);
    return {
      gradeNumber: num,
      stream: null,
      canonicalLabel: revLookup ? revLookup[0] : trimmed,
    };
  }

  const numMatch = trimmed.match(/^(?:Grade\s*)?([0-9]|1[0-2])$/i);
  if (numMatch) {
    const num = parseInt(numMatch[1], 10);
    const revLookup = Object.entries(amharicGrades).find(([, n]) => n === num);
    return {
      gradeNumber: num,
      stream: null,
      canonicalLabel: revLookup ? revLookup[0] : trimmed,
    };
  }

  // 9. Classification non-regular grades
  if (trimmed === "1ኛ ዓመት") return { gradeNumber: 1, stream: null, canonicalLabel: "1ኛ ዓመት" };
  if (trimmed === "2ኛ ዓመት") return { gradeNumber: 2, stream: null, canonicalLabel: "2ኛ ዓመት" };
  if (trimmed === "ምልክት ቋንቋ") return { gradeNumber: 1, stream: null, canonicalLabel: "ምልክት ቋንቋ" };
  if (trimmed === "በገና") return { gradeNumber: 1, stream: null, canonicalLabel: "በገና" };

  return { gradeNumber: -1, stream: null, canonicalLabel: trimmed };
}

/** Registration UI grade options for Afternoon Children (ከሰዓት ህጻናት) */
export const AFTERNOON_CHILDREN_REGISTRATION_GRADES = [
  "አምስተኛ ክፍል",
  "ስድስተኛ ክፍል",
  "ሰባተኛ ክፍል ቅዳሜ",
  "ስምንተኛ ክፍል ቅዳሜ",
] as const;

/** Registration UI grade options for Afternoon Adults (ከሰዓት አዋቂ) */
export const AFTERNOON_ADULTS_REGISTRATION_GRADES = [
  "ሰባተኛ ክፍል እሁድ",
  "ስምንተኛ ክፍል እሁድ",
  "ዘጠነኛ ክፍል",
  "አስረኛ ክፍል",
  "አስራ አንደኛ ክፍል",
  "አስራ ሁለተኛ ክፍል",
] as const;

/**
 * Validates whether a grade is permitted for a category/session.
 * - Afternoon Children (ከሰዓት ህጻናት): strictly Grade 5, 6, 7-1, 8-1.
 * - Afternoon Adults (ከሰዓት አዋቂ): strictly Grade 7-2, 8-2, 9, 10, 11, 12.
 */
export function isGradeAllowedForCategory(
  categoryOrSessionName: string,
  grade: string,
): boolean {
  const normCategory = (categoryOrSessionName || "").trim();
  const resolved = resolveGradeIdentity(grade);

  // Afternoon Children (ከሰዓት ህጻናት / Saturday Afternoon Children)
  if (
    normCategory === "ከሰዓት ህጻናት" ||
    normCategory.includes("ከሰዓት ህጻናት") ||
    normCategory.toLowerCase().includes("afternoon children")
  ) {
    if (resolved.gradeNumber === 5 && resolved.stream === null) return true;
    if (resolved.gradeNumber === 6 && resolved.stream === null) return true;
    if (resolved.gradeNumber === 7 && resolved.stream === "7-1") return true;
    if (resolved.gradeNumber === 8 && resolved.stream === "8-1") return true;
    return false;
  }

  // Afternoon Adults (ከሰዓት አዋቂ / Sunday Afternoon Adults)
  if (
    normCategory === "ከሰዓት አዋቂ" ||
    normCategory.includes("ከሰዓት አዋቂ") ||
    normCategory.toLowerCase().includes("afternoon adults")
  ) {
    if (resolved.gradeNumber === 7 && resolved.stream === "7-2") return true;
    if (resolved.gradeNumber === 8 && resolved.stream === "8-2") return true;
    if (
      resolved.stream === null &&
      resolved.gradeNumber >= 9 &&
      resolved.gradeNumber <= 12
    ) {
      return true;
    }
    return false;
  }

  return true;
}

/**
 * Checks if a canonical or formatted grade is offered by a class session.
 * Handles Grade 7 and 8 stream identity explicitly without fuzzy cross-stream matching.
 * Safe for both client and server components.
 */
export function isGradeOfferedBySession(
  sessionGrades: string[] | undefined,
  grade: string,
): boolean {
  if (!Array.isArray(sessionGrades) || sessionGrades.length === 0) return true;
  const targetGrade = String(grade || "").trim();
  const targetResolved = resolveGradeIdentity(targetGrade);

  // If target has an explicit stream (7-1, 7-2, 8-1, 8-2)
  if (targetResolved.stream !== null) {
    // 1. Direct match with sessionGrades
    const hasMatchingStream = sessionGrades.some((g) => {
      const trimmed = String(g).trim();
      if (trimmed === targetGrade) return true;
      const gResolved = resolveGradeIdentity(trimmed);
      return gResolved.stream === targetResolved.stream;
    });
    if (hasMatchingStream) return true;

    // 2. If session defines a conflicting stream for this same grade number, reject
    const hasConflictingStream = sessionGrades.some((g) => {
      const gResolved = resolveGradeIdentity(String(g).trim());
      return (
        gResolved.gradeNumber === targetResolved.gradeNumber &&
        gResolved.stream !== null &&
        gResolved.stream !== targetResolved.stream
      );
    });
    if (hasConflictingStream) return false;

    // 3. Fallback: if session only has generic unstreamed grade (e.g. ["5", "6", "7"]), allow for legacy sessions
    return sessionGrades.some((g) => {
      const trimmed = String(g).trim();
      const gResolved = resolveGradeIdentity(trimmed);
      return gResolved.gradeNumber === targetResolved.gradeNumber && gResolved.stream === null;
    });
  }

  // Target does not have an explicit stream
  return sessionGrades.some((g) => {
    const trimmed = String(g).trim();
    if (trimmed === targetGrade) return true;
    const gResolved = resolveGradeIdentity(trimmed);

    if (targetResolved.gradeNumber !== -1 && gResolved.gradeNumber !== -1) {
      if (targetResolved.gradeNumber === gResolved.gradeNumber) return true;
    }

    if (
      targetGrade.toLowerCase().includes("preschool") &&
      trimmed.toLowerCase().includes("preschool")
    ) {
      return true;
    }
    if (
      targetGrade.includes("ቅድመ") &&
      (trimmed.includes("ቅድመ") || trimmed.toLowerCase().includes("preschool"))
    ) {
      return true;
    }
    return false;
  });
}

/** Look up the numeric grade for an Amharic grade name across all classifications. */
export function getGradeNumberByName(gradeName: string): number {
  if (gradeName === "1ኛ ዓመት") return 1;
  if (gradeName === "2ኛ ዓመት") return 2;
  if (gradeName === "ምልክት ቋንቋ") return 1;
  if (gradeName === "በገና") return 1;
  if (gradeName === "ስምንተኛ ክፍል") return 8; // Legacy unsuffixed Grade 8 compatibility
  if (gradeName === "ሰባተኛ ክፍል ቅዳሜ" || gradeName === "ሰባተኛ ክፍል እሁድ") return 7;
  if (gradeName === "ስምንተኛ ክፍል ቅዳሜ" || gradeName === "ስምንተኛ ክፍል እሁድ") return 8;
  return GRADE_OPTIONS.find((g) => g.value === gradeName)?.number ?? 0;
}

/** Look up the display label for an Amharic grade name across all classifications. */
export function getGradeLabel(gradeName: string): string {
  if (gradeName === "1ኛ ዓመት") return "1ኛ ዓመት · Level 1";
  if (gradeName === "2ኛ ዓመት") return "2ኛ ዓመት · Level 2";
  if (gradeName === "ምልክት ቋንቋ") return "ምልክት ቋንቋ · Sign Language Class";
  if (gradeName === "በገና") return "በገና · BeGena";
  if (gradeName === "ስምንተኛ ክፍል") return "ስምንተኛ ክፍል · Grade 8 (Legacy)";
  if (gradeName === "ሰባተኛ ክፍል ቅዳሜ") return "ሰባተኛ ክፍል ቅዳሜ · 7-1";
  if (gradeName === "ሰባተኛ ክፍል እሁድ") return "ሰባተኛ ክፍል እሁድ · 7-2";
  if (gradeName === "ስምንተኛ ክፍል ቅዳሜ") return "ስምንተኛ ክፍል ቅዳሜ · 8-1";
  if (gradeName === "ስምንተኛ ክፍል እሁድ") return "ስምንተኛ ክፍል እሁድ · 8-2";
  return GRADE_OPTIONS.find((g) => g.value === gradeName)?.label ?? gradeName;
}

/** Check if a grade is a legacy ambiguous grade requiring administrative review. */
export function isLegacyAmbiguousGrade(gradeName: string): boolean {
  return gradeName === "ስምንተኛ ክፍል";
}

/** Regular sub-classification types (Children vs. Adults) */
export type RegularSubClassification = "Children" | "Adults";

export const REGULAR_SUB_CLASSIFICATIONS: {
  value: RegularSubClassification;
  label: string;
  description: string;
}[] = [
  {
    value: "Children",
    label: "Children (ህፃናት)",
    description: "ቅድመ መደበኛ through ስድስተኛ ክፍል, ሰባተኛ ክፍል ጥዋት, ስምንተኛ ክፍል ጥዋት",
  },
  {
    value: "Adults",
    label: "Adults (አዋቂዎች)",
    description: "ሰባተኛ ክፍል ከሰዓት, ስምንተኛ ክፍል ከሰዓት, ዘጠነኛ ክፍል through አስራ ሁለተኛ ክፍል",
  },
];

/** Check if a canonical grade belongs to a specific regular sub-classification. */
export function isGradeInSubClassification(
  grade: string,
  sub: RegularSubClassification,
): boolean {
  const def = GRADE_DEFINITIONS.find((g) => g.value === grade);
  if (!def) return false;
  return def.classificationGroup === sub;
}

/** Department scope names */
export type DepartmentName = "Education" | "HR";
export const DEPARTMENTS: DepartmentName[] = ["Education", "HR"];

/** Student import integrity statuses */
export type StudentImportStatus =
  | "completed"
  | "pending_review"
  | "quarantined"
  | "cancelled";

export const ROLE_VALUES = [
  { value: "Attendance Facilitator", label: "Attendance Facilitator" },
  { value: "Education Facilitator", label: "Education Facilitator" },
];

/** Student classification types */
export type StudentClassification =
  | "Regular"
  | "Extension"
  | "SignLanguage"
  | "Summer"
  | "begena";

export const STUDENT_CLASSIFICATIONS: {
  value: StudentClassification;
  label: string;
  description: string;
}[] = [
  {
    value: "Regular",
    label: "Regular",
    description: "Standard Sunday school classes",
  },
  {
    value: "Extension",
    label: "Extension",
    description: "First Sunday of every month (Ethiopian calendar) except 13th",
  },
  {
    value: "SignLanguage",
    label: "Sign Language",
    description: "Every Sunday with sign language support",
  },
  {
    value: "Summer",
    label: "Summer Class",
    description: "Summer session classes",
  },
  {
    value: "begena",
    label: "BeGena",
    description: "BeGena class - 6 month program",
  },
];

/** Attendance schedule for each classification */
export const CLASSIFICATION_SCHEDULE: Record<StudentClassification, string> = {
  Regular: "Every Sunday",
  Extension: "First Sunday of every month (except 13th)",
  SignLanguage: "Every Sunday (with sign language)",
  Summer: "Summer session schedule",
  begena: "BeGena session schedule",
};

export const schools = [
  "ሀና",
  "ሀፒ ቪሌጄ",
  "ሂልሳይድ",
  "ህዳሴ",
  "ሆም ላንድ",
  "ሊዜም",
  "መሪ",
  "ሚሽን",
  "ማርቭል",
  "ሜሪኦን",
  "ምስራቅ",
  "ሰላም",
  "ሳንፎርድ",
  "ሳፋሪ",
  "ስኩል ኦፍ ቱምሮ",
  "ሮፋም",
  "ሽቡአጆርሳ",
  "ቅኔ",
  "ቅዱስ ሚካኤል",
  "ቅድስት ሬዛ",
  "በሻሌ",
  "ቤስት",
  "ቦሌ አዲስ",
  "ነዋይ",
  "ኒሺኒ ሆፕ",
  "ኒው ሰንላይት",
  "ናዝሬት",
  "አቡነ ጎርጎርዮስ",
  "አንድነት",
  "ኢትዮ ፓረንት",
  "እርግብ",
  "ኦዞን",
  "ኪዳነ ምሕረት",
  "ኪፓስ",
  "ካራሎ",
  "ወንድይራድ",
  "ውለታ",
  "የኒፎርም",
  "ያንግሩት",
  "ዳይመንድ",
  "ዴሊቨራንስ",
  "ጂባ",
  "ጊብሰን",
  "ግሎሪ",
  "ጽዮን ማርያም",
  "ፋውንቴን",
  "ፌርዌይ",
  "ፓንቶ ኮርቶር",
  "ፓንቶክራቶን",
  "ቪዥን",
  "ኤልቤተል",
  "ስላሴ ካቴድራል",
  "ሚሸን",
  "72",
  "ራዕይ",
  "ቤዛ",
  "ቡርቃ ቦሬ",
  "ሚካኤል",
  "ኤደን",
  "ፊውቸር የዝ",
  "Other",
].map((school) => ({ value: school, label: school }));

export const addresses = [
  "ጥቁር አባይ/ሚካኤል ጀርባ አካባቢ",
  "ሲቪል ሰርቪስ አካባቢ",
  "ወንድይራድ ት/ቤት አካባቢ",
  "ታቦት ማደሪያ/ኮተቤ ኮሌጅ አካባቢ",
  "ወሰን/አቅም ግንባታ አካባቢ",
  "አልታድ (ፊጋ) አካባቢ",
  "ሴፍ የመኖሪያ ቤቶች አካባቢ",
  "የተባበሩት አካባቢ",
  "ሰሚት አካባቢ",
  "ሲኤምሲ",
  "መሪ",
  "ላምበረት",
  "02",
  "ሰባ ሁለት",
  "ኢትዮ ዋልስ",
  "ሎቄ",
  "ኢትዮ ዊልስ",
  "አቤም",
  "ጣፎ",
  "ሰአሊተ ምሕረት",
  "አያት",
  "ካራ",
  "አባዶ",
  "Other",
].map((address) => ({ value: address, label: address }));
