import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Search, Users, AlertTriangle, Filter, UserSearch } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { 
  getDepartmentFines, 
  markAttendanceAsExcused, 
  getStudentAbsenceSummary, 
  markEntireDayAsExcused,
  markEntireEventAsExcused 
} from '../services/firebaseService';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '../contexts/AuthContext';

interface StudentAccount {
  id: string;
  name: string;
  email: string;
  departmentId: string;
  studentId?: string;
  qrCode?: string;
}

interface StudentFine {
  id?: string;
  studentId: string;
  eventId: string;
  eventTitle: string;
  fineAmount: number;
  status: 'pending' | 'paid' | 'excused';
  createdAt: any;
  dueDate?: string;
  excusedBy?: string;
  excusedAt?: any;
  sessionType?: 'morning_in' | 'morning_out' | 'afternoon_in' | 'afternoon_out';
  dayNumber?: number;
  facilitatorName?: string;
}

interface DepartmentFinesManagementProps {
  onBack: () => void;
}

const departments = [
  { id: 'cece', name: 'CECE', fullName: 'College of Engineering and Computer Education' },
  { id: 'cba', name: 'CBA', fullName: 'College of Business Administration' },
  { id: 'ctelan', name: 'CTELAN', fullName: 'College of Teacher Education, Liberal Arts, and Nursing' }
];

export const DepartmentFinesManagement: React.FC<DepartmentFinesManagementProps> = ({ onBack }) => {
  const [selectedDepartment, setSelectedDepartment] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [departmentFines, setDepartmentFines] = useState<{ [key: string]: StudentFine[] }>({});
  const [departmentTotals, setDepartmentTotals] = useState<{ [key: string]: { total: number, pending: number, paid: number } }>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedSession, setSelectedSession] = useState<string>('all');
  const [excuseDialogOpen, setExcuseDialogOpen] = useState(false);
  const [selectedFine, setSelectedFine] = useState<StudentFine | null>(null);
  
  // New state for student search feature
  const [studentSearchDialogOpen, setStudentSearchDialogOpen] = useState(false);
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [selectedStudentForExcuse, setSelectedStudentForExcuse] = useState<StudentAccount | null>(null);
  const [studentAbsenceSummary, setStudentAbsenceSummary] = useState<any[]>([]);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [excuseDayDialogOpen, setExcuseDayDialogOpen] = useState(false);
  const [excuseEventDialogOpen, setExcuseEventDialogOpen] = useState(false);
  const [selectedExcuseData, setSelectedExcuseData] = useState<{
    eventId: string;
    eventTitle: string;
    dayNumber?: number;
  } | null>(null);
  
  const { toast } = useToast();
  const { user } = useAuth();

  useEffect(() => {
    fetchStudentsAndFines();
  }, []);

  const fetchStudentsAndFines = async () => {
    try {
      setLoading(true);
      
      // Fetch all students
      const studentsQuery = query(collection(db, 'studentAccounts'), orderBy('name', 'asc'));
      const studentsSnapshot = await getDocs(studentsQuery);
      const allStudents = studentsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as StudentAccount[];
      
      setStudents(allStudents);

      // Fetch fines for each department
      const finesByDepartment: { [key: string]: StudentFine[] } = {};
      const totalsByDepartment: { [key: string]: { total: number, pending: number, paid: number } } = {};

      for (const dept of departments) {
        const deptStudents = allStudents.filter(s => s.departmentId === dept.id);
        const studentIds = deptStudents.map(s => s.id);
        
        if (studentIds.length > 0) {
          const deptFines = await getDepartmentFines(studentIds);
          finesByDepartment[dept.id] = deptFines;
          
          // Calculate totals
          const pending = deptFines.filter(f => f.status === 'pending').reduce((sum, f) => sum + f.fineAmount, 0);
          const paid = deptFines.filter(f => f.status === 'paid').reduce((sum, f) => sum + f.fineAmount, 0);
          
          totalsByDepartment[dept.id] = {
            total: pending + paid,
            pending,
            paid
          };
        } else {
          finesByDepartment[dept.id] = [];
          totalsByDepartment[dept.id] = { total: 0, pending: 0, paid: 0 };
        }
      }

      setDepartmentFines(finesByDepartment);
      setDepartmentTotals(totalsByDepartment);
    } catch (error) {
      console.error('Error fetching students and fines:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStudentName = (studentId: string) => {
    const student = students.find(s => s.id === studentId);
    return student?.name || studentId;
  };

  const filteredStudents = students.filter(student =>
    student.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    student.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const getStudentFines = (studentId: string) => {
    const allFines = Object.values(departmentFines).flat();
    return allFines.filter(fine => fine.studentId === studentId);
  };

  const handleExcuseFine = (fine: StudentFine) => {
    setSelectedFine(fine);
    setExcuseDialogOpen(true);
  };

  const submitExcuseFine = async () => {
    if (!selectedFine) {
      toast({
        title: "Error",
        description: "No fine selected",
        variant: "destructive",
      });
      return;
    }

    try {
      await markAttendanceAsExcused(
        selectedFine.eventId,
        selectedFine.studentId,
        'No specific reason',
        user?.name || 'Unknown',
        (user?.adminRole || user?.role || 'Dean') as 'Dean' | 'DSAS',
        selectedFine.sessionType, // Pass the specific session type
        selectedFine.dayNumber // Pass the specific day number
      );

      toast({
        title: "Success",
        description: `Student successfully excused for ${getSessionName(selectedFine.sessionType)}${selectedFine.dayNumber ? ` (Day ${selectedFine.dayNumber})` : ''}`,
      });

      setExcuseDialogOpen(false);
      setSelectedFine(null);
      
      // Refresh data
      fetchStudentsAndFines();
    } catch (error) {
      console.error('Error excusing student:', error);
      toast({
        title: "Error",
        description: "Failed to excuse student. Please try again.",
        variant: "destructive",
      });
    }
  };

  // Check if user can excuse students (Dean or DSAS only)
  const roleLower = (user?.adminRole || user?.role || '').toString().toLowerCase();
  const canExcuseStudents = roleLower === 'dean' || roleLower === 'dsas';

  // Get session display name
  const getSessionName = (sessionType?: string) => {
    if (!sessionType) return 'General Fine';
    const sessionNames: Record<string, string> = {
      'morning_in': 'Morning Time In',
      'morning_out': 'Morning Time Out',
      'afternoon_in': 'Afternoon Time In',
      'afternoon_out': 'Afternoon Time Out'
    };
    return sessionNames[sessionType] || sessionType;
  };

  // Filter fines by selected session
  const filterFinesBySession = (fines: StudentFine[]) => {
    if (selectedSession === 'all') return fines;
    return fines.filter(fine => fine.sessionType === selectedSession);
  };

  // Handle student search for excuse
  const handleSearchStudent = async () => {
    if (!studentSearchQuery.trim()) {
      toast({
        title: "Error",
        description: "Please enter a student name to search",
        variant: "destructive",
      });
      return;
    }

    const foundStudent = students.find(s => 
      s.name.toLowerCase().includes(studentSearchQuery.toLowerCase())
    );

    if (!foundStudent) {
      toast({
        title: "Not Found",
        description: "No student found with that name",
        variant: "destructive",
      });
      return;
    }

    setSelectedStudentForExcuse(foundStudent);
    setLoadingSummary(true);

    try {
      const summary = await getStudentAbsenceSummary(foundStudent.id);
      setStudentAbsenceSummary(summary);
    } catch (error) {
      console.error('Error fetching student absence summary:', error);
      toast({
        title: "Error",
        description: "Failed to load student absence summary",
        variant: "destructive",
      });
    } finally {
      setLoadingSummary(false);
    }
  };

  // Handle excuse entire day
  const handleExcuseEntireDay = async () => {
    if (!selectedExcuseData || !selectedStudentForExcuse) return;

    try {
      await markEntireDayAsExcused(
        selectedExcuseData.eventId,
        selectedStudentForExcuse.id,
        selectedExcuseData.dayNumber!,
        'No specific reason',
        user?.name || 'Unknown',
        (user?.adminRole || user?.role || 'Dean') as 'Dean' | 'DSAS'
      );

      toast({
        title: "Success",
        description: `All absences for Day ${selectedExcuseData.dayNumber} have been excused`,
      });

      setExcuseDayDialogOpen(false);
      
      // Refresh summary
      const summary = await getStudentAbsenceSummary(selectedStudentForExcuse.id);
      setStudentAbsenceSummary(summary);
      fetchStudentsAndFines();
    } catch (error) {
      console.error('Error excusing entire day:', error);
      toast({
        title: "Error",
        description: "Failed to excuse entire day. Please try again.",
        variant: "destructive",
      });
    }
  };

  // Handle excuse entire event
  const handleExcuseEntireEvent = async () => {
    if (!selectedExcuseData || !selectedStudentForExcuse) return;

    try {
      await markEntireEventAsExcused(
        selectedExcuseData.eventId,
        selectedStudentForExcuse.id,
        user?.name || 'Unknown',
        (user?.adminRole || user?.role || 'Dean') as 'Dean' | 'DSAS',
        'No specific reason'
      );

      toast({
        title: "Success",
        description: `All absences for ${selectedExcuseData.eventTitle} have been excused`,
      });

      setExcuseEventDialogOpen(false);
      
      // Refresh summary
      const summary = await getStudentAbsenceSummary(selectedStudentForExcuse.id);
      setStudentAbsenceSummary(summary);
      fetchStudentsAndFines();
    } catch (error) {
      console.error('Error excusing entire event:', error);
      toast({
        title: "Error",
        description: "Failed to excuse entire event. Please try again.",
        variant: "destructive",
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-green-50 to-green-100">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-green-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading department fines...</p>
        </div>
      </div>
    );
  }

  if (selectedDepartment) {
    const dept = departments.find(d => d.id === selectedDepartment)!;
    const deptStudents = students.filter(s => s.departmentId === selectedDepartment);
    const allDeptFines = departmentFines[selectedDepartment] || [];
    const deptFines = filterFinesBySession(allDeptFines);
    const totals = departmentTotals[selectedDepartment] || { total: 0, pending: 0, paid: 0 };

    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-green-100 p-6">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center space-x-4">
              <Button variant="outline" onClick={() => setSelectedDepartment(null)} size="sm">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back
              </Button>
              <div>
                <h1 className="text-2xl font-bold text-foreground">{dept.name} - Student Fines</h1>
                <p className="text-muted-foreground">{dept.fullName}</p>
              </div>
            </div>
          </div>

          {/* Session Filter */}
          <Card className="mb-6">
            <CardContent className="p-4">
              <div className="flex items-center gap-4">
                <Filter className="w-5 h-5 text-muted-foreground" />
                <div className="flex-1">
                  <label className="text-sm font-medium mb-2 block">Filter by Session</label>
                  <Select value={selectedSession} onValueChange={setSelectedSession}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select session" />
                    </SelectTrigger>
                    <SelectContent className="bg-background z-50">
                      <SelectItem value="all">All Sessions</SelectItem>
                      <SelectItem value="morning_in">Morning Time In</SelectItem>
                      <SelectItem value="morning_out">Morning Time Out</SelectItem>
                      <SelectItem value="afternoon_in">Afternoon Time In</SelectItem>
                      <SelectItem value="afternoon_out">Afternoon Time Out</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {selectedSession !== 'all' && (
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => setSelectedSession('all')}
                  >
                    Clear Filter
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Total Students</p>
                    <p className="text-2xl font-bold">{deptStudents.length}</p>
                  </div>
                  <Users className="w-8 h-8 text-primary" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Total Fines</p>
                    <p className="text-2xl font-bold">₱{totals.total.toLocaleString()}</p>
                  </div>
                  <PesoIcon className="w-8 h-8 text-primary" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Pending Fines</p>
                    <p className="text-2xl font-bold text-red-600">₱{totals.pending.toLocaleString()}</p>
                  </div>
                  <AlertTriangle className="w-8 h-8 text-red-600" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Paid Fines</p>
                    <p className="text-2xl font-bold text-green-600">₱{totals.paid.toLocaleString()}</p>
                  </div>
                  <PesoIcon className="w-8 h-8 text-green-600" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Fines List */}
          <Card>
            <CardHeader>
              <CardTitle>Student Fines ({deptFines.length})</CardTitle>
              <CardDescription>
                {selectedSession === 'all' 
                  ? `View all fines for students in ${dept.name}` 
                  : `Showing fines for ${getSessionName(selectedSession)} in ${dept.name}`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {deptFines.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-muted-foreground">
                    {selectedSession === 'all' 
                      ? 'No fines found for this department' 
                      : 'No fines found for this session'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {deptFines.map((fine) => (
                    <div 
                      key={fine.id} 
                      className={`border rounded-lg p-4 ${
                        fine.status === 'pending' ? 'border-orange-200 bg-orange-50' : 
                        fine.status === 'excused' ? 'border-blue-200 bg-blue-50' : 
                        'border-green-200 bg-green-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            <h4 className="font-semibold">{getStudentName(fine.studentId)}</h4>
                            <Badge variant={
                              fine.status === 'paid' ? 'default' : 
                              fine.status === 'excused' ? 'outline' : 
                              'destructive'
                            }>
                              {fine.status === 'paid' ? 'Paid' : 
                               fine.status === 'excused' ? 'Excused' : 
                               'Pending'}
                            </Badge>
                            {fine.sessionType && (
                              <Badge variant="secondary" className="text-xs">
                                {getSessionName(fine.sessionType)}
                                {fine.dayNumber && ` - Day ${fine.dayNumber}`}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground mb-1">
                            Event: {fine.eventTitle}
                          </p>
                          {fine.facilitatorName && (
                            <p className="text-sm text-muted-foreground mb-1">
                              Facilitator: {fine.facilitatorName}
                            </p>
                          )}
                          <p className="text-sm text-muted-foreground">
                            Due: {fine.dueDate ? new Date(fine.dueDate).toLocaleDateString() : 'N/A'}
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <p className="text-xl font-bold">₱{fine.fineAmount}</p>
                            <p className="text-sm text-muted-foreground">
                              {fine.createdAt?.toDate?.()?.toLocaleDateString() || 'N/A'}
                            </p>
                          </div>
                          {fine.status === 'pending' && canExcuseStudents && (
                            <Button
                              size="sm"
                              onClick={() => handleExcuseFine(fine)}
                              className="bg-blue-600 hover:bg-blue-700"
                            >
                              Excuse
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Excuse Student Dialog */}
          <Dialog open={excuseDialogOpen} onOpenChange={setExcuseDialogOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Excuse Student for Session</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                {selectedFine && (
                  <div className="p-4 bg-gray-50 rounded-lg space-y-2">
                    <p className="text-sm text-gray-600">
                      <strong>Student:</strong> {getStudentName(selectedFine.studentId)}
                    </p>
                    <p className="text-sm text-gray-600">
                      <strong>Event:</strong> {selectedFine.eventTitle}
                    </p>
                    {selectedFine.sessionType && (
                      <p className="text-sm text-gray-600">
                        <strong>Session:</strong> {getSessionName(selectedFine.sessionType)}
                        {selectedFine.dayNumber && ` (Day ${selectedFine.dayNumber})`}
                      </p>
                    )}
                    <p className="text-sm text-gray-600">
                      <strong>Fine Amount:</strong> ₱{selectedFine.fineAmount}
                    </p>
                    <p className="text-sm text-red-600 mt-2 font-medium">
                      This will clear the student's fine for this session only and mark them as excused.
                    </p>
                  </div>
                )}
                <div className="flex gap-2 justify-end">
                  <Button variant="outline" onClick={() => setExcuseDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={submitExcuseFine} className="bg-blue-600 hover:bg-blue-700">
                    Excuse Student
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-green-100 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-4">
            <Button variant="outline" onClick={onBack} size="sm">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Dashboard
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">Department Fines – Organized by Event</h1>
              <p className="text-muted-foreground">View student fines across all departments</p>
            </div>
          </div>
          
          {/* Search Student for Excuse Button */}
          {canExcuseStudents && (
            <Button
              onClick={() => setStudentSearchDialogOpen(true)}
              className="bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white shadow-lg"
            >
              <UserSearch className="w-4 h-4 mr-2" />
              Search Student for Excuse
            </Button>
          )}
        </div>

        {/* Search Section */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Search Students</CardTitle>
            <CardDescription>Search for specific students to view their fines</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
              <Input
                placeholder="Search by student name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>

            {searchQuery && (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {filteredStudents.map((student) => {
                  const studentFines = getStudentFines(student.id);
                  const totalFines = studentFines.reduce((sum, fine) => sum + fine.fineAmount, 0);
                  const pendingFines = studentFines.filter(f => f.status === 'pending').reduce((sum, fine) => sum + fine.fineAmount, 0);

                  return (
                    <div key={student.id} className="border rounded-lg p-3 flex items-center justify-between">
                      <div>
                        <h4 className="font-semibold">{student.name}</h4>
                        <p className="text-sm text-muted-foreground">{student.email}</p>
                        <p className="text-sm text-muted-foreground">
                          Department: {departments.find(d => d.id === student.departmentId)?.name || student.departmentId}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold">Total: ₱{totalFines}</p>
                        {pendingFines > 0 && (
                          <p className="text-sm text-red-600">Pending: ₱{pendingFines}</p>
                        )}
                        <p className="text-sm text-muted-foreground">{studentFines.length} fine(s)</p>
                      </div>
                    </div>
                  );
                })}

                {filteredStudents.length === 0 && (
                  <p className="text-center text-muted-foreground py-4">No students found matching your search</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Department Overview */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {departments.map((dept) => {
            const deptStudents = students.filter(s => s.departmentId === dept.id);
            const totals = departmentTotals[dept.id] || { total: 0, pending: 0, paid: 0 };
            const fines = departmentFines[dept.id] || [];

            return (
              <Card
                key={dept.id}
                className="cursor-pointer transition-all duration-200 hover:shadow-lg border-2 hover:border-primary group"
                onClick={() => setSelectedDepartment(dept.id)}
              >
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    {dept.name}
                    <PesoIcon className="w-5 h-5 text-primary" />
                  </CardTitle>
                  <CardDescription>{dept.fullName}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">Students:</span>
                      <span className="font-semibold">{deptStudents.length}</span>
                    </div>
                    
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">Total Fines:</span>
                      <span className="font-semibold">₱{totals.total.toLocaleString()}</span>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-sm text-red-600">Pending:</span>
                      <span className="font-semibold text-red-600">₱{totals.pending.toLocaleString()}</span>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-sm text-green-600">Paid:</span>
                      <span className="font-semibold text-green-600">₱{totals.paid.toLocaleString()}</span>
                    </div>

                    <div className="pt-2 border-t">
                      <div className="flex justify-between">
                        <span className="text-sm text-muted-foreground">Fine Records:</span>
                        <span className="font-semibold">{fines.length}</span>
                      </div>
                    </div>
                  </div>

                  <Button className="w-full mt-4" variant="outline">
                    View Details
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Student Search Dialog */}
        <Dialog open={studentSearchDialogOpen} onOpenChange={setStudentSearchDialogOpen}>
          <DialogContent className="sm:max-w-3xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Search Student for Excuse</DialogTitle>
              <DialogDescription>
                Search for a student to view their absence summary and excuse options
              </DialogDescription>
            </DialogHeader>
            
            <div className="space-y-4">
              {/* Search Input */}
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
                  <Input
                    placeholder="Enter student name..."
                    value={studentSearchQuery}
                    onChange={(e) => setStudentSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearchStudent()}
                    className="pl-10"
                  />
                </div>
                <Button onClick={handleSearchStudent}>Search</Button>
              </div>

              {/* Student Absence Summary */}
              {loadingSummary && (
                <div className="text-center py-8">
                  <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                  <p className="text-muted-foreground">Loading absence summary...</p>
                </div>
              )}

              {!loadingSummary && selectedStudentForExcuse && (
                <div className="space-y-4">
                  {/* Student Info */}
                  <Card className="bg-gradient-to-br from-blue-50 to-indigo-50 border-blue-200">
                    <CardContent className="p-4">
                      <h3 className="font-bold text-lg mb-1">{selectedStudentForExcuse.name}</h3>
                      <p className="text-sm text-muted-foreground">{selectedStudentForExcuse.email}</p>
                      <p className="text-sm text-muted-foreground">
                        Department: {departments.find(d => d.id === selectedStudentForExcuse.departmentId)?.name}
                      </p>
                    </CardContent>
                  </Card>

                  {/* Absence Summary by Event */}
                  {studentAbsenceSummary.length === 0 ? (
                    <div className="text-center py-8 border rounded-lg bg-green-50">
                      <p className="text-green-700 font-medium">No absences found for this student</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <h4 className="font-semibold text-sm text-muted-foreground uppercase">Absence Summary by Event</h4>
                      {studentAbsenceSummary.map((eventSummary) => (
                        <Card key={eventSummary.eventId} className="border-l-4 border-l-orange-500">
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between mb-3">
                              <div>
                                <h4 className="font-bold text-base">{eventSummary.eventTitle}</h4>
                                <p className="text-sm text-muted-foreground mt-1">
                                  Total: {eventSummary.totalAbsences} absences
                                  {eventSummary.pendingAbsences > 0 && (
                                    <span className="text-red-600 ml-2">
                                      ({eventSummary.pendingAbsences} pending)
                                    </span>
                                  )}
                                  {eventSummary.excusedAbsences > 0 && (
                                    <span className="text-blue-600 ml-2">
                                      ({eventSummary.excusedAbsences} excused)
                                    </span>
                                  )}
                                </p>
                              </div>
                              
                              {eventSummary.pendingAbsences > 0 && (
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    setSelectedExcuseData({
                                      eventId: eventSummary.eventId,
                                      eventTitle: eventSummary.eventTitle,
                                    });
                                    setExcuseEventDialogOpen(true);
                                  }}
                                  className="bg-purple-600 hover:bg-purple-700"
                                >
                                  Excuse Entire Event
                                </Button>
                              )}
                            </div>

                            {/* Days Breakdown */}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
                              {Object.entries(eventSummary.daysSummary).map(([day, data]: [string, any]) => (
                                <div
                                  key={day}
                                  className={`border rounded-lg p-3 ${
                                    data.pending > 0 ? 'bg-red-50 border-red-200' : 'bg-blue-50 border-blue-200'
                                  }`}
                                >
                                  <p className="text-xs text-muted-foreground mb-1">Day {day}</p>
                                  <p className="font-bold text-lg">{data.total} absence{data.total !== 1 ? 's' : ''}</p>
                                  <div className="flex gap-2 mt-2">
                                    {data.pending > 0 && (
                                      <Badge variant="destructive" className="text-xs">
                                        {data.pending} pending
                                      </Badge>
                                    )}
                                    {data.excused > 0 && (
                                      <Badge variant="outline" className="text-xs">
                                        {data.excused} excused
                                      </Badge>
                                    )}
                                  </div>
                                  
                                  {data.pending > 0 && (
                                    <Button
                                      size="sm"
                                      className="w-full mt-2 text-xs h-7"
                                      onClick={() => {
                                        setSelectedExcuseData({
                                          eventId: eventSummary.eventId,
                                          eventTitle: eventSummary.eventTitle,
                                          dayNumber: parseInt(day),
                                        });
                                        setExcuseDayDialogOpen(true);
                                      }}
                                    >
                                      Excuse Day
                                    </Button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Excuse Entire Day Dialog */}
        <Dialog open={excuseDayDialogOpen} onOpenChange={setExcuseDayDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Excuse Entire Day</DialogTitle>
              <DialogDescription>
                This will excuse all absences for this specific day
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {selectedExcuseData && selectedStudentForExcuse && (
                <div className="p-4 bg-orange-50 rounded-lg space-y-2 border border-orange-200">
                  <p className="text-sm">
                    <strong>Student:</strong> {selectedStudentForExcuse.name}
                  </p>
                  <p className="text-sm">
                    <strong>Event:</strong> {selectedExcuseData.eventTitle}
                  </p>
                  <p className="text-sm">
                    <strong>Day:</strong> Day {selectedExcuseData.dayNumber}
                  </p>
                  <p className="text-sm text-orange-700 mt-3 font-medium">
                    ⚠️ This will excuse all session absences for Day {selectedExcuseData.dayNumber} and clear related fines.
                  </p>
                </div>
              )}
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => setExcuseDayDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleExcuseEntireDay} className="bg-blue-600 hover:bg-blue-700">
                  Confirm Excuse Day
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Excuse Entire Event Dialog */}
        <Dialog open={excuseEventDialogOpen} onOpenChange={setExcuseEventDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Excuse Entire Event</DialogTitle>
              <DialogDescription>
                This will excuse ALL absences across all days of this event
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {selectedExcuseData && selectedStudentForExcuse && (
                <div className="p-4 bg-purple-50 rounded-lg space-y-2 border border-purple-200">
                  <p className="text-sm">
                    <strong>Student:</strong> {selectedStudentForExcuse.name}
                  </p>
                  <p className="text-sm">
                    <strong>Event:</strong> {selectedExcuseData.eventTitle}
                  </p>
                  <p className="text-sm text-purple-700 mt-3 font-medium">
                    ⚠️ This will excuse ALL absences for every day of this event and clear all related fines.
                  </p>
                </div>
              )}
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => setExcuseEventDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleExcuseEntireEvent} className="bg-purple-600 hover:bg-purple-700">
                  Confirm Excuse Event
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};