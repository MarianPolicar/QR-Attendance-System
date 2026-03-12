
import React, { createContext, useContext, useState, useEffect } from 'react';
import { 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  User as FirebaseUser
} from 'firebase/auth';
import { doc, getDoc, query, collection, where, getDocs, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export interface User {
  id: string;
  email: string;
  role: 'student' | 'admin' | 'owner' | 'dean' | 'lsg' | 'dsas';
  name: string;
  schoolId?: string;
  avatar?: string;
  adminRole?: string;
  schoolYear?: string;
  requirePasswordChange?: boolean;
  departmentId?: number;
}

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string, role: 'student' | 'admin' | 'owner' | 'dean' | 'lsg' | 'dsas') => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    console.log('Setting up auth state listener...');
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: FirebaseUser | null) => {
      console.log('Auth state changed:', firebaseUser?.email || 'No user');
      
      if (firebaseUser) {
        try {
          console.log('Fetching user document for UID:', firebaseUser.uid);
          
          // Check if this is the owner account
          if (firebaseUser.email === 'rtoquero@ndkc.edu.ph') {
            console.log('Owner account detected - setting owner user');
            setUser({
              id: firebaseUser.uid,
              email: firebaseUser.email,
              role: 'owner',
              name: 'System Owner',
              avatar: undefined
            });
            setIsLoading(false);
            return;
          }
          
          // First try to find user in users collection by UID field
          let q = query(collection(db, 'users'), where('uid', '==', firebaseUser.uid));
          let querySnapshot = await getDocs(q);
          
          let userData = null;
          let docId = null;
          
          if (!querySnapshot.empty) {
            const userDoc = querySnapshot.docs[0];
            userData = userDoc.data();
            docId = userDoc.id;
            console.log('User document found in users collection by UID:', userData);
          } else {
            // Fallback: try to find by document ID in users collection
            const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
            if (userDoc.exists()) {
              userData = userDoc.data();
              docId = firebaseUser.uid;
              console.log('User document found in users collection by doc ID:', userData);
            } else {
              // If not found in users, try studentAccounts collection
              console.log('Not found in users collection, trying studentAccounts...');
              const studentDoc = await getDoc(doc(db, 'studentAccounts', firebaseUser.uid));
              if (studentDoc.exists()) {
                userData = studentDoc.data();
                docId = firebaseUser.uid;
                console.log('Student document found in studentAccounts collection:', userData);
              }
            }
          }
          
          if (userData) {
            // Ensure a canonical users/{uid} document exists for security rules (isDean/isDSAS)
            try {
              const canonicalRef = doc(db, 'users', firebaseUser.uid);
              const canonicalSnap = await getDoc(canonicalRef);
              const roleRaw = (userData.role ?? '').toString();
              const adminRoleRaw = (userData.adminRole ?? '').toString();
              const normalizedData = {
                ...userData,
                uid: firebaseUser.uid,
                role: roleRaw ? roleRaw.toLowerCase() : undefined,
                adminRole: adminRoleRaw
                  ? (adminRoleRaw.toLowerCase() === 'dean'
                      ? 'Dean'
                      : adminRoleRaw.toLowerCase() === 'ssg'
                        ? 'SSG'
                        : userData.adminRole)
                  : undefined,
                status: userData.status ?? 'Active',
              } as any;
              await setDoc(canonicalRef, normalizedData, { merge: true });
            } catch (e) {
              console.warn('Failed to ensure users/{uid} doc:', e);
            }

            // Check if account is active
            if (userData.status === 'Inactive') {
              console.error('Account is inactive');
              await signOut(auth);
              setUser(null);
              setIsLoading(false);
              return;
            }

            setUser({
              id: docId,
              email: firebaseUser.email || '',
              role: userData.role || 'student',
              name: userData.name,
              schoolId: userData.schoolId,
              avatar: userData.avatar,
              adminRole: userData.adminRole,
              schoolYear: userData.schoolYear,
              requirePasswordChange: userData.requirePasswordChange,
              departmentId: userData.departmentId
            });
          } else {
            console.error('User document not found for UID:', firebaseUser.uid);
            setUser(null);
          }
        } catch (error) {
          console.error('Error fetching user data:', error);
          setUser(null);
        }
      } else {
        console.log('No authenticated user');
        setUser(null);
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const login = async (email: string, password: string, role: 'student' | 'admin' | 'owner' | 'dean' | 'lsg' | 'dsas'): Promise<{ success: boolean; error?: string }> => {
    console.log('Attempting login with:', { email, role });
    setIsLoading(true);
    
    try {
      console.log('Calling signInWithEmailAndPassword...');
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const firebaseUser = userCredential.user;
      
      console.log('Firebase authentication successful for:', firebaseUser.email);
      console.log('User UID:', firebaseUser.uid);
      
      // Check if this is the owner account
      if (role === 'owner' && email === 'rtoquero@ndkc.edu.ph') {
        console.log('Owner login successful - email matches and role is owner');
        setUser({
          id: firebaseUser.uid,
          email: firebaseUser.email || '',
          role: 'owner',
          name: 'System Owner',
          avatar: undefined
        });
        setIsLoading(false);
        return { success: true };
      }
      
      // Get user document from Firestore to verify role
      console.log('Fetching user document from Firestore...');
      
      // Check the appropriate collection based on role
      let userData: any = null;
      let docId: string | null = null;
      
      if (role === 'student') {
        // For students, check studentAccounts collection
        console.log('Checking studentAccounts collection for student...');
        const studentDoc = await getDoc(doc(db, 'studentAccounts', firebaseUser.uid));
        if (studentDoc.exists()) {
          userData = studentDoc.data();
          docId = firebaseUser.uid;
          console.log('Student document found in studentAccounts collection:', userData);
        }
      } else {
        // For admin/dean/owner/lsg, check users collection
        console.log('Checking users collection for admin/dean...');
        // First try to find user by UID field
        const q = query(collection(db, 'users'), where('uid', '==', firebaseUser.uid));
        const querySnapshot = await getDocs(q);
        
        if (!querySnapshot.empty) {
          const userDoc = querySnapshot.docs[0];
          userData = userDoc.data();
          docId = userDoc.id;
          console.log('User document found in users collection by UID:', userData);
        } else {
          // Fallback: try to find by document ID (for backward compatibility)
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            userData = userDoc.data();
            docId = firebaseUser.uid;
            console.log('User document found in users collection by doc ID:', userData);
          }
        }
      }
      
      if (userData) {
        console.log('User document data:', userData);
        console.log('Expected role:', role, 'Actual role:', userData.role);
        
        // Ensure a canonical users/{uid} document exists for security rules (isDean/isDSAS)
        try {
          const canonicalRef = doc(db, 'users', firebaseUser.uid);
          const canonicalSnap = await getDoc(canonicalRef);
          const roleRaw = (userData.role ?? '').toString();
          const adminRoleRaw = (userData.adminRole ?? '').toString();
          const normalizedData = {
            ...userData,
            uid: firebaseUser.uid,
            role: roleRaw ? roleRaw.toLowerCase() : undefined,
            adminRole: adminRoleRaw
              ? (adminRoleRaw.toLowerCase() === 'dean'
                  ? 'Dean'
                  : adminRoleRaw.toLowerCase() === 'ssg'
                    ? 'SSG'
                    : userData.adminRole)
              : undefined,
            status: userData.status ?? 'Active',
          } as any;
          await setDoc(canonicalRef, normalizedData, { merge: true });
        } catch (e) {
          console.warn('Failed to ensure users/{uid} doc:', e);
        }
        
        // Check if account is active
        if (userData.status === 'Inactive') {
          console.error('Account is inactive');
          await signOut(auth);
          setIsLoading(false);
          return { success: false, error: 'Your account is inactive. Please contact the administrator.' };
        }
        
        // Check role compatibility - strict role matching for SSG and Dean accounts
        let isRoleCompatible = false;
        let derivedRole: any = userData.role;
        
        if (role === 'student') {
          // Student accounts stored in studentAccounts may not have 'role' field
          isRoleCompatible = true;
          derivedRole = 'student';
        } else if (role === 'admin') {
          // For admin login, accept both 'admin' (SSG) and 'dean' roles
          isRoleCompatible = userData.role === 'admin' || userData.role === 'dean';
        } else if (role === 'lsg') {
          // For LSG login, accept 'lsg' role
          isRoleCompatible = userData.role === 'lsg';
        } else if (role === 'dsas') {
          // For DSAS login, accept 'dsas' role
          isRoleCompatible = userData.role === 'dsas';
        } else {
          // For other roles, require exact match
          isRoleCompatible = userData.role === role;
        }
        
        if (isRoleCompatible) {
          console.log('Role is compatible, setting user...');
          setUser({
            id: docId!,
            email: firebaseUser.email || '',
            role: (role === 'student' ? 'student' : (derivedRole || userData.role)),
            name: userData.name,
            schoolId: userData.schoolId,
            avatar: userData.avatar,
            adminRole: userData.adminRole,
            schoolYear: userData.schoolYear,
            requirePasswordChange: userData.requirePasswordChange,
            departmentId: userData.departmentId
          });
          setIsLoading(false);
          return { success: true };
        } else {
          console.error('Role mismatch - Expected:', role, 'Got:', userData.role);
          // Role mismatch
          await signOut(auth);
          setIsLoading(false);
          return { success: false, error: `Role mismatch. You tried to login as "${role}" but your account role is "${userData.role}".` };
        }
      } else {
        console.error('User document does not exist in Firestore for UID:', firebaseUser.uid);
        // User document doesn't exist
        await signOut(auth);
        setIsLoading(false);
        return { success: false, error: 'No account profile found. Please contact the administrator.' };
      }
    } catch (error: any) {
      console.error('Login error:', error);
      setIsLoading(false);
      const code = error?.code as string | undefined;
      let message = 'Login failed. Please check your email and password and try again.';
      if (code === 'auth/invalid-email') message = 'Invalid email format.';
      else if (code === 'auth/user-not-found') message = 'No user found with this email address.';
      else if (code === 'auth/wrong-password') message = 'Incorrect password. Please try again.';
      else if (code === 'auth/too-many-requests') message = 'Too many attempts. Please wait and try again later.';
      return { success: false, error: message };
    }
  };

  const logout = async () => {
    try {
      console.log('Logging out...');
      await signOut(auth);
      setUser(null);
      console.log('Logout successful');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};
