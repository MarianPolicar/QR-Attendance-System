import { 
  collection, 
  addDoc, 
  getDocs, 
  query, 
  where, 
  Timestamp,
  writeBatch,
  doc
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Event, StudentFine } from './firebaseService';

// Archive metadata structure
export interface ArchiveMetadata {
  id?: string;
  eventId: string;
  eventName: string;
  academicYear: string;
  archivedBy: string;
  archivedByRole?: string;
  archivedAt: Timestamp;
  downloadURL: string;
  fileSize?: number;
  recordCounts: {
    attendance: number;
    fines: number;
    excuses: number;
  };
}

// Archive data structure
interface ArchiveData {
  eventDetails: any;
  attendance: any[];
  fines: any[];
  excuses: any[];
  attendanceStatus: any[];
  attendanceLogs: any[];
}

/**
 * Export event data for archiving
 */
export const exportEventData = async (eventId: string): Promise<ArchiveData> => {
  try {
    console.log('📦 Exporting data for event:', eventId);

    // Get event details
    const eventDoc = await getDocs(query(collection(db, 'events'), where('__name__', '==', eventId)));
    const eventDetails = eventDoc.docs[0]?.data() || {};

    // Get attendance records
    const attendanceQuery = query(collection(db, 'attendance'), where('eventId', '==', eventId));
    const attendanceSnapshot = await getDocs(attendanceQuery);
    const attendance = attendanceSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Get fines
    const finesQuery = query(collection(db, 'studentFines'), where('eventId', '==', eventId));
    const finesSnapshot = await getDocs(finesQuery);
    const fines = finesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Get excused attendance
    const excusesQuery = query(collection(db, 'excusedAttendance'), where('eventId', '==', eventId));
    const excusesSnapshot = await getDocs(excusesQuery);
    const excuses = excusesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Get attendance status
    const statusQuery = query(collection(db, 'attendanceStatus'), where('eventId', '==', eventId));
    const statusSnapshot = await getDocs(statusQuery);
    const attendanceStatus = statusSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Get attendance logs
    const logsQuery = query(collection(db, 'attendanceLogs'), where('eventId', '==', eventId));
    const logsSnapshot = await getDocs(logsQuery);
    const attendanceLogs = logsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    console.log('✅ Data exported:', {
      attendance: attendance.length,
      fines: fines.length,
      excuses: excuses.length
    });

    return {
      eventDetails: { id: eventId, ...eventDetails },
      attendance,
      fines,
      excuses,
      attendanceStatus,
      attendanceLogs
    };
  } catch (error) {
    console.error('❌ Error exporting event data:', error);
    throw new Error('Failed to export event data');
  }
};

/**
 * Upload archive to cPanel server
 */
export const uploadArchiveToCPanel = async (
  eventId: string,
  eventName: string,
  academicYear: string,
  archiveData: ArchiveData,
  cpanelEndpoint: string = 'https://ndkcattendance.com/api/upload_archive.php'
): Promise<{ success: boolean; path: string; message?: string }> => {
  try {
    console.log('📤 Uploading archive to cPanel...', {
      endpoint: cpanelEndpoint,
      eventId,
      eventName,
      academicYear,
      recordCounts: {
        attendance: archiveData.attendance.length,
        fines: archiveData.fines.length,
        excuses: archiveData.excuses.length
      }
    });

    const formData = new FormData();
    formData.append('academicYear', academicYear);
    formData.append('eventId', eventId);
    formData.append('eventName', eventName);
    
    // Append JSON files as blobs
    formData.append('eventDetails', new Blob([JSON.stringify(archiveData.eventDetails, null, 2)], { 
      type: 'application/json' 
    }), 'eventDetails.json');
    
    formData.append('attendance', new Blob([JSON.stringify(archiveData.attendance, null, 2)], { 
      type: 'application/json' 
    }), 'attendance.json');
    
    formData.append('fines', new Blob([JSON.stringify(archiveData.fines, null, 2)], { 
      type: 'application/json' 
    }), 'fines.json');
    
    formData.append('excuses', new Blob([JSON.stringify(archiveData.excuses, null, 2)], { 
      type: 'application/json' 
    }), 'excuses.json');

    formData.append('attendanceStatus', new Blob([JSON.stringify(archiveData.attendanceStatus, null, 2)], { 
      type: 'application/json' 
    }), 'attendanceStatus.json');

    formData.append('attendanceLogs', new Blob([JSON.stringify(archiveData.attendanceLogs, null, 2)], { 
      type: 'application/json' 
    }), 'attendanceLogs.json');

    console.log('📡 Sending request to:', cpanelEndpoint);

    const response = await fetch(cpanelEndpoint, {
      method: 'POST',
      body: formData,
      mode: 'cors'
    });

    console.log('📥 Response status:', response.status, response.statusText);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Server error response:', errorText);
      throw new Error(`Server returned ${response.status}: ${errorText || response.statusText}`);
    }

    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      const responseText = await response.text();
      console.error('❌ Non-JSON response:', responseText);
      throw new Error(`Expected JSON response but got: ${contentType}. Response: ${responseText.substring(0, 200)}`);
    }

    const result = await response.json();
    console.log('📦 Server response:', result);

    if (result.status === 'success') {
      console.log('✅ Archive uploaded successfully to:', result.path);
      return {
        success: true,
        path: result.path
      };
    } else {
      throw new Error(result.message || result.error || 'Upload failed');
    }
  } catch (error) {
    console.error('❌ Error uploading to cPanel:', error);
    
    let errorMessage = 'Upload failed';
    if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
      errorMessage = 'Cannot connect to server. Please check: 1) cPanel endpoint URL is correct, 2) CORS is enabled on server, 3) PHP script exists and is accessible';
    } else if (error instanceof Error) {
      errorMessage = error.message;
    }
    
    return {
      success: false,
      path: '',
      message: errorMessage
    };
  }
};

/**
 * Save archive metadata to Firestore
 */
export const saveArchiveMetadata = async (
  metadata: Omit<ArchiveMetadata, 'id' | 'archivedAt'>
): Promise<string> => {
  try {
    const archiveRef = await addDoc(collection(db, 'archives'), {
      ...metadata,
      archivedAt: Timestamp.now()
    });

    console.log('✅ Archive metadata saved with ID:', archiveRef.id);
    return archiveRef.id;
  } catch (error) {
    console.error('❌ Error saving archive metadata:', error);
    throw new Error('Failed to save archive metadata');
  }
};

/**
 * Get all archives (filtered by role if needed)
 */
export const getArchives = async (filters?: {
  academicYear?: string;
  userId?: string;
}): Promise<ArchiveMetadata[]> => {
  try {
    let q = query(collection(db, 'archives'));

    if (filters?.academicYear) {
      q = query(q, where('academicYear', '==', filters.academicYear));
    }

    if (filters?.userId) {
      q = query(q, where('archivedBy', '==', filters.userId));
    }

    const querySnapshot = await getDocs(q);
    const archives = querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as ArchiveMetadata[];

    return archives.sort((a, b) => 
      b.archivedAt.toMillis() - a.archivedAt.toMillis()
    );
  } catch (error) {
    console.error('❌ Error fetching archives:', error);
    return [];
  }
};

/**
 * Restore archived event data
 */
export const restoreFromArchive = async (
  archiveUrl: string,
  eventId: string
): Promise<{ success: boolean; message: string }> => {
  try {
    console.log('🔄 Restoring archive from:', archiveUrl);

    // Fetch archive data from cPanel
    const responses = await Promise.all([
      fetch(`${archiveUrl}/eventDetails.json`),
      fetch(`${archiveUrl}/attendance.json`),
      fetch(`${archiveUrl}/fines.json`),
      fetch(`${archiveUrl}/excuses.json`),
      fetch(`${archiveUrl}/attendanceStatus.json`),
      fetch(`${archiveUrl}/attendanceLogs.json`)
    ]);

    const [
      eventDetails,
      attendance,
      fines,
      excuses,
      attendanceStatus,
      attendanceLogs
    ] = await Promise.all(responses.map(r => r.json()));

    // Restore data to Firestore
    const batch = writeBatch(db);

    // Restore attendance records
    attendance.forEach((record: any) => {
      const { id, ...data } = record;
      const newRef = doc(collection(db, 'attendance'));
      batch.set(newRef, data);
    });

    // Restore fines
    fines.forEach((fine: any) => {
      const { id, ...data } = fine;
      const newRef = doc(collection(db, 'studentFines'));
      batch.set(newRef, data);
    });

    // Restore excused attendance
    excuses.forEach((excuse: any) => {
      const { id, ...data } = excuse;
      const newRef = doc(collection(db, 'excusedAttendance'));
      batch.set(newRef, data);
    });

    // Restore attendance status
    attendanceStatus.forEach((status: any) => {
      const { id, ...data } = status;
      const newRef = doc(collection(db, 'attendanceStatus'));
      batch.set(newRef, data);
    });

    // Restore attendance logs
    attendanceLogs.forEach((log: any) => {
      const { id, ...data } = log;
      const newRef = doc(collection(db, 'attendanceLogs'));
      batch.set(newRef, data);
    });

    await batch.commit();

    console.log('✅ Archive restored successfully');
    return {
      success: true,
      message: 'Archive restored successfully'
    };
  } catch (error) {
    console.error('❌ Error restoring archive:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Restore failed'
    };
  }
};

/**
 * Complete archive process: export, upload, and save metadata
 */
export const archiveEvent = async (
  eventId: string,
  eventName: string,
  academicYear: string,
  archivedBy: string,
  archivedByRole: string
): Promise<{ success: boolean; message: string; archiveId?: string }> => {
  try {
    // Step 1: Export data
    const archiveData = await exportEventData(eventId);

    // Step 2: Upload to cPanel
    const uploadResult = await uploadArchiveToCPanel(
      eventId,
      eventName,
      academicYear,
      archiveData
    );

    if (!uploadResult.success) {
      return {
        success: false,
        message: uploadResult.message || 'Failed to upload archive to server'
      };
    }

    // Step 3: Save metadata to Firestore
    const archiveId = await saveArchiveMetadata({
      eventId,
      eventName,
      academicYear,
      archivedBy,
      archivedByRole,
      downloadURL: `https://ndkcattendance.com/archives/${academicYear}/${eventId}/`,
      recordCounts: {
        attendance: archiveData.attendance.length,
        fines: archiveData.fines.length,
        excuses: archiveData.excuses.length
      }
    });

    return {
      success: true,
      message: 'Event archived successfully',
      archiveId
    };
  } catch (error) {
    console.error('❌ Archive process failed:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Archive failed'
    };
  }
};
