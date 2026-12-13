export interface MobileUser {
  id: string;
  email: string;
  name: string;
  role: string;
  grade?: string | string[];
}

export interface StudentRecord {
  id: string;
  uniqueId: string;
  firstName: string;
  fatherName: string;
  grade: string;
  academicYear: string;
  sex: string;
}

export interface AttendanceRecord {
  id?: number;
  studentId: string;
  date: string;
  present: boolean;
  hasPermission: boolean;
  reason: string;
  markedBy: string;
  timestamp: string;
}

export interface AppSettings {
  serverUrl: string;
  token: string;
  userJson: string;
}
