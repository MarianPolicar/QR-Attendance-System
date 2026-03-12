import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Loader2, Search, CheckCircle } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import { collection, query, where, getDocs, updateDoc, doc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useToast } from './ui/use-toast';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';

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

interface StudentWithFines {
  studentId: string;
  studentName: string;
  studentSchoolId: string;
  fines: StudentFine[];
  totalPendingFines: number;
}

interface StudentFinesManagementProps {
  departmentId: number;
}

export const StudentFinesManagement = ({ departmentId }: StudentFinesManagementProps) => {
  const [studentsWithFines, setStudentsWithFines] = useState<StudentWithFines[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const { toast } = useToast();
  const [confirmPayAllOpen, setConfirmPayAllOpen] = useState(false);
  const [selectedStudentIdForPayAll, setSelectedStudentIdForPayAll] = useState<string | null>(null);

  useEffect(() => {
    fetchStudentFines();
  }, [departmentId]);

  const fetchStudentFines = async () => {
    setLoading(true);
    try {
      // Get all students in this department
      const studentsQuery = query(
        collection(db, 'studentAccounts'),
        where('departmentId', '==', departmentId)
      );
      const studentsSnapshot = await getDocs(studentsQuery);
      const departmentStudentIds = studentsSnapshot.docs.map(doc => doc.id);

      if (departmentStudentIds.length === 0) {
        setStudentsWithFines([]);
        setLoading(false);
        return;
      }

      // Get fines for these students
      const allFines: StudentFine[] = [];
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
          const studentDoc = studentsSnapshot.docs.find(doc => doc.id === fineData.studentId);
          const studentData = studentDoc?.data();

          allFines.push({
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

      // Group fines by student
      const studentsMap = new Map<string, StudentWithFines>();
      
      allFines.forEach(fine => {
        if (!studentsMap.has(fine.studentId)) {
          studentsMap.set(fine.studentId, {
            studentId: fine.studentId,
            studentName: fine.studentName,
            studentSchoolId: fine.studentSchoolId,
            fines: [],
            totalPendingFines: 0
          });
        }
        
        const student = studentsMap.get(fine.studentId)!;
        student.fines.push(fine);
        if (fine.status === 'pending') {
          student.totalPendingFines += fine.fineAmount;
        }
      });

      setStudentsWithFines(Array.from(studentsMap.values()));
    } catch (error) {
      console.error('Error fetching student fines:', error);
      toast({
        title: "Error",
        description: "Failed to fetch student fines. Please try again.",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePayAllFines = (studentId: string) => {
    setSelectedStudentIdForPayAll(studentId);
    setConfirmPayAllOpen(true);
  };

  const confirmPayAllFines = async () => {
    if (!selectedStudentIdForPayAll) return;
    
    try {
      const student = studentsWithFines.find(s => s.studentId === selectedStudentIdForPayAll);
      if (!student) {
        setConfirmPayAllOpen(false);
        setSelectedStudentIdForPayAll(null);
        return;
      }

      const pendingFines = student.fines.filter(f => f.status === 'pending');
      
      if (pendingFines.length === 0) {
        toast({
          title: "No Pending Fines",
          description: "This student has no pending fines to pay.",
          variant: "default"
        });
        setConfirmPayAllOpen(false);
        setSelectedStudentIdForPayAll(null);
        return;
      }

      // Use batch write for efficiency
      const batch = writeBatch(db);
      pendingFines.forEach(fine => {
        const fineRef = doc(db, 'studentFines', fine.id);
        batch.update(fineRef, {
          status: 'paid',
          paidAt: new Date().toISOString()
        });
      });

      await batch.commit();

      // Update local state
      setStudentsWithFines(prev => 
        prev.map(s => {
          if (s.studentId === selectedStudentIdForPayAll) {
            return {
              ...s,
              fines: s.fines.map(f => 
                f.status === 'pending' ? { ...f, status: 'paid' as const } : f
              ),
              totalPendingFines: 0
            };
          }
          return s;
        })
      );

      toast({
        title: "Success",
        description: `All pending fines for ${student.studentName} have been marked as paid.`,
        variant: "default"
      });
    } catch (error) {
      console.error('Error paying all fines:', error);
      toast({
        title: "Error",
        description: "Failed to pay all fines. Please try again.",
        variant: "destructive"
      });
    } finally {
      setConfirmPayAllOpen(false);
      setSelectedStudentIdForPayAll(null);
    }
  };

  const filteredStudents = studentsWithFines.filter(student => {
    const searchLower = searchTerm.toLowerCase();
    
    // Safely convert to strings, handling null/undefined cases
    const studentName = String(student.studentName || '').toLowerCase();
    const studentSchoolId = String(student.studentSchoolId || '').toLowerCase();
    
    return (
      studentName.includes(searchLower) ||
      studentSchoolId.includes(searchLower)
    );
  });

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case 'pending':
        return 'destructive';
      case 'paid':
        return 'default';
      case 'excused':
        return 'secondary';
      default:
        return 'outline';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-foreground">Student Fines Management</h2>
        <p className="text-muted-foreground">Manage and track student fines by individual student</p>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
        <Input
          placeholder="Search by student name or ID..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-10"
        />
      </div>

      {/* Students List */}
      {filteredStudents.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <PesoIcon className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">
              {searchTerm ? 'No students found matching your search.' : 'No students with fines found.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredStudents.map(student => (
            <Card key={student.studentId} className="overflow-hidden transition-all hover:shadow-md">
              <Collapsible
                open={expandedStudentId === student.studentId}
                onOpenChange={(open) => setExpandedStudentId(open ? student.studentId : null)}
              >
                <CollapsibleTrigger asChild>
                  <div className="cursor-pointer">
                    <CardHeader className="hover:bg-accent/50 transition-colors">
                      <div className="flex items-center justify-between">
                        <div className="flex-1">
                          <CardTitle className="text-lg">{student.studentName}</CardTitle>
                          <p className="text-sm text-muted-foreground mt-1">
                            School ID: {student.studentSchoolId}
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <p className="text-xs text-muted-foreground">Total Pending Fines</p>
                            <p className="text-xl font-bold text-destructive">
                              ₱{student.totalPendingFines.toLocaleString()}
                            </p>
                          </div>
                          <Button variant="ghost" size="sm">
                            {expandedStudentId === student.studentId ? 'Hide Details' : 'View Details'}
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                  </div>
                </CollapsibleTrigger>

                <CollapsibleContent className="animate-accordion-down">
                  <CardContent className="pt-0 pb-6">
                    {/* Fines Table */}
                    <div className="overflow-x-auto mb-4">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b">
                            <th className="text-left p-3 font-semibold">Event Name</th>
                            <th className="text-left p-3 font-semibold">Amount</th>
                            <th className="text-left p-3 font-semibold">Status</th>
                            <th className="text-left p-3 font-semibold">Due Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {student.fines.map(fine => (
                            <tr key={fine.id} className="border-b hover:bg-accent/30 transition-colors">
                              <td className="p-3">{fine.eventTitle}</td>
                              <td className="p-3 font-semibold">₱{fine.fineAmount.toLocaleString()}</td>
                              <td className="p-3">
                                <Badge variant={getStatusBadgeVariant(fine.status)}>
                                  {fine.status.charAt(0).toUpperCase() + fine.status.slice(1)}
                                </Badge>
                              </td>
                              <td className="p-3">{new Date(fine.dueDate).toLocaleDateString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Total Summary and Pay All Button */}
                    <div className="flex items-center justify-between pt-4 border-t">
                      <div>
                        <p className="text-sm text-muted-foreground">Total Pending Fines</p>
                        <p className="text-2xl font-bold text-destructive">
                          ₱{student.totalPendingFines.toLocaleString()}
                        </p>
                      </div>
                      {student.totalPendingFines > 0 && (
                        <Button
                          onClick={() => handlePayAllFines(student.studentId)}
                          className="flex items-center gap-2"
                        >
                          <CheckCircle className="h-4 w-4" />
                          Pay All Fines
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>
          ))}
        </div>
      )}

      {/* Confirmation Dialog for Pay All Fines */}
      <AlertDialog open={confirmPayAllOpen} onOpenChange={setConfirmPayAllOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Payment</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to mark all as paid?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmPayAllFines}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
