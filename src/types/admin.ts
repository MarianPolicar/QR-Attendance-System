
export interface AdminAccount {
  id: string;
  name: string;
  email: string;
  role: 'Dean' | 'SSG' | 'LSG' | 'DSAS';
  schoolYear: string;
  status: 'Active' | 'Inactive';
  createdAt: string;
  departmentId?: number;
}

export interface CreateAdminRequest {
  name: string;
  email: string;
  role: 'Dean' | 'SSG' | 'LSG' | 'DSAS';
  schoolYear: string;
  password: string;
  departmentId?: number;
}

// Extended user type for Firebase storage
export interface FirebaseUser {
  uid: string;
  name: string;
  email: string;
  role: 'admin' | 'dean' | 'student' | 'owner' | 'lsg';
  adminRole?: 'Dean' | 'SSG' | 'LSG' | 'DSAS';
  schoolYear?: string;
  status: 'Active' | 'Inactive';
  createdAt: any; // Firestore Timestamp
  requirePasswordChange?: boolean;
  departmentId?: number;
}
