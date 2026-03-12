
import { 
  collection, 
  addDoc, 
  getDocs, 
  doc, 
  setDoc,
  updateDoc, 
  deleteDoc,
  query, 
  where,
  Timestamp,
  getCountFromServer,
  getDoc
} from 'firebase/firestore';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, deleteUser, updateEmail, updatePassword, signOut } from 'firebase/auth';
import { auth, db, secondaryAuth } from '../lib/firebase';
import { AdminAccount, CreateAdminRequest } from '../types/admin';

export const adminService = {
  // Get count of all admin accounts
  getAdminCount: async (): Promise<number> => {
    try {
      console.log('Getting admin count...');
      console.log('Current user:', auth.currentUser?.email);
      
      const q = query(collection(db, 'users'), where('role', 'in', ['admin', 'dean', 'lsg', 'dsas']));
      const snapshot = await getCountFromServer(q);
      const count = snapshot.data().count;
      console.log('Admin count retrieved:', count);
      return count;
    } catch (error: any) {
      console.error('Error getting admin count:', error);
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      
      // If it's a permission error, return 0 instead of throwing
      if (error.code === 'permission-denied') {
        console.log('Permission denied - returning 0 for admin count');
        return 0;
      }
      
      throw error;
    }
  },

  // Get list of all admin accounts
  getAllAdmins: async (): Promise<AdminAccount[]> => {
    try {
      console.log('Getting all admins...');
      console.log('Current user:', auth.currentUser?.email);
      console.log('Current user UID:', auth.currentUser?.uid);
      
      const q = query(collection(db, 'users'), where('role', 'in', ['admin', 'dean', 'lsg', 'dsas']));
      const querySnapshot = await getDocs(q);
      
      const admins = querySnapshot.docs.map(doc => {
        const data = doc.data();
        console.log('Admin document:', { id: doc.id, data });
        
        return {
          id: doc.id,
          name: data.name || 'Unknown',
          email: data.email || 'No email',
          role: data.adminRole || 'SSG', // Map admin role to display role
          schoolYear: data.schoolYear || 'N/A',
          status: data.status || 'Active',
          createdAt: data.createdAt?.toDate?.()?.toISOString()?.split('T')[0] || new Date().toISOString().split('T')[0]
        };
      });
      
      console.log('Retrieved admins:', admins);
      return admins;
    } catch (error: any) {
      console.error('Error getting admins:', error);
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      
      // If it's a permission error, return empty array instead of throwing
      if (error.code === 'permission-denied') {
        console.log('Permission denied - returning empty array for admins');
        return [];
      }
      
      throw error;
    }
  },

  // Update admin status
  updateAdminStatus: async (id: string, status: 'Active' | 'Inactive'): Promise<AdminAccount> => {
    try {
      console.log('Updating admin status:', { id, status });
      console.log('Current user:', auth.currentUser?.email);
      
      const adminRef = doc(db, 'users', id);
      await updateDoc(adminRef, { status });
      
      // Return updated admin data
      const admins = await adminService.getAllAdmins();
      const updatedAdmin = admins.find(admin => admin.id === id);
      if (!updatedAdmin) {
        throw new Error('Admin not found after update');
      }
      console.log('Admin status updated successfully');
      return updatedAdmin;
    } catch (error: any) {
      console.error('Error updating admin status:', error);
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      throw error;
    }
  },

  // Create new admin account
  createAdmin: async (adminData: CreateAdminRequest & { password: string }): Promise<AdminAccount> => {
    try {
      console.log('Creating admin account:', { ...adminData, password: '[HIDDEN]' });
      console.log('Current user before creation:', auth.currentUser?.email);
      
      // Store current user info
      const currentUser = auth.currentUser;
      console.log('Stored current user:', currentUser?.email);
      
      // Create Firebase Auth account with provided password
      const userCredential = await createUserWithEmailAndPassword(secondaryAuth, adminData.email, adminData.password);
      const firebaseUser = userCredential.user;
      
      console.log('Firebase user created:', firebaseUser.uid);
      console.log('Auth current user after creation:', auth.currentUser?.email);
      
      // Create user document in Firestore
      const userData = {
        name: adminData.name,
        email: adminData.email,
        role: adminData.role === 'Dean' ? 'dean' : adminData.role === 'LSG' ? 'lsg' : adminData.role === 'DSAS' ? 'dsas' : 'admin', // Map to system roles
        adminRole: adminData.role, // Keep original role for display
        schoolYear: adminData.schoolYear,
        status: 'Active',
        createdAt: Timestamp.now(),
        requirePasswordChange: false, // Don't require password change since Super Admin set it
        uid: firebaseUser.uid, // Store the Firebase Auth UID
        ...(adminData.departmentId && { departmentId: adminData.departmentId }) // Add departmentId for LSG
      };
      
      console.log('Attempting to create Firestore document with data:', userData);
      
      // Add the document to Firestore using Firebase UID as document ID
      const docRef = doc(db, 'users', firebaseUser.uid);
      await setDoc(docRef, userData);
      console.log('User document created successfully with ID:', firebaseUser.uid);
      
      // Sign back in as the original user if there was one
      if (currentUser && currentUser.email === 'rtoquero@ndkc.edu.ph') {
        console.log('Attempting to sign back in as owner...');
        // For owner, we don't need to sign back in since it's a bypass
        console.log('Owner bypass - no need to re-authenticate');
      }
      
      return {
        id: firebaseUser.uid,
        name: adminData.name,
        email: adminData.email,
        role: adminData.role,
        schoolYear: adminData.schoolYear,
        status: 'Active',
        createdAt: new Date().toISOString().split('T')[0],
        departmentId: adminData.departmentId
      };
    } catch (error: any) {
      console.error('Error creating admin:', error);
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      console.error('Error stack:', error.stack);
      
      // Handle specific Firebase Auth errors
      if (error.code === 'auth/email-already-in-use') {
        throw new Error('An account with this email already exists');
      } else if (error.code === 'auth/invalid-email') {
        throw new Error('Invalid email address');
      } else if (error.code === 'auth/weak-password') {
        throw new Error('Password is too weak');
      } else if (error.code === 'permission-denied') {
        throw new Error('Permission denied. Please check Firestore security rules.');
      }
      
      throw new Error(error.message || 'Failed to create admin account');
    }
  },

  // Delete admin account permanently
  deleteAdmin: async (id: string): Promise<void> => {
    try {
      console.log('Deleting admin account:', id);
      console.log('Current user:', auth.currentUser?.email);
      
      // Delete the user document from Firestore
      const adminRef = doc(db, 'users', id);
      await deleteDoc(adminRef);
      
      console.log('Admin account deleted successfully from Firestore');
      
      // Note: We cannot delete Firebase Auth users from client-side code for security reasons
      // The Firebase Auth account will remain but will be inaccessible since the Firestore document is deleted
      
    } catch (error: any) {
      console.error('Error deleting admin:', error);
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      
      if (error.code === 'permission-denied') {
        throw new Error('Permission denied. You do not have permission to delete admin accounts.');
      }
      
      throw new Error(error.message || 'Failed to delete admin account');
    }
  },

  // Update admin details (name, email, role, department)
  updateAdminDetails: async (
    id: string, 
    updates: { 
      name?: string; 
      email?: string; 
      role?: 'Dean' | 'SSG' | 'LSG' | 'DSAS';
      departmentId?: number;
    }
  ): Promise<AdminAccount> => {
    try {
      console.log('Updating admin details:', { id, updates });
      
      const adminRef = doc(db, 'users', id);
      const updateData: any = {};
      
      if (updates.name) updateData.name = updates.name;
      if (updates.email) updateData.email = updates.email;
      if (updates.role) {
        updateData.adminRole = updates.role;
        // Map role to internal role format
        updateData.role = updates.role === 'Dean' ? 'dean' : 
                          updates.role === 'LSG' ? 'lsg' : 
                          updates.role === 'DSAS' ? 'dsas' : 'admin';
      }
      if (updates.departmentId !== undefined) {
        updateData.departmentId = updates.departmentId;
      }
      
      await updateDoc(adminRef, updateData);
      
      // Return updated admin data
      const admins = await adminService.getAllAdmins();
      const updatedAdmin = admins.find(admin => admin.id === id);
      if (!updatedAdmin) {
        throw new Error('Admin not found after update');
      }
      console.log('Admin details updated successfully');
      return updatedAdmin;
    } catch (error: any) {
      console.error('Error updating admin details:', error);
      throw new Error(error.message || 'Failed to update admin details');
    }
  },

  // Store temporary password for admin (for display purposes only)
  // Note: This is NOT secure for production - passwords should never be stored in plaintext
  // This is only for demonstration as requested by the user
  storeTemporaryPassword: async (adminId: string, password: string): Promise<void> => {
    try {
      const adminRef = doc(db, 'users', adminId);
      await updateDoc(adminRef, {
        temporaryPassword: password,
        passwordSetAt: Timestamp.now()
      });
    } catch (error: any) {
      console.error('Error storing temporary password:', error);
      throw new Error(error.message || 'Failed to store password');
    }
  },

  // Get temporary password (for viewing only)
  getTemporaryPassword: async (adminId: string): Promise<string | null> => {
    try {
      const adminRef = doc(db, 'users', adminId);
      const adminDoc = await getDocs(query(collection(db, 'users'), where('__name__', '==', adminId)));
      
      if (adminDoc.empty) {
        return null;
      }
      
      const data = adminDoc.docs[0].data();
      return data.temporaryPassword || null;
    } catch (error: any) {
      console.error('Error getting temporary password:', error);
      return null;
    }
  }
};
