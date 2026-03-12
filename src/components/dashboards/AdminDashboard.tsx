import React, { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Shield, LogOut, Users, Calendar, BarChart3, Plus, Building2, GraduationCap, AlertTriangle, CheckCircle, Trash2, XCircle, Archive } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { db, secondaryAuth } from '@/lib/firebase';
import { doc, setDoc, updateDoc, getDocs, collection, query, where } from 'firebase/firestore';
import { getLSGAccounts, getEventsForSSG, saveEventToFirebase, updateEventInFirebase, deleteEventFromFirebase, type Event } from '../../services/eventService';
import { getEvents, assignFinesForMissedEvent } from '../../services/firebaseService';
import { deleteStudentCompletely, deleteEventCompletely } from '../../services/studentService';
import { useToast } from '../ui/use-toast';
import { EventFinesView } from '../EventFinesView';
import { EventDetailsView } from '../EventDetailsView';
import { AttendanceManagement } from '../AttendanceManagement';
import { DepartmentFinesOverview } from '../DepartmentFinesOverview';
import { DepartmentStudentFinesView } from '../DepartmentStudentFinesView';
import { StudentFinesSearchModal } from '../StudentFinesSearchModal';
import { ArchiveManagement } from '../ArchiveManagement';
import { ArchiveViewer } from '../ArchiveViewer';
import { DepartmentEventSummaryReport } from '../DepartmentEventSummaryReport';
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

type Department = {
  id: number;
  name: string;
  fullName: string;
  programs: string[];
  color: string;
};

type Student = {
  id: number;
  name: string;
  schoolId: string;
  fines: number;
  departmentId: number;
};

// Using Firebase Event type instead of LocalEvent

type StudentAccount = {
  id: number;
  uid?: string;
  name: string;
  email: string;
  schoolId: string;
  departmentId: number;
  password: string;
  qrCode: string;
  createdAt: string;
};

// Example students data (replace with API call if needed)
const studentsData: Student[] = [
  { id: 1, name: 'Alice Santos', schoolId: '2024001', fines: 0, departmentId: 1 },
  { id: 2, name: 'Bob Cruz', schoolId: '2024002', fines: 50, departmentId: 1 },
  { id: 3, name: 'Carla Reyes', schoolId: '2024003', fines: 0, departmentId: 2 },
  { id: 4, name: 'David Lim', schoolId: '2024004', fines: 100, departmentId: 2 },
  { id: 5, name: 'Ella Tan', schoolId: '2024005', fines: 25, departmentId: 3 },
  { id: 6, name: 'Francis Lee', schoolId: '2024006', fines: 0, departmentId: 3 },
];

// Events will be loaded from Firebase instead of static data

const studentAccountsData: StudentAccount[] = [];

export const AdminDashboard: React.FC = () => {
  const { user, logout } = useAuth();

  // Load departments from localStorage or use default
  const [departments, setDepartments] = useState(() => {
    const stored = localStorage.getItem('departments');
    return stored ? JSON.parse(stored) : [
      {
        id: 1,
        name: 'CECE',
        fullName: 'College of Engineering and Computer Education',
        programs: ['Computer Science', 'Information Technology', 'Engineering'],
        color: 'bg-blue-500'
      },
      {
        id: 2,
        name: 'CBA',
        fullName: 'College of Business and Accountancy',
        programs: ['Business Administration', 'Accounting', 'Marketing'],
        color: 'bg-green-500'
      },
      {
        id: 3,
        name: 'CTELAN',
        fullName: 'College of Teacher Education Liberal Art and Nursing',
        programs: ['Teacher Education', 'Liberal Arts', 'Nursing'],
        color: 'bg-purple-500'
      }
    ];
  });

  // Calculate actual student count for each department
  const getStudentCountForDepartment = (departmentId: number) => {
    return studentAccounts.filter(student => student.departmentId === departmentId).length;
  };

  // Load students from localStorage or use default
  const [students, setStudents] = useState<Student[]>(() => {
    const stored = localStorage.getItem('students');
    return stored ? JSON.parse(stored) : studentsData;
  });

  // Load events from Firebase
  const [events, setEvents] = useState<Event[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const { toast } = useToast();

  // Load student accounts from Firestore
  const [studentAccounts, setStudentAccounts] = useState<StudentAccount[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);

  // Persist departments, students, events, and student accounts to localStorage on change
  useEffect(() => {
    localStorage.setItem('departments', JSON.stringify(departments));
  }, [departments]);

  useEffect(() => {
    localStorage.setItem('students', JSON.stringify(students));
  }, [students]);

  // Fetch events from Firebase - show all events for admin, only user's events for SSG
  useEffect(() => {
    const fetchEvents = async () => {
      try {
        setEventsLoading(true);
        let firebaseEvents: Event[];
        
        if (user?.role === 'admin') {
          // Admin can see all events
          firebaseEvents = await getEvents();
        } else {
          // SSG can only see events they created
          firebaseEvents = await getEventsForSSG(user?.id || '');
        }
        
        setEvents(firebaseEvents);
      } catch (error) {
        console.error('Failed to load events:', error);
      } finally {
        setEventsLoading(false);
      }
    };

    if (user?.id) {
      fetchEvents();
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    localStorage.setItem('studentAccounts', JSON.stringify(studentAccounts));
  }, [studentAccounts]);

  // Departments state for editing
  const [editingDeptId, setEditingDeptId] = useState<number | null>(null);
  const [editDeptData, setEditDeptData] = useState<any>(null);

  // Add/Edit/Delete event state
  const [showEventForm, setShowEventForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [eventFormLoading, setEventFormLoading] = useState(false);
  const [eventForm, setEventForm] = useState<{ 
    title: string; 
    date: string; 
    assignedLSGs: string[];
    fineAmount: number;
    attendanceType: 'SSG' | 'Department';
    status: 'upcoming' | 'ongoing' | 'completed' | 'archived';
    numberOfDays: number;
    morningTimeInTime: string;
    morningTimeOutTime: string;
    afternoonTimeInTime: string;
    afternoonTimeOutTime: string;
    includeAfternoonSessions: boolean;
  }>({
    title: '',
    date: '',
    assignedLSGs: [],
    fineAmount: 0,
    attendanceType: 'SSG',
    status: 'upcoming',
    numberOfDays: 1,
    morningTimeInTime: '',
    morningTimeOutTime: '',
    afternoonTimeInTime: '',
    afternoonTimeOutTime: '',
    includeAfternoonSessions: true
  });

  // LSG accounts state
  
  // Event fines viewing state
  const [selectedEventForFines, setSelectedEventForFines] = useState<Event | null>(null);
  
  // Event details viewing state
  const [selectedEventForDetails, setSelectedEventForDetails] = useState<Event | null>(null);
  
  const [lsgAccounts, setLsgAccounts] = useState<{id: string, name: string, email: string, departmentId?: number}[]>([]);
  
  // Fine assignment loading state
  const [assigningFines, setAssigningFines] = useState<string | null>(null);

  // Attendance management state
  const [selectedEventForAttendance, setSelectedEventForAttendance] = useState<Event | null>(null);

  // Delete confirmation dialogs state
  const [deleteStudentDialog, setDeleteStudentDialog] = useState<{ open: boolean; studentUid: string | null }>({ open: false, studentUid: null });
  const [deleteEventDialog, setDeleteEventDialog] = useState<{ open: boolean; eventId: string | null }>({ open: false, eventId: null });
  const [deletingStudent, setDeletingStudent] = useState(false);
  const [deletingEvent, setDeletingEvent] = useState(false);

  // Close attendance dialog state
  const [closeAttendanceDialog, setCloseAttendanceDialog] = useState<{ open: boolean; eventId: string | null }>({ open: false, eventId: null });
  const [closingAttendance, setClosingAttendance] = useState(false);

  // Department fines state
  const [selectedDepartmentForFines, setSelectedDepartmentForFines] = useState<{ id: number; name: string } | null>(null);
  const [studentFinesModalOpen, setStudentFinesModalOpen] = useState(false);

  // Fetch student accounts from Firestore
  useEffect(() => {
    const fetchStudentAccounts = async () => {
      try {
        setLoadingStudents(true);
        const q = query(collection(db, 'studentAccounts'));
        const querySnapshot = await getDocs(q);
        
        const accounts: StudentAccount[] = [];
        querySnapshot.forEach((doc) => {
          const data = doc.data();
          accounts.push({
            id: accounts.length + 1, // Generate local ID for display
            uid: doc.id,
            name: data.name || '',
            email: data.email || '',
            schoolId: data.schoolId || '',
            departmentId: data.departmentId || 1,
            password: '', // Don't store passwords in state
            qrCode: data.qrCode || '',
            createdAt: data.createdAt || new Date().toISOString()
          });
        });
        
        setStudentAccounts(accounts);
        
        // Also update the students state for the View Students modal
        const studentsFromAccounts: Student[] = accounts.map((account, index) => ({
          id: index + 1,
          name: account.name,
          schoolId: account.schoolId,
          fines: 0, // Default fines
          departmentId: account.departmentId
        }));
        setStudents(prev => {
          // Merge with existing students, avoiding duplicates
          const existingEmails = prev.map(s => s.schoolId);
          const newStudents = studentsFromAccounts.filter(s => !existingEmails.includes(s.schoolId));
          return [...prev, ...newStudents];
        });
        
      } catch (error) {
        console.error('Failed to load student accounts:', error);
      } finally {
        setLoadingStudents(false);
      }
    };

    const fetchLSGAccounts = async () => {
      try {
        const accounts = await getLSGAccounts();
        setLsgAccounts(accounts);
      } catch (error) {
        console.error('Failed to load LSG accounts:', error);
      }
    };
    
    fetchStudentAccounts();
    fetchLSGAccounts();
  }, []);

  // Add student account form state
  const [showAddStudentAccountForm, setShowAddStudentAccountForm] = useState(false);
  const [selectedDeptForAccount, setSelectedDeptForAccount] = useState<Department | null>(null);
  const [activeTab, setActiveTab] = useState<'single' | 'batch'>('single');
  const [newStudentAccount, setNewStudentAccount] = useState<{
    name: string;
    email: string;
    schoolId: string;
    password: string;
    departmentId: number | '';
    qrCode: string;
  }>({
    name: '',
    email: '',
    schoolId: '',
    password: '',
    departmentId: '',
    qrCode: ''
  });

  // Cloudinary upload state
  const [qrUploadLoading, setQrUploadLoading] = useState(false);
  const [qrUploadError, setQrUploadError] = useState('');
  const [qrPreview, setQrPreview] = useState<string | null>(null);

  // Batch upload state
  const [batchFile, setBatchFile] = useState<File | null>(null);
  const [batchQrFiles, setBatchQrFiles] = useState<File[]>([]);
  const [batchUploadLoading, setBatchUploadLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [qrDragActive, setQrDragActive] = useState(false);

  // Individual QR code upload state
  const [uploadingQrForStudent, setUploadingQrForStudent] = useState<number | null>(null);
  const [individualQrUploadLoading, setIndividualQrUploadLoading] = useState(false);

  const eventsDataSummary = events.slice(0, 3).map((event, index) => ({
    id: index + 1,
    title: event.title,
    date: event.date,
    attendees: 0, // Will be calculated from attendance records
    registered: 0, // Will be calculated from assignment records
    status: event.status
  }));

  const recentActivities = [
    { id: 1, action: 'New event created', detail: 'Career Fair scheduled', time: '2 hours ago' },
    { id: 2, action: 'Attendance recorded', detail: '25 students marked present', time: '4 hours ago' },
    { id: 3, action: 'Report generated', detail: 'Monthly attendance report', time: '1 day ago' }
  ];

  const totalStudents = 450;
  const activeEvents = events.filter(e => e.status === 'upcoming').length;
  const totalAttendance = 0; // Will be calculated from attendance records later

  const [showStudentsModal, setShowStudentsModal] = useState(false);
  const [selectedDept, setSelectedDept] = useState<Department | null>(null);
  const [newStudent, setNewStudent] = useState<{ name: string; schoolId: string; fines: number }>({
    name: '',
    schoolId: '',
    fines: 0,
  });
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [printStudent, setPrintStudent] = useState<Student | null>(null);

  const handleViewStudents = (dept: Department) => {
    setSelectedDept(dept);
    setShowStudentsModal(true);
    setNewStudent({ name: '', schoolId: '', fines: 0 });
  };

  const handleCloseStudentsModal = () => {
    setShowStudentsModal(false);
    setSelectedDept(null);
    setNewStudent({ name: '', schoolId: '', fines: 0 });
  };

  // Delete student from department view
  const handleDeleteStudentFromDepartment = (studentUid: string) => {
    setDeleteStudentDialog({ open: true, studentUid });
  };

  const handleAddStudentChange = (field: string, value: string | number) => {
    setNewStudent({ ...newStudent, [field]: value });
  };

  const handleAddStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDept) return;
    if (!newStudent.name.trim() || !newStudent.schoolId.trim()) return;
    setStudents([
      ...students,
      {
        id: students.length + 1,
        name: newStudent.name,
        schoolId: newStudent.schoolId,
        fines: Number(newStudent.fines),
        departmentId: selectedDept.id,
      },
    ]);
    setNewStudent({ name: '', schoolId: '', fines: 0 });
  };

  // Print logic: open a new window with student info and call print
  const handlePrintStudent = (student: Student) => {
    const printWindow = window.open('', '', 'width=600,height=400');
    if (printWindow) {
      printWindow.document.write(`
        <html>
          <head>
            <title>Student Receipt</title>
            <style>
              body { font-family: Arial, sans-serif; padding: 32px; }
              h2 { margin-bottom: 16px; }
              .receipt { border: 1px solid #333; padding: 24px; border-radius: 8px; max-width: 400px; margin: auto; }
              .row { margin-bottom: 8px; }
              .label { font-weight: bold; }
              .fines { color: ${student.fines > 0 ? '#dc2626' : '#16a34a'}; font-weight: bold; }
            </style>
          </head>
          <body>
            <div class="receipt">
              <h2>Student Fines Receipt</h2>
              <div class="row"><span class="label">Name:</span> ${student.name}</div>
              <div class="row"><span class="label">School ID:</span> ${student.schoolId}</div>
              <div class="row"><span class="label">Department:</span> ${selectedDept?.name}</div>
              <div class="row"><span class="label">Fines:</span> <span class="fines">₱${student.fines}</span></div>
              <div class="row" style="margin-top:24px;">Date: ${new Date().toLocaleDateString()}</div>
            </div>
            <script>
              window.onload = function() { window.print(); }
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    }
  };

  // Open delete student confirmation dialog
  const handleDeleteStudentClick = (studentUid: string) => {
    setDeleteStudentDialog({ open: true, studentUid });
  };

  // Confirm student deletion
  const confirmDeleteStudent = async () => {
    if (!deleteStudentDialog.studentUid) return;
    
    setDeletingStudent(true);
    try {
      await deleteStudentCompletely(deleteStudentDialog.studentUid);
      
      // Update local state - remove from both studentAccounts and students
      setStudentAccounts(prev => prev.filter(s => s.uid !== deleteStudentDialog.studentUid));
      
      // Also update the students array
      const deletedAccount = studentAccounts.find(s => s.uid === deleteStudentDialog.studentUid);
      if (deletedAccount) {
        setStudents(prev => prev.filter(s => s.schoolId !== deletedAccount.schoolId));
      }
      
      toast({
        title: "Student Deleted",
        description: "Student account and all related data have been permanently deleted.",
      });
      
      setDeleteStudentDialog({ open: false, studentUid: null });
    } catch (error) {
      console.error('Failed to delete student:', error);
      toast({
        title: "Error",
        description: "Failed to delete student. Please try again.",
        variant: "destructive"
      });
    } finally {
      setDeletingStudent(false);
    }
  };

  // Department edit handlers
  const handleEditDept = (dept: any) => {
    setEditingDeptId(dept.id);
    setEditDeptData({ ...dept });
  };
  const handleDeptInputChange = (field: string, value: any) => {
    setEditDeptData({ ...editDeptData, [field]: value });
  };
  const handleDeptProgramsChange = (index: number, value: string) => {
    const newPrograms = [...editDeptData.programs];
    newPrograms[index] = value;
    setEditDeptData({ ...editDeptData, programs: newPrograms });
  };
  const handleAddProgram = () => {
    setEditDeptData({ ...editDeptData, programs: [...editDeptData.programs, ''] });
  };
  const handleRemoveProgram = (index: number) => {
    const newPrograms = editDeptData.programs.filter((_: any, i: number) => i !== index);
    setEditDeptData({ ...editDeptData, programs: newPrograms });
  };
  const handleSaveDept = () => {
    setDepartments(departments.map(d => d.id === editingDeptId ? { ...editDeptData } : d));
    setEditingDeptId(null);
    setEditDeptData(null);
  };
  const handleCancelDept = () => {
    setEditingDeptId(null);
    setEditDeptData(null);
  };

  const handleOpenNewEventForm = () => {
    setEditingEvent(null);
    setEventForm({ 
      title: '', 
      date: '', 
      assignedLSGs: [],
      fineAmount: 0,
      attendanceType: 'SSG',
      status: 'upcoming',
      numberOfDays: 1,
      morningTimeInTime: '',
      morningTimeOutTime: '',
      afternoonTimeInTime: '',
      afternoonTimeOutTime: '',
      includeAfternoonSessions: true
    });
    setShowEventForm(true);
  };

  const handleEditEvent = (event: Event) => {
    setEditingEvent(event);
    const sessions = event.attendanceSessions || [];
    const morningIn = sessions.find(s => s.sessionType === 'Morning Time In' && s.dayNumber === 1);
    const morningOut = sessions.find(s => s.sessionType === 'Morning Time Out' && s.dayNumber === 1);
    const afternoonIn = sessions.find(s => s.sessionType === 'Afternoon Time In' && s.dayNumber === 1);
    const afternoonOut = sessions.find(s => s.sessionType === 'Afternoon Time Out' && s.dayNumber === 1);
    
    setEventForm({ 
      title: event.title || '',
      date: event.date || '',
      assignedLSGs: event.assignedLSGs || [],
      fineAmount: event.fineAmount || 0,
      attendanceType: (event as any).attendanceType || 'SSG',
      status: event.status || 'upcoming',
      numberOfDays: event.numberOfDays || 1,
      morningTimeInTime: morningIn?.time || '',
      morningTimeOutTime: morningOut?.time || '',
      afternoonTimeInTime: afternoonIn?.time || '',
      afternoonTimeOutTime: afternoonOut?.time || '',
      includeAfternoonSessions: !!(afternoonIn || afternoonOut)
    });
    setShowEventForm(true);
  };

  // Open delete event confirmation dialog
  const handleDeleteEventClick = (eventId: string) => {
    setDeleteEventDialog({ open: true, eventId });
  };

  // Confirm event deletion
  const confirmDeleteEvent = async () => {
    if (!deleteEventDialog.eventId) return;
    
    setDeletingEvent(true);
    try {
      await deleteEventCompletely(deleteEventDialog.eventId);
      
      // Update local state
      setEvents(events.filter(e => e.id !== deleteEventDialog.eventId));
      
      toast({
        title: "Event Deleted",
        description: "Event and all related attendance history have been permanently removed.",
      });
      
      setDeleteEventDialog({ open: false, eventId: null });
    } catch (error) {
      console.error('Failed to delete event:', error);
      toast({
        title: "Error",
        description: "Failed to delete event. Please try again.",
        variant: "destructive"
      });
    } finally {
      setDeletingEvent(false);
    }
  };

  const handleEventFormChange = (field: string, value: string | number | boolean) => {
    setEventForm({ ...eventForm, [field]: value });
  };

  const handleEventFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventForm.title.trim() || !eventForm.date.trim()) return;
    
    // Generate attendance sessions for multi-day events
    const generateAttendanceSessions = () => {
      const sessions: any[] = [];
      
      // For 1-day events with only morning sessions, create 2 separate sessions
      // For multi-day events or whole-day events, use the standard logic
      if (eventForm.numberOfDays === 1 && !eventForm.includeAfternoonSessions) {
        // Create 2 independent sessions: Morning Time In and Morning Time Out
        const sessionDate = eventForm.date;
        
        sessions.push({
          sessionType: 'Morning Time In',
          date: sessionDate,
          dayNumber: 1,
          time: eventForm.morningTimeInTime || '',
          isClosed: false
        });
        
        sessions.push({
          sessionType: 'Morning Time Out',
          date: sessionDate,
          dayNumber: 1,
          time: eventForm.morningTimeOutTime || '',
          isClosed: false
        });
        
        return sessions;
      }
      
      // Standard logic for multi-day or whole-day events
      const sessionTypes = eventForm.includeAfternoonSessions 
        ? ['Morning Time In', 'Morning Time Out', 'Afternoon Time In', 'Afternoon Time Out'] as const
        : ['Morning Time In', 'Morning Time Out'] as const;
      const sessionTimes = {
        'Morning Time In': eventForm.morningTimeInTime,
        'Morning Time Out': eventForm.morningTimeOutTime,
        'Afternoon Time In': eventForm.afternoonTimeInTime,
        'Afternoon Time Out': eventForm.afternoonTimeOutTime
      };
      
      for (let day = 1; day <= eventForm.numberOfDays; day++) {
        const sessionDate = new Date(eventForm.date);
        sessionDate.setDate(sessionDate.getDate() + (day - 1));
        const dateString = sessionDate.toISOString().split('T')[0];
        
        sessionTypes.forEach(sessionType => {
          sessions.push({
            sessionType,
            date: dateString,
            dayNumber: day,
            time: sessionTimes[sessionType] || '',
            isClosed: false
          });
        });
      }
      
      return sessions;
    };
    
    const eventToSave = {
      title: eventForm.title,
      date: eventForm.date,
      time: '', // No longer used but required by type
      assignedLSGs: eventForm.assignedLSGs || [],
      fineAmount: eventForm.fineAmount || 0,
      attendanceType: eventForm.attendanceType,
      status: eventForm.status,
      createdBy: user?.id || 'admin',
      numberOfDays: eventForm.numberOfDays,
      attendanceSessions: generateAttendanceSessions(),
      role: (user?.role === 'admin' ? 'SSG' : 'SSG') as 'LSG' | 'SSG' // SSG role for SSG accounts, SSG for admin creating events
    };
    
    try {
      setEventFormLoading(true);
      console.log('Saving event to Firebase:', eventToSave);
      console.log('Current user:', user);
      
      if (editingEvent) {
        console.log('Updating existing event:', editingEvent.id);
        await updateEventInFirebase(editingEvent.id!, eventToSave);
        setEvents(events.map(ev => ev.id === editingEvent.id ? { ...editingEvent, ...eventToSave } : ev));
        toast({
          title: "Event Updated",
          description: `"${eventForm.title}" has been updated successfully.`,
          variant: "default"
        });
      } else {
        console.log('Creating new event...');
        const eventId = await saveEventToFirebase(eventToSave);
        console.log('Event created with ID:', eventId);
        const newEvent = { ...eventToSave, id: eventId, createdAt: new Date() as any, location: '' };
        setEvents([...events, newEvent as Event]);
        toast({
          title: "Event Created",
          description: `"${eventForm.title}" has been created successfully and saved to Firebase.`,
          variant: "default"
        });
      }
      
      setShowEventForm(false);
      setEditingEvent(null);
      setEventForm({ 
        title: '', 
        date: '', 
        assignedLSGs: [],
        fineAmount: 0,
        attendanceType: 'SSG',
        status: 'upcoming',
        numberOfDays: 1,
        morningTimeInTime: '',
        morningTimeOutTime: '',
        afternoonTimeInTime: '',
        afternoonTimeOutTime: '',
        includeAfternoonSessions: true
      });
    } catch (error) {
      console.error('Failed to save event:', error);
      toast({
        title: "Error",
        description: "Failed to save event. Please try again.",
        variant: "destructive"
      });
    } finally {
      setEventFormLoading(false);
    }
  };

  const handleCancelEventForm = () => {
    setShowEventForm(false);
    setEditingEvent(null);
    setEventForm({ 
      title: '', 
      date: '', 
      assignedLSGs: [],
      fineAmount: 0,
      attendanceType: 'SSG',
      status: 'upcoming',
      numberOfDays: 1,
      morningTimeInTime: '',
      morningTimeOutTime: '',
      afternoonTimeInTime: '',
      afternoonTimeOutTime: '',
      includeAfternoonSessions: true
    });
  };

  // Handle assigning fines for missed events
  const handleAssignFines = async (event: Event) => {
    if (!event.id || !event.fineAmount || event.fineAmount <= 0) {
      alert('This event has no fine amount set.');
      return;
    }
    
    const confirmed = window.confirm(
      `Assign fines of ₱${event.fineAmount} to all students who missed "${event.title}"?\n\nThis action cannot be undone.`
    );
    
    if (!confirmed) return;
    
    try {
      setAssigningFines(event.id);
      const absentCount = await assignFinesForMissedEvent(event.id);
      alert(`Successfully assigned fines to ${absentCount} students who missed the event.`);
    } catch (error) {
      console.error('Failed to assign fines:', error);
      alert('Failed to assign fines. Please try again.');
    } finally {
      setAssigningFines(null);
    }
  };

  const handleOpenAddStudentAccountForm = () => {
    setShowAddStudentAccountForm(true);
    setActiveTab('single');
    setBatchFile(null);
    setNewStudentAccount({
      name: '',
      email: '',
      schoolId: '',
      password: '',
      departmentId: '',
      qrCode: ''
    });
  };

  const handleAddStudentAccountChange = (field: string, value: string | number) => {
    setNewStudentAccount({ ...newStudentAccount, [field]: value });
  };

  const handleAddStudentAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Only proceed if departmentId is a valid number
    if (
      !newStudentAccount.name.trim() ||
      !newStudentAccount.email.trim() ||
      !newStudentAccount.schoolId.trim() ||
      !newStudentAccount.password.trim() ||
      !newStudentAccount.departmentId ||
      isNaN(Number(newStudentAccount.departmentId))
    ) return;
    try {
      // 1. Create Firebase Auth user
      const userCredential = await createUserWithEmailAndPassword(
        secondaryAuth,
        newStudentAccount.email.trim().toLowerCase(),
        newStudentAccount.password
      );
      const firebaseUser = userCredential.user;

      // 2. Save student details to Firestore (exclude password/QR; QR is generated dynamically)
      await setDoc(doc(db, 'studentAccounts', firebaseUser.uid), {
        name: newStudentAccount.name.trim(),
        email: newStudentAccount.email.trim().toLowerCase(),
        schoolId: newStudentAccount.schoolId.trim(),
        departmentId: Number(newStudentAccount.departmentId),
        role: 'student',
        status: 'Active',
        uid: firebaseUser.uid,
        createdAt: new Date().toISOString()
      });

      // Ensure secondary auth session is cleared (does not affect main admin session)
      await signOut(secondaryAuth);

// 3. Update local state/UI as needed
      setStudentAccounts([
        ...studentAccounts,
        {
          id: studentAccounts.length ? Math.max(...studentAccounts.map(a => a.id)) + 1 : 1,
          uid: firebaseUser.uid,
          name: newStudentAccount.name.trim(),
          email: newStudentAccount.email.trim().toLowerCase(),
          schoolId: newStudentAccount.schoolId.trim(),
          password: newStudentAccount.password,
          departmentId: Number(newStudentAccount.departmentId), // always a number
          qrCode: '',
          createdAt: new Date().toLocaleString()
        }
      ]);

      // Also reflect in Departments > View Students modal
      setStudents(prev => {
        const nextId = prev.length ? Math.max(...prev.map(s => s.id)) + 1 : 1;
        return [
          ...prev,
          {
            id: nextId,
            name: newStudentAccount.name,
            schoolId: newStudentAccount.schoolId,
            fines: 0,
            departmentId: Number(newStudentAccount.departmentId)
          }
        ];
      });

      // Increment department count UI
      setDepartments(prev => prev.map(d => d.id === Number(newStudentAccount.departmentId) ? { ...d, studentCount: d.studentCount + 1 } : d));
      setShowAddStudentAccountForm(false);
      setNewStudentAccount({
        name: '',
        email: '',
        schoolId: '',
        password: '',
        departmentId: '', // for form, but not for StudentAccount type
        qrCode: ''
      });
    } catch (error: any) {
      // Handle errors (e.g., email already in use)
      alert(error.message || 'Failed to create student account');
    }
  };

  // Handler to view event details
  const handleViewEventDetails = (event: Event) => {
    setSelectedEventForDetails(event);
  };

  // Handler to close attendance
  const handleCloseAttendanceClick = (eventId: string) => {
    setCloseAttendanceDialog({ open: true, eventId });
  };

  // Confirm close attendance
  const confirmCloseAttendance = async () => {
    if (!closeAttendanceDialog.eventId || !user?.id) return;

    setClosingAttendance(true);
    try {
      const { closeEventAttendance } = await import('../../services/firebaseService');
      
      // Get the event to check attendance type
      const eventToClose = events.find(e => e.id === closeAttendanceDialog.eventId);
      const departmentId = eventToClose?.attendanceType === 'Department' ? user?.departmentId : undefined;
      
      // Close attendance in Firebase (creates attendanceStatus record)
      await closeEventAttendance(closeAttendanceDialog.eventId, user.id, departmentId);
      
      // Update the event document in Firebase to persist the closure
      await updateEventInFirebase(closeAttendanceDialog.eventId, {
        attendanceClosed: true,
        status: 'completed'
      });
      
      // Assign fines for absent students
      const finesAssigned = await assignFinesForMissedEvent(
        closeAttendanceDialog.eventId,
        user.name || 'SSG Admin' // Facilitator name
      );
      
      // Update local state
      setEvents(prev => 
        prev.map(e => 
          e.id === closeAttendanceDialog.eventId 
            ? { ...e, attendanceClosed: true, status: 'completed' as const }
            : e
        )
      );
      
      toast({
        title: "Attendance Closed",
        description: `Attendance has been permanently closed. ${finesAssigned} student(s) were assigned fines for missing this event.`,
      });
      
      setCloseAttendanceDialog({ open: false, eventId: null });
    } catch (error) {
      console.error('Failed to close attendance:', error);
      toast({
        title: "Error",
        description: "Failed to close attendance. Please try again.",
        variant: "destructive"
      });
    } finally {
      setClosingAttendance(false);
    }
  };


  // QR code upload handler
  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setQrUploadError('');
    const file = e.target.files?.[0];
    if (!file) return;
    setQrUploadLoading(true);
    setQrPreview(URL.createObjectURL(file));
    try {
      const formData = new FormData();
      formData.append('file', file);
      // Replace with your Cloudinary unsigned upload preset and cloud name
      formData.append('upload_preset', 'attendance_tracking_qr_codes');
      const res = await fetch('https://api.cloudinary.com/v1_1/dzomusswf/image/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (data.secure_url) {
        setNewStudentAccount(acc => ({ ...acc, qrCode: data.secure_url }));
        setQrUploadError('');
      } else {
        setQrUploadError('Failed to upload image. Please try again.');
      }
    } catch (err) {
      setQrUploadError('Failed to upload image. Please try again.');
    } finally {
      setQrUploadLoading(false);
    }
  };

  // Batch upload handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || 
          file.type === 'application/vnd.ms-excel') {
        setBatchFile(file);
      } else {
        alert('Please upload only .xlsx or .xls files');
      }
    }
  };

  const handleBatchFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 10 * 1024 * 1024) {
        alert('File size must be less than 10MB');
        return;
      }
      setBatchFile(file);
    }
  };

  const downloadTemplate = () => {
    const template = [
      ['Name', 'Email', 'Student ID', 'Department ID', 'Password'],
      ['John Doe', 'john.doe@student.school.edu', '2024001', '1', 'password123'],
      ['Jane Smith', 'jane.smith@student.school.edu', '2024002', '2', 'password456']
    ];
    
    import('xlsx').then(XLSX => {
      const ws = XLSX.utils.aoa_to_sheet(template);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Students");
      XLSX.writeFile(wb, "student_template.xlsx");
    });
  };

  const downloadSampleData = () => {
    const sampleData = [
      ['Name', 'Email', 'Student ID', 'Department ID', 'Password'],
      ['Alice Santos', 'alice.santos@student.school.edu', '2024101', '1', 'alice2024'],
      ['Bob Cruz', 'bob.cruz@student.school.edu', '2024102', '2', 'bob2024'],
      ['Carla Reyes', 'carla.reyes@student.school.edu', '2024103', '3', 'carla2024']
    ];
    
    import('xlsx').then(XLSX => {
      const ws = XLSX.utils.aoa_to_sheet(sampleData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Sample Students");
      XLSX.writeFile(wb, "sample_student_data.xlsx");
    });
  };

  // QR files drag and drop handlers
  const handleQrDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setQrDragActive(true);
    } else if (e.type === "dragleave") {
      setQrDragActive(false);
    }
  };

  const handleQrDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setQrDragActive(false);
    if (e.dataTransfer.files) {
      const files = Array.from(e.dataTransfer.files).filter(file => 
        file.type.startsWith('image/')
      );
      setBatchQrFiles(prev => [...prev, ...files]);
    }
  };

  const handleBatchQrFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      setBatchQrFiles(prev => [...prev, ...files]);
    }
  };

  const removeQrFile = (index: number) => {
    setBatchQrFiles(prev => prev.filter((_, i) => i !== index));
  };

  // Individual QR code upload handlers
  const handleAddQrCodeClick = (studentId: number) => {
    const fileInput = document.getElementById(`qr-upload-${studentId}`) as HTMLInputElement;
    fileInput?.click();
  };

const handleIndividualQrUpload = async (e: React.ChangeEvent<HTMLInputElement>, studentId: number) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingQrForStudent(studentId);
    setIndividualQrUploadLoading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('upload_preset', 'attendance_tracking_qr_codes');
      
      const res = await fetch('https://api.cloudinary.com/v1_1/dzomusswf/image/upload', {
        method: 'POST',
        body: formData,
      });
      
      const data = await res.json();
      
      if (data.secure_url) {
        // Find the account to derive email/uid
        const account = studentAccounts.find(a => a.id === studentId);
        let docId: string | null = account?.uid || null;

        // Try to persist the QR url to Firestore
        try {
          if (!docId && account?.email) {
            const q = query(collection(db, 'studentAccounts'), where('email', '==', account.email));
            const qs = await getDocs(q);
            if (!qs.empty) {
              docId = qs.docs[0].id;
            }
          }
          if (docId) {
            await updateDoc(doc(db, 'studentAccounts', docId), { qrCode: data.secure_url });
          }
        } catch (persistErr) {
          console.error('Failed to persist QR to Firestore:', persistErr);
        }

        // Update local state
        setStudentAccounts(prev => 
          prev.map(a => 
            a.id === studentId 
              ? { ...a, qrCode: data.secure_url, uid: docId || a.uid }
              : a
          )
        );
        alert('QR Code uploaded successfully!');
      } else {
        alert('Failed to upload QR code. Please try again.');
      }
    } catch (error) {
      console.error('QR code upload error:', error);
      alert('Failed to upload QR code. Please try again.');
    } finally {
      setIndividualQrUploadLoading(false);
      setUploadingQrForStudent(null);
      // Clear the file input
      (e.target as HTMLInputElement).value = '';
    }
  };

  // Upload QR image to Cloudinary
  const uploadQrImage = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', 'attendance_tracking_qr_codes');
    
    const res = await fetch('https://api.cloudinary.com/v1_1/dzomusswf/image/upload', {
      method: 'POST',
      body: formData,
    });
    
    const data = await res.json();
    if (!data.secure_url) {
      throw new Error('Failed to upload QR image');
    }
    
    return data.secure_url;
  };

  const handleBatchUpload = async () => {
    if (!batchFile) return;
    
    setBatchUploadLoading(true);
    const newStudentAccounts: StudentAccount[] = [];
    let successCount = 0;
    
    try {
      const data = await batchFile.arrayBuffer();
      const XLSX = await import('xlsx');
      const QRCode = await import('qrcode');
      const workbook = XLSX.read(data, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const jsonData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
      
      // Skip header row and process data
      const students = jsonData.slice(1).filter((row: any[]) => row.length >= 5);
      
      for (const row of students) {
        const [name, email, schoolId, departmentId, password] = row;
        if (name && email && schoolId && departmentId && password) {
          try {
            const userCredential = await createUserWithEmailAndPassword(
              secondaryAuth,
              email.toString().toLowerCase(),
              password
            );
            const firebaseUser = userCredential.user;
            
            // Generate unique QR code data
            const qrData = JSON.stringify({
              uid: firebaseUser.uid,
              name,
              schoolId,
              timestamp: Date.now()
            });
            
            // Generate QR code as data URL
            const qrCodeDataUrl = await QRCode.toDataURL(qrData, {
              width: 200,
              margin: 2,
              color: {
                dark: '#000000',
                light: '#FFFFFF'
              }
            });
            
            await setDoc(doc(db, 'studentAccounts', firebaseUser.uid), {
              name,
              email: email.toString().toLowerCase(),
              schoolId,
              departmentId: Number(departmentId),
              role: 'student',
              status: 'Active',
              uid: firebaseUser.uid,
              createdAt: new Date().toISOString()
            });
            
            await signOut(secondaryAuth);
            
            // Add to local state for immediate display
            const newStudentAccount: StudentAccount = {
              id: studentAccounts.length + newStudentAccounts.length + 1,
              uid: firebaseUser.uid,
              name,
              email: email.toString().toLowerCase(),
              schoolId,
              departmentId: Number(departmentId),
              password,
              qrCode: qrCodeDataUrl,
              createdAt: new Date().toLocaleString()
            };
            newStudentAccounts.push(newStudentAccount);
            successCount++;
            
          } catch (error) {
            console.error(`Failed to create account for ${email}:`, error);
          }
        }
      }
      
      // Update local state with all successfully created accounts
      setStudentAccounts(prev => [...prev, ...newStudentAccounts]);

      // Reflect in Departments > View Students modal and update counts
      setStudents(prev => {
        let nextId = prev.length ? Math.max(...prev.map(s => s.id)) + 1 : 1;
        const toAdd = newStudentAccounts.map(acc => ({
          id: nextId++,
          name: acc.name,
          schoolId: acc.schoolId,
          fines: 0,
          departmentId: acc.departmentId,
        }));
        return [...prev, ...toAdd];
      });

      const additionsByDept = newStudentAccounts.reduce((acc, accnt) => {
        acc[accnt.departmentId] = (acc[accnt.departmentId] || 0) + 1;
        return acc;
      }, {} as Record<number, number>);
      setDepartments(prev => prev.map(d => ({
        ...d,
        studentCount: d.studentCount + (additionsByDept[d.id] || 0)
      })));
      
      alert(`Batch upload completed! Successfully processed ${successCount} out of ${students.length} students. QR codes generated automatically!`);
      setShowAddStudentAccountForm(false);
      setBatchFile(null);
    } catch (error) {
      alert('Failed to process Excel file. Please check the format.');
    } finally {
      setBatchUploadLoading(false);
    }
  };

  // Department fines modal is now handled inline, not as a full page view

  // Show event details view if event is selected
  if (selectedEventForDetails) {
    return (
      <EventDetailsView
        event={selectedEventForDetails}
        onBack={() => setSelectedEventForDetails(null)}
      />
    );
  }

  // Show event fines view if event is selected
  if (selectedEventForFines) {
    return (
      <EventFinesView
        event={selectedEventForFines}
        onBack={() => setSelectedEventForFines(null)}
      />
    );
  }

  // Show attendance management if event is selected for attendance
  if (selectedEventForAttendance) {
    return (
      <AttendanceManagement
        event={selectedEventForAttendance}
        onBack={() => setSelectedEventForAttendance(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-800 via-slate-900 to-slate-800 text-white shadow-2xl border-b border-slate-700/50">
        <div className="max-w-6xl mx-auto p-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-6">
              <div className="relative">
                <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-xl">
                  <Shield className="w-8 h-8 text-white" />
                </div>
                <div className="absolute -top-1 -right-1 w-4 h-4 bg-green-400 rounded-full border-2 border-white"></div>
              </div>
              <div className="space-y-1">
                <h1 className="text-3xl font-bold bg-gradient-to-r from-white to-blue-100 bg-clip-text text-transparent">
                  SSG Administration
                </h1>
                <p className="text-slate-300 font-medium">Student Supreme Government Dashboard</p>
              </div>
            </div>
            <Button
              onClick={logout}
              variant="outline"
              className="bg-white/10 border-white/20 text-white hover:bg-white hover:text-slate-800 transition-all duration-300 shadow-lg backdrop-blur-sm px-6 py-3 rounded-xl font-medium"
            >
              <LogOut className="w-5 h-5 mr-2" />
              Sign Out
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto p-6">
        {/* Welcome Section */}
        <div className="mb-8">
          <Card className="bg-gradient-to-br from-slate-50 to-slate-100/80 border-0 shadow-lg">
            <CardContent className="p-8">
              <div className="flex items-center justify-between">
                <div className="space-y-2">
                  <h2 className="text-3xl font-bold text-slate-800">Welcome back, {user?.name}!</h2>
                  <p className="text-lg text-slate-600">Manage your SSG administration panel with ease</p>
                </div>
                <div className="hidden md:flex items-center space-x-4">
                  <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-blue-600 rounded-2xl flex items-center justify-center shadow-lg">
                    <Shield className="w-10 h-10 text-white" />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Department Fines Overview */}
        <DepartmentFinesOverview 
          onViewDepartmentFines={(departmentId, departmentName) => {
            setSelectedDepartmentForFines({ id: departmentId, name: departmentName });
            setStudentFinesModalOpen(true);
          }}
        />

        {/* Departments Section */}
        <Card className="mb-8 border-0 shadow-xl bg-white/80 backdrop-blur-sm">
          <CardHeader className="pb-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center">
                  <Building2 className="w-5 h-5 text-white" />
                </div>
                <div>
                  <CardTitle className="text-2xl font-bold text-slate-800">Academic Departments</CardTitle>
                  <CardDescription className="text-slate-600 mt-1">Manage departments and student populations</CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {departments.map((department) => (
                <div
                  key={department.id}
                  className="group relative bg-gradient-to-br from-white to-slate-50/50 border-0 rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 p-6 hover:-translate-y-1"
                  style={{ minHeight: 340 }}
                >
                  {editingDeptId === department.id ? (
                    <>
                      <div className="flex items-center justify-between mb-4">
                        <input
                          className={`w-12 h-12 rounded-lg text-white font-bold text-center ${editDeptData.color}`}
                          value={editDeptData.name}
                          onChange={e => handleDeptInputChange('name', e.target.value)}
                        />
                        <Badge variant="outline" className="text-sm whitespace-nowrap">
                          {getStudentCountForDepartment(department.id)} Students
                        </Badge>
                      </div>
                      <input
                        className="w-full border rounded px-2 py-1 mb-2"
                        value={editDeptData.fullName}
                        onChange={e => handleDeptInputChange('fullName', e.target.value)}
                      />
                      <div className="space-y-2 mb-2">
                        <h4 className="font-medium text-sm">Programs:</h4>
                        {editDeptData.programs.map((program: string, idx: number) => (
                          <div key={idx} className="flex items-center gap-2 mb-1">
                            <input
                              className="border rounded px-2 py-1 text-xs"
                              value={program}
                              onChange={e => handleDeptProgramsChange(idx, e.target.value)}
                            />
                            <Button size="sm" variant="destructive" onClick={() => handleRemoveProgram(idx)}>Remove</Button>
                          </div>
                        ))}
                        <Button size="sm" variant="outline" onClick={handleAddProgram}>Add Program</Button>
                      </div>
                      <div className="flex gap-2 mt-2">
                        <Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={handleSaveDept}>Save</Button>
                        <Button size="sm" variant="outline" onClick={handleCancelDept}>Cancel</Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between mb-4">
                        <div className={`w-12 h-12 ${department.color} rounded-lg flex items-center justify-center`}>
                          <GraduationCap className="w-6 h-6 text-white" />
                        </div>
                        <Badge variant="outline" className="text-sm whitespace-nowrap">
                          {getStudentCountForDepartment(department.id)} Students
                        </Badge>
                      </div>
                      <h3 className="text-xl font-bold mb-1 truncate">{department.name}</h3>
                      <p className="text-sm text-gray-600 mb-3 truncate">{department.fullName}</p>
                      <div className="mb-3">
                        <h4 className="font-medium text-sm mb-1">Programs:</h4>
                        <div className="flex flex-wrap gap-2">
                          {department.programs.map((program, index) => (
                            <Badge key={index} variant="secondary" className="text-xs px-2 py-1 whitespace-nowrap">
                              {program}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-col gap-2 mt-auto">
                        <Button className="w-full" variant="outline" size="sm" onClick={() => handleViewStudents(department)}>
                          <Users className="w-4 h-4 mr-2" />
                          View Students
                        </Button>
                        <Button className="w-full" variant="outline" size="sm" onClick={() => handleEditDept(department)}>
                          Edit
                        </Button>
                        <Button className="w-full" variant="outline" size="sm" onClick={handleOpenAddStudentAccountForm}>
                          Add Student Account
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Students Modal */}
        {showStudentsModal && selectedDept && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-60 animate-fade-in">
            <div className="bg-white rounded-lg shadow-2xl w-full h-full max-h-screen p-8 overflow-auto relative flex flex-col animate-pop-in">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="text-2xl font-bold mb-1">
                    Students in {selectedDept.name}
                  </h2>
                  <p className="text-sm text-gray-600">{selectedDept.fullName}</p>
                </div>
                <Button
                  variant="outline"
                  className="ml-4"
                  size="sm"
                  onClick={handleCloseStudentsModal}
                >
                  Close
                </Button>
              </div>
              {/* Search Bar */}
              <div className="mb-4 flex items-center gap-2">
                <input
                  type="text"
                  className="border rounded px-3 py-2 w-64"
                  placeholder="Search student name..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                />
              </div>
              {/* Add Student Form */}
              <form onSubmit={handleAddStudent} className="hidden flex gap-4 mb-6 flex-wrap items-end">
                <div>
                  <label className="block text-xs font-semibold mb-1">Name</label>
                  <input
                    type="text"
                    className="border rounded px-2 py-1 w-40"
                    value={newStudent.name}
                    onChange={e => handleAddStudentChange('name', e.target.value)}
                    required
                    placeholder="Student Name"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">School ID</label>
                  <input
                    type="text"
                    className="border rounded px-2 py-1 w-32"
                    value={newStudent.schoolId}
                    onChange={e => handleAddStudentChange('schoolId', e.target.value)}
                    required
                    placeholder="School ID"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Fines</label>
                  <input
                    type="number"
                    className="border rounded px-2 py-1 w-24"
                    value={newStudent.fines}
                    min={0}
                    onChange={e => handleAddStudentChange('fines', Number(e.target.value))}
                    placeholder="₱"
                  />
                </div>
                <Button type="submit" className="bg-blue-600 hover:bg-blue-700" size="sm">
                  Add Student
                </Button>
              </form>
              <div className="overflow-y-auto flex-1">
                <table className="w-full text-left border">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="px-4 py-3 border-b text-sm font-semibold text-slate-700">Name</th>
                      <th className="px-4 py-3 border-b text-sm font-semibold text-slate-700">School ID</th>
                      <th className="px-4 py-3 border-b text-sm font-semibold text-slate-700">Email</th>
                      <th className="px-4 py-3 border-b text-sm font-semibold text-slate-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentAccounts
                      .filter(s => s.departmentId === selectedDept.id)
                      .filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()) || s.schoolId.toLowerCase().includes(searchTerm.toLowerCase()))
                      .map(student => (
                        <tr key={student.uid} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3 border-b text-sm text-slate-800">{student.name}</td>
                          <td className="px-4 py-3 border-b text-sm text-slate-600">{student.schoolId}</td>
                          <td className="px-4 py-3 border-b text-sm text-slate-600">{student.email}</td>
                          <td className="px-4 py-3 border-b">
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-8"
                              onClick={() => handleDeleteStudentFromDepartment(student.uid!)}
                            >
                              <Trash2 className="w-3 h-3 mr-1" />
                              Delete
                            </Button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {studentAccounts.filter(s => s.departmentId === selectedDept.id && (s.name.toLowerCase().includes(searchTerm.toLowerCase()) || s.schoolId.toLowerCase().includes(searchTerm.toLowerCase()))).length === 0 && (
                  <div className="text-center py-8 text-slate-500">No students found for this department.</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Event Management - Full Width */}
        <Card className="animate-fade-in-up mb-8">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center">
                    <Calendar className="w-5 h-5 mr-2" />
                    Event Management
                  </CardTitle>
                  <CardDescription>Manage and monitor events</CardDescription>
                </div>
                <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={handleOpenNewEventForm}>
                  <Plus className="w-4 h-4 mr-2" />
                  New Event
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {/* Event Form Modal */}
              {showEventForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40">
                  <div className="bg-white rounded-lg shadow-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 relative">
                    <h2 className="text-xl font-bold mb-4">{editingEvent ? 'Edit Event' : 'Add New Event'}</h2>
                    <form onSubmit={handleEventFormSubmit} className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium mb-1">Title</label>
                          <input
                            type="text"
                            className="border rounded px-3 py-2 w-full"
                            value={eventForm.title}
                            onChange={e => handleEventFormChange('title', e.target.value)}
                            required
                            placeholder="Event Title"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium mb-1">Date</label>
                          <input
                            type="date"
                            className="border rounded px-3 py-2 w-full"
                            value={eventForm.date}
                            onChange={e => handleEventFormChange('date', e.target.value)}
                            required
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">Attendance Type</label>
                        <div className="space-y-3">
                          <div className="flex items-center space-x-4">
                            <label className="flex items-center space-x-2">
                              <input
                                type="radio"
                                name="attendanceType"
                                value="SSG"
                                checked={eventForm.attendanceType === 'SSG'}
                                onChange={e => handleEventFormChange('attendanceType', e.target.value)}
                                className="text-blue-600"
                              />
                              <span className="font-medium">SSG Attendance</span>
                            </label>
                            <label className="flex items-center space-x-2">
                              <input
                                type="radio"
                                name="attendanceType"
                                value="Department"
                                checked={eventForm.attendanceType === 'Department'}
                                onChange={e => handleEventFormChange('attendanceType', e.target.value)}
                                className="text-blue-600"
                              />
                              <span className="font-medium">Department Attendance</span>
                            </label>
                          </div>
                          <div className="text-sm text-gray-600 bg-gray-50 p-3 rounded">
                            <p><strong>SSG Attendance:</strong> All students from all departments will appear in the attendance list. Best for college-wide events.</p>
                            <p className="mt-1"><strong>Department Attendance:</strong> Only students from the assigned LSG's department will appear in the attendance list. Best for department-specific events.</p>
                          </div>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">Number of Days</label>
                        <input
                          type="number"
                          min="1"
                          max="30"
                          className="border rounded px-3 py-2 w-full"
                          value={eventForm.numberOfDays}
                          onChange={e => handleEventFormChange('numberOfDays', Number(e.target.value))}
                          placeholder="Enter number of days this event will run"
                        />
                        <p className="text-xs text-gray-500 mt-1">
                          {eventForm.includeAfternoonSessions 
                            ? 'Each day will have 4 attendance sessions: Morning Time In, Morning Time Out, Afternoon Time In, Afternoon Time Out.'
                            : 'Each day will have 2 attendance sessions: Morning Time In, Morning Time Out.'}
                        </p>
                      </div>
                      
                      {/* Toggle for Afternoon Sessions */}
                      <div className="flex items-center space-x-3 p-4 bg-blue-50 rounded-lg border border-blue-200">
                        <input
                          type="checkbox"
                          id="includeAfternoonSessions"
                          checked={eventForm.includeAfternoonSessions}
                          onChange={e => handleEventFormChange('includeAfternoonSessions', e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded"
                        />
                        <label htmlFor="includeAfternoonSessions" className="text-sm font-medium cursor-pointer">
                          Include Afternoon Time In and Time Out
                        </label>
                      </div>
                      
                      {/* Attendance Session Times */}
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium mb-1">Morning Time In</label>
                          <input
                            type="time"
                            className="border rounded px-3 py-2 w-full"
                            value={eventForm.morningTimeInTime}
                            onChange={e => handleEventFormChange('morningTimeInTime', e.target.value)}
                            placeholder="e.g., 08:00"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium mb-1">Morning Time Out</label>
                          <input
                            type="time"
                            className="border rounded px-3 py-2 w-full"
                            value={eventForm.morningTimeOutTime}
                            onChange={e => handleEventFormChange('morningTimeOutTime', e.target.value)}
                            placeholder="e.g., 12:00"
                          />
                        </div>
                        {eventForm.includeAfternoonSessions && (
                          <>
                            <div>
                              <label className="block text-sm font-medium mb-1">Afternoon Time In</label>
                              <input
                                type="time"
                                className="border rounded px-3 py-2 w-full"
                                value={eventForm.afternoonTimeInTime}
                                onChange={e => handleEventFormChange('afternoonTimeInTime', e.target.value)}
                                placeholder="e.g., 13:00"
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium mb-1">Afternoon Time Out</label>
                              <input
                                type="time"
                                className="border rounded px-3 py-2 w-full"
                                value={eventForm.afternoonTimeOutTime}
                                onChange={e => handleEventFormChange('afternoonTimeOutTime', e.target.value)}
                                placeholder="e.g., 17:00"
                              />
                            </div>
                          </>
                        )}
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">Fine Amount (₱)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="border rounded px-3 py-2 w-full"
                          value={eventForm.fineAmount}
                          onChange={e => handleEventFormChange('fineAmount', Number(e.target.value))}
                          placeholder="Enter fine amount for missed attendance (optional)"
                        />
                        <p className="text-xs text-gray-500 mt-1">
                          Students who fail to attend this event will automatically receive this fine amount.
                        </p>
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">Assign LSG Accounts</label>
                        <div className="border rounded px-3 py-2 max-h-40 overflow-y-auto">
                          {lsgAccounts.length === 0 ? (
                            <p className="text-gray-500 text-sm">No LSG accounts available</p>
                          ) : (
                            lsgAccounts.map(lsg => (
                              <label key={lsg.id} className="flex items-center space-x-2 mb-2">
                                <input
                                  type="checkbox"
                                  checked={eventForm.assignedLSGs.includes(lsg.id)}
                                  onChange={(e) => {
                                    const currentAssigned = eventForm.assignedLSGs;
                                    if (e.target.checked) {
                                      setEventForm({...eventForm, assignedLSGs: [...currentAssigned, lsg.id]});
                                    } else {
                                      setEventForm({...eventForm, assignedLSGs: currentAssigned.filter(id => id !== lsg.id)});
                                    }
                                  }}
                                  className="rounded"
                                />
                                <span className="text-sm">
                                  {lsg.name} ({lsg.email})
                                  {lsg.departmentId && (
                                    <span className="text-gray-500">
                                      {' - ' + departments.find(d => d.id === lsg.departmentId)?.name}
                                    </span>
                                  )}
                                </span>
                              </label>
                            ))
                          )}
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          Selected LSG accounts will be able to see and manage this event in their dashboard.
                        </p>
                      </div>
                      <div className="flex gap-2 mt-6">
                        <Button type="submit" className="bg-blue-600 hover:bg-blue-700">
                          {editingEvent ? 'Update Event' : 'Add Event'}
                        </Button>
                        <Button type="button" variant="outline" onClick={handleCancelEventForm}>
                          Cancel
                        </Button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {events.map((event) => (
                  <div key={event.id} className="border rounded-lg p-3 hover:bg-gray-50 relative">
                    <div className="mb-2">
                      <h3 className="font-semibold text-sm mb-1 truncate">{event.title}</h3>
                      <div className="flex flex-wrap gap-1 mb-2">
                        <Badge variant={event.status === 'completed' ? 'default' : 'secondary'} className="text-xs">
                          {event.status}
                        </Badge>
                        {event.numberOfDays && event.numberOfDays > 1 && (
                          <Badge variant="outline" className="text-blue-600 border-blue-200 text-xs">
                            {event.numberOfDays} days
                          </Badge>
                        )}
                        {event.fineAmount && event.fineAmount > 0 && (
                          <Badge variant="outline" className="text-red-600 border-red-200 text-xs">
                            ₱{event.fineAmount}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-gray-600 mb-3">
                      {event.date}
                      {event.numberOfDays && event.numberOfDays > 1 && (
                        <span className="text-gray-500"> ({event.numberOfDays} days, {event.numberOfDays * 4} sessions)</span>
                      )}
                    </p>
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-1">
                        <Button size="sm" variant="outline" onClick={() => handleEditEvent(event)} className="text-xs h-7">
                          Edit
                        </Button>
                        <Button size="sm" variant="destructive" onClick={() => handleDeleteEventClick(event.id!)} className="text-xs h-7">
                          Delete
                        </Button>
                      </div>
                      <div className="grid grid-cols-1 gap-1">
                         {event.fineAmount && event.fineAmount > 0 && (
                          <Button 
                            size="sm" 
                            variant="outline"
                            className="text-orange-600 border-orange-200 hover:bg-orange-50 text-xs h-7"
                            onClick={() => setSelectedEventForFines(event)}
                          >
                            <PesoIcon className="w-3 h-3 mr-1" />
                            Fines
                          </Button>
                         )}
                         {event.status === 'completed' && event.fineAmount && event.fineAmount > 0 && (
                           <Button 
                             size="sm" 
                             variant="outline"
                             className="text-red-600 border-red-200 hover:bg-red-50 text-xs h-7"
                             onClick={() => handleAssignFines(event)}
                             disabled={assigningFines === event.id}
                           >
                             {assigningFines === event.id ? (
                               <div className="w-3 h-3 border border-red-600 border-t-transparent rounded-full animate-spin mr-1" />
                             ) : (
                               <AlertTriangle className="w-3 h-3 mr-1" />
                             )}
                             Assign Fines
                           </Button>
                         )}
                         {/* SSG can manage attendance for their own events */}
                         {user?.role === 'admin' && event.role === 'SSG' && event.createdBy === user?.id && (
                           <Button 
                             size="sm" 
                             variant="outline"
                             className="text-green-600 border-green-200 hover:bg-green-50 text-xs h-7"
                             onClick={() => setSelectedEventForAttendance(event)}
                           >
                             <CheckCircle className="w-3 h-3 mr-1" />
                             Attendance
                           </Button>
                         )}
                         {/* Close Attendance button - only show if event is not already closed */}
                         {user?.role === 'admin' && event.role === 'SSG' && event.createdBy === user?.id && !event.attendanceClosed && (
                           <Button 
                             size="sm" 
                             variant="outline"
                             className="text-red-600 border-red-200 hover:bg-red-50 text-xs h-7"
                             onClick={() => handleCloseAttendanceClick(event.id!)}
                           >
                             <XCircle className="w-3 h-3 mr-1" />
                             Close Attendance
                           </Button>
                         )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

        {/* Archive Management Section */}
        <Card className="animate-fade-in-up mb-8">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center">
                  <Archive className="w-5 h-5 mr-2" />
                  Archive Management
                </CardTitle>
                <CardDescription>Archive completed events to cPanel hosting</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <ArchiveManagement
              events={events}
              currentUserName={user?.name || 'SSG Admin'}
              currentUserRole={user?.role || 'admin'}
              onArchiveComplete={() => {
                // Refresh events after archiving
                const fetchEvents = async () => {
                  try {
                    let firebaseEvents: Event[];
                    if (user?.role === 'admin') {
                      firebaseEvents = await getEvents();
                    } else {
                      firebaseEvents = await getEventsForSSG(user?.id || '');
                    }
                    setEvents(firebaseEvents);
                  } catch (error) {
                    console.error('Failed to reload events:', error);
                  }
                };
                fetchEvents();
              }}
            />
          </CardContent>
        </Card>

        {/* Archive Viewer Section */}
        <Card className="animate-fade-in-up mb-8">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center">
                  <Archive className="w-5 h-5 mr-2" />
                  Archived Events
                </CardTitle>
                <CardDescription>View and download archived event data</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <ArchiveViewer
              currentUserRole={user?.role || 'admin'}
            />
          </CardContent>
        </Card>

        {/* Event Summary Report Section */}
        <div className="mb-8">
          <DepartmentEventSummaryReport departmentName="SSG" />
        </div>

        {/* Add Student Account Modal */}
        {showAddStudentAccountForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40 animate-fade-in">
            <div className="bg-gray-100 rounded-lg shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-auto relative animate-pop-in">
              {/* Header */}
              <div className="bg-green-800 text-white p-6 rounded-t-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-4">
                    <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center">
                      <img src="/lovable-uploads/NDKC.png" alt="Logo" className="w-8 h-8" />
                    </div>
                    <div>
                      <h1 className="text-xl font-bold">NOTRE DAME OF KIDAPAWAN COLLEGE</h1>
                      <p className="text-green-200">Attendance System - New Student Dashboard</p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    className="text-white border-white bg-green-700 hover:bg-white hover:text-green-800"
                    onClick={() => setShowAddStudentAccountForm(false)}
                  >
                    Back
                  </Button>
                </div>
              </div>

              <div className="p-8">
                <div className="flex items-center mb-6">
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => setShowAddStudentAccountForm(false)}
                    className="mr-4"
                  >
                    back
                  </Button>
                  <h2 className="text-3xl font-bold">Add New Student</h2>
                </div>

                {/* Tab Toggle */}
                <div className="flex mb-8 bg-gray-200 rounded-lg p-1 w-fit">
                  <button
                    className={`px-6 py-2 rounded-md text-sm font-medium transition-all ${
                      activeTab === 'single' 
                        ? 'bg-white text-gray-900 shadow-sm' 
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                    onClick={() => setActiveTab('single')}
                  >
                    Single Student
                  </button>
                  <button
                    className={`px-6 py-2 rounded-md text-sm font-medium transition-all ${
                      activeTab === 'batch' 
                        ? 'bg-white text-gray-900 shadow-sm' 
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                    onClick={() => setActiveTab('batch')}
                  >
                    Batch Upload
                  </button>
                </div>

                {activeTab === 'single' ? (
                  /* Single Student Form */
                  <form onSubmit={handleAddStudentAccountSubmit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium mb-1">Full Name</label>
                        <input
                          type="text"
                          className="border rounded px-3 py-2 w-full"
                          value={newStudentAccount.name}
                          onChange={e => handleAddStudentAccountChange('name', e.target.value)}
                          required
                          placeholder="Student Full Name"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">School Gmail</label>
                        <input
                          type="email"
                          className="border rounded px-3 py-2 w-full"
                          value={newStudentAccount.email}
                          onChange={e => handleAddStudentAccountChange('email', e.target.value)}
                          required
                          placeholder="School Gmail"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">Student ID</label>
                        <input
                          type="text"
                          className="border rounded px-3 py-2 w-full"
                          value={newStudentAccount.schoolId}
                          onChange={e => handleAddStudentAccountChange('schoolId', e.target.value)}
                          required
                          placeholder="Student ID"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">Department</label>
                        <select
                          className="border rounded px-3 py-2 w-full"
                          value={newStudentAccount.departmentId}
                          onChange={e => handleAddStudentAccountChange('departmentId', e.target.value)}
                          required
                        >
                          <option value="">Select Department</option>
                          {departments.map(dept => (
                            <option key={dept.id} value={dept.id}>{dept.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">Password</label>
                        <input
                          type="password"
                          className="border rounded px-3 py-2 w-full"
                          value={newStudentAccount.password}
                          onChange={e => handleAddStudentAccountChange('password', e.target.value)}
                          required
                          placeholder="Password"
                        />
                      </div>
                      <div className="col-span-2">
                        <div className="border rounded px-3 py-2 w-full bg-gray-50 text-gray-700">
                          QR codes are generated automatically and linked to the student's account. No image upload is needed.
                        </div>
                        <div className="text-xs text-gray-500 mt-1">
                          Students will see their unique QR on their dashboard after login.
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2 mt-6">
                      <Button type="submit" className="bg-green-700 hover:bg-green-800">
                        Add Student Account
                      </Button>
                      <Button type="button" variant="outline" onClick={() => setShowAddStudentAccountForm(false)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  /* Batch Upload */
                  <div className="bg-white rounded-lg border-2 border-gray-200 p-8">
                    <div className="flex items-center mb-6">
                      <div className="w-8 h-8 bg-gray-200 rounded flex items-center justify-center mr-3">
                        📁
                      </div>
                      <div>
                        <h3 className="text-xl font-bold">Step 1: Download Template</h3>
                        <p className="text-gray-600">Download the Excel template and fill in student information. QR codes will be generated automatically.</p>
                      </div>
                    </div>

                    <div className="flex gap-4 mb-8">
                      <Button 
                        onClick={downloadTemplate}
                        className="bg-green-700 hover:bg-green-800 text-white"
                      >
                        Download Excel Template
                      </Button>
                      <Button 
                        onClick={downloadSampleData}
                        className="bg-green-700 hover:bg-green-800 text-white"
                      >
                        Download Sample Data
                      </Button>
                    </div>

                    {/* Excel File Drop Zone */}
                    <div className="mb-8">
                      <h4 className="text-lg font-semibold mb-4">Step 2: Upload Excel File</h4>
                      <div className="mb-4 p-3 bg-green-50 rounded-lg border-l-4 border-green-400">
                        <p className="text-sm text-green-700">
                          <strong>✨ Automatic QR Generation:</strong> QR codes will be generated automatically for each student. 
                          No need to upload QR images - the system creates unique QR codes linked to each student's account.
                        </p>
                      </div>
                      <div
                        className={`border-2 border-dashed rounded-lg p-12 text-center transition-colors ${
                          dragActive 
                            ? 'border-green-500 bg-green-50' 
                            : 'border-gray-300 bg-gray-50'
                        }`}
                        onDragEnter={handleDrag}
                        onDragLeave={handleDrag}
                        onDragOver={handleDrag}
                        onDrop={handleDrop}
                      >
                        <div className="flex flex-col items-center">
                          <div className="w-16 h-16 bg-gray-300 rounded-lg flex items-center justify-center mb-4">
                            <svg className="w-8 h-8 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                            </svg>
                          </div>
                          {batchFile ? (
                            <div>
                              <p className="text-lg font-medium text-green-700 mb-2">Excel File: {batchFile.name}</p>
                              <p className="text-sm text-gray-600">File size: {(batchFile.size / 1024 / 1024).toFixed(2)} MB</p>
                            </div>
                          ) : (
                            <div>
                              <p className="text-lg font-medium text-gray-700 mb-2">Drop your Excel file here or click to browse</p>
                              <p className="text-sm text-gray-500 mb-4">Supported formats: .xlsx, .xls (Max 10MB)</p>
                            </div>
                          )}
                          
                          <input
                            type="file"
                            accept=".xlsx,.xls"
                            onChange={handleBatchFileSelect}
                            className="hidden"
                            id="batch-file-input"
                          />
                          <label
                            htmlFor="batch-file-input"
                            className="bg-green-700 hover:bg-green-800 text-white px-6 py-2 rounded cursor-pointer transition-colors"
                          >
                            Choose Excel File
                          </label>
                        </div>
                      </div>
                    </div>


                    {batchFile && (
                      <div className="flex gap-2 mt-6">
                        <Button 
                          onClick={handleBatchUpload}
                          disabled={batchUploadLoading}
                          className="bg-green-700 hover:bg-green-800"
                        >
                          {batchUploadLoading ? 'Creating Students & Generating QR Codes...' : 'Create Students with Auto QR Codes'}
                        </Button>
                        <Button 
                          variant="outline" 
                          onClick={() => {
                            setBatchFile(null);
                          }}
                        >
                          Clear File
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Student Delete Confirmation Dialog */}
      <AlertDialog open={deleteStudentDialog.open} onOpenChange={(open) => setDeleteStudentDialog({ open, studentUid: null })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Student Account</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this student? This action cannot be undone.
              <br /><br />
              This will permanently remove:
              <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Student account from the database</li>
                <li>Student authentication access</li>
                <li>All attendance records</li>
                <li>All fine records</li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingStudent}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteStudent}
              disabled={deletingStudent}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingStudent ? 'Deleting...' : 'Delete Student'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Event Delete Confirmation Dialog */}
      <AlertDialog open={deleteEventDialog.open} onOpenChange={(open) => setDeleteEventDialog({ open, eventId: null })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Event</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this event? All related attendance history will be permanently removed.
              <br /><br />
              This will permanently remove:
              <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Event from the database</li>
                <li>All attendance records for this event</li>
                <li>All fine records for this event</li>
                <li>All attendance status logs</li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingEvent}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteEvent}
              disabled={deletingEvent}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingEvent ? 'Deleting...' : 'Delete Event'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Close Attendance Confirmation Dialog */}
      <AlertDialog open={closeAttendanceDialog.open} onOpenChange={(open) => setCloseAttendanceDialog({ open, eventId: null })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close Attendance</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to close attendance for this event? All unmarked students will be marked as absent and fines will be applied.
              <br /><br />
              This action will:
              <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Finalize attendance for this event</li>
                <li>Mark all unmarked students as "Absent"</li>
                <li>Automatically apply fines based on the event's fine rules</li>
                <li>Lock the session (read-only unless admin override)</li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closingAttendance}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmCloseAttendance}
              disabled={closingAttendance}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              {closingAttendance ? 'Closing...' : 'Close Attendance'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Animations CSS */}
      <style>
        {`
          .animate-fade-in {
            animation: fadeIn 0.8s;
          }
          .animate-fade-in-up {
            animation: fadeInUp 0.8s;
          }
          .animate-pop-in {
            animation: popIn 0.5s;
          }
          .animate-slide-in {
            animation: slideIn 0.7s;
          }
          @keyframes fadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
          }
          @keyframes fadeInUp {
            from { opacity: 0; transform: translateY(30px);}
            to { opacity: 1; transform: translateY(0);}
          }
          @keyframes popIn {
            0% { transform: scale(0.7); opacity: 0; }
            80% { transform: scale(1.05); opacity: 1; }
            100% { transform: scale(1); opacity: 1; }
          }
          @keyframes slideIn {
            from { opacity: 0; transform: translateX(-40px);}
            to { opacity: 1, transform: translateX(0);}
          }
        `}
      </style>

      {/* Student Fines Search Modal */}
      {selectedDepartmentForFines && (
        <StudentFinesSearchModal
          open={studentFinesModalOpen}
          onClose={() => {
            setStudentFinesModalOpen(false);
            setSelectedDepartmentForFines(null);
          }}
          departmentId={selectedDepartmentForFines.id}
          departmentName={selectedDepartmentForFines.name}
        />
      )}
    </div>
    </div>
  );
};
