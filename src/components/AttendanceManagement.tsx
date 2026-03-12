import { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { ArrowLeft, Users, CheckCircle, Clock, Search, RefreshCw, QrCode, Scan, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { recordAttendance, getEventAttendance, closeEventAttendance, reopenEventAttendance, isAttendanceReopened, getExcusedAttendance, type AttendanceRecord, type ExcusedAttendance } from '../services/firebaseService';
import { Timestamp, collection, query, getDocs, doc, getDoc, updateDoc, deleteDoc, where, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { toast } from '../hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

interface StudentAccount {
  uid: string;
  name: string;
  schoolId: string;
  email: string;
  department: string;
  departmentId: number;
  courseId?: string;
  courseName?: string;
}

interface AttendanceSession {
  sessionType: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out';
  date: string;
  dayNumber: number;
  time?: string;
  isClosed?: boolean;
}

interface AssignedEvent {
  id?: string | number;
  title: string;
  date: string;
  time?: string;
  timeInStart?: string;
  timeInEnd?: string;
  location?: string;
  description?: string;
  status?: 'upcoming' | 'ongoing' | 'completed' | 'archived' | 'Active' | 'Completed';
  attendanceClosed?: boolean;
  attendanceReopened?: boolean;
  numberOfDays?: number;
  attendanceSessions?: AttendanceSession[];
  fineAmount?: number;
  selectedCourses?: string[];
}

interface AttendanceManagementProps {
  event: AssignedEvent & { attendanceType?: 'SSG' | 'Department' };
  onBack: () => void;
  onEventUpdate?: (updatedEvent: AssignedEvent) => void;
}

export const AttendanceManagement = ({ event, onBack, onEventUpdate }: AttendanceManagementProps) => {
  const { user } = useAuth();
  const currentUserUid = auth.currentUser?.uid;
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [studentIdInput, setStudentIdInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [qrScannerMode, setQrScannerMode] = useState(true);
  const [isScannerActive, setIsScannerActive] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanSuccess, setScanSuccess] = useState(false);
  const [lastScannedStudent, setLastScannedStudent] = useState<StudentAccount | null>(null);
  const [scanTimeout, setScanTimeout] = useState<NodeJS.Timeout | null>(null);
  const [excusedAttendance, setExcusedAttendance] = useState<ExcusedAttendance[]>([]);
  const qrInputRef = useRef<HTMLInputElement>(null);
  
  // Facilitator name state
  const [facilitatorName, setFacilitatorName] = useState('');
  const [attendanceStarted, setAttendanceStarted] = useState(false);
  const [attendanceStartTime, setAttendanceStartTime] = useState<Date | null>(null);
  
  // Multi-day session state
  const [selectedSession, setSelectedSession] = useState<AttendanceSession | null>(null);
  const [showSessionSelector, setShowSessionSelector] = useState(false);
  
  // Time logging state for sessions
  const [sessionTimeLogs, setSessionTimeLogs] = useState<{
    morningTimeIn?: string;
    morningTimeOut?: string;
    afternoonTimeIn?: string;
    afternoonTimeOut?: string;
    morningCompleted?: boolean;
    afternoonCompleted?: boolean;
  }>({});
  
  // Scanner Test Mode
  const [testMode, setTestMode] = useState(false);
  const [testBuffer, setTestBuffer] = useState('');
  const [testLog, setTestLog] = useState<string[]>([]);
  const [testTimeout, setTestTimeout] = useState<NodeJS.Timeout | null>(null);
  
  // Check if event has sessions (both single-day and multi-day)
  const hasSessions = event.attendanceSessions && event.attendanceSessions.length > 0;
  
  // Check if this is a multi-day event (more than 1 day)
  const isMultiDayEvent = event.numberOfDays && event.numberOfDays > 1;
  
  // Determine session type based on event configuration
  const sessionType = event.numberOfDays === 1 ? 'morning-only' : 'whole-day';

  // Reset per-session state when switching sessions to avoid mixing data across sessions
  useEffect(() => {
    if (!hasSessions) return;
    setAttendanceStarted(false);
    setAttendanceStartTime(null);
    setLastScannedStudent(null);
    setStudentIdInput('');
  }, [selectedSession]);

  // Load session time logs from Firestore
  useEffect(() => {
    const loadSessionTimeLogs = async () => {
      if (!event.id) return;
      
      try {
        const eventDoc = await getDoc(doc(db, 'events', event.id.toString()));
        if (eventDoc.exists()) {
          const eventData = eventDoc.data();
          if (eventData.sessionTimeLogs) {
            setSessionTimeLogs(eventData.sessionTimeLogs);
          }
        }
      } catch (error) {
        console.error('Error loading session time logs:', error);
      }
    };
    
    loadSessionTimeLogs();
  }, [event.id]);

  // Load students from Firestore - either all students (SSG) or department students (Department)
  useEffect(() => {
    const loadStudents = async () => {
      if (!user?.departmentId && event.attendanceType === 'Department') return;
      
      setStudentsLoading(true);
      setStudentsError(null);
      
      try {
        const q = query(collection(db, 'studentAccounts'));
        const querySnapshot = await getDocs(q);
        
        const allStudents: StudentAccount[] = [];
        querySnapshot.forEach((doc) => {
          const data = doc.data();
          allStudents.push({
            uid: doc.id,
            name: data.name || '',
            schoolId: data.schoolId || '',
            email: data.email || '',
            department: data.department || '',
            departmentId: data.departmentId || 0,
            courseId: data.courseId,
            courseName: data.courseName
          });
        });
        
        // Filter students based on attendance type
        let relevantStudents: StudentAccount[];
        if (event.attendanceType === 'SSG') {
          // SSG events show all students from all departments
          relevantStudents = allStudents;
        } else {
          // Department events show only students from the user's department
          relevantStudents = allStudents.filter(s => s.departmentId === user.departmentId);
        }
        
        // Further filter by selected courses if specified
        if (event.selectedCourses && event.selectedCourses.length > 0) {
          relevantStudents = relevantStudents.filter(s => 
            s.courseId && event.selectedCourses!.includes(s.courseId)
          );
        }
        
        setStudents(relevantStudents);
        
        if (relevantStudents.length === 0) {
          const errorMsg = event.attendanceType === 'SSG' 
            ? 'No student accounts found in the system. Please contact an administrator.'
            : 'No student accounts found for your department. Please contact an administrator.';
          setStudentsError(errorMsg);
        }
      } catch (error) {
        console.error('Error loading student accounts:', error);
        setStudentsError('Failed to load student accounts. Please try refreshing the page or contact support.');
        
        // Fallback to localStorage as backup
        try {
          const stored = localStorage.getItem('studentAccounts');
          const localStudents: StudentAccount[] = stored ? JSON.parse(stored) : [];
          
          let fallbackStudents: StudentAccount[];
          if (event.attendanceType === 'SSG') {
            fallbackStudents = localStudents;
          } else {
            fallbackStudents = localStudents.filter(s => s.departmentId === user.departmentId);
          }
          
          if (fallbackStudents.length > 0) {
            setStudents(fallbackStudents);
            setStudentsError('Using cached student data. Some information may be outdated.');
          }
        } catch (localError) {
          console.error('Error loading from localStorage:', localError);
        }
      } finally {
        setStudentsLoading(false);
      }
    };
    
    loadStudents();
  }, [user?.departmentId, event.attendanceType]);

  // Load attendance records and excused attendance for this event
  useEffect(() => {
    const loadAttendanceRecords = async () => {
      if (!event.id) {
        console.warn('No event ID provided for attendance loading');
        setIsLoading(false);
        return;
      }
      
      setIsLoading(true);
      try {
        const eventIdStr = event.id.toString();
        console.log('Loading attendance for event:', eventIdStr);
        
        const records = await getEventAttendance(eventIdStr);
        console.log('Loaded attendance records:', records.length);
        setAttendanceRecords(records);
        
        // Load excused attendance for this event
        const excused = await getExcusedAttendance(eventIdStr);
        setExcusedAttendance(excused);
        
        // Check if attendance is closed or reopened from database
        if (!event.attendanceClosed) {
          const { isAttendanceClosed } = await import('../services/firebaseService');
          const isClosed = await isAttendanceClosed(eventIdStr);
          if (isClosed && onEventUpdate) {
            // Update the event status to reflect database state
            onEventUpdate({ ...event, attendanceClosed: true });
          }
        }
        
        // Check if attendance is reopened
        const isReopened = await isAttendanceReopened(eventIdStr);
        if (isReopened && onEventUpdate) {
          onEventUpdate({ ...event, attendanceReopened: true });
        }
      } catch (error) {
        console.error('Error loading attendance records:', error);
        toast({
          title: "Error",
          description: "Failed to load attendance records",
          variant: "destructive",
        });
        setAttendanceRecords([]); // Set empty array on error
      } finally {
        setIsLoading(false);
      }
    };

    loadAttendanceRecords();
  }, [event.id]);

  // CRITICAL: Real-time listener for session completion status
  useEffect(() => {
    if (!event.id || !hasSessions) return;

    const eventIdStr = event.id.toString();
    const departmentId = event.attendanceType === 'Department' ? user?.departmentId : undefined;

    // Build query for attendance status - filter by event and optionally by department
    let statusQuery = query(
      collection(db, 'attendanceStatus'),
      where('eventId', '==', eventIdStr)
    );

    // If this is a department event, only listen to this department's status updates
    if (departmentId !== undefined) {
      statusQuery = query(
        collection(db, 'attendanceStatus'),
        where('eventId', '==', eventIdStr),
        where('departmentId', '==', departmentId)
      );
    }

    const unsubscribe = onSnapshot(statusQuery, (snapshot) => {
      if (!event.attendanceSessions) return;

      const updatedSessions = [...event.attendanceSessions];
      let hasChanges = false;

      snapshot.docs.forEach(docSnapshot => {
        const data = docSnapshot.data();
        if (data.sessionClosed && data.sessionType && data.dayNumber !== undefined) {
          // Find the matching session and mark it as closed
          const sessionIndex = updatedSessions.findIndex(
            s => s.sessionType === data.sessionType && s.dayNumber === data.dayNumber
          );
          
          if (sessionIndex !== -1 && !updatedSessions[sessionIndex].isClosed) {
            updatedSessions[sessionIndex] = { 
              ...updatedSessions[sessionIndex], 
              isClosed: true 
            };
            hasChanges = true;
          }
        }
      });

      // Update UI if there are changes
      if (hasChanges && onEventUpdate) {
        onEventUpdate({ ...event, attendanceSessions: updatedSessions });
        
        // Update selected session if it's the one that got closed
        if (selectedSession) {
          const updatedSession = updatedSessions.find(
            s => s.sessionType === selectedSession.sessionType && 
                 s.dayNumber === selectedSession.dayNumber
          );
          if (updatedSession?.isClosed) {
            setSelectedSession(updatedSession);
          }
        }
      }
    });

    return () => unsubscribe();
  }, [event.id, hasSessions, event.attendanceType, user?.departmentId]);


  const filteredStudents = students.filter(student =>
    student.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (student.schoolId && String(student.schoolId).toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // Filter attendance records by selected session when sessions exist
  const sessionAttendanceRecords = hasSessions && selectedSession
    ? attendanceRecords.filter(record => 
        record.sessionType === selectedSession.sessionType && 
        record.dayNumber === selectedSession.dayNumber
      )
    : attendanceRecords;

  const presentStudents = sessionAttendanceRecords.filter(record => record.status === 'present');
  const presentStudentIds = new Set(presentStudents.map(record => record.studentId));

  // QR Scanner functions
  const handleQRScannerInput = (value: string) => {
    // Prevent scanning if attendance is closed (unless reopened for viewing only) or not started
    if ((event.attendanceClosed && !event.attendanceReopened) || !attendanceStarted) return;
    
    // Prevent scanning if selected session is closed
    if (hasSessions && selectedSession?.isClosed) return;
    
    // Clear any existing timeout
    if (scanTimeout) {
      clearTimeout(scanTimeout);
    }

    // Set scanning state
    setIsScanning(true);
    setStudentIdInput(value);

    // Check if we have a complete JSON object
    if (value.trim().startsWith('{') && value.trim().endsWith('}')) {
      try {
        // Validate it's proper JSON
        JSON.parse(value.trim());
        // If valid JSON, process immediately
        processQRScan(value.trim());
        setIsScanning(false);
        return;
      } catch (error) {
        // Not valid JSON yet, continue with timeout approach
      }
    }

    // Fallback timeout for non-JSON or partial scans
    const timeout = setTimeout(() => {
      if (value.trim()) {
        processQRScan(value.trim());
      }
      setIsScanning(false);
    }, 100);

    setScanTimeout(timeout);
  };

  const processQRScan = async (scannedData: string) => {
    if (!event.id) return;
    
    let student: StudentAccount | undefined;
    let scannedStudentInfo: any = null;
    
    try {
      // Try to parse as JSON first
      scannedStudentInfo = JSON.parse(scannedData);
      
      // Look for student using studentId/uid from JSON
      if (scannedStudentInfo.studentId || scannedStudentInfo.uid) {
        const studentUid = scannedStudentInfo.studentId || scannedStudentInfo.uid;
        student = students.find(s => s.uid === studentUid);
      }
      
      // If no student found by UID, try to find by name
      if (!student && scannedStudentInfo.name) {
        student = students.find(s => s.name.toLowerCase() === scannedStudentInfo.name.toLowerCase());
      }
      
    } catch (error) {
      // If JSON parsing fails, treat as schoolId (fallback to old behavior)
      student = students.find(s => s.schoolId && String(s.schoolId).toLowerCase() === scannedData.toLowerCase());
    }
    
    if (!student) {
      const displayId = scannedStudentInfo?.name || scannedStudentInfo?.studentId || scannedData;
      toast({
        title: "Student Not Found",
        description: `No student found with ID/Name: ${displayId}`,
        variant: "destructive",
      });
      setStudentIdInput('');
      // Refocus scanner input only if scanner is active
      if (isScannerActive) {
        setTimeout(() => qrInputRef.current?.focus(), 100);
      }
      return;
    }

    // Check if already present
    if (presentStudentIds.has(student.uid)) {
      toast({
        title: "Already Present",
        description: `${student.name} (${student.schoolId}) is already marked as present`,
        variant: "destructive",
      });
      setStudentIdInput('');
      // Refocus scanner input only if scanner is active
      if (isScannerActive) {
        setTimeout(() => qrInputRef.current?.focus(), 100);
      }
      return;
    }

    // Mark present and set as last scanned student
    setLastScannedStudent(student);
    setScanSuccess(true);
    await handleMarkPresent(student);
    
    // Clear input and refocus only if scanner is active
    setStudentIdInput('');
    if (isScannerActive) {
      setTimeout(() => qrInputRef.current?.focus(), 50);
    }
    
    // Show success with scanned data info
    if (scannedStudentInfo) {
      toast({
        title: "QR Scan Success",
        description: `${student.name} attendance recorded from QR code`,
      });
    }
    
    // Clear success state and last scanned after 2 seconds
    setTimeout(() => {
      setScanSuccess(false);
      setLastScannedStudent(null);
    }, 2000);
  };

  // Focus QR input only when scanner is actively listening
  useEffect(() => {
    if (!qrScannerMode || !isScannerActive || !qrInputRef.current) return;
    
    const input = qrInputRef.current;
    
    // Focus when scanner becomes active
    input.focus();
  }, [qrScannerMode, isScannerActive]);

  // Scanner Test Mode - Global keydown listener
  useEffect(() => {
    if (!testMode) return;

    const handleTestKeydown = (e: KeyboardEvent) => {
      // Skip modifier keys and special keys
      if (e.ctrlKey || e.altKey || e.metaKey || e.key.length > 1 && e.key !== 'Enter') {
        return;
      }

      const timestamp = new Date().toLocaleTimeString();
      
      if (e.key === 'Enter') {
        // Process buffer on Enter
        if (testBuffer.trim()) {
          setTestLog(prev => [...prev, `[${timestamp}] COMPLETE: "${testBuffer}"`].slice(-10));
          setTestBuffer('');
        }
        
        // Clear timeout
        if (testTimeout) {
          clearTimeout(testTimeout);
          setTestTimeout(null);
        }
      } else {
        // Add character to buffer
        const newBuffer = testBuffer + e.key;
        setTestBuffer(newBuffer);
        setTestLog(prev => [...prev, `[${timestamp}] KEY: "${e.key}" (Buffer: "${newBuffer}")`].slice(-10));
        
        // Clear existing timeout
        if (testTimeout) {
          clearTimeout(testTimeout);
        }
        
        // Set new timeout for auto-completion
        const timeout = setTimeout(() => {
          if (newBuffer.trim()) {
            setTestLog(prev => [...prev, `[${new Date().toLocaleTimeString()}] AUTO-COMPLETE: "${newBuffer}"`].slice(-10));
            setTestBuffer('');
          }
          setTestTimeout(null);
        }, 1000); // 1 second timeout
        
        setTestTimeout(timeout);
      }
    };

    document.addEventListener('keydown', handleTestKeydown);
    
    return () => {
      document.removeEventListener('keydown', handleTestKeydown);
      if (testTimeout) {
        clearTimeout(testTimeout);
      }
    };
  }, [testMode, testBuffer, testTimeout]);

  const clearTestLog = () => {
    setTestLog([]);
    setTestBuffer('');
    if (testTimeout) {
      clearTimeout(testTimeout);
      setTestTimeout(null);
    }
  };

  // Mark student as present by Student ID
  const handleMarkPresentByStudentId = async () => {
    if (!event.id || !studentIdInput.trim() || (event.attendanceClosed && !event.attendanceReopened) || !attendanceStarted || event.attendanceReopened) return;
    
    // Prevent manual entry if selected session is closed
    if (hasSessions && selectedSession?.isClosed) {
      toast({
        title: "Session Closed",
        description: "This session is already closed. You cannot modify attendance.",
        variant: "destructive",
      });
      return;
    }
    
    // Find student by school ID
    const student = students.find(s => s.schoolId && String(s.schoolId).toLowerCase() === studentIdInput.toLowerCase().trim());
    
    if (!student) {
      toast({
        title: "Student Not Found",
        description: `No student found with ID: ${studentIdInput}`,
        variant: "destructive",
      });
      return;
    }

    // Check if already present
    if (presentStudentIds.has(student.uid)) {
      toast({
        title: "Already Present",
        description: `${student.name} (${student.schoolId}) is already marked as present`,
        variant: "destructive",
      });
      setStudentIdInput('');
      return;
    }

    // Mark present using existing function
    await handleMarkPresent(student);
    setStudentIdInput('');
  };

  // State for confirmation dialogs
  const [showCompleteSessionDialog, setShowCompleteSessionDialog] = useState(false);
  const [showCloseAttendanceDialog, setShowCloseAttendanceDialog] = useState(false);
  
  // State for viewing all present students
  const [showPresentStudentsDialog, setShowPresentStudentsDialog] = useState(false);
  
  // State for remove confirmation
  const [showRemoveConfirmDialog, setShowRemoveConfirmDialog] = useState(false);
  const [selectedAttendanceToRemove, setSelectedAttendanceToRemove] = useState<{
    attendanceId: string;
    studentName: string;
  } | null>(null);
  
  // State for mark all present confirmation
  const [showMarkAllPresentDialog, setShowMarkAllPresentDialog] = useState(false);

  // Mark session as complete and assign fines for absent students
  const handleCompleteSession = async () => {
    if (!event.id || !selectedSession || !hasSessions) return;
    
    setShowCompleteSessionDialog(false);
    
    try {
      const { completeAttendanceSession, assignFinesForMissedSession } = await import('../services/firebaseService');
      
      // CRITICAL: Pass departmentId for department isolation
      const departmentId = event.attendanceType === 'Department' ? user?.departmentId : undefined;
      
      // Persist session completion via attendanceStatus (allowed for LSG/DSAS)
      await completeAttendanceSession(
        event.id.toString(),
        selectedSession.sessionType,
        selectedSession.dayNumber,
        user?.id,
        departmentId // CRITICAL: Include departmentId for department-specific events
      );
      
      // Assign fines for students who missed this session
      // CRITICAL: Pass departmentId for LSG events to prevent cross-department fines
      let finesAssigned = 0;
      if (event.fineAmount && event.fineAmount > 0) {
        // For Department events (LSG), only assign fines to students in the user's department
        const departmentId = event.attendanceType === 'Department' ? user?.departmentId : undefined;
        
        finesAssigned = await assignFinesForMissedSession(
          event.id.toString(),
          selectedSession.sessionType,
          selectedSession.dayNumber,
          selectedSession.date,
          departmentId, // Pass department ID to filter students
          facilitatorName // Pass facilitator name to store in fine records
        );
      }
      
      // Update local state/UI immediately
      if (event.attendanceSessions) {
        const updatedSessions = event.attendanceSessions.map(s =>
          s.sessionType === selectedSession.sessionType && s.dayNumber === selectedSession.dayNumber
            ? { ...s, isClosed: true }
            : s
        );
        const updatedEvent = { ...event, attendanceSessions: updatedSessions };
        onEventUpdate?.(updatedEvent);
        setSelectedSession({ ...selectedSession, isClosed: true });
      }
      
      // Show toast with session completion and fine information
      const departmentInfo = event.attendanceType === 'Department' ? ` in your department` : '';
      const description = finesAssigned > 0
        ? `Session closed. ${finesAssigned} student(s)${departmentInfo} were assigned fines for missing this session.`
        : `${selectedSession.sessionType} for Day ${selectedSession.dayNumber} has been marked as complete.`;
      
      toast({
        title: 'Session Completed',
        description,
      });
    } catch (error) {
      console.error('Error completing session:', error);
      toast({
        title: 'Error',
        description: 'Failed to complete session',
        variant: 'destructive',
      });
    }
  };

  // Close attendance for the event
  const handleCloseAttendance = async () => {
    if (!event.id || !user?.id) return;
    
    setShowCloseAttendanceDialog(false);
    
    try {
      // CRITICAL: Pass departmentId for department isolation
      const departmentId = event.attendanceType === 'Department' ? user?.departmentId : undefined;
      
      await closeEventAttendance(event.id.toString(), user.id, departmentId);
      
      // Automatically assign fines to students who missed the event
      const { assignFinesForMissedEvent } = await import('../services/firebaseService');
      const absentStudentCount = await assignFinesForMissedEvent(event.id.toString(), facilitatorName);
      
      // Update the event locally
      const updatedEvent = { ...event, attendanceClosed: true };
      onEventUpdate?.(updatedEvent);
      
      toast({
        title: "Success",
        description: `Attendance has been closed for this event. ${absentStudentCount} students have been assigned fines for missing attendance.`,
      });
    } catch (error) {
      console.error('Error closing attendance:', error);
      toast({
        title: "Error", 
        description: "Failed to close attendance",
        variant: "destructive",
      });
    }
  };

  // Reopen attendance for the event (view-only mode)
  const handleReopenAttendance = async () => {
    if (!event.id || !user?.id) return;
    
    try {
      const userRole = user?.role === 'admin' ? 'SSG' : 'admin'; // Determine correct role
      await reopenEventAttendance(event.id.toString(), user.id, userRole);
      
      // Update local state
      if (onEventUpdate) {
        onEventUpdate({ ...event, attendanceReopened: true });
      }
      
      toast({
        title: "Success",
        description: "Attendance has been reopened in view-only mode. A log entry has been created for transparency.",
        variant: "default",
      });
    } catch (error) {
      console.error('Error reopening attendance:', error);
      toast({
        title: "Error", 
        description: "Failed to reopen attendance",
        variant: "destructive",
      });
    }
  };

  // Handle removing a present mark
  const handleRemovePresent = (attendanceId: string, studentName: string) => {
    setSelectedAttendanceToRemove({ attendanceId, studentName });
    setShowRemoveConfirmDialog(true);
  };

  const confirmRemovePresent = async () => {
    if (!selectedAttendanceToRemove) return;
    
    try {
      const { attendanceId, studentName } = selectedAttendanceToRemove;
      const attendanceRef = doc(db, 'attendance', attendanceId);

      // Directly delete the record (rules now allow LSG delete for their dept)
      await deleteDoc(attendanceRef);

      // Optimistically update UI: remove from local state so counts/status update instantly
      setAttendanceRecords(prev => prev.filter(r => r.id !== attendanceId));
      
      toast({
        title: "Success",
        description: `Removed attendance for ${studentName}`,
      });
    } catch (error) {
      console.error('Error removing attendance:', error);
      toast({
        title: "Error",
        description: "Failed to remove attendance. Please try again.",
        variant: "destructive",
      });
    } finally {
      setShowRemoveConfirmDialog(false);
      setSelectedAttendanceToRemove(null);
    }
  };

  // Handle marking all students as present
  const handleMarkAllPresent = () => {
    setShowMarkAllPresentDialog(true);
  };

  const confirmMarkAllPresent = async () => {
    if (!event.id || !attendanceStarted) return;
    
    setShowMarkAllPresentDialog(false);
    setIsLoading(true);
    
    try {
      // Filter students who are not already present and not excused
      const excusedStudentIds = new Set(excusedAttendance.map(e => e.studentId));
      const studentsToMark = filteredStudents.filter(
        student => !presentStudentIds.has(student.uid) && !excusedStudentIds.has(student.uid)
      );
      
      if (studentsToMark.length === 0) {
        toast({
          title: "No Students to Mark",
          description: "All students are already marked as present or excused.",
        });
        setIsLoading(false);
        return;
      }
      
      // Mark all students as present
      for (const student of studentsToMark) {
        const attendanceData: any = {
          studentId: student.uid,
          eventId: event.id.toString(),
          status: 'present' as const,
          points: 10,
          checkInTime: Timestamp.now(),
          lsgUid: currentUserUid || '',
          facilitatorName: facilitatorName,
          sessionStartTime: attendanceStartTime ? Timestamp.fromDate(attendanceStartTime) : Timestamp.now(),
          // CRITICAL: departmentId required by rules (use number to match user profile)
          departmentId: (user?.departmentId ?? student.departmentId)
        };
        
        // Add session information if applicable
        if (hasSessions && selectedSession) {
          attendanceData.sessionType = selectedSession.sessionType;
          attendanceData.dayNumber = selectedSession.dayNumber;
          attendanceData.sessionDate = selectedSession.date;
        }
        
        await recordAttendance(attendanceData);
      }
      
      // Refresh attendance records
      const updatedRecords = await getEventAttendance(event.id.toString());
      setAttendanceRecords(updatedRecords);
      
      toast({
        title: "Success",
        description: `Marked ${studentsToMark.length} student(s) as present`,
      });
    } catch (error) {
      console.error('Error marking all present:', error);
      toast({
        title: "Error",
        description: "Failed to mark all students as present. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Start attendance session
  const handleStartAttendance = () => {
    if (!facilitatorName.trim()) {
      toast({
        title: "Facilitator Name Required",
        description: "Please enter your name before starting attendance.",
        variant: "destructive",
      });
      return;
    }
    
    setAttendanceStarted(true);
    setAttendanceStartTime(new Date());
    
    toast({
      title: "Attendance Started",
      description: `Attendance session started by ${facilitatorName}`,
    });
  };

  // Mark student as present (simulate QR code scan)
  const handleMarkPresent = async (student: StudentAccount) => {
    if (!event.id || (event.attendanceClosed && !event.attendanceReopened) || !attendanceStarted) return;
    
    // If attendance is reopened, it's view-only mode - prevent new entries
    if (event.attendanceReopened) {
      toast({
        title: "View Only Mode",
        description: "This attendance has been reopened in view-only mode. No new entries can be added.",
        variant: "default",
      });
      return;
    }
    
    // Preserve scroll position when in scanner mode
    const scrollPosition = isScannerActive ? window.scrollY : null;
    
    try {
      const attendanceData: any = {
        studentId: student.uid,
        eventId: event.id.toString(),
        status: 'present' as const,
        points: 10, // Default points for attendance
        checkInTime: Timestamp.now(),
        lsgUid: currentUserUid || '',
        facilitatorName: facilitatorName,
        sessionStartTime: attendanceStartTime ? Timestamp.fromDate(attendanceStartTime) : Timestamp.now(),
        // CRITICAL: departmentId required by rules (use number to match user profile)
        departmentId: (user?.departmentId ?? student.departmentId)
      };
      
      // Add session information when event has defined sessions (works for 1-day and multi-day)
      if (hasSessions && selectedSession) {
        attendanceData.sessionType = selectedSession.sessionType;
        attendanceData.dayNumber = selectedSession.dayNumber;
        attendanceData.sessionDate = selectedSession.date;
      }

      const recordId = await recordAttendance(attendanceData);
      
      // Refresh attendance records after adding new one
      const updatedRecords = await getEventAttendance(event.id.toString());
      setAttendanceRecords(updatedRecords);
      
      // Restore scroll position if in scanner mode to prevent auto-scroll
      if (scrollPosition !== null) {
        requestAnimationFrame(() => {
          window.scrollTo({ top: scrollPosition, behavior: 'instant' });
        });
      }
      
      toast({
        title: "Success",
        description: `${student.name} marked as present`,
      });
    } catch (error) {
      console.error('Error recording attendance:', error);
      toast({
        title: "Error",
        description: "Failed to record attendance",
        variant: "destructive",
      });
    }
  };

  // Record time log for session
  const handleRecordTime = async (timeType: 'morningTimeIn' | 'morningTimeOut' | 'afternoonTimeIn' | 'afternoonTimeOut') => {
    if (!event.id) return;
    
    const now = new Date();
    const timeString = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    
    const updatedLogs = {
      ...sessionTimeLogs,
      [timeType]: timeString
    };
    
    setSessionTimeLogs(updatedLogs);
    
    // Save to Firestore
    try {
      const eventRef = doc(db, 'events', event.id.toString());
      await updateDoc(eventRef, {
        sessionTimeLogs: updatedLogs
      });
      
      toast({
        title: "Time Recorded",
        description: `${timeType.replace(/([A-Z])/g, ' $1').trim()} logged at ${timeString}`,
      });
    } catch (error) {
      console.error('Error saving time log:', error);
      toast({
        title: "Error",
        description: "Failed to save time log",
        variant: "destructive",
      });
    }
  };

  // Complete a session (morning or afternoon)
  const handleCompleteTimeSession = async (session: 'morning' | 'afternoon') => {
    if (!event.id) return;
    
    const updatedLogs = {
      ...sessionTimeLogs,
      [`${session}Completed`]: true
    };
    
    setSessionTimeLogs(updatedLogs);
    
    try {
      const eventRef = doc(db, 'events', event.id.toString());
      await updateDoc(eventRef, {
        sessionTimeLogs: updatedLogs
      });
      
      toast({
        title: "Session Completed",
        description: `${session.charAt(0).toUpperCase() + session.slice(1)} session has been marked as complete`,
      });
    } catch (error) {
      console.error('Error completing session:', error);
      toast({
        title: "Error",
        description: "Failed to complete session",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-success/10 to-success/20">
      <div className="responsive-container py-4 sm:py-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4 sm:mb-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
            <div className="flex gap-2">
              <Button 
                onClick={onBack} 
                variant="outline" 
                size="sm"
                className="border-success/20 text-success hover:bg-success/10"
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                <span className="hidden sm:inline">Back to Dashboard</span>
                <span className="sm:hidden">Back</span>
              </Button>
              
              <Button 
                onClick={() => setShowPresentStudentsDialog(true)}
                variant="outline" 
                size="sm"
                className="border-success/20 text-success hover:bg-success/10"
              >
                <Users className="h-4 w-4 mr-2" />
                <span className="hidden sm:inline">View Present ({presentStudents.length})</span>
                <span className="sm:hidden">Present ({presentStudents.length})</span>
              </Button>
            </div>
            
            <div>
              <h1 className="text-lg sm:text-2xl font-bold text-foreground">Attendance Management</h1>
              <p className="text-sm sm:text-base text-muted-foreground">{event.title}</p>
              {event.attendanceClosed && (
                <div className="mt-2 flex gap-2 flex-wrap">
                  <Badge variant="secondary" className="bg-warning/10 text-warning border-warning/20 text-xs sm:text-sm">
                    Attendance Closed - View Only
                  </Badge>
                  {event.attendanceReopened && (
                    <Badge variant="outline" className="bg-blue-50 text-blue-600 border-blue-200 text-xs sm:text-sm">
                      Reopened (Logged)
                    </Badge>
                  )}
                </div>
              )}
            </div>
          </div>
          
          {/* Complete Session Button for events with sessions - LSG only */}
          {user?.role === 'lsg' && hasSessions && selectedSession && !selectedSession.isClosed && attendanceStarted && !event.attendanceClosed && (
            <Button 
              onClick={() => setShowCompleteSessionDialog(true)}
              variant="default" 
              size="sm"
              className="bg-success hover:bg-success/90"
            >
              <CheckCircle className="h-4 w-4 mr-2" />
              <span className="hidden sm:inline">Complete Session</span>
              <span className="sm:inline">Complete</span>
            </Button>
          )}
        </div>

        {/* Session Selector - for both single-day and multi-day events with sessions */}
        {hasSessions && (
          <Card className="mb-4 sm:mb-6 border-blue-200">
            <CardHeader className="bg-blue-50 p-4 sm:p-6">
              <CardTitle className="text-base sm:text-lg text-blue-900">Select Attendance Session</CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground mb-4">
                  {event.numberOfDays === 1 
                    ? 'This is a 1-day event with separate sessions. Select the session you want to manage:'
                    : `This event has ${event.numberOfDays} days with ${event.attendanceSessions!.length} total sessions. Select the session you want to manage:`
                  }
                </p>
                
                {selectedSession ? (
                  <div className={`flex items-center justify-between p-4 border rounded-lg ${
                    selectedSession.isClosed 
                      ? 'bg-success/10 border-success/30' 
                      : 'bg-blue-50 border-blue-200'
                  }`}>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <p className={`font-semibold ${selectedSession.isClosed ? 'text-success' : 'text-blue-900'}`}>
                          Day {selectedSession.dayNumber}: {selectedSession.sessionType}
                          {selectedSession.time && <span className="ml-2">({selectedSession.time})</span>}
                        </p>
                        {selectedSession.isClosed && (
                          <Badge variant="outline" className="border-success text-success">
                            <CheckCircle className="h-3 w-3 mr-1" />
                            Closed
                          </Badge>
                        )}
                      </div>
                      <p className={`text-sm ${selectedSession.isClosed ? 'text-success/80' : 'text-blue-700'}`}>
                        {new Date(selectedSession.date).toLocaleDateString()}
                        {selectedSession.isClosed && ' - View Only'}
                      </p>
                    </div>
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => setShowSessionSelector(!showSessionSelector)}
                      className="border-blue-200"
                    >
                      {showSessionSelector ? 'Hide' : 'Change'} Sessions
                    </Button>
                  </div>
                ) : (
                  <div className="p-4 bg-warning/10 border border-warning/20 rounded-lg">
                    <p className="text-sm font-medium text-warning">
                      Please select a session to begin taking attendance
                    </p>
                  </div>
                )}
                
                {(!selectedSession || showSessionSelector) && (
                  <div className="grid grid-cols-1 gap-3 mt-4">
                    {event.attendanceSessions!.reduce((acc, session) => {
                      const dayIndex = acc.findIndex(d => d.dayNumber === session.dayNumber);
                      if (dayIndex === -1) {
                        acc.push({
                          dayNumber: session.dayNumber,
                          date: session.date,
                          sessions: [session]
                        });
                      } else {
                        acc[dayIndex].sessions.push(session);
                      }
                      return acc;
                    }, [] as { dayNumber: number; date: string; sessions: AttendanceSession[] }[]).map((day) => (
                      <div key={day.dayNumber} className="border rounded-lg p-3">
                        <h4 className="font-semibold mb-2 text-sm">
                          Day {day.dayNumber} - {new Date(day.date).toLocaleDateString()}
                        </h4>
                        <div className="grid grid-cols-2 gap-2">
                          {day.sessions.map((session, idx) => (
                            <Button
                              key={idx}
                              variant={selectedSession?.sessionType === session.sessionType && selectedSession?.dayNumber === session.dayNumber ? 'default' : 'outline'}
                              size="sm"
                              onClick={() => {
                                setSelectedSession(session);
                                setShowSessionSelector(false);
                              }}
                              className={`text-xs h-auto py-2 ${session.isClosed ? 'bg-success/10 border-success/30 hover:bg-success/20' : ''}`}
                            >
                              <div className="flex items-center justify-between w-full gap-2">
                                <div className="text-left flex-1">
                                  <div>{session.sessionType}</div>
                                  {session.time && <div className="text-xs opacity-70">{session.time}</div>}
                                </div>
                                {session.isClosed && (
                                  <CheckCircle className="h-3 w-3 text-success" />
                                )}
                              </div>
                            </Button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Facilitator Entry Form - Only show if attendance hasn't started and isn't closed */}
        {!attendanceStarted && !event.attendanceClosed && (!hasSessions || selectedSession) && (
          <Card className="mb-4 sm:mb-6 border-warning/20">
            <CardHeader className="bg-warning text-warning-foreground p-4 sm:p-6">
              <CardTitle className="text-base sm:text-lg">Start Attendance Session</CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Facilitator Name</label>
                  <Input
                    type="text"
                    value={facilitatorName}
                    onChange={(e) => setFacilitatorName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full"
                  />
                </div>
                <Button 
                  onClick={handleStartAttendance}
                  className="bg-success hover:bg-success/90"
                  disabled={!facilitatorName.trim()}
                >
                  Start Attendance Session
                  {selectedSession && (
                    <span className="ml-2 text-xs">({selectedSession.sessionType})</span>
                  )}
                </Button>
                <p className="text-sm text-muted-foreground">
                  Please enter your name before starting the attendance session. This will be recorded with the attendance data.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Attendance Session Info - Show if attendance started */}
        {attendanceStarted && attendanceStartTime && (
          <Card className="mb-4 sm:mb-6 border-success/20">
            <CardContent className="p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-success">Attendance Session Active</p>
                  <p className="text-sm text-muted-foreground">
                    Facilitated by: {facilitatorName} | Started: {attendanceStartTime.toLocaleTimeString()}
                    {selectedSession && (
                      <> | Day {selectedSession.dayNumber}: {selectedSession.sessionType}</>
                    )}
                  </p>
                </div>
                <Badge variant="outline" className="border-success text-success w-fit">
                  Session Active
                </Badge>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Event Info Card */}
        <Card className="mb-4 sm:mb-6 border-success/20">
          <CardHeader className="bg-success text-success-foreground p-4 sm:p-6">
            <CardTitle className="text-base sm:text-lg">Event Details</CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div>
                <p className="text-xs sm:text-sm text-muted-foreground">Date</p>
                <p className="font-medium text-sm sm:text-base">{event.date}</p>
              </div>
              {event.time && (
                <div>
                  <p className="text-xs sm:text-sm text-muted-foreground">Time</p>
                  <p className="font-medium text-sm sm:text-base">{event.time}</p>
                </div>
              )}
              {event.timeInStart && event.timeInEnd && (
                <div>
                  <p className="text-xs sm:text-sm text-muted-foreground">Time-in Window</p>
                  <p className="font-medium text-sm sm:text-base">{event.timeInStart} - {event.timeInEnd}</p>
                </div>
              )}
              <div>
                <p className="text-xs sm:text-sm text-muted-foreground">Attendance Type</p>
                <p className="font-medium text-sm sm:text-base">
                  {event.attendanceType === 'SSG' ? 'All Students (SSG)' : 'Department Only'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Session Cards for Single-Day Events */}
        {!isMultiDayEvent && hasSessions && event.attendanceSessions && (
          <Card className="mb-4 sm:mb-6">
            <CardHeader className="p-4 sm:p-6">
              <CardTitle className="text-base sm:text-lg">Attendance Sessions</CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                {event.attendanceSessions.map((session, idx) => (
                  <Card key={idx} className="border-2">
                    <CardContent className="p-3 sm:p-4">
                      <p className="text-xs sm:text-sm font-medium text-muted-foreground mb-1">
                        {session.sessionType}
                      </p>
                      <p className="text-base sm:text-lg font-semibold">
                        {session.time || 'N/A'}
                      </p>
                      {session.isClosed && (
                        <Badge variant="outline" className="mt-2 text-xs border-success text-success">
                          <CheckCircle className="h-3 w-3 mr-1" />
                          Completed
                        </Badge>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Loading and Error States */}
        {studentsLoading && (
          <Card className="mb-4 sm:mb-6 border-warning/20">
            <CardContent className="p-4 sm:p-6 text-center">
              <div className="flex items-center justify-center gap-2">
                <RefreshCw className="h-5 w-5 animate-spin text-primary" />
                <p className="text-sm sm:text-base">Loading student accounts...</p>
              </div>
            </CardContent>
          </Card>
        )}

        {studentsError && (
          <Card className="mb-4 sm:mb-6 border-destructive/20 bg-destructive/5">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-start gap-3">
                <XCircle className="h-5 w-5 text-destructive mt-0.5 flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-sm sm:text-base text-destructive font-medium mb-2">Error Loading Students</p>
                  <p className="text-xs sm:text-sm text-muted-foreground mb-3">{studentsError}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => window.location.reload()}
                    className="border-destructive/20 text-destructive hover:bg-destructive/10"
                  >
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Retry
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Attendance Summary */}
        <div className="responsive-grid mb-4 sm:mb-6">
          <Card className="border-success/20">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center gap-2 sm:gap-3">
                <Users className="h-6 w-6 sm:h-8 sm:w-8 text-success" />
                <div>
                  <p className="text-xl sm:text-2xl font-bold text-foreground">
                    {studentsLoading ? '-' : students.length}
                  </p>
                  <p className="text-xs sm:text-sm text-muted-foreground">Total Students</p>
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="border-success/20">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center gap-2 sm:gap-3">
                <CheckCircle className="h-6 w-6 sm:h-8 sm:w-8 text-success" />
                <div>
                  <p className="text-xl sm:text-2xl font-bold text-foreground">{presentStudents.length}</p>
                  <p className="text-xs sm:text-sm text-muted-foreground">Present</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center gap-2 sm:gap-3">
                <Clock className="h-6 w-6 sm:h-8 sm:w-8 text-muted-foreground" />
                <div>
                  <p className="text-xl sm:text-2xl font-bold text-muted-foreground">{students.length - presentStudents.length}</p>
                  <p className="text-xs sm:text-sm text-muted-foreground">Not Yet Scanned</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Search and Manual Attendance */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 mb-4 sm:mb-6">
          {/* Search Card */}
          <Card className="border-success-200">
            <CardHeader>
              <CardTitle className="text-lg">Search Students</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-center gap-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                    <Input
                      placeholder="Search by name or student ID..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => window.location.reload()}
                      disabled={isLoading}
                    >
                      <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
                      Refresh
                    </Button>
                    {attendanceStarted && !event.attendanceClosed && !(hasSessions && selectedSession?.isClosed) && (
                      <Button 
                        variant="default" 
                        size="sm" 
                        onClick={handleMarkAllPresent}
                        disabled={isLoading}
                      >
                        <CheckCircle className="h-4 w-4 mr-2" />
                        Mark All Present
                      </Button>
                    )}
                  </div>
                </div>
                
                {/* Manual Mode Toggle - Moved here below search */}
                <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border">
                  <span className="text-sm font-medium">Manual Entry Mode</span>
                  <Button 
                    variant={qrScannerMode ? "outline" : "default"}
                    size="sm"
                    onClick={() => {
                      setQrScannerMode(!qrScannerMode);
                      setIsScannerActive(false); // Reset scanner active state when switching modes
                    }}
                    disabled={event.attendanceClosed}
                  >
                    {qrScannerMode ? (
                      <>
                        <CheckCircle className="h-4 w-4 mr-2" />
                        Enable Manual
                      </>
                    ) : (
                      <>
                        <QrCode className="h-4 w-4 mr-2" />
                        Enable Scanner
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* QR Scanner / Manual Attendance Card */}
          <Card className="border-success-200">
            <CardHeader>
              <CardTitle className="text-lg">
                {qrScannerMode ? 'QR Code Scanner' : 'Manual Attendance'}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {event.attendanceClosed ? (
                <div className="text-center py-8">
                  <Clock className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-muted-foreground mb-2">Attendance Closed</h3>
                  <p className="text-sm text-muted-foreground">
                    Attendance for this event has been closed. No further changes can be made.
                  </p>
                </div>
              ) : qrScannerMode ? (
                <div className="space-y-4">
                  {/* Scanner Toggle Button */}
                  <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg border">
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-full transition-all duration-300 ${
                        isScannerActive 
                          ? 'bg-success shadow-lg shadow-success/30' 
                          : 'bg-muted'
                      }`}>
                        <Scan className={`h-5 w-5 ${
                          isScannerActive ? 'text-white' : 'text-muted-foreground'
                        }`} />
                      </div>
                      <div>
                        <p className="font-semibold text-sm">
                          {isScannerActive ? 'Scanner Active' : 'Scanner Stopped'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {isScannerActive ? 'Ready for scans' : 'Click to start scanning'}
                        </p>
                      </div>
                    </div>
                    <Button 
                      variant={isScannerActive ? "destructive" : "default"}
                      size="sm"
                      onClick={() => {
                        setIsScannerActive(!isScannerActive);
                        if (!isScannerActive) {
                          // Focus the input when starting scanner
                          setTimeout(() => qrInputRef.current?.focus(), 0);
                        }
                      }}
                      disabled={!attendanceStarted || (event.attendanceClosed && !event.attendanceReopened) || (hasSessions && selectedSession?.isClosed)}
                    >
                      {isScannerActive ? (
                        <>
                          <XCircle className="h-4 w-4 mr-2" />
                          Stop Scanning
                        </>
                      ) : (
                        <>
                          <Scan className="h-4 w-4 mr-2" />
                          Start Scanning
                        </>
                      )}
                    </Button>
                  </div>

                  {/* Enhanced Scanner Status with Visual Feedback - Only when active */}
                  {isScannerActive && (
                    <div className={`relative flex items-center gap-3 p-5 rounded-lg border-2 transition-all duration-300 ${
                      scanSuccess
                        ? 'border-success bg-success/10 shadow-lg shadow-success/20' 
                        : isScanning 
                          ? 'border-warning bg-warning/5' 
                          : 'border-success/30 bg-gradient-to-br from-success/5 to-success/10'
                    }`}>
                      {/* Status Indicator Light */}
                      <div className="relative">
                        <div className={`p-3 rounded-full transition-all duration-300 ${
                          scanSuccess
                            ? 'bg-success shadow-lg shadow-success/50' 
                            : isScanning 
                              ? 'bg-warning' 
                              : 'bg-success/60'
                        }`}>
                          <Scan className={`h-6 w-6 text-white ${
                            scanSuccess ? 'animate-scale-in' : isScanning ? 'animate-pulse' : ''
                          }`} />
                        </div>
                        {/* Pulsing Ring for Active State */}
                        {!scanSuccess && !isScanning && (
                          <span className="absolute top-0 left-0 w-full h-full">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-20"></span>
                          </span>
                        )}
                      </div>
                      
                      {/* Status Text */}
                      <div className="flex-1">
                        <p className={`font-bold text-lg transition-colors duration-300 ${
                          scanSuccess
                            ? 'text-success' 
                            : isScanning 
                              ? 'text-warning' 
                              : 'text-success/80'
                        }`}>
                          {scanSuccess 
                            ? '✓ Scan Successful!' 
                            : isScanning 
                              ? 'Processing Scan...' 
                              : 'Scanner Active – Ready'}
                        </p>
                        <p className={`text-sm transition-colors duration-300 ${
                          scanSuccess
                            ? 'text-success/80 font-medium' 
                            : isScanning
                            ? 'text-warning/80' 
                            : 'text-muted-foreground'
                        }`}>
                          {scanSuccess 
                            ? 'Ready for next scan...' 
                            : isScanning 
                              ? 'Reading QR code data...' 
                              : 'Scan student QR codes continuously'}
                        </p>
                      </div>
                      
                      {/* Success Checkmark Animation */}
                      {scanSuccess && (
                        <CheckCircle className="h-8 w-8 text-success animate-scale-in" />
                      )}
                    </div>
                  )}

                  {/* Hidden input for QR scanner - properly contained */}
                  <div className="sr-only">
                    <Input
                      ref={qrInputRef}
                      value={studentIdInput}
                      onChange={(e) => handleQRScannerInput(e.target.value)}
                      autoComplete="off"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      tabIndex={-1}
                      aria-hidden="true"
                    />
                  </div>

                  {/* Last Scanned Student Display - Enhanced */}
                  {lastScannedStudent && (
                    <div className="flex items-center gap-3 p-4 bg-gradient-to-r from-success/20 to-success/10 border-2 border-success rounded-lg shadow-md animate-fade-in">
                      <div className="p-2 bg-success rounded-full">
                        <CheckCircle className="h-5 w-5 text-white" />
                      </div>
                      <div className="flex-1">
                        <p className="font-bold text-success">
                          {lastScannedStudent.name}
                        </p>
                        <p className="text-sm text-success/80">
                          ID: {lastScannedStudent.schoolId} • Attendance recorded
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="text-xs text-muted-foreground p-3 bg-muted/20 rounded-lg border border-muted">
                    <p className="font-medium mb-2 flex items-center gap-2">
                      <Scan className="h-3 w-3" />
                      Scanner Instructions:
                    </p>
                    <ul className="space-y-1 ml-5">
                      <li>• Scanner is active and monitoring for QR codes</li>
                      <li>• Scan student QR codes - attendance records automatically</li>
                      <li>• Green indicator shows scanner is ready</li>
                      <li>• Success confirmation appears after each scan</li>
                    </ul>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center gap-4">
                    <div className="flex-1">
                      <Input
                        placeholder="Enter student ID..."
                        value={studentIdInput}
                        onChange={(e) => setStudentIdInput(e.target.value)}
                        onKeyPress={(e) => {
                          if (e.key === 'Enter') {
                            handleMarkPresentByStudentId();
                          }
                        }}
                        disabled={(event.attendanceClosed && !event.attendanceReopened) || !attendanceStarted || event.attendanceReopened || (hasSessions && selectedSession?.isClosed)}
                      />
                    </div>
                    <Button 
                      variant="warning"
                      onClick={handleMarkPresentByStudentId}
                      disabled={!studentIdInput.trim() || (event.attendanceClosed && !event.attendanceReopened) || !attendanceStarted || event.attendanceReopened || (hasSessions && selectedSession?.isClosed)}
                      onMouseDown={(e) => {
                        // Prevent button from stealing focus when in scanner mode
                        if (qrScannerMode) {
                          e.preventDefault();
                        }
                      }}
                    >
                      <CheckCircle className="h-4 w-4 mr-2" />
                      Mark Present
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    Enter the student's ID and press Enter or click the button to mark them present.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Students List */}
        <Card className="border-success/20">
          <CardHeader className="bg-success text-success-foreground p-4 sm:p-6">
            <CardTitle className="text-base sm:text-lg">Student Attendance ({filteredStudents.length} students)</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="mobile-scroll">
              <table className="mobile-table">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left p-4 font-medium">Student Name</th>
                    <th className="text-left p-4 font-medium">School ID</th>
                    <th className="text-left p-4 font-medium">Status</th>
                    <th className="text-left p-4 font-medium">Time In</th>
                    <th className="text-left p-4 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((student, index) => {
                    const attendance = sessionAttendanceRecords.find(r => r.studentId === student.uid);
                    const isPresent = presentStudentIds.has(student.uid);
                    const isExcused = excusedAttendance.some(exc => exc.studentId === student.uid && exc.eventId === event.id?.toString());
                    const excusedRecord = excusedAttendance.find(exc => exc.studentId === student.uid && exc.eventId === event.id?.toString());
                    
                    return (
                      <tr 
                        key={student.uid} 
                        className={`border-b transition-colors hover:bg-muted/50 ${
                          index % 2 === 0 ? 'bg-background' : 'bg-muted/20'
                        }`}
                      >
                        <td className="p-4 font-medium">{student.name}</td>
                        <td className="p-4 text-muted-foreground">{student.schoolId}</td>
                        <td className="p-4">
                          {isPresent ? (
                            <Badge className="bg-success text-primary-foreground">
                              <CheckCircle className="h-3 w-3 mr-1" />
                              Present
                            </Badge>
                          ) : isExcused ? (
                            <Badge variant="outline" className="bg-blue-50 text-blue-600 border-blue-200">
                              Excused by {excusedRecord?.excusedByRole || ((excusedRecord?.excusedBy || '').toLowerCase() === 'dean' ? 'Dean' : 'DSAS')}
                            </Badge>
                          ) : (
                            <Badge variant="secondary">
                              <Clock className="h-3 w-3 mr-1" />
                              Not Scanned
                            </Badge>
                          )}
                        </td>
                        <td className="p-4 text-muted-foreground">
                          {attendance?.checkInTime ? attendance.checkInTime.toDate().toLocaleTimeString() : 
                           isExcused ? `Excused on ${excusedRecord?.excusedAt?.toDate().toLocaleDateString()}` : '-'}
                        </td>
                         <td className="p-4">
                          {isPresent && !event.attendanceClosed && attendanceStarted && !event.attendanceReopened && !(hasSessions && selectedSession?.isClosed) && (
                            <Button 
                              size="sm" 
                              variant="destructive"
                              onClick={() => handleRemovePresent(attendance!.id, student.name)}
                              className="text-xs"
                            >
                              Remove
                            </Button>
                          )}
                          {!isPresent && !isExcused && !event.attendanceClosed && (
                            <Button 
                              size="sm" 
                            variant="warning"
                            onClick={() => handleMarkPresent(student)}
                            className="text-xs"
                            disabled={(event.attendanceClosed && !event.attendanceReopened) || !attendanceStarted || event.attendanceReopened || (hasSessions && selectedSession?.isClosed)}
                            >
                              Mark Present
                            </Button>
                          )}
                          {isExcused && (
                            <span className="text-xs text-blue-600">No action needed</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            
            {filteredStudents.length === 0 && (
              <div className="p-8 text-center text-muted-foreground">
                {searchTerm ? 'No students found matching your search.' : 'No students in your department.'}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Scanner Test Overlay */}
      <div className="fixed bottom-4 right-4 z-50">
        <Button
          onClick={() => setTestMode(!testMode)}
          variant={testMode ? "destructive" : "secondary"}
          size="sm"
          className="mb-2"
        >
          {testMode ? 'Stop Test' : 'Scanner Test'}
        </Button>
        
        {testMode && (
          <Card className="w-80 max-h-60 overflow-hidden border-warning-200 bg-warning-50">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm text-warning-800">Scanner Test Mode</CardTitle>
                <Button
                  onClick={clearTestLog}
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 text-warning-600 hover:text-warning-800"
                >
                  ✕
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-0 space-y-2">
              {/* Current Buffer */}
              <div className="p-2 bg-warning-100 rounded text-xs">
                <p className="font-medium text-warning-800">Current Buffer:</p>
                <p className="font-mono text-warning-700 break-all">
                  "{testBuffer}"
                </p>
              </div>
              
              {/* Test Log */}
              <div className="max-h-32 overflow-y-auto space-y-1">
                {testLog.length === 0 ? (
                  <p className="text-xs text-warning-600 italic">
                    Scan a QR code to see input detection...
                  </p>
                ) : (
                  testLog.map((log, index) => (
                    <div key={index} className="text-xs font-mono text-warning-700 break-all">
                      {log}
                    </div>
                  ))
                )}
              </div>
              
              {/* Instructions */}
              <div className="text-xs text-warning-600 bg-warning-100 p-2 rounded">
                <p className="font-medium mb-1">Test Instructions:</p>
                <ul className="space-y-1">
                  <li>• Scan QR codes to see raw input</li>
                  <li>• Look for keystrokes and timing</li>
                  <li>• Buffer auto-completes after 1s</li>
                </ul>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Complete Session Confirmation Dialog */}
        <AlertDialog open={showCompleteSessionDialog} onOpenChange={setShowCompleteSessionDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Complete Session</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to complete {selectedSession?.sessionType} for Day {selectedSession?.dayNumber}?
                <br /><br />
                This will:
                <ul className="list-disc list-inside mt-2 space-y-1">
                  <li>Close this session permanently</li>
                  <li>Make the session read-only (no more attendance can be taken)</li>
                  <li>Automatically assign fines to students who were not marked as present</li>
                </ul>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleCompleteSession}>
                Complete Session
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Close Attendance Confirmation Dialog */}
        <AlertDialog open={showCloseAttendanceDialog} onOpenChange={setShowCloseAttendanceDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Close Attendance</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to close attendance for this event?
                <br /><br />
                This will:
                <ul className="list-disc list-inside mt-2 space-y-1">
                  <li>Permanently close the entire event attendance</li>
                  <li>Make all sessions read-only</li>
                  <li>Automatically assign fines to all students who were not marked as present</li>
                </ul>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleCloseAttendance} className="bg-destructive hover:bg-destructive/90">
                Close Attendance
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Remove Present Mark Confirmation Dialog */}
        <AlertDialog open={showRemoveConfirmDialog} onOpenChange={setShowRemoveConfirmDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove Present Mark</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to remove the present mark for {selectedAttendanceToRemove?.studentName}?
                <br /><br />
                This will delete their attendance record for this session.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={confirmRemovePresent} className="bg-destructive hover:bg-destructive/90">
                Remove
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Mark All Present Confirmation Dialog */}
        <AlertDialog open={showMarkAllPresentDialog} onOpenChange={setShowMarkAllPresentDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Mark All Students as Present</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to mark all students as present for this session?
                <br /><br />
                This will automatically mark all students (who are not already present or excused) as present in the current {hasSessions && selectedSession ? `${selectedSession.sessionType} - Day ${selectedSession.dayNumber}` : 'event'}.
                <br /><br />
                This action is typically used for free attendance events.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={confirmMarkAllPresent}>
                Mark All Present
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* View All Present Students Dialog */}
        <Dialog open={showPresentStudentsDialog} onOpenChange={setShowPresentStudentsDialog}>
          <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Present Students</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-success/10 p-4 rounded-lg border border-success/20">
                <div className="flex items-center gap-2">
                  <CheckCircle className="h-5 w-5 text-success" />
                  <span className="font-semibold">Total Present: {presentStudents.length}</span>
                </div>
                {hasSessions && selectedSession && (
                  <Badge variant="outline" className="bg-white">
                    {selectedSession.sessionType} - Day {selectedSession.dayNumber}
                  </Badge>
                )}
              </div>

              {presentStudents.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No students marked as present yet</p>
                </div>
              ) : (
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="p-3 text-left font-semibold">#</th>
                        <th className="p-3 text-left font-semibold">Student Name</th>
                        <th className="p-3 text-left font-semibold">School ID</th>
                        <th className="p-3 text-left font-semibold">Department</th>
                        <th className="p-3 text-left font-semibold">Check-in Time</th>
                        {!event.attendanceClosed && attendanceStarted && !event.attendanceReopened && !(hasSessions && selectedSession?.isClosed) && (
                          <th className="p-3 text-left font-semibold">Action</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {presentStudents.map((record, index) => {
                        const student = students.find(s => s.uid === record.studentId);
                        return (
                          <tr key={record.id} className="border-t hover:bg-muted/30">
                            <td className="p-3 text-muted-foreground">{index + 1}</td>
                            <td className="p-3 font-medium">{student?.name || 'Unknown'}</td>
                            <td className="p-3 text-muted-foreground">{student?.schoolId || 'N/A'}</td>
                            <td className="p-3 text-muted-foreground">{student?.department || 'N/A'}</td>
                            <td className="p-3 text-muted-foreground">
                              {record.checkInTime?.toDate().toLocaleTimeString()}
                            </td>
                            {!event.attendanceClosed && attendanceStarted && !event.attendanceReopened && !(hasSessions && selectedSession?.isClosed) && (
                              <td className="p-3">
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => {
                                    handleRemovePresent(record.id, student?.name || 'Unknown');
                                    setShowPresentStudentsDialog(false);
                                  }}
                                  className="text-xs"
                                >
                                  Remove
                                </Button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};