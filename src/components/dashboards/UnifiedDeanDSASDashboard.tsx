import React, { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { LogOut, Users, Clock, Calendar, UserCheck, Search, Eye, CheckCircle, Printer } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { collection, getDocs, query, orderBy, where, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { EventFinesView } from '../EventFinesView';
import { ExcuseReasonDialog } from '../ExcuseReasonDialog';
import { db } from '../../lib/firebase';
import { getDepartmentFines, markAttendanceAsExcused, getDepartmentExcusedAttendance, excuseAllEventsForStudent, undoExcuseFine, undoAllExcusesForDay, type StudentFine, type ExcusedAttendance } from '../../services/firebaseService';
import { PrintAttendanceSummary, PrintFinesSummary, PrintIndividualReport, PrintDeanDepartmentSummary, PrintDeanSingleStudentReport } from '../PrintReports';
import { ThermalPrintDeanReport } from '../ThermalPrintReports';
import { DepartmentEventSummaryReport } from '../DepartmentEventSummaryReport';

interface Student {
  id: string;
  name: string;
  email: string;
  studentId: string;
  status: 'Active' | 'Inactive';
  totalTimeIn: number;
  totalTimeOut: number;
  totalFines: number;
  lastActivity: string;
  departmentId?: number;
}

interface AttendanceRecord {
  id: string;
  studentId: string;
  eventId: string;
  status: 'present' | 'absent';
  checkInTime: any;
  points: number;
  createdAt: any;
  studentName?: string;
  eventTitle?: string;
  isExcused?: boolean;
  sessionType?: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out';
  dayNumber?: number;
}

interface Event {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  status: 'upcoming' | 'ongoing' | 'completed';
  fineAmount?: number;
}

export const UnifiedDeanDSASDashboard: React.FC = () => {
  const { user, logout } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [departmentFines, setDepartmentFines] = useState<StudentFine[]>([]);
  const [excusedAttendance, setExcusedAttendance] = useState<ExcusedAttendance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'students' | 'fines' | 'localFines' | 'localAttendance'>('students');
  
  // Local events state (for Dean only)
  const [localEvents, setLocalEvents] = useState<Event[]>([]);
  const [localEventFines, setLocalEventFines] = useState<StudentFine[]>([]);
  const [localEventAttendance, setLocalEventAttendance] = useState<AttendanceRecord[]>([]);
  
  // Local events filtering and sorting
  const [localEventFilter, setLocalEventFilter] = useState('');
  const [localStudentFilter, setLocalStudentFilter] = useState('');
  const [localFinesSortBy, setLocalFinesSortBy] = useState<'name' | 'event' | 'amount'>('name');
  const [localAttendanceSortBy, setLocalAttendanceSortBy] = useState<'name' | 'status'>('name');
  
  // Pagination and caching for local events (Firebase optimization)
  const [localEventsPage, setLocalEventsPage] = useState(1);
  const [localEventsPerPage] = useState(10);
  const [isLoadingLocalEvents, setIsLoadingLocalEvents] = useState(false);
  const [hasMoreLocalEvents, setHasMoreLocalEvents] = useState(false);
  const [localEventsCache, setLocalEventsCache] = useState<{
    timestamp: number;
    data: Event[];
    fines: StudentFine[];
    attendance: AttendanceRecord[];
  } | null>(null);
  const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes cache
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [studentMap, setStudentMap] = useState<{[key: string]: Student}>({});
  const [eventMap, setEventMap] = useState<{[key: string]: Event}>({});
  const [excuseDialogOpen, setExcuseDialogOpen] = useState(false);
  const [selectedAttendanceRecord, setSelectedAttendanceRecord] = useState<AttendanceRecord | null>(null);
  const [excuseReason, setExcuseReason] = useState('');
  const [selectedDepartmentForFines, setSelectedDepartmentForFines] = useState<number | null>(null);
  const [departmentFinesModalOpen, setDepartmentFinesModalOpen] = useState(false);
  const [confirmMarkAllPaidOpen, setConfirmMarkAllPaidOpen] = useState(false);
  const [selectedDepartmentForMarkAll, setSelectedDepartmentForMarkAll] = useState<number | null>(null);
  const [excuseAllEventsDialogOpen, setExcuseAllEventsDialogOpen] = useState(false);
  const [selectedStudentForExcuse, setSelectedStudentForExcuse] = useState<Student | null>(null);
  const [excuseReasonDialogOpen, setExcuseReasonDialogOpen] = useState(false);
  
  // New states for student fines search and modal
  const [finesSearchTerm, setFinesSearchTerm] = useState('');
  const [selectedStudentForFinesModal, setSelectedStudentForFinesModal] = useState<Student | null>(null);
  const [studentFinesModalOpen, setStudentFinesModalOpen] = useState(false);
  
  // States for excuse functionality in student fines modal
  const [selectedFineForExcuse, setSelectedFineForExcuse] = useState<StudentFine | null>(null);
  const [excuseSessionDialogOpen, setExcuseSessionDialogOpen] = useState(false);
  const [excuseDayDialogOpen, setExcuseDayDialogOpen] = useState(false);
  const [selectedDayToExcuse, setSelectedDayToExcuse] = useState<number | null>(null);
  
  // States for undo functionality
  const [undoConfirmDialogOpen, setUndoConfirmDialogOpen] = useState(false);
  const [undoAction, setUndoAction] = useState<{type: 'session' | 'day', fine: StudentFine} | null>(null);

  // Determine if user is DSAS or Dean
  const isDSAS = user?.role === 'dsas';
  const isDean = user?.role === 'dean';

  useEffect(() => {
    const loadData = async () => {
      await Promise.all([
        fetchStudents(),
        fetchEvents()
      ]);
    };
    loadData();
  }, [user?.departmentId, user?.role]);

  useEffect(() => {
    let unsubscribeAttendance: (() => void) | null = null;
    let unsubscribeFines: (() => void) | null = null;
    let unsubscribeExcused: (() => void) | null = null;
    let unsubscribeLocalEvents: (() => void) | null = null;

    const setupRealTimeListeners = () => {
      const studentIds = students.map(student => student.id);

      // Real-time attendance listener
      const attendanceQuery = query(collection(db, 'attendance'), orderBy('createdAt', 'desc'));
      unsubscribeAttendance = onSnapshot(attendanceQuery, (snapshot) => {
        const allRecords = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as AttendanceRecord[];
        
        // Filter for department students
        const records = allRecords.filter(record => studentIds.includes(record.studentId));
        setAttendanceRecords(records);
      });

      // Real-time fines listener with batched queries
      setupFinesListener(studentIds);

      // Real-time excused attendance listener
      setupExcusedListener(studentIds);
      
      // Real-time local events listener (Dean only)
      if (isDean && user?.departmentId) {
        setupLocalEventsListener(user.departmentId, studentIds);
      }
    };

    const setupFinesListener = (studentIds: string[]) => {
      const batchSize = 10;
      const unsubscribeFunctions: (() => void)[] = [];
      let allFines: StudentFine[] = [];

      for (let i = 0; i < studentIds.length; i += batchSize) {
        const batch = studentIds.slice(i, i + batchSize);
        const finesQuery = query(
          collection(db, 'studentFines'),
          where('studentId', 'in', batch)
        );
        
        const unsubscribe = onSnapshot(finesQuery, (snapshot) => {
          // Remove old batch fines from allFines
          allFines = allFines.filter(fine => !batch.includes(fine.studentId));
          
          // Add new batch fines
          const batchFines = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          })) as StudentFine[];
          
          allFines = [...allFines, ...batchFines];
          
          // Sort and update state
          const sortedFines = allFines.sort((a, b) => {
            const dateA = a.createdAt?.toDate?.() || new Date(0);
            const dateB = b.createdAt?.toDate?.() || new Date(0);
            return dateB.getTime() - dateA.getTime();
          });
          
          setDepartmentFines(sortedFines);
        });
        
        unsubscribeFunctions.push(unsubscribe);
      }

      unsubscribeFines = () => {
        unsubscribeFunctions.forEach(unsub => unsub());
      };
    };

    const setupExcusedListener = (studentIds: string[]) => {
      const batchSize = 10;
      const unsubscribeFunctions: (() => void)[] = [];
      let allExcused: ExcusedAttendance[] = [];

      for (let i = 0; i < studentIds.length; i += batchSize) {
        const batch = studentIds.slice(i, i + batchSize);
        const excusedQuery = query(
          collection(db, 'excusedAttendance'),
          where('studentId', 'in', batch)
        );
        
        const unsubscribe = onSnapshot(excusedQuery, (snapshot) => {
          // Remove old batch excused from allExcused
          allExcused = allExcused.filter(excused => !batch.includes(excused.studentId));
          
          // Add new batch excused
          const batchExcused = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          })) as ExcusedAttendance[];
          
          allExcused = [...allExcused, ...batchExcused];
          setExcusedAttendance(allExcused);
        });
        
        unsubscribeFunctions.push(unsubscribe);
      }

      unsubscribeExcused = () => {
        unsubscribeFunctions.forEach(unsub => unsub());
      };
    };

    // Optimized local events loader with caching and pagination
    const setupLocalEventsListener = (departmentId: number, studentIds: string[]) => {
      // Check cache first
      const now = Date.now();
      if (localEventsCache && (now - localEventsCache.timestamp) < CACHE_DURATION) {
        console.log('📦 Using cached local events data');
        setLocalEvents(localEventsCache.data);
        setLocalEventFines(localEventsCache.fines);
        setLocalEventAttendance(localEventsCache.attendance);
        return;
      }
      
      setIsLoadingLocalEvents(true);
      const localEventsCollection = collection(db, `departments/${departmentId}/localEvents`);
      
      // Listen to local events with limit
      const eventsQuery = query(
        localEventsCollection,
        orderBy('date', 'desc')
      );
      
      const unsubscribeEvents = onSnapshot(eventsQuery, async (snapshot) => {
        const allEvents = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Event[];
        
        // Paginate events
        const paginatedEvents = allEvents.slice(0, localEventsPage * localEventsPerPage);
        setHasMoreLocalEvents(allEvents.length > paginatedEvents.length);
        setLocalEvents(paginatedEvents);
        
        // Get event IDs for filtering fines and attendance
        const localEventIds = paginatedEvents.map(e => e.id);
        
        if (localEventIds.length === 0) {
          setLocalEventFines([]);
          setLocalEventAttendance([]);
          setIsLoadingLocalEvents(false);
          return;
        }
        
        // Fetch attendance only for visible events (optimized query)
        const attendancePromises = localEventIds.map(eventId =>
          getDocs(query(
            collection(db, 'attendance'),
            where('eventId', '==', eventId),
            where('studentId', 'in', studentIds.slice(0, 10)) // Batch first 10 students
          ))
        );
        
        const attendanceSnapshots = await Promise.all(attendancePromises);
        const localAttendance: AttendanceRecord[] = [];
        
        attendanceSnapshots.forEach(snapshot => {
          snapshot.docs.forEach(doc => {
            localAttendance.push({
              id: doc.id,
              ...doc.data()
            } as AttendanceRecord);
          });
        });
        
        // Fetch remaining students in batches if needed
        if (studentIds.length > 10) {
          for (let i = 10; i < studentIds.length; i += 10) {
            const batch = studentIds.slice(i, i + 10);
            const batchPromises = localEventIds.map(eventId =>
              getDocs(query(
                collection(db, 'attendance'),
                where('eventId', '==', eventId),
                where('studentId', 'in', batch)
              ))
            );
            
            const batchSnapshots = await Promise.all(batchPromises);
            batchSnapshots.forEach(snapshot => {
              snapshot.docs.forEach(doc => {
                localAttendance.push({
                  id: doc.id,
                  ...doc.data()
                } as AttendanceRecord);
              });
            });
          }
        }
        
        setLocalEventAttendance(localAttendance);
        
        // Setup fines listener for local events (optimized)
        const batchSize = 10;
        const finesUnsubFunctions: (() => void)[] = [];
        let allLocalFines: StudentFine[] = [];
        
        for (let i = 0; i < studentIds.length; i += batchSize) {
          const batch = studentIds.slice(i, i + batchSize);
          const finesQuery = query(
            collection(db, 'studentFines'),
            where('studentId', 'in', batch),
            where('status', '==', 'pending') // Only fetch pending fines
          );
          
          const unsubFines = onSnapshot(finesQuery, (finesSnapshot) => {
            // Remove old batch fines
            allLocalFines = allLocalFines.filter(fine => !batch.includes(fine.studentId));
            
            // Add new batch fines, but only for local events
            const batchFines = finesSnapshot.docs
              .map(doc => ({
                id: doc.id,
                ...doc.data()
              })) as StudentFine[];
            
            const localFines = batchFines.filter(fine => localEventIds.includes(fine.eventId));
            allLocalFines = [...allLocalFines, ...localFines];
            
            // Sort and update state
            const sortedFines = allLocalFines.sort((a, b) => {
              const dateA = a.createdAt?.toDate?.() || new Date(0);
              const dateB = b.createdAt?.toDate?.() || new Date(0);
              return dateB.getTime() - dateA.getTime();
            });
            
            setLocalEventFines(sortedFines);
          });
          
          finesUnsubFunctions.push(unsubFines);
        }
        
        // Update cache
        setLocalEventsCache({
          timestamp: Date.now(),
          data: paginatedEvents,
          fines: allLocalFines,
          attendance: localAttendance
        });
        
        setIsLoadingLocalEvents(false);
        
        // Store unsubscribe function
        unsubscribeLocalEvents = () => {
          unsubscribeEvents();
          finesUnsubFunctions.forEach(unsub => unsub());
        };
      });
    };

    if (students.length > 0) {
      setupRealTimeListeners();
    } else {
      setIsLoading(false);
    }

    return () => {
      if (unsubscribeAttendance) unsubscribeAttendance();
      if (unsubscribeFines) unsubscribeFines();
      if (unsubscribeExcused) unsubscribeExcused();
      if (unsubscribeLocalEvents) unsubscribeLocalEvents();
    };
  }, [students.map(s => s.id).join(',')]);

  // Recalculate stats when attendance, excused, or fines change
  useEffect(() => {
    console.log('🔄 Recalculating student stats...');
    console.log('📊 Data counts:', {
      attendanceRecords: attendanceRecords.length,
      excusedAttendance: excusedAttendance.length,
      departmentFines: departmentFines.length,
      students: students.length
    });

    if (students.length === 0) {
      console.log('⚠️ No students to calculate stats for');
      setIsLoading(false);
      return;
    }

    const presentCountByStudent = new Map<string, number>();
    const absentCountByStudent = new Map<string, number>();

    // Count attendance records by session (not by unique events)
    attendanceRecords.forEach((record) => {
      // Check if this specific session is excused
      const isExcused = excusedAttendance.some(
        (ex) => 
          ex.eventId === record.eventId && 
          ex.studentId === record.studentId &&
          // Match session-specific excuses or event-wide excuses
          (ex.sessionType === record.sessionType || !ex.sessionType) &&
          (ex.dayNumber === record.dayNumber || !ex.dayNumber)
      );

      if (record.status === 'present') {
        const currentCount = presentCountByStudent.get(record.studentId) || 0;
        presentCountByStudent.set(record.studentId, currentCount + 1);
      } else if (record.status === 'absent' && !isExcused) {
        const currentCount = absentCountByStudent.get(record.studentId) || 0;
        absentCountByStudent.set(record.studentId, currentCount + 1);
      }
    });

    console.log('✅ Present sessions by student:', Array.from(presentCountByStudent.entries()).map(([id, count]) => ({
      studentId: id,
      studentName: students.find(s => s.id === id)?.name,
      count
    })));

    console.log('❌ Absent sessions from records:', Array.from(absentCountByStudent.entries()).map(([id, count]) => ({
      studentId: id,
      studentName: students.find(s => s.id === id)?.name,
      count
    })));

    // Count PENDING fines (each fine = one missed session)
    const absentCountFromFines = new Map<string, number>();
    departmentFines.forEach((fine) => {
      if (fine.status === 'pending') {
        const currentCount = absentCountFromFines.get(fine.studentId) || 0;
        absentCountFromFines.set(fine.studentId, currentCount + 1);
      }
    });

    console.log('💰 Absent sessions from fines:', Array.from(absentCountFromFines.entries()).map(([id, count]) => ({
      studentId: id,
      studentName: students.find(s => s.id === id)?.name,
      count
    })));

    // Calculate total fines for each student (all fines regardless of status)
    const totalFinesByStudent = new Map<string, number>();
    departmentFines.forEach((fine) => {
      const currentTotal = totalFinesByStudent.get(fine.studentId) || 0;
      totalFinesByStudent.set(fine.studentId, currentTotal + fine.fineAmount);
    });

    // Update students with session counts
    setStudents((prev) =>
      prev.map((s) => {
        const presents = presentCountByStudent.get(s.id) || 0;
        const absentsFromRecords = absentCountByStudent.get(s.id) || 0;
        const absentsFromFines = absentCountFromFines.get(s.id) || 0;
        
        // Total absences is the max of absents from records or fines
        // (they should be the same, but we take max to handle any sync issues)
        const totalAbsences = Math.max(absentsFromRecords, absentsFromFines);

        const updated = {
          ...s,
          totalTimeIn: presents,
          totalTimeOut: totalAbsences,
          totalFines: totalFinesByStudent.get(s.id) || 0,
        };

        if (presents > 0 || totalAbsences > 0) {
          console.log(`📝 Student ${s.name}:`, {
            present: presents,
            absent: totalAbsences,
            totalFines: updated.totalFines
          });
        }

        return updated;
      })
    );

    setIsLoading(false);
  }, [attendanceRecords, excusedAttendance, departmentFines, students.map(s => s.id).join(',')]);

  const fetchStudents = async () => {
    try {
      console.log(`Fetching students for ${isDSAS ? 'DSAS' : 'Dean'} - Department:`, user?.departmentId);
      
      // Fetch students from studentAccounts collection
      const q = query(collection(db, 'studentAccounts'), orderBy('name', 'asc'));
      const querySnapshot = await getDocs(q);
      
      const studentList = querySnapshot.docs
        .filter(doc => {
          // DSAS sees all students, Dean sees only their department
          if (isDSAS) return true;
          if (isDean) {
            const data = doc.data();
            return Number(data.departmentId) === Number(user.departmentId);
          }
          return false;
        })
        .map(doc => {
          const data = doc.data();
          return {
            id: doc.id,
            name: data.name || 'Unknown',
            email: data.email || 'No email',
            studentId: data.schoolId || data.studentId || 'N/A',
            status: data.status || 'Active',
            totalTimeIn: 0,
            totalTimeOut: 0,
            totalFines: 0,
            lastActivity: data.lastActivity?.toDate?.()?.toLocaleDateString() || 'Never',
            departmentId: Number(data.departmentId) || undefined
          };
        });
      
      console.log(`Students fetched: ${studentList.length}`);
      setStudents(studentList);
      
      // Create student map for quick lookups
      const sMap = {};
      studentList.forEach(student => {
        sMap[student.id] = student;
      });
      setStudentMap(sMap);
      
    } catch (error) {
      console.error('Error fetching students:', error);
      if (error.code === 'permission-denied') {
        setStudents([]);
      }
    }
  };

  const fetchEvents = async () => {
    try {
      console.log('Fetching events...');
      const q = query(collection(db, 'events'), orderBy('date', 'desc'));
      const querySnapshot = await getDocs(q);
      
      const eventList = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Event[];
      
      setEvents(eventList);
      
      // Create event map for quick lookups
      const eMap = {};
      eventList.forEach(event => {
        eMap[event.id] = event;
      });
      setEventMap(eMap);
      
    } catch (error) {
      console.error('Error fetching events:', error);
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  const filteredStudents = students.filter(student =>
    student.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    student.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(student.studentId).toLowerCase().includes(searchTerm.toLowerCase()) ||
    student.status.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredAttendanceRecords = attendanceRecords.map(record => {
    const isExcused = excusedAttendance.some(excused => 
      excused.eventId === record.eventId && excused.studentId === record.studentId
    );
    return { ...record, isExcused };
  }).filter(record => {
    const studentName = studentMap[record.studentId]?.name || 'Unknown Student';
    const eventTitle = eventMap[record.eventId]?.title || 'Unknown Event';
    
    return studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
           eventTitle.toLowerCase().includes(searchTerm.toLowerCase()) ||
           record.status.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const handleViewEventFines = (event: Event) => {
    setSelectedEvent(event);
  };

  const handleBackFromFines = () => {
    setSelectedEvent(null);
  };

  const handleExcuseAttendance = (record: AttendanceRecord) => {
    setSelectedAttendanceRecord(record);
    setExcuseDialogOpen(true);
  };

  const submitExcuseAttendance = async () => {
    if (!selectedAttendanceRecord) {
      toast.error('No attendance record selected.');
      return;
    }

    try {
      await markAttendanceAsExcused(
        selectedAttendanceRecord.eventId,
        selectedAttendanceRecord.studentId,
        'No specific reason',
        user?.name || 'Unknown',
        isDSAS ? 'DSAS' : 'Dean',
        undefined, // sessionType - not available in attendance record
        undefined, // dayNumber - not available in attendance record
        selectedAttendanceRecord.id
      );

      toast.success('Student successfully excused');
      
      setExcuseDialogOpen(false);
      setSelectedAttendanceRecord(null);
    } catch (error) {
      console.error('Error excusing attendance:', error);
      toast.error('Failed to excuse student. Please try again.');
    }
  };

  const handleMarkAllAsPaid = (departmentId: number) => {
    setSelectedDepartmentForMarkAll(departmentId);
    setConfirmMarkAllPaidOpen(true);
  };

  const confirmMarkAllAsPaid = async () => {
    if (selectedDepartmentForMarkAll === null) return;
    
    try {
      // Get all department students
      const deptStudents = students.filter(s => Number(s.departmentId) === Number(selectedDepartmentForMarkAll));
      const deptStudentIds = deptStudents.map(s => s.id);
      
      // Get all pending fines for this department
      const pendingFines = departmentFines.filter(
        f => deptStudentIds.includes(f.studentId) && f.status === 'pending'
      );

      if (pendingFines.length === 0) {
        toast.info('No pending fines to mark as paid');
        setConfirmMarkAllPaidOpen(false);
        setSelectedDepartmentForMarkAll(null);
        return;
      }

      toast.loading(`Marking ${pendingFines.length} fines as paid...`);
      
      // Update all fines to paid status
      const { updateStudentFineStatus } = await import('../../services/firebaseService');
      await Promise.all(
        pendingFines.map(fine => 
          fine.id ? updateStudentFineStatus(fine.id, 'paid') : Promise.resolve()
        )
      );

      toast.dismiss();
      toast.success(`Successfully marked ${pendingFines.length} fines as paid!`);
    } catch (error) {
      console.error('Error marking all fines as paid:', error);
      toast.dismiss();
      toast.error('Failed to mark fines as paid. Please try again.');
    } finally {
      setConfirmMarkAllPaidOpen(false);
      setSelectedDepartmentForMarkAll(null);
    }
  };

  const handleExcuseAllEvents = (student: Student) => {
    setSelectedStudentForExcuse(student);
    setExcuseAllEventsDialogOpen(true);
  };

  const confirmExcuseAllEvents = () => {
    if (!selectedStudentForExcuse) return;

    const pendingFinesCount = departmentFines.filter(
      f => f.studentId === selectedStudentForExcuse.id && f.status === 'pending'
    ).length;

    if (pendingFinesCount === 0) {
      toast.info('No pending fines to excuse for this student');
      setExcuseAllEventsDialogOpen(false);
      setSelectedStudentForExcuse(null);
      return;
    }

    // Close confirmation dialog and open reason dialog
    setExcuseAllEventsDialogOpen(false);
    setExcuseReasonDialogOpen(true);
  };

  const handleExcuseWithReason = async (reason: string) => {
    if (!selectedStudentForExcuse) return;

    try {
      const pendingFinesCount = departmentFines.filter(
        f => f.studentId === selectedStudentForExcuse.id && f.status === 'pending'
      ).length;

      toast.loading('Excusing all events for student...');

      await excuseAllEventsForStudent(
        selectedStudentForExcuse.id,
        user?.name || 'Unknown',
        isDSAS ? 'DSAS' : 'Dean',
        reason
      );

      toast.dismiss();
      toast.success(`Successfully excused ${pendingFinesCount} pending fines for ${selectedStudentForExcuse.name} (Reason: ${reason})!`);
    } catch (error) {
      console.error('Error excusing all events:', error);
      toast.dismiss();
      toast.error('Failed to excuse student. Please try again.');
    } finally {
      setExcuseReasonDialogOpen(false);
      setSelectedStudentForExcuse(null);
    }
  };

  // Handler for excusing a specific session
  const handleExcuseSession = (fine: StudentFine) => {
    setSelectedFineForExcuse(fine);
    setExcuseSessionDialogOpen(true);
  };

  // Handler for marking a single fine as paid
  const handleMarkFineAsPaid = async (fine: StudentFine) => {
    if (!fine.id) {
      toast.error('Invalid fine ID');
      return;
    }

    try {
      toast.loading('Marking fine as paid...');
      const { updateStudentFineStatus } = await import('../../services/firebaseService');
      await updateStudentFineStatus(fine.id, 'paid');
      toast.dismiss();
      toast.success('Fine marked as paid successfully');
    } catch (error) {
      console.error('Error marking fine as paid:', error);
      toast.dismiss();
      toast.error('Failed to mark fine as paid. Please try again.');
    }
  };

  // Handler for loading more local events
  const handleLoadMoreLocalEvents = () => {
    setLocalEventsPage(prev => prev + 1);
    setLocalEventsCache(null); // Clear cache to force reload
  };

  const submitExcuseSession = async (reason: string) => {
    if (!selectedFineForExcuse) return;

    try {
      toast.loading('Excusing session...');
      
      const { markAttendanceAsExcused } = await import('../../services/firebaseService');
      await markAttendanceAsExcused(
        selectedFineForExcuse.eventId,
        selectedFineForExcuse.studentId,
        reason,
        user?.name || 'Unknown',
        isDSAS ? 'DSAS' : 'Dean',
        selectedFineForExcuse.sessionType,
        selectedFineForExcuse.dayNumber
      );

      toast.dismiss();
      toast.success('Session successfully excused');
    } catch (error) {
      console.error('Error excusing session:', error);
      toast.dismiss();
      toast.error('Failed to excuse session. Please try again.');
    } finally {
      setExcuseSessionDialogOpen(false);
      setSelectedFineForExcuse(null);
    }
  };

  // Handler for excusing entire day
  const handleExcuseDay = (fine: StudentFine) => {
    setSelectedFineForExcuse(fine);
    setSelectedDayToExcuse(fine.dayNumber || null);
    setExcuseDayDialogOpen(true);
  };

  const submitExcuseDay = async (reason: string) => {
    if (!selectedFineForExcuse || !selectedDayToExcuse) return;

    try {
      toast.loading('Excusing entire day...');
      
      const { markEntireDayAsExcused } = await import('../../services/firebaseService');
      await markEntireDayAsExcused(
        selectedFineForExcuse.eventId,
        selectedFineForExcuse.studentId,
        selectedDayToExcuse,
        reason,
        user?.name || 'Unknown',
        isDSAS ? 'DSAS' : 'Dean'
      );

      toast.dismiss();
      toast.success(`Day ${selectedDayToExcuse} successfully excused`);
    } catch (error) {
      console.error('Error excusing day:', error);
      toast.dismiss();
      toast.error('Failed to excuse day. Please try again.');
    } finally {
      setExcuseDayDialogOpen(false);
      setSelectedFineForExcuse(null);
      setSelectedDayToExcuse(null);
    }
  };

  // Handler for excusing all events for student (from modal)
  const handleExcuseAllEventsFromModal = () => {
    if (selectedStudentForFinesModal) {
      setSelectedStudentForExcuse(selectedStudentForFinesModal);
      setExcuseAllEventsDialogOpen(true);
    }
  };

  // Undo handlers
  const handleUndoSession = (fine: StudentFine) => {
    setUndoAction({ type: 'session', fine });
    setUndoConfirmDialogOpen(true);
  };

  const handleUndoDay = (fine: StudentFine) => {
    setUndoAction({ type: 'day', fine });
    setUndoConfirmDialogOpen(true);
  };

  const confirmUndo = async () => {
    if (!undoAction) return;

    try {
      const { type, fine } = undoAction;

      if (type === 'session' && fine.id) {
        await undoExcuseFine(fine.id);
        toast.success('Session excuse undone successfully');
      } else if (type === 'day' && fine.dayNumber && selectedStudentForFinesModal) {
        await undoAllExcusesForDay(fine.eventId, selectedStudentForFinesModal.id, fine.dayNumber);
        toast.success(`Day ${fine.dayNumber} excuses undone successfully`);
      }

      setUndoConfirmDialogOpen(false);
      setUndoAction(null);
    } catch (error) {
      console.error('Error undoing excuse:', error);
      toast.error('Failed to undo excuse. Please try again.');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-50 to-indigo-100">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading Dashboard...</p>
        </div>
      </div>
    );
  }

  const getDepartmentName = (deptId?: number) => {
    if (!deptId) {
      if (isDSAS) return 'All Departments';
      if (isDean) {
        if (user?.departmentId === 1) return 'CECE Department';
        if (user?.departmentId === 2) return 'CBA Department';
        if (user?.departmentId === 3) return 'CTELAN Department';
      }
      return 'Student Attendance Monitoring';
    }
    
    // Get department name by ID
    if (deptId === 1) return 'CECE';
    if (deptId === 2) return 'CBA';
    if (deptId === 3) return 'CTELAN';
    return 'Unknown';
  };

  // Calculate department-wise fines summary
  const getDepartmentFinesSummary = () => {
    const departments = [
      { id: 1, name: 'CECE', color: 'bg-blue-500/10 border-blue-500/30 hover:border-blue-500' },
      { id: 2, name: 'CBA', color: 'bg-purple-500/10 border-purple-500/30 hover:border-purple-500' },
      { id: 3, name: 'CTELAN', color: 'bg-pink-500/10 border-pink-500/30 hover:border-pink-500' }
    ];

    return departments.map(dept => {
      // Get students from this specific department
      const deptStudents = students.filter(s => Number(s.departmentId) === Number(dept.id));
      const deptStudentIds = deptStudents.map(s => s.id);
      
      // Get fines only for students in this department
      const deptFines = departmentFines.filter(f => deptStudentIds.includes(f.studentId));
      
      const totalAmount = deptFines.reduce((sum, f) => sum + f.fineAmount, 0);
      const pendingCount = deptFines.filter(f => f.status === 'pending').length;
      const excusedCount = deptFines.filter(f => f.status === 'excused').length;

      return {
        ...dept,
        totalAmount,
        pendingCount,
        excusedCount,
        totalFines: deptFines.length
      };
    });
  };

  const handleViewDepartmentFines = (deptId: number) => {
    setSelectedDepartmentForFines(deptId);
    setDepartmentFinesModalOpen(true);
  };

  // Handler for opening student fines modal
  const handleViewStudentFines = (student: Student) => {
    setSelectedStudentForFinesModal(student);
    setStudentFinesModalOpen(true);
  };

  // Get fines for a specific student with enriched data
  const getStudentFinesWithDetails = (studentId: string) => {
    return departmentFines
      .filter(fine => fine.studentId === studentId)
      .map(fine => ({
        ...fine,
        eventTitle: eventMap[fine.eventId]?.title || 'Unknown Event',
        eventDate: eventMap[fine.eventId]?.date || 'Unknown Date',
      }))
      .sort((a, b) => {
        const dateA = a.createdAt?.toDate?.() || new Date(0);
        const dateB = b.createdAt?.toDate?.() || new Date(0);
        return dateB.getTime() - dateA.getTime();
      });
  };

  // Get students who have fines, filtered by search term
  const getStudentsWithFines = () => {
    const studentsWithFines = students.filter(student => {
      const hasFines = departmentFines.some(fine => fine.studentId === student.id);
      const matchesSearch = finesSearchTerm === '' || 
        student.name.toLowerCase().includes(finesSearchTerm.toLowerCase());
      return hasFines && matchesSearch;
    });
    
    return studentsWithFines.sort((a, b) => a.name.localeCompare(b.name));
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="min-h-screen bg-background">
      {/* Modern Header with Gradient */}
      <header className="sticky top-0 z-50 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/60">
        <div className="container mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                <UserCheck className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-foreground">
                  {isDSAS ? 'OSA' : 'Dean'} Dashboard
                </h1>
                <p className="text-sm text-muted-foreground">{getDepartmentName()}</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="hidden sm:block text-sm text-muted-foreground">
                Welcome, <span className="font-medium text-foreground">{user?.name}</span>
              </div>
              <Button onClick={handleLogout} variant="outline" size="sm" className="gap-2">
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Logout</span>
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8">
        {/* Modern Statistics Cards */}
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 mb-8">
          <Card className="border-l-4 border-l-primary hover:shadow-lg transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Total Students
              </CardTitle>
              <div className="rounded-full bg-primary/10 p-2">
                <Users className="h-5 w-5 text-primary" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-foreground">{students.length}</div>
              <p className="text-xs text-muted-foreground mt-1">Registered in department</p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-accent hover:shadow-lg transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Attendance Records
              </CardTitle>
              <div className="rounded-full bg-accent/10 p-2">
                <Clock className="h-5 w-5 text-accent" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-foreground">{attendanceRecords.length}</div>
              <p className="text-xs text-muted-foreground mt-1">Total records tracked</p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-destructive hover:shadow-lg transition-shadow sm:col-span-2 lg:col-span-1">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Pending Fines
              </CardTitle>
              <div className="rounded-full bg-destructive/10 p-2">
                <PesoIcon className="h-5 w-5 text-destructive" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-foreground">
                ₱{departmentFines
                  .filter((f) => f.status === 'pending')
                  .reduce((total, fine) => total + fine.fineAmount, 0)
                  .toLocaleString()}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {departmentFines.filter((f) => f.status === 'pending').length} pending · {' '}
                {departmentFines.filter((f) => f.status === 'excused').length} excused
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Print Reports Section - For DSAS and Dean */}
        {isDSAS && (
          <div className="mb-8">
            <Card className="border-primary/20 bg-primary/5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Printer className="h-5 w-5 text-primary" />
                  Print Reports
                </CardTitle>
                <CardDescription>
                  Generate formal black-and-white reports with school logo and OSA header
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-4">
                  <PrintAttendanceSummary 
                    students={students}
                    departmentFines={departmentFines}
                    attendanceRecords={attendanceRecords}
                    eventMap={eventMap}
                    excusedAttendance={excusedAttendance}
                  />
                  <PrintFinesSummary 
                    students={students}
                    departmentFines={departmentFines}
                    attendanceRecords={attendanceRecords}
                    eventMap={eventMap}
                    excusedAttendance={excusedAttendance}
                  />
                  <PrintIndividualReport 
                    students={students}
                    departmentFines={departmentFines}
                    attendanceRecords={attendanceRecords}
                    eventMap={eventMap}
                    excusedAttendance={excusedAttendance}
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Print Reports Section - Only for Dean */}
        {isDean && user?.departmentId && (
          <div className="mb-8">
            <Card className="border-primary/20 bg-primary/5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Printer className="h-5 w-5 text-primary" />
                  Print Reports
                </CardTitle>
                <CardDescription>
                  Generate formal black-and-white reports for your department with school logo and OSA header
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-4">
                  <PrintDeanDepartmentSummary 
                    students={students}
                    departmentFines={departmentFines}
                    attendanceRecords={attendanceRecords}
                    eventMap={eventMap}
                    excusedAttendance={excusedAttendance}
                    departmentId={user.departmentId}
                  />
                  <PrintDeanSingleStudentReport 
                    students={students}
                    departmentFines={departmentFines}
                    attendanceRecords={attendanceRecords}
                    eventMap={eventMap}
                    excusedAttendance={excusedAttendance}
                    departmentId={user.departmentId}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Thermal Printer Reports */}
            <Card className="border-2 border-blue-200 bg-blue-50/30">
              <CardHeader>
                <CardTitle className="text-lg font-semibold text-blue-900 flex items-center gap-2">
                  <Printer className="h-5 w-5 text-blue-600" />
                  Thermal Printer Reports
                </CardTitle>
                <CardDescription>
                  Generate compact receipt-style reports for thermal printers (58mm or 80mm)
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ThermalPrintDeanReport
                  students={students}
                  departmentFines={departmentFines}
                  attendanceRecords={attendanceRecords}
                  eventMap={eventMap}
                  departmentId={user.departmentId}
                />
              </CardContent>
            </Card>
          </div>
        )}

        {/* Department Fines Overview - Only for DSAS */}
        {isDSAS && (
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-foreground mb-6 flex items-center gap-2">
              <PesoIcon className="h-6 w-6 text-primary" />
              Department Fines Overview
            </h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {getDepartmentFinesSummary().map((dept) => (
                <Card
                  key={dept.id}
                  className={`${dept.color} cursor-pointer transition-all duration-300 hover:shadow-xl transform hover:-translate-y-1`}
                  onClick={() => handleViewDepartmentFines(dept.id)}
                >
                  <CardHeader className="pb-3">
                    <CardTitle className="text-lg font-bold text-foreground flex items-center justify-between">
                      <span>{dept.name}</span>
                      <Eye className="h-5 w-5 text-muted-foreground" />
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div>
                        <p className="text-3xl font-bold text-foreground">
                          ₱{dept.totalAmount.toLocaleString()}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">Total Fines Amount</p>
                      </div>
                      <div className="flex items-center gap-4 pt-2 border-t border-border">
                        <div className="flex items-center gap-1">
                          <Badge variant="destructive" className="text-xs">
                            {dept.pendingCount} pending
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1">
                          <Badge variant="secondary" className="text-xs">
                            {dept.excusedCount} excused
                          </Badge>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* Modern Search Bar */}
        <div className="mb-6">
          <div className="relative max-w-xl">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search students by name, email, or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-11 h-11 bg-card border-input"
            />
          </div>
        </div>

        {/* Modern Tabs */}
        <Card className="mb-6">
          <div className="border-b border-border">
            <div className="flex gap-1 p-1 flex-wrap">
              <button
                onClick={() => setActiveTab('students')}
                className={`flex-1 rounded-md px-6 py-3 text-sm font-medium transition-all ${
                  activeTab === 'students'
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                Students Overview
              </button>
              <button
                onClick={() => setActiveTab('fines')}
                className={`flex-1 rounded-md px-6 py-3 text-sm font-medium transition-all ${
                  activeTab === 'fines'
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                Department Fines
              </button>
              {isDean && (
                <>
                  <button
                    onClick={() => setActiveTab('localFines')}
                    className={`flex-1 rounded-md px-6 py-3 text-sm font-medium transition-all ${
                      activeTab === 'localFines'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    Local Event Fines
                  </button>
                  <button
                    onClick={() => setActiveTab('localAttendance')}
                    className={`flex-1 rounded-md px-6 py-3 text-sm font-medium transition-all ${
                      activeTab === 'localAttendance'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    Local Event Attendance
                  </button>
                </>
              )}
            </div>
          </div>

          <CardContent className="p-6">
            {activeTab === 'students' && (
              <div className="space-y-3">
                {filteredStudents.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Users className="h-12 w-12 text-muted-foreground mb-4" />
                    <p className="text-lg font-medium text-muted-foreground">No students found</p>
                    <p className="text-sm text-muted-foreground">Try adjusting your search criteria</p>
                  </div>
                ) : (
                  <Accordion type="single" collapsible className="space-y-3">
                    {filteredStudents.map((student) => (
                      <AccordionItem 
                        key={student.id} 
                        value={student.id} 
                        className="border rounded-lg bg-card hover:shadow-md transition-shadow"
                      >
                        <AccordionTrigger className="px-5 py-4 hover:no-underline">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full pr-4 text-left">
                            <span className="font-semibold text-foreground">{student.name}</span>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm text-muted-foreground">{student.email}</span>
                              <Badge variant="outline" className="text-xs">
                                ID: {student.studentId}
                              </Badge>
                              <Badge 
                                variant={student.status === 'Active' ? 'default' : 'secondary'}
                                className="text-xs"
                              >
                                {student.status}
                              </Badge>
                            </div>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="px-5 pb-5">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4">
                            <Card className="bg-success/5 border-success/20">
                              <CardContent className="p-4">
                                <div className="flex items-center gap-3">
                                  <div className="rounded-full bg-success/10 p-2">
                                    <CheckCircle className="h-5 w-5 text-success" />
                                  </div>
                                  <div>
                                    <p className="text-xs font-medium text-muted-foreground">Times Present</p>
                                    <p className="text-2xl font-bold text-success">{student.totalTimeIn}</p>
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                            
                            <Card className="bg-destructive/5 border-destructive/20">
                              <CardContent className="p-4">
                                <div className="flex items-center gap-3">
                                  <div className="rounded-full bg-destructive/10 p-2">
                                    <Clock className="h-5 w-5 text-destructive" />
                                  </div>
                                  <div>
                                    <p className="text-xs font-medium text-muted-foreground">Times Absent</p>
                                    <p className="text-2xl font-bold text-destructive">{student.totalTimeOut}</p>
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                            
                            <Card className="bg-warning/5 border-warning/20">
                              <CardContent className="p-4">
                                <div className="flex items-center gap-3">
                                  <div className="rounded-full bg-warning/10 p-2">
                                    <PesoIcon className="h-5 w-5 text-warning" />
                                  </div>
                                  <div>
                                    <p className="text-xs font-medium text-muted-foreground">Pending Fines</p>
                                    {(() => {
                                      const studentFines = departmentFines.filter(
                                        f => f.studentId === student.id && f.status === 'pending'
                                      );
                                      const totalPendingFines = studentFines.reduce((sum, f) => sum + f.fineAmount, 0);
                                      return (
                                        <p className="text-2xl font-bold text-warning">
                                          ₱{totalPendingFines.toLocaleString()}
                                        </p>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                            
                            <Card className="bg-accent/5 border-accent/20">
                              <CardContent className="p-4">
                                <div className="flex items-center gap-3">
                                  <div className="rounded-full bg-accent/10 p-2">
                                    <PesoIcon className="h-5 w-5 text-accent" />
                                  </div>
                                  <div>
                                    <p className="text-xs font-medium text-muted-foreground">Total Fines (Year)</p>
                                    <p className="text-2xl font-bold text-accent">
                                      ₱{student.totalFines.toLocaleString()}
                                    </p>
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                          </div>

                          {/* Excuse All Events Button */}
                          {(() => {
                            const pendingFinesCount = departmentFines.filter(
                              f => f.studentId === student.id && f.status === 'pending'
                            ).length;
                            
                            if (pendingFinesCount > 0) {
                              return (
                                <div className="mt-4 pt-4 border-t">
                                  <Button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleExcuseAllEvents(student);
                                    }}
                                    className="w-full bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-700 hover:to-purple-800 text-white"
                                  >
                                    📅 Excuse All Events ({pendingFinesCount} pending fine{pendingFinesCount !== 1 ? 's' : ''})
                                  </Button>
                                </div>
                              );
                            }
                            return null;
                          })()}
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                )}
              </div>
            )}

            {activeTab === 'fines' && (
              <>
                {selectedEvent ? (
                  <EventFinesView
                    event={selectedEvent}
                    onBack={handleBackFromFines}
                    userDepartmentId={user?.departmentId}
                    userRole={user?.role}
                  />
                ) : (
                  <div>
                    <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                      <PesoIcon className="h-5 w-5 text-primary" />
                      Student Fines Search
                    </h3>
                    <p className="text-sm text-muted-foreground mb-6">
                      Search for a student by name to view their fine details
                    </p>
                    
                    {/* Search Input */}
                    <div className="mb-6">
                      <div className="relative max-w-xl">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          type="text"
                          placeholder="Search students by name..."
                          value={finesSearchTerm}
                          onChange={(e) => setFinesSearchTerm(e.target.value)}
                          className="pl-11 h-11 bg-card border-input"
                        />
                      </div>
                    </div>
                    
                    {departmentFines.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-12 text-center">
                        <PesoIcon className="h-12 w-12 text-muted-foreground mb-4" />
                        <p className="text-lg font-medium text-muted-foreground">No Fines Found</p>
                        <p className="text-sm text-muted-foreground">There are no outstanding fines for your department</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {(() => {
                          const studentsWithFines = getStudentsWithFines();
                          
                          if (studentsWithFines.length === 0) {
                            return (
                              <div className="flex flex-col items-center justify-center py-12 text-center">
                                <Users className="h-12 w-12 text-muted-foreground mb-4" />
                                <p className="text-lg font-medium text-muted-foreground">No Students Found</p>
                                <p className="text-sm text-muted-foreground">No students match your search criteria</p>
                              </div>
                            );
                          }
                          
                          return studentsWithFines.map(student => {
                            const studentFines = departmentFines.filter(f => f.studentId === student.id);
                            const pendingFines = studentFines.filter(f => f.status === 'pending');
                            const totalAmount = studentFines.reduce((sum, f) => sum + f.fineAmount, 0);
                            const pendingAmount = pendingFines.reduce((sum, f) => sum + f.fineAmount, 0);
                            
                            return (
                              <Card 
                                key={student.id}
                                className="cursor-pointer transition-all duration-200 hover:shadow-lg border hover:border-primary"
                                onClick={() => handleViewStudentFines(student)}
                              >
                                <CardContent className="p-6">
                                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                                    <div className="flex-1">
                                      <h3 className="text-lg font-semibold text-foreground mb-1">
                                        {student.name}
                                      </h3>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm text-muted-foreground">{student.email}</p>
                                        <Badge variant="outline" className="text-xs">
                                          ID: {student.studentId}
                                        </Badge>
                                      </div>
                                    </div>
                                    <div className="text-left sm:text-right">
                                      <p className="text-2xl font-bold text-foreground">₱{totalAmount.toFixed(2)}</p>
                                      <p className="text-sm text-muted-foreground">Total Fines</p>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
                                    <div className="bg-primary/5 rounded-lg p-3">
                                      <p className="text-sm text-muted-foreground mb-1">Total Fines</p>
                                      <p className="text-xl font-semibold text-foreground">{studentFines.length}</p>
                                    </div>
                                    
                                    <div className="bg-destructive/5 rounded-lg p-3">
                                      <p className="text-sm text-muted-foreground mb-1">Pending</p>
                                      <p className="text-xl font-semibold text-destructive">{pendingFines.length}</p>
                                    </div>

                                    <div className="bg-warning/5 rounded-lg p-3">
                                      <p className="text-sm text-muted-foreground mb-1">Pending Amount</p>
                                      <p className="text-xl font-semibold text-warning">₱{pendingAmount.toFixed(2)}</p>
                                    </div>

                                    <div className="bg-success/5 rounded-lg p-3">
                                      <p className="text-sm text-muted-foreground mb-1">Paid</p>
                                      <p className="text-xl font-semibold text-success">
                                        {studentFines.filter(f => f.status === 'paid').length}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="mt-4 flex items-center justify-end">
                                    <Button variant="outline" size="sm" className="gap-2">
                                      <Eye className="h-4 w-4" />
                                      View Details
                                    </Button>
                                  </div>
                                </CardContent>
                              </Card>
                            );
                          });
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {activeTab === 'localFines' && isDean && (
              <div>
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h3 className="text-lg font-semibold flex items-center gap-2">
                      <PesoIcon className="h-5 w-5 text-primary" />
                      Local Event Pending Fines
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      Fines from department-specific events created by LSG
                    </p>
                  </div>
                  <Button
                    onClick={() => {
                      const filteredFines = localEventFines
                        .filter(fine => {
                          const student = studentMap[fine.studentId];
                          const event = localEvents.find(e => e.id === fine.eventId);
                          const matchesStudent = !localStudentFilter || 
                            student?.name.toLowerCase().includes(localStudentFilter.toLowerCase()) ||
                            student?.studentId.toLowerCase().includes(localStudentFilter.toLowerCase());
                          const matchesEvent = !localEventFilter || 
                            event?.title.toLowerCase().includes(localEventFilter.toLowerCase());
                          return matchesStudent && matchesEvent && fine.status === 'pending';
                        });
                      
                      if (filteredFines.length === 0) {
                        toast.error('No fines to export');
                        return;
                      }

                      import('jspdf').then(({ default: jsPDF }) => {
                        const doc = new jsPDF();
                        doc.setFontSize(16);
                        doc.text('Local Event Pending Fines Report', 14, 20);
                        doc.setFontSize(10);
                        doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 28);
                        
                        let y = 40;
                        filteredFines.forEach((fine, index) => {
                          if (y > 270) {
                            doc.addPage();
                            y = 20;
                          }
                          const student = studentMap[fine.studentId];
                          const event = localEvents.find(e => e.id === fine.eventId);
                          doc.text(`${index + 1}. ${student?.name || 'Unknown'} (${student?.studentId || 'N/A'})`, 14, y);
                          doc.text(`Event: ${event?.title || 'Unknown'}`, 20, y + 6);
                          doc.text(`Amount: ₱${fine.fineAmount}`, 20, y + 12);
                          y += 20;
                        });
                        
                        doc.save(`local-event-fines-${new Date().getTime()}.pdf`);
                        toast.success('PDF exported successfully');
                      });
                    }}
                    variant="outline"
                    size="sm"
                    className="gap-2"
                  >
                    <Printer className="h-4 w-4" />
                    Export PDF
                  </Button>
                </div>

                {/* Filters */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                  <div>
                    <label className="text-sm font-medium mb-2 block">Filter by Student</label>
                    <Input
                      placeholder="Search student name or ID..."
                      value={localStudentFilter}
                      onChange={(e) => setLocalStudentFilter(e.target.value)}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-2 block">Filter by Event</label>
                    <Input
                      placeholder="Search event name..."
                      value={localEventFilter}
                      onChange={(e) => setLocalEventFilter(e.target.value)}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-2 block">Sort by</label>
                    <select
                      value={localFinesSortBy}
                      onChange={(e) => setLocalFinesSortBy(e.target.value as 'name' | 'event' | 'amount')}
                      className="w-full h-10 px-3 rounded-md border border-input bg-background"
                    >
                      <option value="name">Student Name</option>
                      <option value="event">Event Name</option>
                      <option value="amount">Fine Amount</option>
                    </select>
                  </div>
                </div>

                {isLoadingLocalEvents ? (
                  <div className="flex flex-col items-center justify-center py-12">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                    <p className="mt-4 text-sm text-muted-foreground">Loading local event fines...</p>
                  </div>
                ) : localEventFines.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <PesoIcon className="h-12 w-12 text-muted-foreground mb-4" />
                    <p className="text-lg font-medium text-muted-foreground">No Local Event Fines</p>
                    <p className="text-sm text-muted-foreground">There are no fines from department events yet</p>
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Student Name</TableHead>
                            <TableHead>Student ID</TableHead>
                            <TableHead>Event Name</TableHead>
                            <TableHead>Date</TableHead>
                            <TableHead>Fine Amount</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(() => {
                            const filteredFines = localEventFines
                              .filter(fine => {
                                const student = studentMap[fine.studentId];
                                const event = localEvents.find(e => e.id === fine.eventId);
                                const matchesStudent = !localStudentFilter || 
                                  student?.name.toLowerCase().includes(localStudentFilter.toLowerCase()) ||
                                  student?.studentId.toLowerCase().includes(localStudentFilter.toLowerCase());
                                const matchesEvent = !localEventFilter || 
                                  event?.title.toLowerCase().includes(localEventFilter.toLowerCase());
                                return matchesStudent && matchesEvent && fine.status === 'pending';
                              })
                              .sort((a, b) => {
                                if (localFinesSortBy === 'name') {
                                  const nameA = studentMap[a.studentId]?.name || '';
                                  const nameB = studentMap[b.studentId]?.name || '';
                                  return nameA.localeCompare(nameB);
                                } else if (localFinesSortBy === 'event') {
                                  const eventA = localEvents.find(e => e.id === a.eventId)?.title || '';
                                  const eventB = localEvents.find(e => e.id === b.eventId)?.title || '';
                                  return eventA.localeCompare(eventB);
                                } else {
                                  return b.fineAmount - a.fineAmount;
                                }
                              });

                            if (filteredFines.length === 0) {
                              return (
                                <TableRow>
                                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                                    No pending fines match your filters
                                  </TableCell>
                                </TableRow>
                              );
                            }

                            return filteredFines.map((fine) => {
                              const student = studentMap[fine.studentId];
                              const event = localEvents.find(e => e.id === fine.eventId);
                              
                              return (
                                <TableRow key={fine.id}>
                                  <TableCell className="font-medium">{student?.name || 'Unknown'}</TableCell>
                                  <TableCell>{student?.studentId || 'N/A'}</TableCell>
                                  <TableCell>{event?.title || 'Unknown Event'}</TableCell>
                                  <TableCell>{event?.date ? new Date(event.date).toLocaleDateString() : 'N/A'}</TableCell>
                                  <TableCell className="font-semibold">₱{fine.fineAmount.toLocaleString()}</TableCell>
                                  <TableCell>
                                    <Badge variant="destructive">Pending</Badge>
                                  </TableCell>
                                  <TableCell>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handleMarkFineAsPaid(fine)}
                                    >
                                      Mark as Paid
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              );
                            });
                          })()}
                        </TableBody>
                      </Table>
                    </div>
                    <div className="mt-4 text-sm text-muted-foreground">
                      Showing {localEventFines.filter(f => {
                        const student = studentMap[f.studentId];
                        const event = localEvents.find(e => e.id === f.eventId);
                        const matchesStudent = !localStudentFilter || 
                          student?.name.toLowerCase().includes(localStudentFilter.toLowerCase()) ||
                          student?.studentId.toLowerCase().includes(localStudentFilter.toLowerCase());
                        const matchesEvent = !localEventFilter || 
                          event?.title.toLowerCase().includes(localEventFilter.toLowerCase());
                        return matchesStudent && matchesEvent && f.status === 'pending';
                      }).length} of {localEventFines.filter(f => f.status === 'pending').length} pending fines
                      {hasMoreLocalEvents && (
                        <span className="ml-2 text-primary">(More events available)</span>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'localAttendance' && isDean && (
              <div>
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h3 className="text-lg font-semibold flex items-center gap-2">
                      <Calendar className="h-5 w-5 text-primary" />
                      Local Event Attendance Records
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      Complete attendance tracking for all department-specific events
                    </p>
                  </div>
                  <Button
                    onClick={() => {
                      const filteredEvents = localEvents.filter(event => 
                        !localEventFilter || event.title.toLowerCase().includes(localEventFilter.toLowerCase())
                      );
                      
                      if (filteredEvents.length === 0) {
                        toast.error('No events to export');
                        return;
                      }

                      import('jspdf').then(({ default: jsPDF }) => {
                        const doc = new jsPDF();
                        doc.setFontSize(16);
                        doc.text('Local Event Attendance Report', 14, 20);
                        doc.setFontSize(10);
                        doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 28);
                        
                        let y = 40;
                        filteredEvents.forEach((event) => {
                          if (y > 250) {
                            doc.addPage();
                            y = 20;
                          }
                          const eventAttendance = localEventAttendance.filter(a => a.eventId === event.id);
                          const presentCount = eventAttendance.filter(a => a.status === 'present').length;
                          const absentCount = eventAttendance.filter(a => a.status === 'absent').length;
                          
                          doc.setFontSize(12);
                          doc.text(event.title, 14, y);
                          doc.setFontSize(10);
                          doc.text(`Date: ${new Date(event.date).toLocaleDateString()}`, 14, y + 6);
                          doc.text(`Present: ${presentCount} | Absent: ${absentCount} | Total: ${eventAttendance.length}`, 14, y + 12);
                          y += 22;
                        });
                        
                        doc.save(`local-event-attendance-${new Date().getTime()}.pdf`);
                        toast.success('PDF exported successfully');
                      });
                    }}
                    variant="outline"
                    size="sm"
                    className="gap-2"
                  >
                    <Printer className="h-4 w-4" />
                    Export PDF
                  </Button>
                </div>

                {/* Filters */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                  <div>
                    <label className="text-sm font-medium mb-2 block">Filter by Event</label>
                    <Input
                      placeholder="Search event name..."
                      value={localEventFilter}
                      onChange={(e) => setLocalEventFilter(e.target.value)}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-2 block">Filter by Student</label>
                    <Input
                      placeholder="Search student name or ID..."
                      value={localStudentFilter}
                      onChange={(e) => setLocalStudentFilter(e.target.value)}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-2 block">Sort by</label>
                    <select
                      value={localAttendanceSortBy}
                      onChange={(e) => setLocalAttendanceSortBy(e.target.value as 'name' | 'status')}
                      className="w-full h-10 px-3 rounded-md border border-input bg-background"
                    >
                      <option value="name">Student Name</option>
                      <option value="status">Attendance Status</option>
                    </select>
                  </div>
                </div>

                {isLoadingLocalEvents ? (
                  <div className="flex flex-col items-center justify-center py-12">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                    <p className="mt-4 text-sm text-muted-foreground">Loading local event attendance...</p>
                  </div>
                ) : localEvents.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Calendar className="h-12 w-12 text-muted-foreground mb-4" />
                    <p className="text-lg font-medium text-muted-foreground">No Local Events</p>
                    <p className="text-sm text-muted-foreground">No department events have been created yet</p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {(() => {
                      const filteredEvents = localEvents.filter(event => 
                        !localEventFilter || event.title.toLowerCase().includes(localEventFilter.toLowerCase())
                      );

                      if (filteredEvents.length === 0) {
                        return (
                          <div className="text-center py-8 text-muted-foreground">
                            No events match your filter
                          </div>
                        );
                      }

                      return filteredEvents.map((event) => {
                        const eventAttendance = localEventAttendance.filter(a => a.eventId === event.id);
                        const presentCount = eventAttendance.filter(a => a.status === 'present').length;
                        const absentCount = eventAttendance.filter(a => a.status === 'absent').length;
                        
                        // Filter students
                        const filteredAttendance = eventAttendance.filter(record => {
                          const student = studentMap[record.studentId];
                          if (!localStudentFilter) return true;
                          return student?.name.toLowerCase().includes(localStudentFilter.toLowerCase()) ||
                                 student?.studentId.toLowerCase().includes(localStudentFilter.toLowerCase());
                        }).sort((a, b) => {
                          if (localAttendanceSortBy === 'status') {
                            if (a.status === b.status) {
                              const nameA = studentMap[a.studentId]?.name || '';
                              const nameB = studentMap[b.studentId]?.name || '';
                              return nameA.localeCompare(nameB);
                            }
                            return a.status === 'present' ? -1 : 1;
                          } else {
                            const nameA = studentMap[a.studentId]?.name || '';
                            const nameB = studentMap[b.studentId]?.name || '';
                            return nameA.localeCompare(nameB);
                          }
                        });
                        
                        return (
                          <Card key={event.id} className="border-2">
                            <CardHeader>
                              <div className="flex items-start justify-between">
                                <div>
                                  <CardTitle className="text-lg">{event.title}</CardTitle>
                                  <CardDescription>
                                    {new Date(event.date).toLocaleDateString()} • {event.time}
                                  </CardDescription>
                                </div>
                                <Badge variant="outline" className="text-sm">
                                  {event.status}
                                </Badge>
                              </div>
                            </CardHeader>
                            <CardContent>
                              {/* Summary Cards */}
                              <div className="grid grid-cols-3 gap-4 mb-6">
                                <div className="bg-success/10 rounded-lg p-4">
                                  <p className="text-sm text-muted-foreground mb-1">Present</p>
                                  <p className="text-3xl font-bold text-success">{presentCount}</p>
                                </div>
                                <div className="bg-destructive/10 rounded-lg p-4">
                                  <p className="text-sm text-muted-foreground mb-1">Absent</p>
                                  <p className="text-3xl font-bold text-destructive">{absentCount}</p>
                                </div>
                                <div className="bg-primary/10 rounded-lg p-4">
                                  <p className="text-sm text-muted-foreground mb-1">Total</p>
                                  <p className="text-3xl font-bold text-primary">{eventAttendance.length}</p>
                                </div>
                              </div>
                              
                              {/* Detailed Attendance Table */}
                              {filteredAttendance.length > 0 ? (
                                <div>
                                  <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
                                    <Users className="h-4 w-4" />
                                    Student Attendance Details
                                  </h4>
                                  <div className="overflow-x-auto">
                                    <Table>
                                      <TableHeader>
                                        <TableRow>
                                          <TableHead>Student Name</TableHead>
                                          <TableHead>Student ID</TableHead>
                                          <TableHead>Attendance Status</TableHead>
                                          <TableHead>Check-in Time</TableHead>
                                        </TableRow>
                                      </TableHeader>
                                      <TableBody>
                                        {filteredAttendance.map((record) => {
                                          const student = studentMap[record.studentId];
                                          return (
                                            <TableRow key={record.id}>
                                              <TableCell className="font-medium">
                                                {student?.name || 'Unknown'}
                                              </TableCell>
                                              <TableCell>
                                                {student?.studentId || 'N/A'}
                                              </TableCell>
                                              <TableCell>
                                                <Badge 
                                                  variant={record.status === 'present' ? 'default' : 'destructive'}
                                                  className="capitalize"
                                                >
                                                  {record.status}
                                                </Badge>
                                              </TableCell>
                                              <TableCell className={`text-sm ${record.status === 'absent' ? 'text-destructive font-medium' : 'text-muted-foreground'}`}>
                                                {record.checkInTime?.toDate ? 
                                                  record.checkInTime.toDate().toLocaleTimeString() : 
                                                  record.status === 'absent' ? 'Absent' : 'N/A'
                                                }
                                              </TableCell>
                                            </TableRow>
                                          );
                                        })}
                                      </TableBody>
                                    </Table>
                                  </div>
                                  <div className="mt-3 text-sm text-muted-foreground">
                                    Showing {filteredAttendance.length} of {eventAttendance.length} records
                                  </div>
                                </div>
                              ) : (
                                <div className="text-center py-6 text-muted-foreground">
                                  No attendance records match your filter
                                </div>
                              )}
                            </CardContent>
                          </Card>
                        );
                      });
                    })()}
                    
                    {/* Load More Button */}
                    {hasMoreLocalEvents && !isLoadingLocalEvents && (
                      <div className="flex justify-center mt-6">
                        <Button
                          onClick={handleLoadMoreLocalEvents}
                          variant="outline"
                          className="gap-2"
                        >
                          Load More Events
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Excuse Dialog */}
      <Dialog open={excuseDialogOpen} onOpenChange={setExcuseDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excuse Student Absence</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              You are about to excuse the absence for{' '}
              <strong>{studentMap[selectedAttendanceRecord?.studentId]?.name}</strong> from{' '}
              <strong>{eventMap[selectedAttendanceRecord?.eventId]?.title}</strong>.
            </p>
            <p className="text-sm text-gray-600">
              This will remove any associated fines and mark the attendance as excused.
            </p>
            <div className="flex justify-end space-x-2">
              <Button variant="outline" onClick={() => setExcuseDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={submitExcuseAttendance}>
                Confirm Excuse
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Department Fines Detail Modal */}
      <Dialog open={departmentFinesModalOpen} onOpenChange={setDepartmentFinesModalOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold flex items-center gap-2">
              <PesoIcon className="h-6 w-6 text-primary" />
              {selectedDepartmentForFines ? getDepartmentName(selectedDepartmentForFines) : ''} Department Fines
            </DialogTitle>
          </DialogHeader>
          
          {selectedDepartmentForFines && (
            <div className="space-y-6">
              {/* Summary Card */}
              <Card className="bg-primary/5 border-primary/20">
                <CardContent className="p-6">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Total Fines</p>
                      <p className="text-3xl font-bold text-foreground">
                        ₱{(() => {
                          const deptStudents = students.filter(s => Number(s.departmentId) === Number(selectedDepartmentForFines));
                          const deptStudentIds = deptStudents.map(s => s.id);
                          const deptFines = departmentFines.filter(f => deptStudentIds.includes(f.studentId));
                          return deptFines.reduce((sum, f) => sum + f.fineAmount, 0).toLocaleString();
                        })()}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Pending Fines</p>
                      <p className="text-3xl font-bold text-destructive">
                        {(() => {
                          const deptStudents = students.filter(s => Number(s.departmentId) === Number(selectedDepartmentForFines));
                          const deptStudentIds = deptStudents.map(s => s.id);
                          return departmentFines.filter(f => deptStudentIds.includes(f.studentId) && f.status === 'pending').length;
                        })()}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Excused Fines</p>
                      <p className="text-3xl font-bold text-accent">
                        {(() => {
                          const deptStudents = students.filter(s => Number(s.departmentId) === Number(selectedDepartmentForFines));
                          const deptStudentIds = deptStudents.map(s => s.id);
                          return departmentFines.filter(f => deptStudentIds.includes(f.studentId) && f.status === 'excused').length;
                        })()}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Students with Fines List */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-foreground">Students with Fines</h3>
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => handleMarkAllAsPaid(selectedDepartmentForFines)}
                    className="gap-2"
                  >
                    <CheckCircle className="h-4 w-4" />
                    Mark All as Paid
                  </Button>
                </div>

                <div className="space-y-3">
                  {(() => {
                    // Get students with fines from this department
                    const deptStudents = students.filter(s => Number(s.departmentId) === Number(selectedDepartmentForFines));
                    const studentsWithFines = deptStudents
                      .map(student => {
                        const studentFines = departmentFines.filter(f => f.studentId === student.id);
                        const pendingFines = studentFines.filter(f => f.status === 'pending');
                        const totalPending = pendingFines.reduce((sum, f) => sum + f.fineAmount, 0);
                        
                        return {
                          ...student,
                          fines: studentFines,
                          pendingFinesCount: pendingFines.length,
                          totalPendingAmount: totalPending
                        };
                      })
                      .filter(s => s.fines.length > 0)
                      .sort((a, b) => b.totalPendingAmount - a.totalPendingAmount);

                    if (studentsWithFines.length === 0) {
                      return (
                        <div className="flex flex-col items-center justify-center py-12 text-center">
                          <PesoIcon className="h-12 w-12 text-muted-foreground mb-4" />
                          <p className="text-lg font-medium text-muted-foreground">No Fines Found</p>
                          <p className="text-sm text-muted-foreground">This department has no outstanding fines</p>
                        </div>
                      );
                    }

                    return studentsWithFines.map(student => (
                      <Card key={student.id} className="hover:shadow-md transition-shadow">
                        <CardContent className="p-5">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="flex-1">
                              <h4 className="font-semibold text-foreground mb-1">{student.name}</h4>
                              <p className="text-sm text-muted-foreground">ID: {student.studentId}</p>
                              <p className="text-sm text-muted-foreground">{student.email}</p>
                            </div>
                            <div className="text-left sm:text-right">
                              <p className="text-2xl font-bold text-destructive">
                                ₱{student.totalPendingAmount.toLocaleString()}
                              </p>
                              <div className="flex sm:justify-end gap-2 mt-2">
                                <Badge variant="destructive" className="text-xs">
                                  {student.pendingFinesCount} pending
                                </Badge>
                                <Badge variant="secondary" className="text-xs">
                                  {student.fines.filter(f => f.status === 'excused').length} excused
                                </Badge>
                              </div>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ));
                  })()}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog for Mark All as Paid */}
      <AlertDialog open={confirmMarkAllPaidOpen} onOpenChange={setConfirmMarkAllPaidOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Payment</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to mark all as paid?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmMarkAllAsPaid}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmation Dialog for Excuse All Events */}
      <AlertDialog open={excuseAllEventsDialogOpen} onOpenChange={setExcuseAllEventsDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excuse All Events for Student</AlertDialogTitle>
            <AlertDialogDescription>
              {selectedStudentForExcuse && (
                <div className="space-y-2 pt-2">
                  <p>
                    Are you sure you want to excuse <strong>{selectedStudentForExcuse.name}</strong> from all pending fines across all events?
                  </p>
                  <p className="text-sm text-muted-foreground">
                    This will mark{' '}
                    <strong>
                      {departmentFines.filter(
                        f => f.studentId === selectedStudentForExcuse.id && f.status === 'pending'
                      ).length}
                    </strong>
                    {' '}pending fine(s) as excused for this student.
                  </p>
                  <p className="text-sm text-red-600 mt-2 font-medium">
                    This action will excuse all event absences for the academic year and cannot be undone easily.
                  </p>
                </div>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={confirmExcuseAllEvents}
              className="bg-blue-600 hover:bg-blue-700"
            >
              Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Excuse Reason Dialog for All Events */}
      <ExcuseReasonDialog
        open={excuseReasonDialogOpen}
        onOpenChange={setExcuseReasonDialogOpen}
        onConfirm={handleExcuseWithReason}
        title="Select Excuse Reason"
        description={selectedStudentForExcuse ? `Excusing all events for ${selectedStudentForExcuse.name}. Please select a reason:` : ''}
        confirmButtonText="Excuse All Events"
      />

      {/* Excuse Session Dialog */}
      <ExcuseReasonDialog
        open={excuseSessionDialogOpen}
        onOpenChange={setExcuseSessionDialogOpen}
        onConfirm={submitExcuseSession}
        title="Excuse Session"
        description={
          selectedFineForExcuse
            ? `Excusing ${selectedFineForExcuse.sessionType || 'session'} on Day ${selectedFineForExcuse.dayNumber || 'N/A'}. Please select a reason:`
            : ''
        }
        confirmButtonText="Excuse Session"
      />

      {/* Excuse Day Dialog */}
      <ExcuseReasonDialog
        open={excuseDayDialogOpen}
        onOpenChange={setExcuseDayDialogOpen}
        onConfirm={submitExcuseDay}
        title="Excuse Entire Day"
        description={
          selectedFineForExcuse && selectedDayToExcuse
            ? `Excusing all sessions on Day ${selectedDayToExcuse}. Please select a reason:`
            : ''
        }
        confirmButtonText="Excuse Day"
      />

      {/* Student Fines Detail Modal */}
      <Dialog open={studentFinesModalOpen} onOpenChange={setStudentFinesModalOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold flex items-center gap-2">
              <PesoIcon className="h-6 w-6 text-primary" />
              {selectedStudentForFinesModal?.name} - Fine Details
            </DialogTitle>
          </DialogHeader>
          
          {selectedStudentForFinesModal && (
            <div className="space-y-6">
              {/* Student Info Card */}
              <Card className="bg-primary/5 border-primary/20">
                <CardContent className="p-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Student Name</p>
                      <p className="text-lg font-semibold text-foreground">{selectedStudentForFinesModal.name}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Student ID</p>
                      <p className="text-lg font-semibold text-foreground">{selectedStudentForFinesModal.studentId}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Email</p>
                      <p className="text-lg font-semibold text-foreground">{selectedStudentForFinesModal.email}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Department</p>
                      <p className="text-lg font-semibold text-foreground">
                        {getDepartmentName(selectedStudentForFinesModal.departmentId)}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Summary Stats */}
              {(() => {
                const studentFines = getStudentFinesWithDetails(selectedStudentForFinesModal.id);
                const pendingFines = studentFines.filter(f => f.status === 'pending');
                const paidFines = studentFines.filter(f => f.status === 'paid');
                const excusedFines = studentFines.filter(f => f.status === 'excused');
                const totalAmount = studentFines.reduce((sum, f) => sum + f.fineAmount, 0);
                const pendingAmount = pendingFines.reduce((sum, f) => sum + f.fineAmount, 0);

                return (
                  <>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <Card className="bg-accent/5 border-accent/20">
                        <CardContent className="p-4">
                          <p className="text-sm text-muted-foreground mb-1">Total Fines</p>
                          <p className="text-2xl font-bold text-foreground">₱{totalAmount.toFixed(2)}</p>
                        </CardContent>
                      </Card>
                      
                      <Card className="bg-destructive/5 border-destructive/20">
                        <CardContent className="p-4">
                          <p className="text-sm text-muted-foreground mb-1">Pending</p>
                          <p className="text-2xl font-bold text-destructive">₱{pendingAmount.toFixed(2)}</p>
                          <p className="text-xs text-muted-foreground">{pendingFines.length} fine(s)</p>
                        </CardContent>
                      </Card>

                      <Card className="bg-success/5 border-success/20">
                        <CardContent className="p-4">
                          <p className="text-sm text-muted-foreground mb-1">Paid</p>
                          <p className="text-2xl font-bold text-success">{paidFines.length}</p>
                          <p className="text-xs text-muted-foreground">fine(s)</p>
                        </CardContent>
                      </Card>

                      <Card className="bg-warning/5 border-warning/20">
                        <CardContent className="p-4">
                          <p className="text-sm text-muted-foreground mb-1">Excused</p>
                          <p className="text-2xl font-bold text-warning">{excusedFines.length}</p>
                          <p className="text-xs text-muted-foreground">fine(s)</p>
                        </CardContent>
                      </Card>
                    </div>

                    {/* Fines List */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold text-foreground">Fine Details</h3>
                        {pendingFines.length > 0 && (
                          <Button
                            size="sm"
                            variant="default"
                            onClick={handleExcuseAllEventsFromModal}
                            className="gap-2"
                          >
                            Excuse All Events
                          </Button>
                        )}
                      </div>
                      
                      {studentFines.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-8 text-center">
                          <PesoIcon className="h-12 w-12 text-muted-foreground mb-4" />
                          <p className="text-lg font-medium text-muted-foreground">No Fines Found</p>
                        </div>
                       ) : (
                        <div className="space-y-3">
                          {studentFines.map(fine => (
                            <Card key={fine.id} className="hover:shadow-md transition-shadow">
                              <CardContent className="p-5">
                                <div className="flex flex-col gap-4">
                                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                                    <div className="flex-1">
                                      <div className="flex items-start gap-3 mb-3">
                                        <div className="flex-1">
                                          <h4 className="font-semibold text-foreground mb-1">
                                            {fine.eventTitle}
                                          </h4>
                                          <p className="text-sm text-muted-foreground">
                                            {new Date(fine.eventDate).toLocaleDateString()}
                                          </p>
                                        </div>
                                        <Badge 
                                          variant={
                                            fine.status === 'paid' ? 'default' : 
                                            fine.status === 'excused' ? 'secondary' : 
                                            'destructive'
                                          }
                                        >
                                          {fine.status.charAt(0).toUpperCase() + fine.status.slice(1)}
                                        </Badge>
                                      </div>
                                      
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                                        {fine.sessionType && (
                                          <div>
                                            <span className="text-muted-foreground">Session: </span>
                                            <span className="font-medium">{fine.sessionType}</span>
                                          </div>
                                        )}
                                        {fine.dueDate && (
                                          <div>
                                            <span className="text-muted-foreground">Due: </span>
                                            <span className="font-medium">
                                              {new Date(fine.dueDate).toLocaleDateString()}
                                            </span>
                                          </div>
                                        )}
                                        {fine.status === 'excused' && fine.excusedBy && (
                                          <div>
                                            <span className="text-muted-foreground">Excused By: </span>
                                            <span className="font-medium">{fine.excusedBy}</span>
                                          </div>
                                        )}
                                        {fine.status === 'excused' && fine.excuseReason && (
                                          <div className="sm:col-span-2">
                                            <span className="text-muted-foreground">Reason: </span>
                                            <span className="font-medium">{fine.excuseReason}</span>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    
                                    <div className="text-left sm:text-right">
                                      <p className="text-2xl font-bold text-foreground">
                                        ₱{fine.fineAmount.toFixed(2)}
                                      </p>
                                    </div>
                                  </div>
                                  
                                  {/* Excuse Actions */}
                                  {fine.status === 'pending' && (
                                    <div className="flex flex-wrap gap-2 pt-3 border-t border-border">
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleExcuseSession(fine)}
                                        className="gap-2"
                                      >
                                        Excuse Session
                                      </Button>
                                      {fine.dayNumber && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => handleExcuseDay(fine)}
                                          className="gap-2"
                                        >
                                          Excuse Day {fine.dayNumber}
                                        </Button>
                                      )}
                                    </div>
                                  )}
                                  
                                  {/* Undo Actions */}
                                  {fine.status === 'excused' && (
                                    <div className="flex flex-wrap gap-2 pt-3 border-t border-border">
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleUndoSession(fine)}
                                        className="gap-2 bg-blue-500/10 border-blue-500/30 hover:bg-blue-500/20 hover:border-blue-500 text-blue-700 dark:text-blue-300 transition-all"
                                      >
                                        Undo Session
                                      </Button>
                                      {fine.dayNumber && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => handleUndoDay(fine)}
                                          className="gap-2 bg-orange-500/10 border-orange-500/30 hover:bg-orange-500/20 hover:border-orange-500 text-orange-700 dark:text-orange-300 transition-all"
                                        >
                                          Undo Day {fine.dayNumber}
                                        </Button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Undo Confirmation Dialog */}
      <AlertDialog open={undoConfirmDialogOpen} onOpenChange={setUndoConfirmDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Undo Excuse</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to undo this excuse? The fine will be reverted to pending status.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmUndo} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Yes, Undo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Event Summary Report Section */}
      <div className="mt-8">
        <DepartmentEventSummaryReport 
          departmentName={isDSAS ? 'OSA' : 'Dean'}
        />
      </div>
    </div>
    </div>
  );
};
