import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Loader2, Users, ArrowLeft, CheckCircle, XCircle, Search, Building2 } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import { query, where, collection, getDocs, getDoc, doc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useToast } from './ui/use-toast';

interface EventDetailsViewProps {
  event: {
    id?: string | number;
    title: string;
    date: string;
    fineAmount?: number;
    assignedLSGs?: string[];
  };
  onBack: () => void;
}

interface StudentWithAttendance {
  uid: string;
  name: string;
  schoolId: string;
  department: string;
  departmentId: number;
  attended: boolean;
  hasFine: boolean;
  fineAmount?: number;
  fineStatus?: 'pending' | 'paid' | 'excused';
  sessionType?: string;
  dayNumber?: number;
  checkInTime?: Date;
}

interface DepartmentStats {
  departmentId: number;
  departmentName: string;
  totalStudents: number;
  attendedCount: number;
  missedCount: number;
  finesCount: number;
  totalFineAmount: number;
}

export const EventDetailsView: React.FC<EventDetailsViewProps> = ({ event, onBack }) => {
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<StudentWithAttendance[]>([]);
  const [departmentStats, setDepartmentStats] = useState<DepartmentStats[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [lsgNames, setLsgNames] = useState<{[key: string]: string}>({});
  const [departments, setDepartments] = useState<{[key: number]: string}>({});
  const { toast } = useToast();

  useEffect(() => {
    loadEventDetails();
  }, [event.id]);

  const loadEventDetails = async () => {
    if (!event.id) return;
    
    try {
      setLoading(true);

      // Load departments
      const deptMap: {[key: number]: string} = {
        1: 'CECE',
        2: 'CBA',
        3: 'CTELAN'
      };
      setDepartments(deptMap);

      // Load LSG names
      const lsgQuery = query(collection(db, 'users'), where('role', '==', 'lsg'));
      const lsgSnapshot = await getDocs(lsgQuery);
      const lsgMap: {[key: string]: string} = {};
      lsgSnapshot.forEach((doc) => {
        const data = doc.data();
        lsgMap[doc.id] = data.name || 'Unknown LSG';
      });
      setLsgNames(lsgMap);

      // Load all student accounts
      const studentsQuery = query(collection(db, 'studentAccounts'));
      const studentsSnapshot = await getDocs(studentsQuery);
      
      // Load attendance records for this event
      const attendanceQuery = query(
        collection(db, 'attendance'),
        where('eventId', '==', event.id.toString())
      );
      const attendanceSnapshot = await getDocs(attendanceQuery);
      const attendanceMap = new Map();
      attendanceSnapshot.forEach((doc) => {
        const data = doc.data();
        attendanceMap.set(data.studentId, {
          attended: data.status === 'present',
          sessionType: data.sessionType,
          dayNumber: data.dayNumber,
          checkInTime: data.checkInTime?.toDate()
        });
      });

      // Load fines for this event
      const finesQuery = query(
        collection(db, 'studentFines'),
        where('eventId', '==', event.id.toString())
      );
      const finesSnapshot = await getDocs(finesQuery);
      const finesMap = new Map();
      finesSnapshot.forEach((doc) => {
        const data = doc.data();
        if (!finesMap.has(data.studentId)) {
          finesMap.set(data.studentId, []);
        }
        finesMap.get(data.studentId).push({
          amount: data.fineAmount,
          status: data.status,
          sessionType: data.sessionType,
          dayNumber: data.dayNumber
        });
      });

      // Combine all data
      const studentsData: StudentWithAttendance[] = [];
      studentsSnapshot.forEach((doc) => {
        const studentData = doc.data();
        const attendance = attendanceMap.get(doc.id);
        const fines = finesMap.get(doc.id) || [];
        
        studentsData.push({
          uid: doc.id,
          name: studentData.name || 'Unknown',
          schoolId: studentData.schoolId || 'N/A',
          department: deptMap[studentData.departmentId] || 'Unknown',
          departmentId: studentData.departmentId || 0,
          attended: attendance?.attended || false,
          hasFine: fines.length > 0,
          fineAmount: fines.reduce((sum: number, f: any) => sum + f.amount, 0),
          fineStatus: fines.length > 0 ? fines[0].status : undefined,
          sessionType: attendance?.sessionType,
          dayNumber: attendance?.dayNumber,
          checkInTime: attendance?.checkInTime
        });
      });

      setStudents(studentsData);

      // Calculate department statistics
      const deptStatsMap = new Map<number, DepartmentStats>();
      studentsData.forEach((student) => {
        if (!deptStatsMap.has(student.departmentId)) {
          deptStatsMap.set(student.departmentId, {
            departmentId: student.departmentId,
            departmentName: student.department,
            totalStudents: 0,
            attendedCount: 0,
            missedCount: 0,
            finesCount: 0,
            totalFineAmount: 0
          });
        }
        
        const stats = deptStatsMap.get(student.departmentId)!;
        stats.totalStudents++;
        if (student.attended) {
          stats.attendedCount++;
        } else {
          stats.missedCount++;
        }
        if (student.hasFine) {
          stats.finesCount++;
          stats.totalFineAmount += student.fineAmount || 0;
        }
      });

      setDepartmentStats(Array.from(deptStatsMap.values()));

    } catch (error) {
      console.error('Error loading event details:', error);
      toast({
        title: 'Error',
        description: 'Failed to load event details',
        variant: 'destructive'
      });
    } finally {
      setLoading(false);
    }
  };

  const filteredStudents = students.filter(student =>
    student.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    student.schoolId.toLowerCase().includes(searchTerm.toLowerCase()) ||
    student.department.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const attendedStudents = filteredStudents.filter(s => s.attended);
  const missedStudents = filteredStudents.filter(s => !s.attended);
  const totalFines = students.filter(s => s.hasFine).length;
  const totalFineAmount = students.reduce((sum, s) => sum + (s.fineAmount || 0), 0);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-blue-100 p-4">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-blue-100 p-4">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <Button 
            variant="outline" 
            onClick={onBack}
            className="mb-4"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Events
          </Button>
          <h1 className="text-3xl font-bold text-blue-800">Event Details</h1>
          <p className="text-blue-600">{event.title} - {event.date}</p>
        </div>

        {/* Search Bar */}
        <div className="mb-6">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
            <Input
              type="text"
              placeholder="Search students by name, ID, or department..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {/* Department Statistics */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              Department Statistics
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {departmentStats.map((dept) => (
                <div key={dept.departmentId} className="border rounded-lg p-4">
                  <h3 className="font-semibold text-lg mb-3">{dept.departmentName}</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Total Students:</span>
                      <span className="font-medium">{dept.totalStudents}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Attended:</span>
                      <span className="font-medium text-green-600">{dept.attendedCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Missed:</span>
                      <span className="font-medium text-red-600">{dept.missedCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Fines Issued:</span>
                      <span className="font-medium text-orange-600">{dept.finesCount}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t">
                      <span className="text-muted-foreground">Total Fines:</span>
                      <span className="font-semibold">₱{dept.totalFineAmount.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <Users className="h-8 w-8 text-blue-600" />
                <div>
                  <p className="text-2xl font-bold">{students.length}</p>
                  <p className="text-sm text-muted-foreground">Total Students</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <CheckCircle className="h-8 w-8 text-green-600" />
                <div>
                  <p className="text-2xl font-bold">{attendedStudents.length}</p>
                  <p className="text-sm text-muted-foreground">Attended</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <XCircle className="h-8 w-8 text-red-600" />
                <div>
                  <p className="text-2xl font-bold">{missedStudents.length}</p>
                  <p className="text-sm text-muted-foreground">Missed</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <PesoIcon className="h-8 w-8 text-orange-600" />
                <div>
                  <p className="text-2xl font-bold">₱{totalFineAmount.toFixed(2)}</p>
                  <p className="text-sm text-muted-foreground">Total Fines ({totalFines})</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Students List */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Attended Students */}
          <Card>
            <CardHeader className="bg-green-50">
              <CardTitle className="text-green-800 flex items-center gap-2">
                <CheckCircle className="h-5 w-5" />
                Attended Students ({attendedStudents.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 max-h-96 overflow-y-auto">
              {attendedStudents.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  No students attended this event
                </div>
              ) : (
                <div className="space-y-2">
                  {attendedStudents.map((student) => (
                    <div key={student.uid} className="border rounded-lg p-3 bg-green-50/50">
                      <div className="flex justify-between items-start mb-1">
                        <div>
                          <p className="font-medium">{student.name}</p>
                          <p className="text-sm text-muted-foreground">ID: {student.schoolId}</p>
                        </div>
                        <Badge variant="secondary" className="text-xs">
                          {student.department}
                        </Badge>
                      </div>
                      {student.checkInTime && (
                        <p className="text-xs text-muted-foreground">
                          Check-in: {student.checkInTime.toLocaleString()}
                        </p>
                      )}
                      {student.sessionType && (
                        <p className="text-xs text-muted-foreground">
                          Session: {student.sessionType} (Day {student.dayNumber})
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Missed Students */}
          <Card>
            <CardHeader className="bg-red-50">
              <CardTitle className="text-red-800 flex items-center gap-2">
                <XCircle className="h-5 w-5" />
                Missed Students ({missedStudents.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 max-h-96 overflow-y-auto">
              {missedStudents.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  All students attended this event
                </div>
              ) : (
                <div className="space-y-2">
                  {missedStudents.map((student) => (
                    <div key={student.uid} className="border rounded-lg p-3 bg-red-50/50">
                      <div className="flex justify-between items-start mb-1">
                        <div>
                          <p className="font-medium">{student.name}</p>
                          <p className="text-sm text-muted-foreground">ID: {student.schoolId}</p>
                        </div>
                        <Badge variant="secondary" className="text-xs">
                          {student.department}
                        </Badge>
                      </div>
                      {student.hasFine && (
                        <div className="flex items-center gap-2 mt-2">
                          <Badge variant="destructive" className="text-xs">
                            Fine: ₱{student.fineAmount?.toFixed(2)}
                          </Badge>
                          <Badge 
                            variant="outline" 
                            className={`text-xs ${
                              student.fineStatus === 'paid' ? 'bg-green-50 text-green-700' :
                              student.fineStatus === 'excused' ? 'bg-blue-50 text-blue-700' :
                              'bg-orange-50 text-orange-700'
                            }`}
                          >
                            {student.fineStatus?.toUpperCase() || 'PENDING'}
                          </Badge>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
