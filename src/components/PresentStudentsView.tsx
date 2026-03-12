import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { Users, Search, X, Trash2 } from 'lucide-react';
import { getEventAttendance, deleteAttendanceRecord, type AttendanceRecord } from '../services/firebaseService';
import { collection, query, getDocs, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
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

interface StudentAccount {
  uid: string;
  name: string;
  schoolId: string;
  email: string;
  department: string;
  departmentId: number;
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
  numberOfDays?: number;
  attendanceSessions?: AttendanceSession[];
  attendanceType?: 'SSG' | 'Department';
}

interface PresentStudentsViewProps {
  event: AssignedEvent;
  departmentId?: number;
}

export const PresentStudentsView = ({ event, departmentId }: PresentStudentsViewProps) => {
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSession, setSelectedSession] = useState<AttendanceSession | null>(null);
  const [showRemoveConfirmDialog, setShowRemoveConfirmDialog] = useState(false);
  const [selectedAttendanceToRemove, setSelectedAttendanceToRemove] = useState<{
    attendanceId: string;
    studentName: string;
  } | null>(null);

  // Check if event has sessions
  const hasSessions = event.attendanceSessions && event.attendanceSessions.length > 0;

  // Load students
  useEffect(() => {
    const loadStudents = async () => {
      try {
        let q = query(collection(db, 'studentAccounts'));
        
        // Filter by department if this is a department event
        if (event.attendanceType === 'Department' && departmentId) {
          q = query(collection(db, 'studentAccounts'), where('departmentId', '==', departmentId));
        }
        
        const querySnapshot = await getDocs(q);
        const loadedStudents: StudentAccount[] = [];
        
        querySnapshot.forEach((doc) => {
          const data = doc.data();
          loadedStudents.push({
            uid: doc.id,
            name: data.name || '',
            schoolId: data.schoolId || '',
            email: data.email || '',
            department: data.department || '',
            departmentId: data.departmentId || 0
          });
        });
        
        setStudents(loadedStudents);
      } catch (error) {
        console.error('Error loading students:', error);
        toast({
          title: "Error",
          description: "Failed to load student data",
          variant: "destructive",
        });
      }
    };

    loadStudents();
  }, [event.attendanceType, departmentId]);

  // Load attendance records
  useEffect(() => {
    const loadAttendance = async () => {
      if (!event.id) return;
      
      setIsLoading(true);
      try {
        const records = await getEventAttendance(event.id.toString());
        setAttendanceRecords(records);
      } catch (error) {
        console.error('Error loading attendance:', error);
        toast({
          title: "Error",
          description: "Failed to load attendance records",
          variant: "destructive",
        });
      } finally {
        setIsLoading(false);
      }
    };

    loadAttendance();
  }, [event.id]);

  // Filter records by selected session
  const sessionAttendanceRecords = hasSessions && selectedSession
    ? attendanceRecords.filter(record => 
        record.sessionType === selectedSession.sessionType && 
        record.dayNumber === selectedSession.dayNumber &&
        record.status === 'present'
      )
    : attendanceRecords.filter(record => record.status === 'present');

  // Get present students with their details
  const presentStudents = sessionAttendanceRecords.map(record => {
    const student = students.find(s => s.uid === record.studentId);
    return {
      attendanceId: record.id || '',
      studentId: record.studentId,
      name: student?.name || 'Unknown',
      schoolId: student?.schoolId || '',
      department: student?.department || 'N/A',
      checkInTime: record.checkInTime,
      sessionType: record.sessionType,
      dayNumber: record.dayNumber,
    };
  }).filter(s => s.name !== 'Unknown');

  // Filter present students based on search
  const filteredPresentStudents = presentStudents.filter(student =>
    student.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    student.schoolId.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Handle remove present mark
  const handleRemovePresent = (attendanceId: string, studentName: string) => {
    setSelectedAttendanceToRemove({ attendanceId, studentName });
    setShowRemoveConfirmDialog(true);
  };

  const confirmRemovePresent = async () => {
    if (!selectedAttendanceToRemove) return;

    try {
      await deleteAttendanceRecord(selectedAttendanceToRemove.attendanceId);
      
      // Update local state
      setAttendanceRecords(prev => 
        prev.filter(record => record.id !== selectedAttendanceToRemove.attendanceId)
      );

      toast({
        title: "Success",
        description: `Removed attendance for ${selectedAttendanceToRemove.studentName}`,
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

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5" />
          Present Students
        </CardTitle>
      </CardHeader>
      <CardContent>
        {/* Session Selector for multi-day events */}
        {hasSessions && (
          <div className="mb-4">
            <label className="text-sm font-medium mb-2 block">Select Session</label>
            <select
              className="w-full p-2 border rounded-md"
              value={selectedSession ? `${selectedSession.dayNumber}-${selectedSession.sessionType}` : ''}
              onChange={(e) => {
                if (!e.target.value) {
                  setSelectedSession(null);
                  return;
                }
                const [dayStr, ...sessionParts] = e.target.value.split('-');
                const dayNumber = parseInt(dayStr);
                const sessionType = sessionParts.join('-') as AttendanceSession['sessionType'];
                const session = event.attendanceSessions?.find(
                  s => s.dayNumber === dayNumber && s.sessionType === sessionType
                );
                setSelectedSession(session || null);
              }}
            >
              <option value="">Select a session</option>
              {event.attendanceSessions?.map((session, idx) => (
                <option 
                  key={idx} 
                  value={`${session.dayNumber}-${session.sessionType}`}
                >
                  {event.title} - {session.sessionType} ({session.date})
                  {session.isClosed && ' - Closed'}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Search Bar */}
        <div className="mb-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name or school ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {/* Stats */}
        <div className="mb-4 p-3 bg-muted rounded-lg">
          <div className="text-sm text-muted-foreground">
            Total Present: <span className="font-bold text-foreground">{presentStudents.length}</span>
            {searchTerm && (
              <> | Filtered: <span className="font-bold text-foreground">{filteredPresentStudents.length}</span></>
            )}
          </div>
        </div>

        {/* Present Students List */}
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">Loading...</div>
          ) : filteredPresentStudents.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              {searchTerm ? 'No students found matching your search' : 'No students marked as present yet'}
            </div>
          ) : (
            filteredPresentStudents.map((student, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors"
              >
                <div className="flex-1">
                  <div className="font-medium">{student.name}</div>
                  <div className="text-sm text-muted-foreground">
                    {student.schoolId}
                  </div>
                  {student.checkInTime && (
                    <div className="text-xs text-muted-foreground mt-1">
                      {hasSessions && student.sessionType ? (
                        <>
                          {event.title} - {student.sessionType}
                          <br />
                          Checked in: {new Date(student.checkInTime.seconds * 1000).toLocaleString()}
                        </>
                      ) : (
                        <>Checked in: {new Date(student.checkInTime.seconds * 1000).toLocaleString()}</>
                      )}
                    </div>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => handleRemovePresent(student.attendanceId, student.name)}
                >
                  <Trash2 className="h-4 w-4 mr-1" />
                  Undo
                </Button>
              </div>
            ))
          )}
        </div>
      </CardContent>

      {/* Remove Confirmation Dialog */}
      <AlertDialog open={showRemoveConfirmDialog} onOpenChange={setShowRemoveConfirmDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Attendance?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove the attendance record for{' '}
              <span className="font-semibold">{selectedAttendanceToRemove?.studentName}</span>?
              This will mark them as not present for this session.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setShowRemoveConfirmDialog(false);
              setSelectedAttendanceToRemove(null);
            }}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmRemovePresent}
              className="bg-destructive hover:bg-destructive/90"
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
};
