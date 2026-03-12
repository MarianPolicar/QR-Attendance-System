import { 
  collection, 
  addDoc, 
  getDocs, 
  doc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy,
  Timestamp 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Event, StudentFine } from './firebaseService';
import { getLSGAccounts, getEventsForLSG, getEventsForSSG, createEvent, getStudentFines, createStudentFine, assignFinesForMissedEvent, assignFinesForMissedSession, closeEventAttendance, isAttendanceClosed, reopenEventAttendance, getAttendanceLogs, isAttendanceReopened } from './firebaseService';

export type { Event, StudentFine };
export { getLSGAccounts, getEventsForLSG, getEventsForSSG, createEvent, getStudentFines, createStudentFine, assignFinesForMissedEvent, assignFinesForMissedSession, closeEventAttendance, isAttendanceClosed, reopenEventAttendance, getAttendanceLogs, isAttendanceReopened };

// Save event to Firebase
export const saveEventToFirebase = async (eventData: Omit<Event, 'id' | 'createdAt'>) => {
  try {
    console.log('saveEventToFirebase called with:', eventData);
    const eventId = await createEvent({
      ...eventData,
      createdBy: eventData.createdBy || 'admin',
      assignedLSGs: eventData.assignedLSGs || [],
      role: eventData.role || 'LSG' // Default to LSG for backward compatibility
    });
    console.log('Event created successfully with ID:', eventId);
    return eventId;
  } catch (error) {
    console.error('Error saving event to Firebase:', error);
    console.error('Error details:', error);
    throw error;
  }
};

// Update event in Firebase
export const updateEventInFirebase = async (eventId: string, eventData: Partial<Event>) => {
  try {
    const eventRef = doc(db, 'events', eventId);
    await updateDoc(eventRef, eventData);
    return eventId;
  } catch (error) {
    console.error('Error updating event in Firebase:', error);
    throw error;
  }
};

// Delete event from Firebase
export const deleteEventFromFirebase = async (eventId: string) => {
  try {
    // First, delete all fines associated with this event
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('eventId', '==', eventId)
    );
    const finesSnapshot = await getDocs(finesQuery);
    
    // Delete all fines in parallel
    const deleteFinePromises = finesSnapshot.docs.map(fineDoc => 
      deleteDoc(doc(db, 'studentFines', fineDoc.id))
    );
    await Promise.all(deleteFinePromises);
    
    // Then delete the event
    const eventRef = doc(db, 'events', eventId);
    await deleteDoc(eventRef);
  } catch (error) {
    console.error('Error deleting event from Firebase:', error);
    throw error;
  }
};

// Get all events from Firebase
export const getAllEventsFromFirebase = async () => {
  try {
    const q = query(collection(db, 'events'), orderBy('date', 'desc'));
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as Event[];
  } catch (error) {
    console.error('Error fetching events from Firebase:', error);
    return [];
  }
};