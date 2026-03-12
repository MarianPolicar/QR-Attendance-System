import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { ArrowLeft, Search, Users, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getDepartmentFines, getEventAttendance } from '../services/firebaseService';

interface StudentAccount {
  uid: string;
  name: string;
  email: string;
  schoolId: string;
  department: string;
  departmentId: number;
  status?: string;
}

interface StudentFine {
  id?: string;
  studentId: string;
  eventId: string;
  eventTitle?: string;
  fineAmount: number;
  status: 'pending' | 'paid' | 'excused';
  createdAt: any;
}

interface StudentWithStats {
  student: StudentAccount;
  timesPresent: number;
  timesAbsent: number;
  pendingFines: number;
  totalFines: number;
}

interface DepartmentStudentFinesViewProps {
  departmentId: number;
  departmentName: string;
  onBack: () => void;
}

export const DepartmentStudentFinesView: React.FC<DepartmentStudentFinesViewProps> = ({
  departmentId,
  departmentName,
  onBack
}) => {
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [studentsWithStats, setStudentsWithStats] = useState<StudentWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchStudentsAndStats();
  }, [departmentId]);

  const fetchStudentsAndStats = async () => {
    try {
      setLoading(true);

      // Fetch students from this department
      const q = query(
        collection(db, 'studentAccounts'),
        where('departmentId', '==', departmentId)
      );
      const querySnapshot = await getDocs(q);
      
      const departmentStudents: StudentAccount[] = [];
      querySnapshot.forEach((doc) => {
        departmentStudents.push({
          uid: doc.id,
          ...doc.data()
        } as StudentAccount);
      });

      setStudents(departmentStudents);

      // Fetch fines for all students in this department
      const studentIds = departmentStudents.map(s => s.uid);
      const fines = studentIds.length > 0 ? await getDepartmentFines(studentIds) : [];

      // Fetch all attendance records to calculate present/absent counts
      const attendanceSnapshot = await getDocs(collection(db, 'attendance'));
      const attendanceRecords = attendanceSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as any[];

      // Calculate stats for each student
      const statsPromises = departmentStudents.map(async (student) => {
        // Count attendance first
        const studentAttendance = attendanceRecords.filter(
          (a: any) => a.studentId === student.uid || a.uid === student.uid || a.studentUid === student.uid
        );
        const timesPresent = studentAttendance.filter((a: any) => a.status === 'present').length;
        const timesAbsent = studentAttendance.filter((a: any) => a.status === 'absent').length;

        // Get student's fines and validate them against actual absences
        const studentFines = fines.filter(f => f.studentId === student.uid);
        
        // Only count pending fines if student has actual absences
        // AND those fines are linked to events where the student was marked absent
        let pendingFines = 0;
        let totalFines = 0;
        
        if (timesAbsent > 0) {
          // Get event IDs where student was marked absent
          const absentEventIds = new Set(
            studentAttendance
              .filter((a: any) => a.status === 'absent')
              .map((a: any) => a.eventId)
          );

          // Only count fines that correspond to actual absences
          studentFines.forEach(fine => {
            // Check if this fine is linked to an event where student was actually absent
            if (absentEventIds.has(fine.eventId)) {
              totalFines += fine.fineAmount;
              if (fine.status === 'pending') {
                pendingFines += fine.fineAmount;
              }
            }
          });
        }

        return {
          student,
          timesPresent,
          timesAbsent,
          pendingFines,
          totalFines
        };
      });

      const stats = await Promise.all(statsPromises);
      setStudentsWithStats(stats);
    } catch (error) {
      console.error('Error fetching students and stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredStudents = studentsWithStats.filter(({ student }) =>
    student.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    student.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (student.schoolId && String(student.schoolId).toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // Calculate totals
  const totalStudents = studentsWithStats.length;
  const totalPendingFines = studentsWithStats.reduce((sum, s) => sum + s.pendingFines, 0);
  const totalPresent = studentsWithStats.reduce((sum, s) => sum + s.timesPresent, 0);
  const totalAbsent = studentsWithStats.reduce((sum, s) => sum + s.timesAbsent, 0);

  const departmentColors: Record<number, string> = {
    1: 'from-blue-400 to-blue-500',
    2: 'from-pink-400 to-pink-500',
    3: 'from-red-400 to-red-500'
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading student data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <Button
            variant="outline"
            onClick={onBack}
            className="mb-4 hover:bg-white/80"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Overview
          </Button>
          
          <div className="flex items-center space-x-3">
            <div className={`w-12 h-12 bg-gradient-to-br ${departmentColors[departmentId]} rounded-xl flex items-center justify-center shadow-lg`}>
              <Users className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-slate-800">{departmentName} Students</h1>
              <p className="text-slate-600">Student fines and attendance summary</p>
            </div>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-600 mb-1">Total Students</p>
                  <p className="text-3xl font-bold text-slate-800">{totalStudents}</p>
                </div>
                <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl flex items-center justify-center">
                  <Users className="w-6 h-6 text-white" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-600 mb-1">Pending Fines</p>
                  <p className="text-3xl font-bold text-red-600">₱{totalPendingFines.toLocaleString()}</p>
                </div>
                <div className="w-12 h-12 bg-gradient-to-br from-red-500 to-red-600 rounded-xl flex items-center justify-center">
                  <AlertTriangle className="w-6 h-6 text-white" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-600 mb-1">Total Present</p>
                  <p className="text-3xl font-bold text-green-600">{totalPresent}</p>
                </div>
                <div className="w-12 h-12 bg-gradient-to-br from-green-500 to-green-600 rounded-xl flex items-center justify-center">
                  <CheckCircle className="w-6 h-6 text-white" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-600 mb-1">Total Absent</p>
                  <p className="text-3xl font-bold text-orange-600">{totalAbsent}</p>
                </div>
                <div className="w-12 h-12 bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl flex items-center justify-center">
                  <XCircle className="w-6 h-6 text-white" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Search */}
        <Card className="mb-6 border-0 shadow-lg bg-white/80 backdrop-blur-sm">
          <CardContent className="p-6">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 h-5 w-5" />
              <Input
                placeholder="Search by name, email, or student ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 h-12 text-base border-slate-200 focus:border-primary"
              />
            </div>
          </CardContent>
        </Card>

        {/* Students List */}
        <Card className="border-0 shadow-xl bg-white/80 backdrop-blur-sm">
          <CardHeader className="border-b border-slate-100">
            <CardTitle className="text-xl font-bold text-slate-800">
              Students ({filteredStudents.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {filteredStudents.length === 0 ? (
              <div className="text-center py-12">
                <Users className="h-16 w-16 text-slate-300 mx-auto mb-4" />
                <p className="text-slate-600 text-lg">
                  {searchTerm ? 'No students found matching your search' : 'No students in this department'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredStudents.map(({ student, timesPresent, timesAbsent, pendingFines, totalFines }) => (
                  <div
                    key={student.uid}
                    className="p-6 hover:bg-slate-50/50 transition-colors"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <h3 className="text-lg font-semibold text-slate-800">{student.name}</h3>
                          <Badge 
                            variant={student.status === 'Active' ? 'default' : 'secondary'}
                            className="text-xs"
                          >
                            {student.status || 'Active'}
                          </Badge>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm text-slate-600 mb-3">
                          <div>📧 {student.email}</div>
                          <div>🆔 {student.schoolId}</div>
                        </div>

                        <div className="flex flex-wrap gap-3">
                          <div className="flex items-center gap-2 bg-green-50 px-3 py-1.5 rounded-lg">
                            <CheckCircle className="h-4 w-4 text-green-600" />
                            <span className="text-sm font-medium text-green-700">
                              {timesPresent} Present
                            </span>
                          </div>
                          
                          <div className="flex items-center gap-2 bg-orange-50 px-3 py-1.5 rounded-lg">
                            <XCircle className="h-4 w-4 text-orange-600" />
                            <span className="text-sm font-medium text-orange-700">
                              {timesAbsent} Absent
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right ml-6">
                        <div className="mb-2">
                          <p className="text-sm text-slate-600 mb-1">Pending Fines</p>
                          <p className={`text-2xl font-bold ${pendingFines > 0 ? 'text-red-600' : 'text-green-600'}`}>
                            ₱{pendingFines.toLocaleString()}
                          </p>
                        </div>
                        {pendingFines > 0 && (
                          <Badge variant="destructive" className="text-xs">
                            Pending Payment
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
