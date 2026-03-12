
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
  Timestamp,
  getDoc 
} from 'firebase/firestore';
import { db } from '../lib/firebase';

export interface AttendanceSession {
  sessionType: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out';
  date: string; // Date for this specific session
  dayNumber: number; // Which day of the event (1, 2, 3, etc.)
  time?: string; // Specific time for this session (e.g., "08:00")
  isClosed?: boolean; // Whether this specific session is closed
}

export interface Event {
  id?: string;
  title: string;
  date: string; // Start date of the event
  time: string;
  timeInStart?: string;
  timeInEnd?: string;
  location?: string;
  description?: string;
  status: 'upcoming' | 'ongoing' | 'completed' | 'archived';
  createdBy: string;
  role?: 'LSG' | 'SSG'; // Role of the creator
  assignedLSGs: string[]; // Array of LSG user IDs
  assignedDSAS?: string[]; // Array of DSAS user IDs
  fineAmount?: number; // Fine amount for students who miss this event
  attendanceType?: 'SSG' | 'Department'; // Type of attendance - SSG shows all students, Department shows only department students
  attendanceClosed?: boolean; // Whether attendance is closed for this event
  createdAt: Timestamp;
  
  // Archive information
  archivedAt?: string; // ISO string timestamp when archived
  archivedBy?: string; // Name of person who archived
  
  // Multi-day event support
  numberOfDays?: number; // How many days this event spans
  attendanceSessions?: AttendanceSession[]; // All attendance sessions for multi-day events
}

export interface StudentFine {
  id?: string;
  studentId: string;
  eventId: string;
  eventTitle: string;
  fineAmount: number;
  status: 'pending' | 'paid' | 'excused';
  createdAt: Timestamp;
  dueDate?: string;
  excusedBy?: string; // legacy: role or id
  excusedByRole?: 'Dean' | 'DSAS';
  excusedByName?: string;
  excusedAt?: Timestamp;
  excuseReason?: string; // User-selected reason for excuse (Participant, Player, Medical, or Other)
  departmentId?: number; // Track which department this fine belongs to
  facilitatorName?: string; // Name of the LSG facilitator who recorded the session
  
  // Session-based fine tracking
  sessionType?: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out';
  dayNumber?: number; // Which day of the event this fine is for
  sessionDate?: string; // Specific date of this session
}

export interface AttendanceRecord {
  id?: string;
  eventId: string;
  studentId: string;
  status: 'present' | 'absent';
  checkInTime?: Timestamp;
  points: number;
  lsgUid?: string; // LSG who recorded this attendance
  facilitatorName?: string; // Name of the LSG facilitator who started this session
  sessionStartTime?: Timestamp; // When the attendance session was started
  createdAt: Timestamp;
  
  // Multi-day session tracking
  sessionType?: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out';
  dayNumber?: number; // Which day of the event this attendance is for
  sessionDate?: string; // Specific date of this session
}

export interface ExcusedAttendance {
  id?: string;
  eventId: string;
  studentId: string;
  reason: string; // Excuse reason (Participant, Player, Medical, or custom text)
  excusedBy: string; // Dean/DSAS who excused the absence
  excusedByRole?: 'Dean' | 'DSAS'; // Role of the person who excused
  excusedByName?: string; // Name of the person who excused
  excusedAt: Timestamp;
  originalAttendanceId?: string; // Reference to original attendance record
  sessionType?: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out';
  dayNumber?: number; // Which day of the event this excuse applies to
  excuseReason?: string; // User-selected reason for excuse (Participant, Player, Medical, or Other)
}


// Get LSG accounts - now accessible by DSAS users too
export const getLSGAccounts = async () => {
  try {
    const q = query(collection(db, 'users'), where('role', '==', 'lsg'));
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({
      id: doc.id,
      name: doc.data().name,
      email: doc.data().email,
      departmentId: doc.data().departmentId
    }));
  } catch (error) {
    console.error('Error fetching LSG accounts:', error);
    throw error;
  }
};

// Get events assigned to specific LSG
export const getEventsForLSG = async (lsgUserId: string) => {
  try {
    // Avoid composite index requirement by not combining array-contains with orderBy
    const q = query(
      collection(db, 'events'),
      where('assignedLSGs', 'array-contains', lsgUserId)
    );
    const querySnapshot = await getDocs(q);
    const events = querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as Event[];

    // Sort by date (desc) on the client to keep UX consistent
    return events.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  } catch (error) {
    console.error('Error fetching events for LSG:', error);
    throw error;
  }
};

// Get events assigned to specific DSAS
export const getEventsForDSAS = async (dsasUserId: string) => {
  try {
    // For now, DSAS can see all events since they oversee all departments
    // In the future, this could be filtered by assignedDSAS array
    const q = query(
      collection(db, 'events'),
      orderBy('date', 'desc')
    );
    const querySnapshot = await getDocs(q);
    const events = querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as Event[];

    return events;
  } catch (error) {
    console.error('Error fetching events for DSAS:', error);
    throw error;
  }
};

// Get events created by specific SSG user
export const getEventsForSSG = async (ssgUserId: string) => {
  try {
    const q = query(
      collection(db, 'events'),
      where('createdBy', '==', ssgUserId),
      where('role', '==', 'SSG')
    );
    const querySnapshot = await getDocs(q);
    const events = querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as Event[];

    // Sort by date (desc) on the client
    return events.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  } catch (error) {
    console.error('Error fetching events for SSG:', error);
    throw error;
  }
};

// Event management functions
export const createEvent = async (eventData: Omit<Event, 'id' | 'createdAt'>) => {
  try {
    const docRef = await addDoc(collection(db, 'events'), {
      ...eventData,
      assignedLSGs: eventData.assignedLSGs || [],
      role: eventData.role || 'LSG', // Default to LSG for backward compatibility
      createdAt: Timestamp.now()
    });
    return docRef.id;
  } catch (error) {
    console.error('Error creating event:', error);
    throw error;
  }
};

export const getEvents = async () => {
  try {
    const q = query(collection(db, 'events'), orderBy('date', 'desc'));
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as Event[];
  } catch (error) {
    console.error('Error fetching events:', error);
    throw error;
  }
};

export const getEventsByStatus = async (status: 'upcoming' | 'ongoing' | 'completed') => {
  try {
    const q = query(
      collection(db, 'events'), 
      where('status', '==', status),
      orderBy('date', 'desc')
    );
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as Event[];
  } catch (error) {
    console.error('Error fetching events by status:', error);
    throw error;
  }
};

// Update a specific session in a multi-day event
export const updateEventSession = async (eventId: string, oldSession: AttendanceSession, newSession: AttendanceSession) => {
  try {
    const eventRef = doc(db, 'events', eventId);
    const eventDoc = await getDoc(eventRef);
    
    if (!eventDoc.exists()) {
      throw new Error('Event not found');
    }
    
    const eventData = eventDoc.data();
    const attendanceSessions = eventData.attendanceSessions || [];
    
    // Find and update the specific session
    const updatedSessions = attendanceSessions.map((session: AttendanceSession) => {
      if (session.sessionType === oldSession.sessionType && session.dayNumber === oldSession.dayNumber) {
        return newSession;
      }
      return session;
    });
    
    await updateDoc(eventRef, {
      attendanceSessions: updatedSessions
    });
  } catch (error) {
    console.error('Error updating event session:', error);
    throw error;
  }
};

// Attendance management functions
export const recordAttendance = async (attendanceData: Omit<AttendanceRecord, 'id' | 'createdAt'>) => {
  try {
    const docRef = await addDoc(collection(db, 'attendance'), {
      ...attendanceData,
      createdAt: Timestamp.now()
    });
    return docRef.id;
  } catch (error) {
    console.error('Error recording attendance:', error);
    throw error;
  }
};

export const getStudentAttendance = async (studentId: string) => {
  try {
    console.log('Fetching attendance for student:', studentId);
    
    // Try multiple queries to handle different field names that might be used
    const queries = [
      query(collection(db, 'attendance'), where('studentId', '==', studentId)),
      query(collection(db, 'attendance'), where('studentUid', '==', studentId)),
      query(collection(db, 'attendance'), where('uid', '==', studentId))
    ];

    let allRecords: AttendanceRecord[] = [];

    for (const q of queries) {
      try {
        const querySnapshot = await getDocs(q);
        const records = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as AttendanceRecord[];
        allRecords = [...allRecords, ...records];
        console.log(`Found ${records.length} records with this query`);
      } catch (queryError) {
        console.log('Query failed, trying next field name:', queryError);
      }
    }

    // Remove duplicates based on id
    const uniqueRecords = allRecords.filter((record, index, self) => 
      index === self.findIndex(r => r.id === record.id)
    );

    // Sort by createdAt descending
    uniqueRecords.sort((a, b) => {
      const aTime = a.createdAt?.seconds || 0;
      const bTime = b.createdAt?.seconds || 0;
      return bTime - aTime;
    });

    console.log(`Total unique attendance records found: ${uniqueRecords.length}`);
    return uniqueRecords;
  } catch (error) {
    console.error('Error fetching student attendance:', error);
    throw error;
  }
};

export const getEventAttendance = async (eventId: string) => {
  try {
    const q = query(
      collection(db, 'attendance'), 
      where('eventId', '==', eventId)
    );
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as AttendanceRecord[];
  } catch (error) {
    console.error('Error fetching event attendance:', error);
    throw error;
  }
};

// Fetch student account details (including QR code)
export const getStudentAccount = async (studentUid: string) => {
  try {
    const ref = doc(db, 'studentAccounts', studentUid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as any) } as any;
  } catch (error) {
    console.error('Error fetching student account:', error);
    throw error;
  }
};

// Student fines management functions
export const createStudentFine = async (fineData: Omit<StudentFine, 'id' | 'createdAt'>) => {
  try {
    const docRef = await addDoc(collection(db, 'studentFines'), {
      ...fineData,
      createdAt: Timestamp.now()
    });
    return docRef.id;
  } catch (error) {
    console.error('Error creating student fine:', error);
    throw error;
  }
};

export const getStudentFines = async (studentId: string) => {
  try {
    const q = query(
      collection(db, 'studentFines'), 
      where('studentId', '==', studentId)
    );
    const querySnapshot = await getDocs(q);
    const fines = querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as StudentFine[];
    
    // Sort by createdAt in JavaScript to avoid index requirement
    return fines.sort((a, b) => {
      const dateA = a.createdAt?.toDate?.() || new Date(0);
      const dateB = b.createdAt?.toDate?.() || new Date(0);
      return dateB.getTime() - dateA.getTime();
    });
  } catch (error) {
    console.error('Error fetching student fines:', error);
    throw error;
  }
};

// Get all fines for students in a specific department
export const getDepartmentFines = async (departmentStudentIds: string[]) => {
  try {
    if (departmentStudentIds.length === 0) {
      return [];
    }

    // Firestore has a limit of 10 items in 'in' queries, so we need to batch
    const batchSize = 10;
    const batches = [];
    
    for (let i = 0; i < departmentStudentIds.length; i += batchSize) {
      const batch = departmentStudentIds.slice(i, i + batchSize);
      const q = query(
        collection(db, 'studentFines'),
        where('studentId', 'in', batch)
      );
      batches.push(getDocs(q));
    }

    const results = await Promise.all(batches);
    const allFines = [];
    
    results.forEach(querySnapshot => {
      const fines = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as StudentFine[];
      allFines.push(...fines);
    });

    // Sort by createdAt in JavaScript to avoid index requirement
    return allFines.sort((a, b) => {
      const dateA = a.createdAt?.toDate?.() || new Date(0);
      const dateB = b.createdAt?.toDate?.() || new Date(0);
      return dateB.getTime() - dateA.getTime();
    });
  } catch (error) {
    console.error('Error fetching department fines:', error);
    throw error;
  }
};

export const updateStudentFineStatus = async (fineId: string, status: 'pending' | 'paid') => {
  try {
    const fineRef = doc(db, 'studentFines', fineId);
    await updateDoc(fineRef, { status });
  } catch (error) {
    console.error('Error updating fine status:', error);
    throw error;
  }
};

// Function to automatically assign fines to students who missed a session
export const assignFinesForMissedSession = async (
  eventId: string,
  sessionType: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out',
  dayNumber: number,
  sessionDate: string,
  departmentId?: number, // Add department filter to prevent cross-department fines
  facilitatorName?: string // Add facilitator name to track who recorded the session
) => {
  try {
    // Get the event details
    const eventDoc = await getDoc(doc(db, 'events', eventId));
    if (!eventDoc.exists()) return 0;
    
    const event = { id: eventDoc.id, ...eventDoc.data() } as Event;
    if (!event.fineAmount || event.fineAmount <= 0) return 0; // No fine for this event
    
    // Check if fines have already been assigned for this specific session and department
    const existingFinesQuery = query(
      collection(db, 'studentFines'),
      where('eventId', '==', eventId),
      where('sessionType', '==', sessionType),
      where('dayNumber', '==', dayNumber)
    );
    const existingFinesSnapshot = await getDocs(existingFinesQuery);
    
    // If departmentId is provided, check if fines already exist for this department
    if (!existingFinesSnapshot.empty && departmentId !== undefined) {
      const existingDepartmentFines = existingFinesSnapshot.docs.filter(doc => {
        const fineData = doc.data();
        return fineData.departmentId === departmentId;
      });
      
      if (existingDepartmentFines.length > 0) {
        console.log(`Fines already assigned for session ${sessionType} on day ${dayNumber} for department ${departmentId}`);
        return 0; // Fines already assigned for this session and department
      }
    } else if (!existingFinesSnapshot.empty && departmentId === undefined) {
      console.log(`Fines already assigned for session ${sessionType} on day ${dayNumber}`);
      return 0; // Fines already assigned for this session (SSG events)
    }
    
    // Get students - filter by department if departmentId is provided (LSG events)
    let studentsQuery = query(collection(db, 'studentAccounts'));
    const studentsSnapshot = await getDocs(studentsQuery);
    let allStudents = studentsSnapshot.docs.map(doc => ({
      id: doc.id,
      departmentId: doc.data().departmentId,
      ...doc.data()
    }));
    
    // Filter students by department for LSG events
    if (departmentId !== undefined) {
      allStudents = allStudents.filter(student => student.departmentId === departmentId);
      console.log(`Filtered to ${allStudents.length} students in department ${departmentId}`);
    }
    
    // Get attendance records for this specific session
    const attendanceRecords = await getEventAttendance(eventId);
    const sessionAttendanceRecords = attendanceRecords.filter(
      record => record.sessionType === sessionType && record.dayNumber === dayNumber
    );
    const presentStudentIds = sessionAttendanceRecords.map(record => record.studentId);
    
    // Find students who missed this session and create fines
    const absentStudents = allStudents.filter(student => 
      !presentStudentIds.includes(student.id)
    );
    
    console.log(`Assigning fines to ${absentStudents.length} absent students${departmentId !== undefined ? ` in department ${departmentId}` : ''}`);
    
    const finePromises = absentStudents.map(student =>
      createStudentFine({
        studentId: student.id,
        eventId: eventId,
        eventTitle: event.title,
        fineAmount: event.fineAmount!,
        status: 'pending',
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days from now
        sessionType,
        dayNumber,
        sessionDate,
        departmentId: student.departmentId, // Store department ID in fine record
        facilitatorName // Store facilitator name in fine record
      })
    );
    
    await Promise.all(finePromises);
    return absentStudents.length;
  } catch (error) {
    console.error('Error assigning fines for missed session:', error);
    throw error;
  }
};

// Legacy function for backward compatibility with events without sessions
export const assignFinesForMissedEvent = async (eventId: string, facilitatorName?: string) => {
  try {
    // Get the event details
    const eventDoc = await getDoc(doc(db, 'events', eventId));
    if (!eventDoc.exists()) return 0;
    
    const event = { id: eventDoc.id, ...eventDoc.data() } as Event;
    if (!event.fineAmount || event.fineAmount <= 0) return 0; // No fine for this event
    
    // Check if fines have already been assigned for this event
    const existingFinesQuery = query(
      collection(db, 'studentFines'),
      where('eventId', '==', eventId)
    );
    const existingFinesSnapshot = await getDocs(existingFinesQuery);
    
    if (!existingFinesSnapshot.empty) {
      console.log('Fines already assigned for this event');
      return 0; // Fines already assigned, avoid duplicates
    }
    
    // Get all students from relevant departments (based on assigned LSGs)
    const studentsQuery = query(collection(db, 'studentAccounts'));
    const studentsSnapshot = await getDocs(studentsQuery);
    const allStudents = studentsSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    // Get attendance records for this event
    const attendanceRecords = await getEventAttendance(eventId);
    const presentStudentIds = attendanceRecords.map(record => record.studentId);
    
    // Find students who missed the event and create fines
    const absentStudents = allStudents.filter(student => 
      !presentStudentIds.includes(student.id)
    );
    
    const finePromises = absentStudents.map(student =>
      createStudentFine({
        studentId: student.id,
        eventId: eventId,
        eventTitle: event.title,
        fineAmount: event.fineAmount!,
        status: 'pending',
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days from now
        facilitatorName // Store facilitator name in fine record
      })
    );
    
    await Promise.all(finePromises);
    return absentStudents.length;
  } catch (error) {
    console.error('Error assigning fines for missed event:', error);
    throw error;
  }
};

// Function to close attendance for an event
export const closeEventAttendance = async (eventId: string, lsgUid?: string, departmentId?: number) => {
  try {
    // Create an attendance status record with department ID for isolation
    const attendanceStatusRef = collection(db, 'attendanceStatus');
    const statusData: any = {
      eventId: eventId,
      attendanceClosed: true,
      closedBy: lsgUid || 'system',
      closedAt: Timestamp.now()
    };
    
    // CRITICAL: Include departmentId for department-specific events
    if (departmentId !== undefined) {
      statusData.departmentId = departmentId;
    }
    
    await addDoc(attendanceStatusRef, statusData);
  } catch (error) {
    console.error('Error closing event attendance:', error);
    throw error;
  }
};

// Function to reopen attendance for an event (view-only mode)
export const reopenEventAttendance = async (eventId: string, reopenedBy: string, reopenerRole: 'admin' | 'SSG') => {
  try {
    // Create a log entry for the reopening action
    const logData = {
      eventId,
      action: 'attendance_reopened',
      reopenedBy,
      reopenerRole,
      timestamp: Timestamp.now(),
      details: `Attendance reopened by ${reopenerRole}`
    };
    
    await addDoc(collection(db, 'attendanceLogs'), logData);
    
    // Update the attendance status to indicate it's reopened (view-only)
    const statusRef = doc(db, 'attendanceStatus', eventId);
    await updateDoc(statusRef, {
      isReopened: true,
      reopenedBy,
      reopenedAt: Timestamp.now(),
      reopenerRole,
      lastUpdated: Timestamp.now()
    });
  } catch (error) {
    console.error('Error reopening attendance:', error);
    throw error;
  }
};

// Function to get attendance logs with filtering
export const getAttendanceLogs = async (
  eventId?: string,
  reopenerRole?: 'admin' | 'SSG',
  startDate?: Date,
  endDate?: Date
) => {
  try {
    let q = query(collection(db, 'attendanceLogs'), orderBy('timestamp', 'desc'));
    
    if (eventId) {
      q = query(q, where('eventId', '==', eventId));
    }
    
    if (reopenerRole) {
      q = query(q, where('reopenerRole', '==', reopenerRole));
    }
    
    const querySnapshot = await getDocs(q);
    const logs: any[] = [];
    
    querySnapshot.forEach((doc) => {
      const data = doc.data();
      const logDate = data.timestamp?.toDate();
      
      // Filter by date range if provided
      if (startDate && logDate < startDate) return;
      if (endDate && logDate > endDate) return;
      
      logs.push({
        id: doc.id,
        ...data,
        timestamp: logDate
      });
    });
    
    return logs;
  } catch (error) {
    console.error('Error fetching attendance logs:', error);
    throw error;
  }
};

// Function to check if attendance is closed for an event
export const isAttendanceClosed = async (eventId: string): Promise<boolean> => {
  try {
    const q = query(
      collection(db, 'attendanceStatus'),
      where('eventId', '==', eventId),
      where('attendanceClosed', '==', true)
    );
    const querySnapshot = await getDocs(q);
    return !querySnapshot.empty;
  } catch (error) {
    console.error('Error checking attendance status:', error);
    return false;
  }
};

// Function to check if attendance is reopened for an event
export const isAttendanceReopened = async (eventId: string): Promise<boolean> => {
  try {
    const statusRef = doc(db, 'attendanceStatus', eventId);
    const statusSnap = await getDoc(statusRef);
    
    if (statusSnap.exists()) {
      const data = statusSnap.data();
      return data.isReopened === true;
    }
    
    return false;
  } catch (error) {
    console.error('Error checking attendance reopened status:', error);
    return false;
  }
};

// Mark a specific session as completed (LSG/DSAS allowed via attendanceStatus rules)
export const completeAttendanceSession = async (
  eventId: string,
  sessionType: AttendanceSession['sessionType'],
  dayNumber: number,
  closedBy?: string,
  departmentId?: number // CRITICAL: Add departmentId for department isolation
) => {
  try {
    // Check if a status doc already exists for this session, then update or create
    const qExisting = query(
      collection(db, 'attendanceStatus'),
      where('eventId', '==', eventId),
      where('sessionType', '==', sessionType),
      where('dayNumber', '==', dayNumber)
    );
    const existingSnap = await getDocs(qExisting);

    const statusData: any = {
      sessionClosed: true,
      closedBy: closedBy || 'system',
      closedAt: Timestamp.now(),
      lastUpdated: Timestamp.now()
    };
    
  // CRITICAL: Include departmentId for department-specific events
  if (departmentId !== undefined) {
    statusData.departmentId = departmentId;
  }

    if (!existingSnap.empty) {
      const ref = doc(db, 'attendanceStatus', existingSnap.docs[0].id);
      try {
        await updateDoc(ref, statusData);
      } catch (err: any) {
        // If updates are not allowed for LSG (per rules), create a new log entry instead
        if (err?.code === 'permission-denied') {
          const newStatusData: any = {
            eventId,
            sessionType,
            dayNumber,
            ...statusData
          };
          await addDoc(collection(db, 'attendanceStatus'), newStatusData);
        } else {
          throw err;
        }
      }
    } else {
      const newStatusData: any = {
        eventId,
        sessionType,
        dayNumber,
        ...statusData
      };
      await addDoc(collection(db, 'attendanceStatus'), newStatusData);
    }
  } catch (error) {
    console.error('Error completing attendance session:', error);
    throw error;
  }
};

// Get closed sessions for an event
export const getClosedSessionsForEvent = async (
  eventId: string
): Promise<Array<Pick<AttendanceSession, 'sessionType' | 'dayNumber'>>> => {
  try {
    const qClosed = query(
      collection(db, 'attendanceStatus'),
      where('eventId', '==', eventId),
      where('sessionClosed', '==', true)
    );
    const snap = await getDocs(qClosed);
    return snap.docs.map(d => ({
      sessionType: d.data().sessionType as AttendanceSession['sessionType'],
      dayNumber: d.data().dayNumber as number
    }));
  } catch (error) {
    console.error('Error fetching closed sessions for event:', error);
    return [];
  }
};

// Function to get all attendance records for Super Admin (with optional filtering)
export const getAllAttendanceHistory = async (eventId?: string, departmentId?: number, attendanceType?: 'SSG' | 'Department') => {
  try {
    console.log('Fetching attendance history with filters:', { eventId, departmentId, attendanceType });
    
    let q = query(collection(db, 'attendance'), orderBy('createdAt', 'desc'));
    
    if (eventId && eventId.trim() !== '') {
      q = query(collection(db, 'attendance'), where('eventId', '==', eventId.trim()), orderBy('createdAt', 'desc'));
    }
    
    const querySnapshot = await getDocs(q);
    console.log(`Found ${querySnapshot.docs.length} attendance records`);
    
    const records: (AttendanceRecord & { 
      studentName?: string; 
      eventTitle?: string; 
      departmentName?: string;
      facilitatorName?: string;
      sessionStartTime?: any;
    })[] = [];
    
    for (const docSnapshot of querySnapshot.docs) {
      const data = docSnapshot.data() as AttendanceRecord;
      console.log('Processing attendance record:', data);
      
      try {
        // Get student info
        const studentDoc = await getDoc(doc(db, 'studentAccounts', data.studentId));
        const studentData: any = studentDoc.exists() ? studentDoc.data() : {};
        console.log('Student data:', studentData);
        
        // Get event info
        const eventDoc = await getDoc(doc(db, 'events', data.eventId));
        const eventData: any = eventDoc.exists() ? eventDoc.data() : {};
        console.log('Event data:', eventData);
        
        // Apply department filter if specified
        if (departmentId && departmentId !== 0 && studentData.departmentId !== departmentId) {
          console.log('Skipping record due to department filter');
          continue;
        }
        
        // Apply attendance type filter if specified
        if (attendanceType && eventData.attendanceType !== attendanceType) {
          console.log('Skipping record due to attendance type filter');
          continue;
        }
        
        records.push({
          id: docSnapshot.id,
          ...data,
          studentName: studentData.name || 'Unknown Student',
          eventTitle: eventData.title || 'Unknown Event',
          departmentName: getDepartmentName(studentData.departmentId),
          facilitatorName: data.facilitatorName || eventData.facilitatorName || 'Unknown',
          sessionStartTime: data.sessionStartTime || eventData.sessionStartTime || data.createdAt
        });
      } catch (innerError) {
        console.error('Error processing individual record:', innerError);
        // Still add the record with basic info
        records.push({
          id: docSnapshot.id,
          ...data,
          studentName: 'Unknown Student',
          eventTitle: 'Unknown Event', 
          departmentName: 'Unknown',
          facilitatorName: 'Unknown',
          sessionStartTime: data.createdAt
        });
      }
    }
    
    console.log(`Returning ${records.length} filtered records`);
    return records;
  } catch (error) {
    console.error('Error fetching attendance history:', error);
    throw new Error(`Failed to fetch attendance history: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

// Helper function to get department name
const getDepartmentName = (departmentId: number): string => {
  switch (departmentId) {
    case 1: return 'CECE';
    case 2: return 'CBA'; 
    case 3: return 'CTELAN';
    default: return 'Unknown';
  }
};

// Excused attendance management functions

// Function to excuse an entire day (all sessions) for a student
export const markEntireDayAsExcused = async (
  eventId: string,
  studentId: string,
  dayNumber: number,
  excuseReason: string,
  excusedBy: string,
  excusedByRole: 'Dean' | 'DSAS'
) => {
  try {
    // Find all fines for this student, event, and day
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('studentId', '==', studentId),
      where('eventId', '==', eventId),
      where('dayNumber', '==', dayNumber),
      where('status', '==', 'pending')
    );
    
    const finesSnapshot = await getDocs(finesQuery);
    
    if (finesSnapshot.empty) {
      throw new Error('No pending fines found for this day');
    }

    const sessions = ['morning_in', 'morning_out', 'afternoon_in', 'afternoon_out'];
    
    // Create excusedAttendance records and update fines for each session
    const updatePromises = finesSnapshot.docs.map(async (fineDoc) => {
      const fineData = fineDoc.data() as any;
      
      // Create excusedAttendance record for this session
      try {
        await addDoc(collection(db, 'excusedAttendance'), {
          eventId,
          studentId,
          sessionType: fineData.sessionType,
          dayNumber,
          reason: `Excused by ${excusedByRole}`,
          excusedBy: excusedBy,
          excusedByRole,
          excusedByName: excusedBy,
          excuseReason,
          excusedAt: Timestamp.now()
        });
      } catch (err: any) {
        console.warn('Could not create excusedAttendance (continuing with fines update):', err);
      }
      
      // Update the fine to excused status
      await updateDoc(doc(db, 'studentFines', fineDoc.id), {
        status: 'excused',
        excusedBy: excusedBy,
        excusedByRole,
        excusedByName: excusedBy,
        excuseReason,
        excusedAt: Timestamp.now(),
      });
    });
    
    await Promise.all(updatePromises);
    
    return finesSnapshot.docs.length; // Return number of fines excused
  } catch (error) {
    console.error('Error marking entire day as excused:', error);
    throw error;
  }
};

export const markAttendanceAsExcused = async (
  eventId: string,
  studentId: string,
  excuseReason: string,
  excusedBy: string,
  excusedByRole: 'Dean' | 'DSAS',
  sessionType?: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out' | 'morning_in' | 'morning_out' | 'afternoon_in' | 'afternoon_out',
  dayNumber?: number,
  originalAttendanceId?: string
) => {
  try {
    const docData: any = {
      eventId,
      studentId,
      reason: `Excused by ${excusedByRole}`,
      excusedBy,
      excusedByRole,
      excusedByName: excusedBy,
      excuseReason,
      excusedAt: Timestamp.now()
    };

    // Add session-specific information if provided
    if (sessionType) {
      const map: Record<string, string> = {
        'Morning Time In': 'morning_in',
        'Morning Time Out': 'morning_out',
        'Afternoon Time In': 'afternoon_in',
        'Afternoon Time Out': 'afternoon_out',
        'morning_in': 'morning_in',
        'morning_out': 'morning_out',
        'afternoon_in': 'afternoon_in',
        'afternoon_out': 'afternoon_out',
      };
      docData.sessionType = map[sessionType] || sessionType;
    }
    if (dayNumber !== undefined) {
      docData.dayNumber = dayNumber;
    }

    // Only add originalAttendanceId if it's defined
    if (originalAttendanceId) {
      docData.originalAttendanceId = originalAttendanceId;
    }

    let createdExcuseId: string | null = null;
    try {
      const docRef = await addDoc(collection(db, 'excusedAttendance'), docData);
      createdExcuseId = docRef.id;
    } catch (err: any) {
      console.warn('Could not create excusedAttendance (continuing with fines update):', err);
      if (!err?.code || err.code !== 'permission-denied') {
        throw err;
      }
    }

    // Clear only the specific fine for this student, event, and session
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('studentId', '==', studentId)
    );
    
    const finesSnapshot = await getDocs(finesQuery);
    
    // Filter to match event and session-specific fines
    const normalizeSession = (s: any) => {
      if (!s) return s;
      const map: Record<string, string> = {
        'Morning Time In': 'morning_in',
        'Morning Time Out': 'morning_out',
        'Afternoon Time In': 'afternoon_in',
        'Afternoon Time Out': 'afternoon_out',
        'morning_in': 'morning_in',
        'morning_out': 'morning_out',
        'afternoon_in': 'afternoon_in',
        'afternoon_out': 'afternoon_out',
      };
      return map[s] || s;
    };

    const relevantFineDocs = finesSnapshot.docs.filter((fineDoc) => {
      const data = fineDoc.data() as any;
      
      // Must match event
      if (data.eventId !== eventId) return false;
      
      // If sessionType is provided, must match session (supports both naming styles)
      if (sessionType && normalizeSession(data.sessionType) !== normalizeSession(sessionType)) return false;
      
      // If dayNumber is provided, must match day
      if (dayNumber !== undefined && data.dayNumber !== dayNumber) return false;
      
      return true;
    });

    const updatePromises = relevantFineDocs.map((fineDoc) =>
      updateDoc(doc(db, 'studentFines', fineDoc.id), {
        status: 'excused',
        excusedBy: excusedBy,
        excusedByRole: docData.excusedByRole,
        excusedByName: docData.excusedByName,
        excuseReason: excuseReason,
        excusedAt: Timestamp.now(),
      })
    );
    
    await Promise.all(updatePromises);

    return createdExcuseId || 'excused-without-record';
  } catch (error) {
    console.error('Error marking attendance as excused:', error);
    throw error;
  }
};

// Function to undo excuse for a single fine (revert to pending)
export const undoExcuseFine = async (fineId: string) => {
  try {
    const fineRef = doc(db, 'studentFines', fineId);
    const fineDoc = await getDoc(fineRef);
    
    if (!fineDoc.exists()) {
      throw new Error('Fine not found');
    }

    const fineData = fineDoc.data() as StudentFine;
    
    // Update fine status back to pending
    await updateDoc(fineRef, {
      status: 'pending',
      excusedBy: null,
      excusedByRole: null,
      excusedByName: null,
      excusedAt: null,
    });

    // Try to delete the excusedAttendance record if it exists
    try {
      const excusedQuery = query(
        collection(db, 'excusedAttendance'),
        where('eventId', '==', fineData.eventId),
        where('studentId', '==', fineData.studentId)
      );
      
      if (fineData.sessionType) {
        // Session-specific excuse record
        const excusedSnapshot = await getDocs(excusedQuery);
        const normalizeSession = (s: any) => {
          if (!s) return s;
          const map: Record<string, string> = {
            'Morning Time In': 'morning_in',
            'Morning Time Out': 'morning_out',
            'Afternoon Time In': 'afternoon_in',
            'Afternoon Time Out': 'afternoon_out',
            'morning_in': 'morning_in',
            'morning_out': 'morning_out',
            'afternoon_in': 'afternoon_in',
            'afternoon_out': 'afternoon_out',
          };
          return map[s] || s;
        };

        const relevantExcuseDocs = excusedSnapshot.docs.filter((excuseDoc) => {
          const data = excuseDoc.data();
          if (fineData.sessionType && normalizeSession(data.sessionType) !== normalizeSession(fineData.sessionType)) return false;
          if (fineData.dayNumber !== undefined && data.dayNumber !== fineData.dayNumber) return false;
          return true;
        });

        await Promise.all(relevantExcuseDocs.map((excuseDoc) => deleteDoc(doc(db, 'excusedAttendance', excuseDoc.id))));
      } else {
        // General event excuse
        const excusedSnapshot = await getDocs(excusedQuery);
        await Promise.all(excusedSnapshot.docs.map((excuseDoc) => deleteDoc(doc(db, 'excusedAttendance', excuseDoc.id))));
      }
    } catch (err) {
      console.warn('Could not delete excusedAttendance record:', err);
    }
  } catch (error) {
    console.error('Error undoing excuse for fine:', error);
    throw error;
  }
};

// Function to undo all excuses for a specific event
export const undoAllExcusesForEvent = async (eventId: string) => {
  try {
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('eventId', '==', eventId),
      where('status', '==', 'excused')
    );
    
    const finesSnapshot = await getDocs(finesQuery);
    
    // Update all excused fines back to pending
    const updatePromises = finesSnapshot.docs.map((fineDoc) =>
      updateDoc(doc(db, 'studentFines', fineDoc.id), {
        status: 'pending',
        excusedBy: null,
        excusedByRole: null,
        excusedByName: null,
        excusedAt: null,
      })
    );
    
    await Promise.all(updatePromises);

    // Try to delete all excusedAttendance records for this event
    try {
      const excusedQuery = query(
        collection(db, 'excusedAttendance'),
        where('eventId', '==', eventId)
      );
      const excusedSnapshot = await getDocs(excusedQuery);
      await Promise.all(excusedSnapshot.docs.map((excuseDoc) => deleteDoc(doc(db, 'excusedAttendance', excuseDoc.id))));
    } catch (err) {
      console.warn('Could not delete some excusedAttendance records:', err);
    }

    return finesSnapshot.docs.length;
  } catch (error) {
    console.error('Error undoing all excuses for event:', error);
    throw error;
  }
};

// Function to mark entire event as excused (all days) for a student
export const markEntireEventAsExcused = async (
  eventId: string,
  studentId: string,
  excusedByName: string,
  excusedByRole: 'Dean' | 'DSAS',
  excuseReason: string
) => {
  try {
    // Find all pending fines for this student and event
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('eventId', '==', eventId),
      where('studentId', '==', studentId),
      where('status', '==', 'pending')
    );
    
    const finesSnapshot = await getDocs(finesQuery);
    
    if (finesSnapshot.empty) {
      console.log('No pending fines found for this student and event');
      return;
    }

    // Create excusedAttendance record for the entire event
    await addDoc(collection(db, 'excusedAttendance'), {
      eventId,
      studentId,
      reason: `Excused for entire event by ${excusedByRole}`,
      excusedBy: excusedByName,
      excusedByRole,
      excuseReason,
      excusedAt: Timestamp.now(),
    });

    // Update all pending fines to excused
    const updatePromises = finesSnapshot.docs.map((fineDoc) =>
      updateDoc(doc(db, 'studentFines', fineDoc.id), {
        status: 'excused',
        excusedBy: excusedByName,
        excusedByRole,
        excusedByName,
        excuseReason,
        excusedAt: Timestamp.now(),
      })
    );
    
    await Promise.all(updatePromises);
    return finesSnapshot.docs.length;
  } catch (error) {
    console.error('Error marking entire event as excused:', error);
    throw error;
  }
};

// Function to get student absence summary by event
export const getStudentAbsenceSummary = async (studentId: string) => {
  try {
    // Get all fines for this student
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('studentId', '==', studentId)
    );
    
    const finesSnapshot = await getDocs(finesQuery);
    
    // Group by event and day
    const summary: Record<string, {
      eventId: string;
      eventTitle: string;
      daysSummary: Record<number, { total: number; pending: number; excused: number }>;
      totalAbsences: number;
      pendingAbsences: number;
      excusedAbsences: number;
    }> = {};
    
    finesSnapshot.docs.forEach((doc) => {
      const fine = doc.data() as StudentFine;
      const eventId = fine.eventId;
      
      if (!summary[eventId]) {
        summary[eventId] = {
          eventId,
          eventTitle: fine.eventTitle,
          daysSummary: {},
          totalAbsences: 0,
          pendingAbsences: 0,
          excusedAbsences: 0,
        };
      }
      
      const dayNumber = fine.dayNumber || 1;
      if (!summary[eventId].daysSummary[dayNumber]) {
        summary[eventId].daysSummary[dayNumber] = {
          total: 0,
          pending: 0,
          excused: 0,
        };
      }
      
      summary[eventId].daysSummary[dayNumber].total += 1;
      summary[eventId].totalAbsences += 1;
      
      if (fine.status === 'pending') {
        summary[eventId].daysSummary[dayNumber].pending += 1;
        summary[eventId].pendingAbsences += 1;
      } else if (fine.status === 'excused') {
        summary[eventId].daysSummary[dayNumber].excused += 1;
        summary[eventId].excusedAbsences += 1;
      }
    });
    
    return Object.values(summary);
  } catch (error) {
    console.error('Error getting student absence summary:', error);
    throw error;
  }
};

// Function to undo all excuses for a specific day
export const undoAllExcusesForDay = async (eventId: string, studentId: string, dayNumber: number) => {
  try {
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('eventId', '==', eventId),
      where('studentId', '==', studentId),
      where('dayNumber', '==', dayNumber),
      where('status', '==', 'excused')
    );
    
    const finesSnapshot = await getDocs(finesQuery);
    
    // Update all excused fines for this day back to pending
    const updatePromises = finesSnapshot.docs.map((fineDoc) =>
      updateDoc(doc(db, 'studentFines', fineDoc.id), {
        status: 'pending',
        excusedBy: null,
        excusedByRole: null,
        excusedByName: null,
        excusedAt: null,
      })
    );
    
    await Promise.all(updatePromises);

    // Try to delete excusedAttendance records for this day
    try {
      const excusedQuery = query(
        collection(db, 'excusedAttendance'),
        where('eventId', '==', eventId),
        where('studentId', '==', studentId),
        where('dayNumber', '==', dayNumber)
      );
      const excusedSnapshot = await getDocs(excusedQuery);
      await Promise.all(excusedSnapshot.docs.map((excuseDoc) => deleteDoc(doc(db, 'excusedAttendance', excuseDoc.id))));
    } catch (err) {
      console.warn('Could not delete some excusedAttendance records:', err);
    }

    return finesSnapshot.docs.length;
  } catch (error) {
    console.error('Error undoing all excuses for day:', error);
    throw error;
  }
};

// Function to undo excuses for selected students
export const undoExcusesForStudents = async (studentIds: string[], eventId?: string) => {
  try {
    let finesQuery;
    
    if (eventId) {
      // Undo excuses for selected students in a specific event
      finesQuery = query(
        collection(db, 'studentFines'),
        where('eventId', '==', eventId),
        where('status', '==', 'excused')
      );
    } else {
      // Undo all excuses for selected students (across all events)
      finesQuery = query(
        collection(db, 'studentFines'),
        where('status', '==', 'excused')
      );
    }
    
    const finesSnapshot = await getDocs(finesQuery);
    
    // Filter to only selected students
    const relevantFines = finesSnapshot.docs.filter((fineDoc) => {
      const data = fineDoc.data() as StudentFine;
      return studentIds.includes(data.studentId);
    });
    
    // Update fines back to pending
    const updatePromises = relevantFines.map((fineDoc) =>
      updateDoc(doc(db, 'studentFines', fineDoc.id), {
        status: 'pending',
        excusedBy: null,
        excusedByRole: null,
        excusedByName: null,
        excusedAt: null,
      })
    );
    
    await Promise.all(updatePromises);

    // Try to delete excusedAttendance records for selected students
    try {
      for (const studentId of studentIds) {
        let excusedQuery;
        if (eventId) {
          excusedQuery = query(
            collection(db, 'excusedAttendance'),
            where('eventId', '==', eventId),
            where('studentId', '==', studentId)
          );
        } else {
          excusedQuery = query(
            collection(db, 'excusedAttendance'),
            where('studentId', '==', studentId)
          );
        }
        const excusedSnapshot = await getDocs(excusedQuery);
        await Promise.all(excusedSnapshot.docs.map((excuseDoc) => deleteDoc(doc(db, 'excusedAttendance', excuseDoc.id))));
      }
    } catch (err) {
      console.warn('Could not delete some excusedAttendance records:', err);
    }

    return relevantFines.length;
  } catch (error) {
    console.error('Error undoing excuses for students:', error);
    throw error;
  }
};

export const getExcusedAttendance = async (eventId?: string, studentId?: string): Promise<ExcusedAttendance[]> => {
  try {
    let q;
    if (eventId && studentId) {
      q = query(
        collection(db, 'excusedAttendance'),
        where('eventId', '==', eventId),
        where('studentId', '==', studentId)
      );
    } else if (eventId) {
      q = query(
        collection(db, 'excusedAttendance'),
        where('eventId', '==', eventId)
      );
    } else if (studentId) {
      q = query(
        collection(db, 'excusedAttendance'),
        where('studentId', '==', studentId)
      );
    } else {
      q = collection(db, 'excusedAttendance');
    }

    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => {
      const data = doc.data() as any;
      return {
        id: doc.id,
        eventId: data.eventId,
        studentId: data.studentId,
        reason: data.reason,
        excusedBy: data.excusedBy,
        excusedAt: data.excusedAt,
        originalAttendanceId: data.originalAttendanceId
      } as ExcusedAttendance;
    });
  } catch (error) {
    console.error('Error fetching excused attendance:', error);
    throw error;
  }
};

/**
 * Delete/Remove an attendance record
 */
export const deleteAttendanceRecord = async (attendanceId: string): Promise<void> => {
  try {
    await deleteDoc(doc(db, 'attendance', attendanceId));
  } catch (error) {
    console.error('Error deleting attendance record:', error);
    throw error;
  }
};

export const getDepartmentExcusedAttendance = async (departmentStudentIds: string[]): Promise<ExcusedAttendance[]> => {
  try {
    if (departmentStudentIds.length === 0) {
      return [];
    }

    // Batch queries for Firestore 'in' limit
    const batchSize = 10;
    const batches = [];
    
    for (let i = 0; i < departmentStudentIds.length; i += batchSize) {
      const batch = departmentStudentIds.slice(i, i + batchSize);
      const q = query(
        collection(db, 'excusedAttendance'),
        where('studentId', 'in', batch)
      );
      batches.push(getDocs(q));
    }

    const results = await Promise.all(batches);
    const allExcused: ExcusedAttendance[] = [];
    
    results.forEach(querySnapshot => {
      const excused = querySnapshot.docs.map(doc => {
        const data = doc.data() as any;
        return {
          id: doc.id,
          eventId: data.eventId,
          studentId: data.studentId,
          reason: data.reason,
          excusedBy: data.excusedBy,
          excusedAt: data.excusedAt,
          originalAttendanceId: data.originalAttendanceId
        } as ExcusedAttendance;
      });
      allExcused.push(...excused);
    });

    return allExcused;
  } catch (error) {
    console.error('Error fetching department excused attendance:', error);
    throw error;
  }
};

/**
 * Excuse ALL events for a specific student (all pending fines across all events)
 */
export const excuseAllEventsForStudent = async (
  studentId: string,
  excusedByName: string,
  excusedByRole: 'Dean' | 'DSAS',
  excuseReason: string
): Promise<void> => {
  try {
    // Get all pending fines for this student
    const finesQuery = query(
      collection(db, 'studentFines'),
      where('studentId', '==', studentId),
      where('status', '==', 'pending')
    );
    
    const finesSnapshot = await getDocs(finesQuery);
    const pendingFines = finesSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as StudentFine[];

    if (pendingFines.length === 0) {
      console.log('No pending fines to excuse for student:', studentId);
      return;
    }

    // Group fines by event and session for excusedAttendance records
    const excuseRecords = new Map<string, { eventId: string; sessionType?: string; dayNumber?: number }>();
    
    pendingFines.forEach(fine => {
      const key = `${fine.eventId}-${fine.sessionType || 'general'}-${fine.dayNumber || 0}`;
      if (!excuseRecords.has(key)) {
        excuseRecords.set(key, {
          eventId: fine.eventId,
          sessionType: fine.sessionType,
          dayNumber: fine.dayNumber
        });
      }
    });

    // Update all pending fines to excused status (this is the critical operation)
    const updatePromises = pendingFines.map(fine => 
      updateDoc(doc(db, 'studentFines', fine.id!), {
        status: 'excused',
        excusedByRole,
        excusedByName,
        excuseReason,
        excusedAt: Timestamp.now()
      })
    );

    await Promise.all(updatePromises);

    // Try to create excusedAttendance records, but don't fail if there are permission issues
    try {
      const excusePromises = Array.from(excuseRecords.values()).map(record =>
        addDoc(collection(db, 'excusedAttendance'), {
          eventId: record.eventId,
          studentId,
          reason: `Excused for all events by ${excusedByRole}`,
          excusedBy: excusedByName,
          excusedByRole,
          excuseReason,
          excusedAt: Timestamp.now(),
          sessionType: record.sessionType,
          dayNumber: record.dayNumber
        })
      );

      await Promise.all(excusePromises);
    } catch (excuseErr: any) {
      console.warn('Could not create all excusedAttendance records (fines still updated):', excuseErr);
      // Don't throw - the fines have been successfully updated which is the main goal
    }
    
    console.log(`Successfully excused ${pendingFines.length} fines across ${excuseRecords.size} sessions for student ${studentId}`);
  } catch (error) {
    console.error('Error excusing all events for student:', error);
    throw error;
  }
};
