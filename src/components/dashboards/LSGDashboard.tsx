import { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Navigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Loader2, Users, Plus, Upload, Eye, EyeOff, Calendar, CheckCircle, XCircle, Search, Filter, Clock, Printer, Menu } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '../ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { AttendanceManagement } from '../AttendanceManagement';
import { StudentFinesManagement } from '../StudentFinesManagement';
import { PresentStudentsView } from '../PresentStudentsView';
import { getEventsForLSG, updateEventInFirebase, assignFinesForMissedEvent, closeEventAttendance } from '../../services/eventService';
import { useToast } from '../ui/use-toast';
import { collection, query, where, getDocs, updateDoc, doc, getDoc, addDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';

// Copy the same interfaces and types from AdminDashboard
interface Department {
  id: number;
  name: string;
  studentCount: number;
}

interface Student {
  id: number;
  name: string;
  schoolId: string;
  fines: number;
  departmentId: number;
}

interface Course {
  id: string;
  name: string;
  code: string;
  departmentId: number;
  createdAt: string;
}

interface StudentAccount {
  uid: string;
  name: string;
  schoolId: string;
  password: string;
  email: string;
  department: string;
  departmentId: number;
  courseId?: string;
  courseName?: string;
  qrCode?: string;
  createdAt: string;
}

interface Attendance {
  id: string;
  eventName: string;
  date: string;
  attendees: number;
  status: 'Active' | 'Completed';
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
  assignedLSGs?: string[];
  attendanceClosed?: boolean;
  attendanceType?: 'SSG' | 'Department';
  numberOfDays?: number;
  selectedCourses?: string[]; // Array of course IDs
  attendanceSessions?: Array<{
    sessionType: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out';
    date: string;
    dayNumber: number;
    time?: string;
    isClosed?: boolean;
  }>;
}

interface StudentFine {
  id: string;
  studentId: string;
  studentName: string;
  studentSchoolId: string;
  eventId: string;
  eventTitle: string;
  fineAmount: number;
  status: 'pending' | 'paid' | 'excused';
  createdAt: string;
  dueDate: string;
}

export const LSGDashboard = () => {
  const { user, logout } = useAuth();
  const [showAddStudentAccountForm, setShowAddStudentAccountForm] = useState(false);
  const [showPasswordInForm, setShowPasswordInForm] = useState(false);
  const [activeView, setActiveView] = useState<'dashboard' | 'fines' | 'present' | 'localEvents' | 'courses'>('dashboard');
  const [formData, setFormData] = useState({
    name: '',
    schoolId: '',
    password: '',
    email: '',
    department: '',
    courseId: ''
  });

  // Load departments from localStorage or use default
  const [departments, setDepartments] = useState<Department[]>(() => {
    const stored = localStorage.getItem('departments');
    return stored ? JSON.parse(stored) : [
      { id: 1, name: 'CECE - College of Engineering and Computer Education', studentCount: 0 },
      { id: 2, name: 'CBA - College of Business and Accountancy', studentCount: 0 },
      { id: 3, name: 'CTELAN - College of Teacher Education Liberal Art and Nursing', studentCount: 0 }
    ];
  });

  // Load students from localStorage or use default
  const [students, setStudents] = useState<Student[]>(() => {
    const stored = localStorage.getItem('students');
    return stored ? JSON.parse(stored) : [];
  });

  // Load student accounts from localStorage or use default
  const [studentAccounts, setStudentAccounts] = useState<StudentAccount[]>(() => {
    const stored = localStorage.getItem('studentAccounts');
    return stored ? JSON.parse(stored) : [];
  });

  const [attendanceRecords, setAttendanceRecords] = useState<Attendance[]>([]);
  const [assignedEvents, setAssignedEvents] = useState<AssignedEvent[]>([]);
  const [localEvents, setLocalEvents] = useState<AssignedEvent[]>([]);
  const { toast } = useToast();
  
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepartmentFilter, setSelectedDepartmentFilter] = useState<string>('all');
  const [showCreateAttendanceForm, setShowCreateAttendanceForm] = useState(false);
  const [newAttendanceEvent, setNewAttendanceEvent] = useState('');
  const [selectedEventForAttendance, setSelectedEventForAttendance] = useState<AssignedEvent | null>(null);
  
  // Fines state
  const [studentFines, setStudentFines] = useState<StudentFine[]>([]);
  const [finesLoading, setFinesLoading] = useState(false);
  const [finesSearchTerm, setFinesSearchTerm] = useState('');
  const [showFinesSection, setShowFinesSection] = useState(false);
  const [confirmMarkPaidOpen, setConfirmMarkPaidOpen] = useState(false);
  const [selectedFineId, setSelectedFineId] = useState<string | null>(null);

  // Local Event Creation State
  const [showLocalEventForm, setShowLocalEventForm] = useState(false);
  const [localEventForm, setLocalEventForm] = useState({
    title: '',
    date: '',
    numberOfDays: 1,
    includeAfternoonSessions: false,
    morningTimeInTime: '',
    morningTimeOutTime: '',
    afternoonTimeInTime: '',
    afternoonTimeOutTime: '',
    fineAmount: 0,
    selectedCourses: [] as string[]
  });

  // Course Management State
  const [courses, setCourses] = useState<Course[]>([]);
  const [showCourseForm, setShowCourseForm] = useState(false);
  const [courseForm, setCourseForm] = useState({
    name: '',
    code: ''
  });
  const [courseSearchTerm, setCourseSearchTerm] = useState('');
  const [studentSearchForCourse, setStudentSearchForCourse] = useState('');
  const [selectedCourseForStudents, setSelectedCourseForStudents] = useState<string | null>(null);

  // Get user's department - LSG can only see their own department
  const userDepartment = user?.departmentId;
  const userDepartmentName = departments.find(d => d.id === userDepartment)?.name || 'Unknown';

  // Load assigned events from Firebase when user changes
  useEffect(() => {
    const fetchAssignedEvents = async () => {
      if (user?.id && userDepartment) {
        try {
          const { getEventsForLSG, isAttendanceClosed } = await import('../../services/firebaseService');
          const { collection: fbCollection, getDocs: fbGetDocs } = await import('firebase/firestore');
          
          // Fetch assigned SSG events
          const assigned = await getEventsForLSG(user.id);
          
          // Fetch local events for this department
          const localEventsRef = fbCollection(db, 'departments', userDepartment.toString(), 'localEvents');
          const localEventsSnapshot = await fbGetDocs(localEventsRef);
          const fetchedLocalEvents = localEventsSnapshot.docs.map(doc => {
            const data = doc.data();
            return {
              id: doc.id,
              title: data.title,
              date: data.date,
              status: data.status || 'upcoming',
              attendanceType: data.attendanceType || 'Department',
      numberOfDays: data.numberOfDays,
      attendanceSessions: data.attendanceSessions,
      fineAmount: data.fineAmount,
      departmentId: data.departmentId,
      selectedCourses: data.selectedCourses || [],
      isLocalEvent: true,
            } as AssignedEvent;
          });
          
          // Update SSG events with attendance closure status
          const ssgEventsWithStatus = await Promise.all(
            assigned.map(async (event) => {
              const attendanceClosed = await isAttendanceClosed(event.id!.toString());
              return { ...event, attendanceClosed };
            })
          );
          
          // Update local events with attendance closure status
          const localEventsWithStatus = await Promise.all(
            fetchedLocalEvents.map(async (event) => {
              const attendanceClosed = await isAttendanceClosed(event.id!.toString());
              return { ...event, attendanceClosed };
            })
          );
          
          // Set SSG events (for main dashboard)
          setAssignedEvents(ssgEventsWithStatus);
          // Set local events (for Local Events tab)
          setLocalEvents(localEventsWithStatus);
        } catch (error) {
          console.error('Failed to load assigned events:', error);
          setAssignedEvents([]);
          setLocalEvents([]);
        }
      } else {
        setAssignedEvents([]);
        setLocalEvents([]);
      }
    };
    
    fetchAssignedEvents();
  }, [user?.id, userDepartment]);

  // Fetch student fines
  useEffect(() => {
    const fetchStudentFines = async () => {
      if (!user?.id || !userDepartment) return;
      
      setFinesLoading(true);
      try {
        // First, get all student accounts in the user's department
        const studentsQuery = query(
          collection(db, 'studentAccounts'),
          where('departmentId', '==', userDepartment)
        );
        const studentsSnapshot = await getDocs(studentsQuery);
        const departmentStudentIds = studentsSnapshot.docs.map(doc => doc.id);

        if (departmentStudentIds.length === 0) {
          setStudentFines([]);
          return;
        }

        // Then get fines for these specific students
        // Firebase 'in' queries support up to 10 values, so we may need to batch
        const fines: StudentFine[] = [];
        const batchSize = 10;
        
        for (let i = 0; i < departmentStudentIds.length; i += batchSize) {
          const batch = departmentStudentIds.slice(i, i + batchSize);
          const finesQuery = query(
            collection(db, 'studentFines'),
            where('studentId', 'in', batch)
          );
          
          const finesSnapshot = await getDocs(finesQuery);
          
          for (const fineDoc of finesSnapshot.docs) {
            const fineData = fineDoc.data();
            
            // Get student data for additional info
            const studentDoc = studentsSnapshot.docs.find(doc => doc.id === fineData.studentId);
            const studentData = studentDoc?.data();
            
            fines.push({
              id: fineDoc.id,
              studentId: fineData.studentId,
              studentName: fineData.studentName || studentData?.name || 'Unknown',
              studentSchoolId: fineData.studentSchoolId || studentData?.schoolId || 'Unknown',
              eventId: fineData.eventId,
              eventTitle: fineData.eventTitle,
              fineAmount: fineData.fineAmount || 0,
              status: fineData.status || 'pending',
              createdAt: fineData.createdAt,
              dueDate: fineData.dueDate
            });
          }
        }
        
        setStudentFines(fines);
      } catch (error) {
        console.error('Error fetching student fines:', error);
        // Check if it's a permission error and provide more specific guidance
        if (error.code === 'permission-denied') {
          toast({
            title: "Permission Error",
            description: "You don't have permission to view student fines. Please contact your administrator.",
            variant: "destructive"
          });
        } else {
          toast({
            title: "Error",
            description: "Failed to fetch student fines. Please try again later.",
            variant: "destructive"
          });
        }
      } finally {
        setFinesLoading(false);
      }
    };

    if (showFinesSection) {
      fetchStudentFines();
    }
  }, [user?.id, userDepartment, showFinesSection, toast]);

  // Fetch courses for this department
  useEffect(() => {
    const fetchCourses = async () => {
      if (!userDepartment) return;
      
      try {
        const coursesRef = collection(db, 'departments', userDepartment.toString(), 'courses');
        const coursesSnapshot = await getDocs(coursesRef);
        const fetchedCourses = coursesSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        } as Course));
        setCourses(fetchedCourses);
      } catch (error) {
        console.error('Error fetching courses:', error);
      }
    };

    fetchCourses();
  }, [userDepartment]);

  // Persist data to localStorage on change
  useEffect(() => {
    localStorage.setItem('studentAccounts', JSON.stringify(studentAccounts));
  }, [studentAccounts]);

  useEffect(() => {
    localStorage.setItem('students', JSON.stringify(students));
  }, [students]);

  useEffect(() => {
    // Update department counts based on actual student data
    if (userDepartment) {
      const deptStudents = students.filter(s => s.departmentId === userDepartment);
      const deptStudentAccounts = studentAccounts.filter(s => s.departmentId === userDepartment);
      
      setDepartments(prev => prev.map(d => 
        d.id === userDepartment ? { 
          ...d, 
          studentCount: Math.max(deptStudents.length, deptStudentAccounts.length) 
        } : d
      ));
    }
  }, [students, studentAccounts, userDepartment]);

  // Show only user's department data
  const filteredStudentAccounts = studentAccounts.filter(account => 
    account.departmentId === userDepartment &&
    (searchTerm === '' || 
     (account.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
     String(account.schoolId || '').toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const filteredStudents = students.filter(student => 
    student.departmentId === userDepartment &&
    (searchTerm === '' || 
     (student.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
     String(student.schoolId || '').toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // Same handlers as AdminDashboard but restricted to user's department
  const handleAddStudentAccount = () => {
    if (!userDepartment) return;
    
    const newAccount: StudentAccount = {
      uid: Date.now().toString(),
      name: formData.name,
      schoolId: formData.schoolId,
      password: formData.password,
      email: formData.email,
      department: userDepartmentName,
      departmentId: userDepartment,
      createdAt: new Date().toLocaleString()
    };

    setStudentAccounts(prev => [...prev, newAccount]);
    
    // Add to students list
    setStudents(prev => {
      const nextId = prev.length ? Math.max(...prev.map(s => s.id)) + 1 : 1;
      return [
        ...prev,
        {
          id: nextId,
          name: newAccount.name,
          schoolId: newAccount.schoolId,
          fines: 0,
          departmentId: userDepartment
        }
      ];
    });

    setFormData({ name: '', schoolId: '', password: '', email: '', department: '', courseId: '' });
    setShowAddStudentAccountForm(false);
  };

  const handleCreateAttendance = () => {
    const newAttendance: Attendance = {
      id: Date.now().toString(),
      eventName: newAttendanceEvent,
      date: new Date().toLocaleDateString(),
      attendees: 0,
      status: 'Active'
    };

    setAttendanceRecords(prev => [...prev, newAttendance]);
    setNewAttendanceEvent('');
    setShowCreateAttendanceForm(false);
  };

  const handleCloseAttendance = async (event: AssignedEvent) => {
    if (!event.id || !user?.id) return;
    
    try {
      // Close attendance for this event
      await closeEventAttendance(event.id.toString(), user.id);
      
      // Automatically assign fines to students who missed the event
      const absentStudentCount = await assignFinesForMissedEvent(event.id.toString());
      
      // Update local state for both SSG and local events
      if ((event as any).isLocalEvent) {
        setLocalEvents(prev => 
          prev.map(e => 
            e.id === event.id 
              ? { ...e, attendanceClosed: true }
              : e
          )
        );
      } else {
        setAssignedEvents(prev => 
          prev.map(e => 
            e.id === event.id 
              ? { ...e, attendanceClosed: true }
              : e
          )
        );
      }

      toast({
        title: "Attendance Closed",
        description: `Attendance for "${event.title}" has been closed. ${absentStudentCount} students have been assigned fines for missing attendance.`,
        variant: "default"
      });
      
    } catch (error) {
      console.error('Error closing attendance:', error);
      toast({
        title: "Error",
        description: "Failed to close attendance. Please try again.",
        variant: "destructive"
      });
    }
  };

  const handleCloseEvent = async (event: AssignedEvent) => {
    if (!event.id) return;
    
    try {
      // Update event status to completed
      await updateEventInFirebase(event.id.toString(), { status: 'completed' });
      
      // Assign fines to students who missed the event
      const absentStudentCount = await assignFinesForMissedEvent(event.id.toString());
      
      // Update local state for both SSG and local events
      if ((event as any).isLocalEvent) {
        setLocalEvents(prev => 
          prev.map(e => 
            e.id === event.id 
              ? { ...e, status: 'completed' }
              : e
          )
        );
      } else {
        setAssignedEvents(prev => 
          prev.map(e => 
            e.id === event.id 
              ? { ...e, status: 'completed' }
              : e
          )
        );
      }

      toast({
        title: "Event Closed Successfully",
        description: `Event "${event.title}" has been closed. ${absentStudentCount} students have been assigned fines for missing attendance.`,
        variant: "default"
      });
      
    } catch (error) {
      console.error('Error closing event:', error);
      toast({
        title: "Error",
        description: "Failed to close event. Please try again.",
        variant: "destructive"
      });
    }
  };

  const handleMarkFineAsPaid = async (fineId: string) => {
    setSelectedFineId(fineId);
    setConfirmMarkPaidOpen(true);
  };

  // Local Event Handlers
  const handleLocalEventFormChange = (field: string, value: any) => {
    setLocalEventForm(prev => ({ ...prev, [field]: value }));
  };

  const handleCreateLocalEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!user?.id || !userDepartment) {
      toast({
        title: "Error",
        description: "You must be logged in with a valid department to create local events.",
        variant: "destructive"
      });
      return;
    }

    try {
      // Generate attendance sessions based on number of days
      const attendanceSessions: Array<{
        sessionType: 'Morning Time In' | 'Morning Time Out' | 'Afternoon Time In' | 'Afternoon Time Out';
        date: string;
        dayNumber: number;
        time?: string;
        isClosed?: boolean;
      }> = [];

      for (let day = 1; day <= localEventForm.numberOfDays; day++) {
        const sessionDate = new Date(localEventForm.date);
        sessionDate.setDate(sessionDate.getDate() + (day - 1));
        const dateStr = sessionDate.toISOString().split('T')[0];

        attendanceSessions.push({
          sessionType: 'Morning Time In',
          date: dateStr,
          dayNumber: day,
          time: localEventForm.morningTimeInTime || undefined,
          isClosed: false
        });

        attendanceSessions.push({
          sessionType: 'Morning Time Out',
          date: dateStr,
          dayNumber: day,
          time: localEventForm.morningTimeOutTime || undefined,
          isClosed: false
        });

        if (localEventForm.includeAfternoonSessions) {
          attendanceSessions.push({
            sessionType: 'Afternoon Time In',
            date: dateStr,
            dayNumber: day,
            time: localEventForm.afternoonTimeInTime || undefined,
            isClosed: false
          });

          attendanceSessions.push({
            sessionType: 'Afternoon Time Out',
            date: dateStr,
            dayNumber: day,
            time: localEventForm.afternoonTimeOutTime || undefined,
            isClosed: false
          });
        }
      }

      // Create the local event object
      const newLocalEvent = {
        title: localEventForm.title,
        date: localEventForm.date,
        attendanceType: 'Department' as const,
        numberOfDays: localEventForm.numberOfDays,
        attendanceSessions,
        fineAmount: localEventForm.fineAmount,
        status: 'upcoming' as const,
        departmentId: userDepartment,
        selectedCourses: localEventForm.selectedCourses,
        createdBy: user.id,
        createdByName: user.name || 'LSG Admin',
        createdAt: new Date().toISOString(),
        isLocalEvent: true
      };

      // Save to Firebase under department-specific path
      const { addDoc, collection: fbCollection } = await import('firebase/firestore');
      const localEventsRef = fbCollection(db, 'departments', userDepartment.toString(), 'localEvents');
      const docRef = await addDoc(localEventsRef, newLocalEvent);

      // Add to local events list with the new ID
      const createdEvent: AssignedEvent = {
        ...newLocalEvent,
        id: docRef.id
      };
      
      setLocalEvents(prev => [...prev, createdEvent]);

      // Reset form and close dialog
      setLocalEventForm({
        title: '',
        date: '',
        numberOfDays: 1,
        includeAfternoonSessions: false,
        morningTimeInTime: '',
        morningTimeOutTime: '',
        afternoonTimeInTime: '',
        afternoonTimeOutTime: '',
        fineAmount: 0,
        selectedCourses: []
      });
      setShowLocalEventForm(false);

      toast({
        title: "Local Event Created",
        description: `"${localEventForm.title}" has been created successfully for your department.`,
      });

    } catch (error) {
      console.error('Error creating local event:', error);
      toast({
        title: "Error",
        description: "Failed to create local event. Please try again.",
        variant: "destructive"
      });
    }
  };

  const handleCancelLocalEventForm = () => {
    setLocalEventForm({
      title: '',
      date: '',
      numberOfDays: 1,
      includeAfternoonSessions: false,
      morningTimeInTime: '',
      morningTimeOutTime: '',
      afternoonTimeInTime: '',
      afternoonTimeOutTime: '',
      fineAmount: 0,
      selectedCourses: []
    });
    setShowLocalEventForm(false);
  };

  // Course Management Functions
  const handleCreateCourse = async () => {
    if (!courseForm.name || !courseForm.code || !userDepartment) {
      toast({
        title: "Error",
        description: "Please fill in all course fields.",
        variant: "destructive"
      });
      return;
    }

    try {
      const coursesRef = collection(db, 'departments', userDepartment.toString(), 'courses');
      const newCourse = {
        name: courseForm.name,
        code: courseForm.code,
        departmentId: userDepartment,
        createdAt: new Date().toISOString()
      };

      const docRef = await addDoc(coursesRef, newCourse);
      
      const createdCourse: Course = {
        id: docRef.id,
        ...newCourse
      };

      setCourses(prev => [...prev, createdCourse]);
      setCourseForm({ name: '', code: '' });
      setShowCourseForm(false);

      toast({
        title: "Success",
        description: "Course created successfully!"
      });
    } catch (error) {
      console.error('Error creating course:', error);
      toast({
        title: "Error",
        description: "Failed to create course. Please try again.",
        variant: "destructive"
      });
    }
  };

  const handleAssignStudentToCourse = async (studentId: string, courseId: string) => {
    try {
      const studentRef = doc(db, 'studentAccounts', studentId);
      const course = courses.find(c => c.id === courseId);
      
      await updateDoc(studentRef, {
        courseId: courseId,
        courseName: course?.name || ''
      });

      // Update local state
      setStudentAccounts(prev =>
        prev.map(student =>
          student.uid === studentId
            ? { ...student, courseId, courseName: course?.name || '' }
            : student
        )
      );

      toast({
        title: "Success",
        description: "Student assigned to course successfully!"
      });
    } catch (error) {
      console.error('Error assigning student to course:', error);
      toast({
        title: "Error",
        description: "Failed to assign student to course. Please try again.",
        variant: "destructive"
      });
    }
  };

  const confirmMarkFineAsPaid = async () => {
    if (!selectedFineId) return;
    
    try {
      await updateDoc(doc(db, 'studentFines', selectedFineId), {
        status: 'paid',
        paidAt: new Date().toISOString()
      });

      // Update local state
      setStudentFines(prev => 
        prev.map(fine => 
          fine.id === selectedFineId 
            ? { ...fine, status: 'paid' }
            : fine
        )
      );

      toast({
        title: "Success",
        description: "Fine marked as paid successfully.",
        variant: "default"
      });
    } catch (error) {
      console.error('Error marking fine as paid:', error);
      toast({
        title: "Error",
        description: "Failed to mark fine as paid. You may not have permission to perform this action.",
        variant: "destructive"
      });
    } finally {
      setConfirmMarkPaidOpen(false);
      setSelectedFineId(null);
    }
  };

  const handlePrintFines = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const currentDate = new Date().toLocaleDateString();
    const printContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Student Fines Report - ${userDepartmentName}</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; }
            .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 20px; }
            .title { font-size: 24px; font-weight: bold; color: #333; }
            .subtitle { font-size: 16px; color: #666; margin-top: 5px; }
            .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin-bottom: 30px; }
            .stat-card { border: 1px solid #ddd; padding: 15px; border-radius: 5px; }
            .stat-label { font-size: 12px; color: #666; }
            .stat-value { font-size: 20px; font-weight: bold; color: #333; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
            th { background-color: #f5f5f5; font-weight: bold; }
            .status-pending { color: #d97706; font-weight: bold; }
            .status-paid { color: #059669; font-weight: bold; }
            .amount { font-weight: bold; }
            .footer { margin-top: 30px; text-align: center; font-size: 12px; color: #666; }
            @media print { body { margin: 0; } }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="title">Student Fines Report</div>
            <div class="subtitle">${userDepartmentName}</div>
            <div class="subtitle">Generated on: ${currentDate}</div>
          </div>
          
          <div class="stats">
            <div class="stat-card">
              <div class="stat-label">Total Fines</div>
              <div class="stat-value">${fineStats.total}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Pending Fines</div>
              <div class="stat-value">${fineStats.pending}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Paid Fines</div>
              <div class="stat-value">${fineStats.paid}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Total Pending Amount</div>
              <div class="stat-value">₱${fineStats.pendingAmount.toLocaleString()}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Total Paid Amount</div>
              <div class="stat-value">₱${fineStats.paidAmount.toLocaleString()}</div>
            </div>
          </div>
          
          <table>
            <thead>
              <tr>
                <th>Student Name</th>
                <th>School ID</th>
                <th>Event</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Due Date</th>
              </tr>
            </thead>
            <tbody>
              ${filteredFines.map(fine => `
                <tr>
                  <td>${fine.studentName}</td>
                  <td>${fine.studentSchoolId}</td>
                  <td>${fine.eventTitle}</td>
                  <td class="amount">₱${(fine.fineAmount || 0).toLocaleString()}</td>
                  <td class="status-${fine.status}">${fine.status.charAt(0).toUpperCase() + fine.status.slice(1)}</td>
                  <td>${new Date(fine.dueDate).toLocaleDateString()}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          
          <div class="footer">
            <p>This report contains ${filteredFines.length} fine records.</p>
            <p>Printed by: ${user?.name || 'LSG Officer'} | ${userDepartmentName}</p>
          </div>
        </body>
      </html>
    `;

    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  // Filter fines based on search term
  const filteredFines = studentFines.filter(fine => {
    const studentName = String(fine.studentName || '').toLowerCase();
    const studentSchoolId = String(fine.studentSchoolId || '').toLowerCase();
    const eventTitle = String(fine.eventTitle || '').toLowerCase();
    const searchTermLower = finesSearchTerm.toLowerCase();
    
    return studentName.includes(searchTermLower) ||
           studentSchoolId.includes(searchTermLower) ||
           eventTitle.includes(searchTermLower);
  });

  // Calculate fine statistics
  const fineStats = {
    total: studentFines.length,
    pending: studentFines.filter(f => f.status === 'pending').length,
    paid: studentFines.filter(f => f.status === 'paid').length,
    totalAmount: studentFines.reduce((sum, f) => sum + (f.fineAmount || 0), 0),
    pendingAmount: studentFines.filter(f => f.status === 'pending').reduce((sum, f) => sum + (f.fineAmount || 0), 0),
    paidAmount: studentFines.filter(f => f.status === 'paid').reduce((sum, f) => sum + (f.fineAmount || 0), 0)
  };

  // Loading state
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  // Only allow LSG role access
  if (user.role !== 'lsg') {
    return <Navigate to="/" replace />;
  }

  const userDepartmentData = departments.find(d => d.id === userDepartment);

  // Show attendance management screen if event is selected
  if (selectedEventForAttendance) {
    return (
      <AttendanceManagement
        event={selectedEventForAttendance}
        onBack={() => setSelectedEventForAttendance(null)}
        onEventUpdate={(updatedEvent) => {
          // Update the event in the appropriate list
          if ((updatedEvent as any).isLocalEvent) {
            setLocalEvents(prev => 
              prev.map(e => 
                e.id === updatedEvent.id 
                  ? updatedEvent
                  : e
              )
            );
          } else {
            setAssignedEvents(prev => 
              prev.map(e => 
                e.id === updatedEvent.id 
                  ? updatedEvent
                  : e
              )
            );
          }
          // Update the selected event as well
          setSelectedEventForAttendance(updatedEvent);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-green-100">
      <div className="min-h-screen p-4">
        <div className="max-w-7xl mx-auto">
        {/* Header with Navigation */}
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-3xl font-bold text-green-800">LSG Dashboard</h1>
            <p className="text-green-600">Local Student Government - {userDepartmentName}</p>
          </div>
          <Button onClick={logout} variant="outline">
            Logout
          </Button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-2 mb-6 border-b border-green-200">
          <Button
            variant={activeView === 'dashboard' ? 'default' : 'ghost'}
            onClick={() => setActiveView('dashboard')}
            className="rounded-b-none"
          >
            <Users className="h-4 w-4 mr-2" />
            Dashboard
          </Button>
          <Button
            variant={activeView === 'fines' ? 'default' : 'ghost'}
            onClick={() => setActiveView('fines')}
            className="rounded-b-none"
          >
            <PesoIcon className="h-4 w-4 mr-2" />
            Student Fines Management
          </Button>
          <Button
            variant={activeView === 'present' ? 'default' : 'ghost'}
            onClick={() => setActiveView('present')}
            className="rounded-b-none"
          >
            <CheckCircle className="h-4 w-4 mr-2" />
            View Present Students
          </Button>
          <Button
            variant={activeView === 'localEvents' ? 'default' : 'ghost'}
            onClick={() => setActiveView('localEvents')}
            className="rounded-b-none"
          >
            <Calendar className="h-4 w-4 mr-2" />
            Local Events
          </Button>
          <Button
            variant={activeView === 'courses' ? 'default' : 'ghost'}
            onClick={() => setActiveView('courses')}
            className="rounded-b-none"
          >
            <Filter className="h-4 w-4 mr-2" />
            Course Management
          </Button>
        </div>

        {/* Conditional Rendering Based on Active View */}
        {activeView === 'fines' ? (
          <StudentFinesManagement departmentId={userDepartment!} />
        ) : activeView === 'localEvents' ? (
          <>
            {/* Local Events Section */}
            <Card className="mb-6">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <Calendar className="h-5 w-5" />
                    Local Events ({localEvents.length})
                  </CardTitle>
                  <Button 
                    onClick={() => setShowLocalEventForm(true)}
                    className="bg-green-600 hover:bg-green-700"
                    size="sm"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add Local Event
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground mt-2">
                  Department-specific events created by your LSG account
                </p>
              </CardHeader>
              <CardContent>
                {localEvents.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Calendar className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>No local events yet</p>
                    <p className="text-sm mt-2">Click "Add Local Event" to create your first department event</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {localEvents.map(event => (
                      <div key={event.id} className="border rounded-lg p-4 hover:bg-accent/50 transition-colors">
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-foreground">{event.title}</h3>
                            <Badge variant="outline" className="text-xs">Local Event</Badge>
                          </div>
                          <Badge variant={event.status === 'upcoming' ? 'default' : 'secondary'}>
                            {event.status}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-2 gap-4 text-sm text-muted-foreground">
                          <div className="flex items-center gap-1">
                            <Calendar className="h-4 w-4" />
                            <span>Date: {event.date}</span>
                          </div>
                          {event.numberOfDays && event.numberOfDays > 1 && (
                            <div className="flex items-center gap-1">
                              <span>📅 {event.numberOfDays} Days</span>
                            </div>
                          )}
                          {(event as any).fineAmount && (
                            <div className="flex items-center gap-1">
                              <span className="text-destructive font-semibold">💰 Fine: ₱{(event as any).fineAmount}</span>
                            </div>
                          )}
                          <div className="flex items-center gap-1">
                            <span>📍 Department: {userDepartmentName}</span>
                          </div>
                        </div>
                        <div className="mt-3 flex gap-2">
                          <Button 
                            size="sm" 
                            variant="default"
                            onClick={() => setSelectedEventForAttendance(event)}
                            disabled={event.attendanceClosed}
                          >
                            {event.attendanceClosed ? 'View Attendance' : 'Manage Attendance'}
                          </Button>
                          {event.status === 'ongoing' && !event.attendanceClosed && (
                            <Button 
                              size="sm" 
                              variant="outline"
                              onClick={() => handleCloseAttendance(event)}
                            >
                              Close Attendance
                            </Button>
                          )}
                          {event.status === 'ongoing' && (
                            <Button 
                              size="sm" 
                              variant="destructive"
                              onClick={() => handleCloseEvent(event)}
                            >
                              Close Event
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        ) : activeView === 'present' ? (
          <div className="grid grid-cols-1 gap-6">
            {[...assignedEvents, ...localEvents].map(event => (
              <PresentStudentsView 
                key={event.id} 
                event={event} 
                departmentId={event.attendanceType === 'Department' ? userDepartment : undefined}
              />
            ))}
            {assignedEvents.length === 0 && localEvents.length === 0 && (
              <Card>
                <CardContent className="py-8 text-center text-muted-foreground">
                  No events found
                </CardContent>
              </Card>
            )}
          </div>
        ) : activeView === 'courses' ? (
          <>
            {/* Course Management Section */}
            <Card className="mb-6">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <Filter className="h-5 w-5" />
                    Course Management
                  </CardTitle>
                  <Button 
                    onClick={() => setShowCourseForm(true)}
                    className="bg-blue-600 hover:bg-blue-700"
                    size="sm"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Create Course
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground mt-2">
                  Manage courses/programs for {userDepartmentName}
                </p>
              </CardHeader>
              <CardContent>
                {/* Course List */}
                <div className="mb-6">
                  <Label htmlFor="courseSearch">Search Courses</Label>
                  <Input
                    id="courseSearch"
                    placeholder="Search by course name or code..."
                    value={courseSearchTerm}
                    onChange={(e) => setCourseSearchTerm(e.target.value)}
                    className="max-w-md"
                  />
                </div>

                {courses.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Filter className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>No courses created yet</p>
                    <p className="text-sm mt-2">Click "Create Course" to add your first course/program</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {courses
                      .filter(course => 
                        course.name.toLowerCase().includes(courseSearchTerm.toLowerCase()) ||
                        course.code.toLowerCase().includes(courseSearchTerm.toLowerCase())
                      )
                      .map(course => (
                        <Card key={course.id} className="border-2">
                          <CardHeader>
                            <CardTitle className="text-lg flex items-center justify-between">
                              <span>{course.code}</span>
                              <Badge variant="outline">{course.name}</Badge>
                            </CardTitle>
                          </CardHeader>
                          <CardContent>
                            <p className="text-sm text-muted-foreground mb-2">
                              Students enrolled: {studentAccounts.filter(s => s.courseId === course.id).length}
                            </p>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setSelectedCourseForStudents(course.id)}
                            >
                              Manage Students
                            </Button>
                          </CardContent>
                        </Card>
                      ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Student Assignment Section */}
            {selectedCourseForStudents && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2">
                      <Users className="h-5 w-5" />
                      Assign Students to {courses.find(c => c.id === selectedCourseForStudents)?.name}
                    </CardTitle>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedCourseForStudents(null)}
                    >
                      Close
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="mb-4">
                    <Label htmlFor="studentSearch">Search Students</Label>
                    <Input
                      id="studentSearch"
                      placeholder="Search by name or school ID..."
                      value={studentSearchForCourse}
                      onChange={(e) => setStudentSearchForCourse(e.target.value)}
                      className="max-w-md"
                    />
                  </div>

                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {studentAccounts
                      .filter(student => 
                        student.departmentId === userDepartment &&
                        (student.name.toLowerCase().includes(studentSearchForCourse.toLowerCase()) ||
                         student.schoolId.toLowerCase().includes(studentSearchForCourse.toLowerCase()))
                      )
                      .map(student => (
                        <div key={student.uid} className="flex items-center justify-between p-3 border rounded-lg hover:bg-accent/50">
                          <div>
                            <p className="font-medium">{student.name}</p>
                            <p className="text-sm text-muted-foreground">{student.schoolId}</p>
                            {student.courseName && (
                              <Badge variant="secondary" className="text-xs mt-1">
                                Current: {student.courseName}
                              </Badge>
                            )}
                          </div>
                          {student.courseId === selectedCourseForStudents ? (
                            <Badge variant="default">Assigned</Badge>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => handleAssignStudentToCourse(student.uid, selectedCourseForStudents)}
                            >
                              Assign to Course
                            </Button>
                          )}
                        </div>
                      ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Create Course Dialog */}
            <Dialog open={showCourseForm} onOpenChange={setShowCourseForm}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create New Course</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="courseName">Course Name</Label>
                    <Input
                      id="courseName"
                      placeholder="e.g., Bachelor of Science in Information Technology"
                      value={courseForm.name}
                      onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="courseCode">Course Code</Label>
                    <Input
                      id="courseCode"
                      placeholder="e.g., BSIT"
                      value={courseForm.code}
                      onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => {
                      setShowCourseForm(false);
                      setCourseForm({ name: '', code: '' });
                    }}>
                      Cancel
                    </Button>
                    <Button onClick={handleCreateCourse} className="bg-blue-600 hover:bg-blue-700">
                      Create Course
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </>
        ) : (
          <>
            {/* Dashboard Content */}

        {/* Department Info Card */}
        {userDepartmentData && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Your Department: {userDepartmentData.name}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">
                {userDepartmentData.studentCount} Students
              </div>
            </CardContent>
          </Card>
        )}

        {/* Assigned SSG Events */}
        {assignedEvents.length > 0 && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Assigned SSG Events ({assignedEvents.length})
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-2">
                Events created by SSG and assigned to your department
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {assignedEvents.map(event => (
                  <div key={event.id} className="border rounded-lg p-4 hover:bg-gray-50">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-semibold text-green-800">{event.title}</h3>
                      <Badge variant={event.status === 'upcoming' ? 'default' : 'secondary'}>
                        {event.status}
                      </Badge>
                    </div>
                     <div className="grid grid-cols-2 gap-4 text-sm text-gray-600">
                      <div className="flex items-center gap-1">
                        <Calendar className="h-4 w-4" />
                        <span>Date: {event.date}</span>
                      </div>
                      {event.time && (
                        <div className="flex items-center gap-1">
                          <Clock className="h-4 w-4" />
                          <span>Time: {event.time}</span>
                        </div>
                      )}
                      {event.location && (
                        <div className="flex items-center gap-1">
                          <span>📍 Location: {event.location}</span>
                        </div>
                      )}
                      {event.timeInStart && event.timeInEnd && (
                        <div className="flex items-center gap-1">
                          <Clock className="h-4 w-4" />
                          <span>Time-in: {event.timeInStart} - {event.timeInEnd}</span>
                        </div>
                      )}
                      {(event as any).fineAmount && (
                        <div className="flex items-center gap-1">
                          <span className="text-red-600 font-semibold">💰 Fine: ₱{(event as any).fineAmount}</span>
                        </div>
                      )}
                    </div>
                    {event.description && (
                      <p className="text-sm text-gray-600 mt-2">{event.description}</p>
                    )}
                    <div className="mt-3 flex gap-2">
                      <Button 
                        size="sm" 
                        variant="default"
                        onClick={() => setSelectedEventForAttendance(event)}
                        disabled={event.attendanceClosed}
                      >
                        {event.attendanceClosed ? 'View Attendance' : 'Manage Attendance'}
                      </Button>
                      {event.status === 'ongoing' && !event.attendanceClosed && (
                        <Button 
                          size="sm" 
                          variant="outline"
                          onClick={() => handleCloseAttendance(event)}
                        >
                          Close Attendance
                        </Button>
                      )}
                      {event.status === 'ongoing' && (
                        <Button 
                          size="sm" 
                          variant="destructive"
                          onClick={() => handleCloseEvent(event)}
                        >
                          Close Event
                        </Button>
                      )}
                      <Button size="sm" variant="ghost">
                        View Details
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
        <div className="flex gap-4 mb-6">
          <Dialog open={showAddStudentAccountForm} onOpenChange={setShowAddStudentAccountForm}>
            <DialogTrigger asChild className="hidden">
              <Button className="bg-green-600 hover:bg-green-700">
                <Plus className="h-4 w-4 mr-2" />
                Add Student Account
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Add New Student Account</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="Enter student name"
                  />
                </div>
                <div>
                  <Label htmlFor="schoolId">School ID</Label>
                  <Input
                    id="schoolId"
                    value={formData.schoolId}
                    onChange={(e) => setFormData(prev => ({ ...prev, schoolId: e.target.value }))}
                    placeholder="Enter school ID"
                  />
                </div>
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                    placeholder="Enter email address"
                  />
                </div>
                <div>
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPasswordInForm ? "text" : "password"}
                      value={formData.password}
                      onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))}
                      placeholder="Enter password"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                      onClick={() => setShowPasswordInForm(!showPasswordInForm)}
                    >
                      {showPasswordInForm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setShowAddStudentAccountForm(false)}>
                    Cancel
                  </Button>
                  <Button 
                    onClick={handleAddStudentAccount}
                    disabled={!formData.name || !formData.schoolId || !formData.email || !formData.password}
                  >
                    Add Student
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={showCreateAttendanceForm} onOpenChange={setShowCreateAttendanceForm}>
            <DialogTrigger asChild className="hidden">
              <Button variant="outline">
                <Calendar className="h-4 w-4 mr-2" />
                Create Attendance
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Create New Attendance Event</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="eventName">Event Name</Label>
                  <Input
                    id="eventName"
                    value={newAttendanceEvent}
                    onChange={(e) => setNewAttendanceEvent(e.target.value)}
                    placeholder="Enter event name"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setShowCreateAttendanceForm(false)}>
                    Cancel
                  </Button>
                  <Button 
                    onClick={handleCreateAttendance}
                    disabled={!newAttendanceEvent.trim()}
                  >
                    Create Event
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

        </div>

        {/* Search */}
        <div className="flex gap-4 mb-6">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
            <Input
              placeholder="Search students..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {/* Student Accounts Table */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Student Accounts ({filteredStudentAccounts.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left p-2">Name</th>
                    <th className="text-left p-2">School ID</th>
                    <th className="text-left p-2">Email</th>
                    <th className="text-left p-2">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudentAccounts.map(account => (
                    <tr key={account.uid} className="border-b hover:bg-gray-50">
                      <td className="p-2 font-medium">{account.name}</td>
                      <td className="p-2">{account.schoolId}</td>
                      <td className="p-2">{account.email}</td>
                      <td className="p-2">{account.createdAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Fines Overview Section */}
        <Card className="mb-6">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <PesoIcon className="h-5 w-5" />
                Fines Overview
              </CardTitle>
              <div className="flex gap-2">
                {showFinesSection && (
                  <Button 
                    variant="outline" 
                    onClick={handlePrintFines}
                    className="flex items-center gap-2"
                  >
                    <Printer className="h-4 w-4" />
                    Print
                  </Button>
                )}
                <Button 
                  variant="outline" 
                  onClick={() => setShowFinesSection(!showFinesSection)}
                >
                  {showFinesSection ? 'Hide Fines' : 'View Fines'}
                </Button>
              </div>
            </div>
          </CardHeader>
          
          {showFinesSection && (
            <CardContent>
              {/* Fines Statistics */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
                <Card className="p-4 bg-blue-50 border-blue-200">
                  <div className="text-sm text-blue-600">Total Fines</div>
                  <div className="text-2xl font-bold text-blue-800">{fineStats.total}</div>
                </Card>
                <Card className="p-4 bg-yellow-50 border-yellow-200">
                  <div className="text-sm text-yellow-600">Pending</div>
                  <div className="text-2xl font-bold text-yellow-800">{fineStats.pending}</div>
                </Card>
                <Card className="p-4 bg-green-50 border-green-200">
                  <div className="text-sm text-green-600">Paid</div>
                  <div className="text-2xl font-bold text-green-800">{fineStats.paid}</div>
                </Card>
                <Card className="p-4 bg-red-50 border-red-200">
                  <div className="text-sm text-red-600">Pending Amount</div>
                  <div className="text-2xl font-bold text-red-800">₱{fineStats.pendingAmount.toLocaleString()}</div>
                </Card>
                <Card className="p-4 bg-green-50 border-green-200">
                  <div className="text-sm text-green-600">Paid Amount</div>
                  <div className="text-2xl font-bold text-green-800">₱{fineStats.paidAmount.toLocaleString()}</div>
                </Card>
              </div>

              {/* Search */}
              <div className="flex items-center gap-4 mb-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                  <Input
                    placeholder="Search by student name, ID, or event..."
                    value={finesSearchTerm}
                    onChange={(e) => setFinesSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>

              {/* Fines Table */}
              {finesLoading ? (
                <div className="flex items-center justify-center p-8">
                  <Loader2 className="h-8 w-8 animate-spin" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-2">Student</th>
                        <th className="text-left p-2">School ID</th>
                        <th className="text-left p-2">Event</th>
                        <th className="text-left p-2">Amount</th>
                        <th className="text-left p-2">Status</th>
                        <th className="text-left p-2">Due Date</th>
                        <th className="text-left p-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredFines.length > 0 ? (
                        filteredFines.map(fine => (
                          <tr key={fine.id} className="border-b hover:bg-gray-50">
                            <td className="p-2 font-medium">{fine.studentName}</td>
                            <td className="p-2">{fine.studentSchoolId}</td>
                            <td className="p-2">{fine.eventTitle}</td>
                            <td className="p-2 font-semibold">₱{(fine.fineAmount || 0).toLocaleString()}</td>
                            <td className="p-2">
                              <Badge 
                                variant={fine.status === 'paid' ? 'default' : 'destructive'}
                                className={fine.status === 'paid' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}
                              >
                                {fine.status.charAt(0).toUpperCase() + fine.status.slice(1)}
                              </Badge>
                            </td>
                            <td className="p-2">{new Date(fine.dueDate).toLocaleDateString()}</td>
                            <td className="p-2">
                              {fine.status === 'pending' && (
                                <Button
                                  size="sm"
                                  className="bg-green-600 hover:bg-green-700"
                                  onClick={() => handleMarkFineAsPaid(fine.id)}
                                >
                                  Mark as Paid
                                </Button>
                              )}
                              {fine.status === 'paid' && (
                                <span className="text-green-600 text-sm font-medium">Paid</span>
                              )}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-gray-500">
                            {finesSearchTerm ? 'No fines found matching your search.' : 'No fines found for your department.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Note about permissions */}
              <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-md">
                <div className="text-sm text-amber-800">
                  <strong>Note:</strong> If you encounter permission errors when marking fines as paid, 
                  the Firestore security rules need to be updated to allow LSGs to update student fines. 
                  Currently, only DSAS roles can update fines according to the security rules.
                </div>
              </div>
            </CardContent>
          )}
        </Card>
          </>
        )}

        {/* Confirmation Dialog for Mark as Paid */}
        <AlertDialog open={confirmMarkPaidOpen} onOpenChange={setConfirmMarkPaidOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirm Payment</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to mark this as paid?
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={confirmMarkFineAsPaid}>Confirm</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        </div>
      </div>

      {/* Local Event Creation Dialog - Moved outside conditional rendering */}
      <Dialog open={showLocalEventForm} onOpenChange={setShowLocalEventForm}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Local Event</DialogTitle>
            <p className="text-sm text-muted-foreground mt-2">
              Create a department-specific event for {userDepartmentName} students only.
            </p>
          </DialogHeader>
          <form onSubmit={handleCreateLocalEvent} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="localEventTitle">Title</Label>
                <Input
                  id="localEventTitle"
                  value={localEventForm.title}
                  onChange={(e) => handleLocalEventFormChange('title', e.target.value)}
                  placeholder="Event Title"
                  required
                />
              </div>
              <div>
                <Label htmlFor="localEventDate">Date</Label>
                <Input
                  id="localEventDate"
                  type="date"
                  value={localEventForm.date}
                  onChange={(e) => handleLocalEventFormChange('date', e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
              <p className="text-sm font-medium text-blue-900">Department Attendance</p>
              <p className="text-xs text-blue-700 mt-1">
                Only students from {userDepartmentName} will appear in the attendance list.
              </p>
            </div>

            <div>
              <Label htmlFor="numberOfDays">Number of Days</Label>
              <Input
                id="numberOfDays"
                type="number"
                min="1"
                max="30"
                value={localEventForm.numberOfDays}
                onChange={(e) => handleLocalEventFormChange('numberOfDays', Number(e.target.value))}
                placeholder="Enter number of days"
              />
              <p className="text-xs text-muted-foreground mt-1">
                {localEventForm.includeAfternoonSessions 
                  ? 'Each day will have 4 attendance sessions: Morning Time In, Morning Time Out, Afternoon Time In, Afternoon Time Out.'
                  : 'Each day will have 2 attendance sessions: Morning Time In, Morning Time Out.'}
              </p>
            </div>

            <div className="flex items-center space-x-2 p-3 bg-green-50 rounded-lg border border-green-200">
              <input
                type="checkbox"
                id="includeAfternoonSessions"
                checked={localEventForm.includeAfternoonSessions}
                onChange={(e) => handleLocalEventFormChange('includeAfternoonSessions', e.target.checked)}
                className="h-4 w-4"
              />
              <Label htmlFor="includeAfternoonSessions" className="text-sm font-medium text-green-900 cursor-pointer">
                Include Afternoon Time In and Time Out
              </Label>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="morningTimeIn">Morning Time In</Label>
                <Input
                  id="morningTimeIn"
                  type="time"
                  value={localEventForm.morningTimeInTime}
                  onChange={(e) => handleLocalEventFormChange('morningTimeInTime', e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="morningTimeOut">Morning Time Out</Label>
                <Input
                  id="morningTimeOut"
                  type="time"
                  value={localEventForm.morningTimeOutTime}
                  onChange={(e) => handleLocalEventFormChange('morningTimeOutTime', e.target.value)}
                />
              </div>
            </div>

            {localEventForm.includeAfternoonSessions && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="afternoonTimeIn">Afternoon Time In</Label>
                  <Input
                    id="afternoonTimeIn"
                    type="time"
                    value={localEventForm.afternoonTimeInTime}
                    onChange={(e) => handleLocalEventFormChange('afternoonTimeInTime', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="afternoonTimeOut">Afternoon Time Out</Label>
                  <Input
                    id="afternoonTimeOut"
                    type="time"
                    value={localEventForm.afternoonTimeOutTime}
                    onChange={(e) => handleLocalEventFormChange('afternoonTimeOutTime', e.target.value)}
                  />
                </div>
              </div>
            )}

            <div>
              <Label htmlFor="fineAmount">Fine Amount (₱)</Label>
              <Input
                id="fineAmount"
                type="number"
                min="0"
                step="0.01"
                value={localEventForm.fineAmount}
                onChange={(e) => handleLocalEventFormChange('fineAmount', Number(e.target.value))}
                placeholder="Enter fine amount"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Students who fail to attend this event will automatically receive this fine amount.
              </p>
            </div>

            <div>
              <Label htmlFor="selectedCourses">Select Courses (Optional)</Label>
              <p className="text-xs text-muted-foreground mb-2">
                If courses are selected, only students from these courses will appear in attendance. Leave empty to include all department students.
              </p>
              <div className="space-y-2 max-h-40 overflow-y-auto p-3 border rounded-md">
                {courses.length > 0 ? (
                  courses.map(course => (
                    <div key={course.id} className="flex items-center space-x-2">
                      <input
                        type="checkbox"
                        id={`course-${course.id}`}
                        checked={localEventForm.selectedCourses.includes(course.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            handleLocalEventFormChange('selectedCourses', [...localEventForm.selectedCourses, course.id]);
                          } else {
                            handleLocalEventFormChange('selectedCourses', localEventForm.selectedCourses.filter(id => id !== course.id));
                          }
                        }}
                        className="h-4 w-4"
                      />
                      <Label htmlFor={`course-${course.id}`} className="text-sm cursor-pointer">
                        {course.code} - {course.name}
                      </Label>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">No courses created yet. Create courses in the Course Management section.</p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={handleCancelLocalEventForm}>
                Cancel
              </Button>
              <Button type="submit" className="bg-green-600 hover:bg-green-700">
                Create Local Event
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};