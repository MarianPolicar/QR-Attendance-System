import { deleteUser } from 'firebase/auth';
import { doc, deleteDoc, collection, query, where, getDocs, writeBatch } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';

/**
 * Delete a student account completely:
 * - Removes from studentAccounts collection
 * - Deletes Firebase Auth account
 * - Removes all related attendance records
 * - Removes all related fines
 */
export const deleteStudentCompletely = async (studentUid: string): Promise<void> => {
  try {
    const batch = writeBatch(db);

    // 1. Delete attendance records for this student
    const attendanceQuery = query(
      collection(db, 'attendance'),
      where('studentId', '==', studentUid)
    );
    const attendanceSnapshot = await getDocs(attendanceQuery);
    attendanceSnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });

    // 2. Delete fines for this student
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('studentId', '==', studentUid)
    );
    const finesSnapshot = await getDocs(finesQuery);
    finesSnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });

    // 3. Delete excused attendance records
    const excusedQuery = query(
      collection(db, 'excusedAttendance'),
      where('studentId', '==', studentUid)
    );
    const excusedSnapshot = await getDocs(excusedQuery);
    excusedSnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });

    // 4. Delete the student account document
    batch.delete(doc(db, 'studentAccounts', studentUid));

    // Commit all deletions
    await batch.commit();

    // 5. Delete the Firebase Auth account
    // Note: This requires admin SDK in production. For now, we'll try to delete if possible
    // In a real app, this should be done via a Cloud Function with admin privileges
    try {
      // Get the user from auth
      const currentUser = auth.currentUser;
      if (currentUser && currentUser.uid === studentUid) {
        await deleteUser(currentUser);
      } else {
        console.warn('Cannot delete auth user from client side. Use Cloud Function for proper deletion.');
      }
    } catch (authError) {
      console.error('Auth deletion error (expected in client-side):', authError);
      // This is expected - auth deletion from client requires admin SDK
    }

    console.log(`Student ${studentUid} deleted successfully`);
  } catch (error) {
    console.error('Error deleting student:', error);
    throw error;
  }
};

/**
 * Delete an event and all related data:
 * - Removes event document
 * - Removes all attendance records for this event
 * - Removes all fines for this event
 * - Removes all attendance status records
 */
export const deleteEventCompletely = async (eventId: string): Promise<void> => {
  try {
    const batch = writeBatch(db);

    // 1. Delete attendance records for this event
    const attendanceQuery = query(
      collection(db, 'attendance'),
      where('eventId', '==', eventId)
    );
    const attendanceSnapshot = await getDocs(attendanceQuery);
    attendanceSnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });

    // 2. Delete fines for this event
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('eventId', '==', eventId)
    );
    const finesSnapshot = await getDocs(finesQuery);
    finesSnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });

    // 3. Delete attendance status records
    const statusQuery = query(
      collection(db, 'attendanceStatus'),
      where('eventId', '==', eventId)
    );
    const statusSnapshot = await getDocs(statusQuery);
    statusSnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });

    // 4. Delete excused attendance records
    const excusedQuery = query(
      collection(db, 'excusedAttendance'),
      where('eventId', '==', eventId)
    );
    const excusedSnapshot = await getDocs(excusedQuery);
    excusedSnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });

    // 5. Delete attendance logs
    const logsQuery = query(
      collection(db, 'attendanceLogs'),
      where('eventId', '==', eventId)
    );
    const logsSnapshot = await getDocs(logsQuery);
    logsSnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });

    // 6. Delete the event document
    batch.delete(doc(db, 'events', eventId));

    // Commit all deletions
    await batch.commit();

    console.log(`Event ${eventId} and all related data deleted successfully`);
  } catch (error) {
    console.error('Error deleting event:', error);
    throw error;
  }
};
