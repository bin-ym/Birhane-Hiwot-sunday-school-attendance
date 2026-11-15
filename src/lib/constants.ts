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
  { value: "ሰባተኛ ክፍል ጥዋት", label: "ሰባተኛ ክፍል ጥዋት · 7-1", number: 7, stream: "7-1", amharicName: "ሰባተኛ ክፍል ጥዋት", classificationGroup: "Children" },
  { value: "ሰባተኛ ክፍል ከሰዓት", label: "ሰባተኛ ክፍል ከሰዓት · 7-2", number: 7, stream: "7-2", amharicName: "ሰባተኛ ክፍል ከሰዓት", classificationGroup: "Adults" },
  { value: "ስምንተኛ ክፍል ጥዋት", label: "ስምንተኛ ክፍል ጥዋት · 8-1", number: 8, stream: "8-1", amharicName: "ስምንተኛ ክፍል ጥዋት", classificationGroup: "Children" },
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

/** Look up the numeric grade for an Amharic grade name across all classifications. */
export function getGradeNumberByName(gradeName: string): number {
  if (gradeName === "1ኛ ዓመት") return 1;
  if (gradeName === "2ኛ ዓመት") return 2;
  if (gradeName === "ምልክት ቋንቋ") return 1;
  if (gradeName === "በገና") return 1;
  if (gradeName === "ስምንተኛ ክፍል") return 8; // Legacy unsuffixed Grade 8 compatibility
  return GRADE_OPTIONS.find((g) => g.value === gradeName)?.number ?? 0;
}

/** Look up the display label for an Amharic grade name across all classifications. */
export function getGradeLabel(gradeName: string): string {
  if (gradeName === "1ኛ ዓመት") return "1ኛ ዓመት · Level 1";
  if (gradeName === "2ኛ ዓመት") return "2ኛ ዓመት · Level 2";
  if (gradeName === "ምልክት ቋንቋ") return "ምልክት ቋንቋ · Sign Language Class";
  if (gradeName === "በገና") return "በገና · BeGena";
  if (gradeName === "ስምንተኛ ክፍል") return "ስምንተኛ ክፍል · Grade 8 (Legacy)";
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
