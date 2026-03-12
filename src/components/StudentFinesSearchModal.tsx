import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Search, Printer, X, CheckCircle, XCircle, AlertTriangle, DollarSign } from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getDepartmentFines } from '../services/firebaseService';

interface StudentAccount {
  uid: string;
  name: string;
  email: string;
  schoolId: string;
  departmentId: number;
}

interface StudentFine {
  id?: string;
  studentId: string;
  eventId: string;
  eventTitle?: string;
  fineAmount: number;
  status: 'pending' | 'paid' | 'excused';
  createdAt: any;
  sessionType?: string;
  dayNumber?: number;
  reason?: string;
}

interface AttendanceRecord {
  id: string;
  studentId: string;
  eventId: string;
  status: 'present' | 'absent';
  checkInTime: any;
  sessionType?: string;
  dayNumber?: number;
  isExcused?: boolean;
}

interface Event {
  id: string;
  title: string;
  date: string;
  fineAmount?: number;
}

interface StudentFinesSearchModalProps {
  open: boolean;
  onClose: () => void;
  departmentId: number;
  departmentName: string;
}

const getDepartmentName = (deptId: number) => {
  if (deptId === 1) return 'CECE';
  if (deptId === 2) return 'CBA';
  if (deptId === 3) return 'CTELAN';
  return 'Unknown';
};

export const StudentFinesSearchModal: React.FC<StudentFinesSearchModalProps> = ({
  open,
  onClose,
  departmentId,
  departmentName
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<StudentAccount | null>(null);
  const [studentFines, setStudentFines] = useState<StudentFine[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && departmentId) {
      fetchStudents();
      fetchEvents();
    }
  }, [open, departmentId]);

  const fetchStudents = async () => {
    try {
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
    } catch (error) {
      console.error('Error fetching students:', error);
    }
  };

  const fetchEvents = async () => {
    try {
      const eventsSnapshot = await getDocs(collection(db, 'events'));
      const eventsData: Event[] = [];
      eventsSnapshot.forEach((doc) => {
        eventsData.push({
          id: doc.id,
          ...doc.data()
        } as Event);
      });
      setEvents(eventsData);
    } catch (error) {
      console.error('Error fetching events:', error);
    }
  };

  const fetchStudentDetails = async (student: StudentAccount) => {
    try {
      setLoading(true);
      setSelectedStudent(student);

      const fines = await getDepartmentFines([student.uid]);
      const studentFinesData = fines.filter(f => f.studentId === student.uid);
      
      const enrichedFines = studentFinesData.map(fine => ({
        ...fine,
        eventTitle: events.find(e => e.id === fine.eventId)?.title || 'Unknown Event'
      }));
      
      setStudentFines(enrichedFines);

      const attendanceSnapshot = await getDocs(
        query(collection(db, 'attendance'), where('studentId', '==', student.uid))
      );
      
      const attendanceData: AttendanceRecord[] = [];
      attendanceSnapshot.forEach((doc) => {
        attendanceData.push({
          id: doc.id,
          ...doc.data()
        } as AttendanceRecord);
      });
      
      setAttendanceRecords(attendanceData);
    } catch (error) {
      console.error('Error fetching student details:', error);
    } finally {
      setLoading(false);
    }
  };

  const handlePrintStudent = () => {
    if (!selectedStudent) return;

    const pendingFines = studentFines.filter(f => f.status === 'pending');
    const excusedFines = studentFines.filter(f => f.status === 'excused');
    const paidFines = studentFines.filter(f => f.status === 'paid');
    const totalPendingAmount = pendingFines.reduce((sum, f) => sum + f.fineAmount, 0);
    
    const timesPresent = attendanceRecords.filter(a => a.status === 'present').length;
    const timesAbsent = pendingFines.length;

    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Student Fines Report - ${selectedStudent.name}</title>
          <meta charset="UTF-8">
          <style>
            @media print {
              @page { 
                size: 58mm auto;
                margin: 0;
              }
              body { margin: 0; }
            }
            * {
              margin: 0;
              padding: 0;
              box-sizing: border-box;
            }
            body {
              font-family: Arial, 'Helvetica Neue', sans-serif;
              font-size: 11px;
              line-height: 1.4;
              color: #000;
              background: #fff;
              width: 100%;
              padding: 6px;
              font-weight: bold;
              -webkit-text-stroke: 0.2px black;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .center {
              text-align: center;
            }
            .extra-bold {
              font-weight: 900;
              -webkit-text-stroke: 0.4px black;
            }
            .divider {
              border-top: 1px dashed #000;
              margin: 5px 0;
            }
            .line {
              margin: 3px 0;
              display: flex;
              justify-content: space-between;
              align-items: center;
              line-height: 1.5;
              font-weight: bold;
              -webkit-text-stroke: 0.2px black;
            }
            .two-col {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              margin: 2px 0;
            }
            .two-col .left {
              flex: 1;
              padding-right: 6px;
              font-weight: bold;
              -webkit-text-stroke: 0.2px black;
            }
            .two-col .right {
              flex-shrink: 0;
              text-align: right;
              min-width: 50px;
              font-weight: bold;
              -webkit-text-stroke: 0.2px black;
            }
            .right {
              text-align: right;
            }
            .logo {
              font-size: 18px;
              font-weight: 900;
              letter-spacing: 3px;
              margin: 3px 0;
              -webkit-text-stroke: 0.5px black;
            }
            .header {
              font-size: 12px;
              font-weight: 900;
              margin: 2px 0;
              -webkit-text-stroke: 0.4px black;
            }
            .section-title {
              font-weight: 900;
              font-size: 11px;
              margin: 6px 0 3px 0;
              text-transform: uppercase;
              -webkit-text-stroke: 0.4px black;
            }
            .fine-item {
              font-size: 10px;
              margin: 2px 0;
              word-wrap: break-word;
              line-height: 1.4;
              font-weight: bold;
              -webkit-text-stroke: 0.2px black;
            }
            .label {
              font-weight: 900;
              -webkit-text-stroke: 0.4px black;
            }
            .info-section {
              margin: 5px 0;
            }
            .footer {
              margin-top: 6px;
              font-size: 10px;
              font-weight: bold;
              -webkit-text-stroke: 0.2px black;
            }
          </style>
        </head>
        <body>
          <div class="center logo">NDKC</div>
          <div class="center header extra-bold">NDKC - OSA</div>
          <div class="center header extra-bold">STUDENT FINES REPORT</div>
          <div class="divider"></div>
          
          <div class="info-section">
            <div class="line">
              <span class="label extra-bold">Name:</span>
              <span>${selectedStudent.name.toUpperCase()}</span>
            </div>
            <div class="line">
              <span class="label extra-bold">ID:</span>
              <span>${selectedStudent.schoolId}</span>
            </div>
            <div class="line">
              <span class="label extra-bold">Dept:</span>
              <span>${getDepartmentName(departmentId)}</span>
            </div>
          </div>
          <div class="divider"></div>
          
          <div class="section-title extra-bold">Attendance Summary</div>
          <div class="info-section">
            <div class="line">
              <span>Present:</span>
              <span>${timesPresent}</span>
            </div>
            <div class="line">
              <span>Absent:</span>
              <span>${timesAbsent}</span>
            </div>
          </div>
          <div class="divider"></div>
          
          <div class="section-title extra-bold">Pending Fines</div>
          <div class="line" style="margin: 6px 0;">
            <span class="extra-bold">Total:</span>
            <span class="extra-bold">P${totalPendingAmount.toFixed(2)}</span>
          </div>
          ${pendingFines.length === 0 ? '<div class="line" style="text-align: center; font-style: italic;">No pending fines</div>' : ''}
          ${pendingFines.map(fine => {
            const sessionInfo = fine.sessionType || '';
            const eventTitle = fine.eventTitle || 'Unknown Event';
            const description = `${sessionInfo}${sessionInfo && eventTitle ? ' - ' : ''}${eventTitle}`;
            return `<div class="two-col fine-item">
              <div class="left">${description}</div>
              <div class="right">P${fine.fineAmount.toFixed(2)}</div>
            </div>`;
          }).join('')}
          ${pendingFines.length > 0 ? '<div class="divider"></div>' : ''}
          
          ${excusedFines.length > 0 ? `
            <div class="section-title extra-bold">Excused Fines</div>
            ${excusedFines[0]?.reason ? `<div class="line" style="font-style: italic; font-size: 10px; margin-bottom: 4px;">${excusedFines[0].reason}</div>` : ''}
            ${excusedFines.map(fine => {
              const sessionInfo = fine.sessionType || '';
              const eventTitle = fine.eventTitle || 'Unknown Event';
              const description = `${sessionInfo}${sessionInfo && eventTitle ? ' - ' : ''}${eventTitle}`;
              return `<div class="two-col fine-item">
                <div class="left">${description}</div>
                <div class="right">P${fine.fineAmount.toFixed(2)}</div>
              </div>`;
            }).join('')}
            <div class="divider"></div>
          ` : ''}
          
          ${paidFines.length > 0 ? `
            <div class="section-title extra-bold">Paid Fines</div>
            ${paidFines.map(fine => {
              const sessionInfo = fine.sessionType || '';
              const eventTitle = fine.eventTitle || 'Unknown Event';
              const description = `${sessionInfo}${sessionInfo && eventTitle ? ' - ' : ''}${eventTitle}`;
              return `<div class="two-col fine-item">
                <div class="left">${description}</div>
                <div class="right">P${fine.fineAmount.toFixed(2)}</div>
              </div>`;
            }).join('')}
            <div class="divider"></div>
          ` : ''}
          
          <div class="footer">
            <div class="center" style="margin: 6px 0;">${new Date().toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'short', 
              day: 'numeric'
            })}</div>
            <div class="center extra-bold">NDKC Attendance System</div>
          </div>
          <div class="divider"></div>
        </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.onload = () => {
      printWindow.print();
    };
  };

  const filteredStudents = students.filter(student =>
    student.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    student.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (student.schoolId && String(student.schoolId).toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleBack = () => {
    setSelectedStudent(null);
    setStudentFines([]);
    setAttendanceRecords([]);
    setSearchTerm('');
  };

  const handleClose = () => {
    handleBack();
    onClose();
  };

  const pendingFines = studentFines.filter(f => f.status === 'pending');
  const excusedFines = studentFines.filter(f => f.status === 'excused');
  const totalPendingAmount = pendingFines.reduce((sum, f) => sum + f.fineAmount, 0);
  const timesPresent = attendanceRecords.filter(a => a.status === 'present').length;
  const timesAbsent = pendingFines.length;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle>
              {selectedStudent ? `${selectedStudent.name}'s Fines` : `${departmentName} - Student Search`}
            </DialogTitle>
            {selectedStudent && (
              <Button variant="outline" size="sm" onClick={handleBack}>
                <X className="h-4 w-4 mr-2" />
                Back to Search
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto">
          {!selectedStudent ? (
            <div className="space-y-4 p-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Search by name, ID, or department..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                  autoFocus
                />
              </div>

              {searchTerm ? (
                <div className="space-y-2 max-h-[500px] overflow-y-auto">
                  {filteredStudents.length > 0 ? (
                    filteredStudents.map(student => (
                      <Card
                        key={student.uid}
                        className="cursor-pointer hover:shadow-md hover:border-primary/50 transition-all"
                        onClick={() => fetchStudentDetails(student)}
                      >
                        <CardContent className="p-4">
                          <div className="flex justify-between items-start">
                            <div>
                              <p className="font-semibold text-foreground text-lg">{student.name}</p>
                              <p className="text-sm text-muted-foreground">ID: {student.schoolId}</p>
                              <p className="text-sm text-muted-foreground">{student.email}</p>
                            </div>
                            <Badge variant="outline">
                              {getDepartmentName(student.departmentId)}
                            </Badge>
                          </div>
                        </CardContent>
                      </Card>
                    ))
                  ) : (
                    <div className="text-center py-12">
                      <Search className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                      <p className="text-muted-foreground">
                        No students found matching your search.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-12">
                  <Search className="h-16 w-16 text-muted-foreground mx-auto mb-4 opacity-50" />
                  <p className="text-muted-foreground text-lg">
                    Start typing to search for a student
                  </p>
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="text-center">
                <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                <p className="text-muted-foreground">Loading student details...</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4 p-1">
              <Card className="border-2">
                <CardContent className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-2xl font-bold text-foreground">{selectedStudent.name}</h3>
                      <p className="text-muted-foreground">ID: {selectedStudent.schoolId}</p>
                      <p className="text-sm text-muted-foreground">{selectedStudent.email}</p>
                      <Badge className="mt-2" variant="outline">
                        {getDepartmentName(departmentId)}
                      </Badge>
                    </div>
                    <Button onClick={handlePrintStudent} className="gap-2">
                      <Printer className="h-4 w-4" />
                      Print Receipt
                    </Button>
                  </div>

                  <div className="grid grid-cols-3 gap-4 mt-6">
                    <div className="text-center p-4 bg-green-50 dark:bg-green-950 rounded-lg">
                      <CheckCircle className="h-6 w-6 text-green-600 mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">Present</p>
                      <p className="text-2xl font-bold text-green-600">{timesPresent}</p>
                    </div>
                    <div className="text-center p-4 bg-orange-50 dark:bg-orange-950 rounded-lg">
                      <XCircle className="h-6 w-6 text-orange-600 mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">Absent</p>
                      <p className="text-2xl font-bold text-orange-600">{timesAbsent}</p>
                    </div>
                    <div className="text-center p-4 bg-red-50 dark:bg-red-950 rounded-lg">
                      <DollarSign className="h-6 w-6 text-red-600 mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">Pending</p>
                      <p className="text-2xl font-bold text-red-600">₱{totalPendingAmount.toLocaleString()}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {pendingFines.length > 0 && (
                <Card>
                  <CardContent className="p-6">
                    <div className="flex items-center gap-2 mb-4">
                      <AlertTriangle className="h-5 w-5 text-red-600" />
                      <h4 className="text-lg font-bold text-foreground">Pending Fines ({pendingFines.length})</h4>
                    </div>
                    <div className="space-y-3">
                      {pendingFines.map((fine, index) => (
                        <div key={fine.id || index} className="flex justify-between items-start p-3 bg-red-50 dark:bg-red-950 rounded-lg">
                          <div>
                            <p className="font-semibold text-foreground">{fine.eventTitle}</p>
                            <p className="text-sm text-muted-foreground">
                              {fine.sessionType || 'N/A'}
                              {fine.dayNumber && ` - Day ${fine.dayNumber}`}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {fine.createdAt?.toDate?.()?.toLocaleDateString() || 'N/A'}
                            </p>
                          </div>
                          <Badge variant="destructive" className="text-lg px-3 py-1">
                            ₱{fine.fineAmount.toLocaleString()}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {excusedFines.length > 0 && (
                <Card>
                  <CardContent className="p-6">
                    <div className="flex items-center gap-2 mb-4">
                      <CheckCircle className="h-5 w-5 text-green-600" />
                      <h4 className="text-lg font-bold text-foreground">Excused Fines ({excusedFines.length})</h4>
                    </div>
                    <div className="space-y-3">
                      {excusedFines.map((fine, index) => (
                        <div key={fine.id || index} className="flex justify-between items-start p-3 bg-green-50 dark:bg-green-950 rounded-lg">
                          <div>
                            <p className="font-semibold text-foreground">{fine.eventTitle}</p>
                            <p className="text-sm text-muted-foreground">
                              {fine.sessionType || 'N/A'}
                              {fine.dayNumber && ` - Day ${fine.dayNumber}`}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {fine.createdAt?.toDate?.()?.toLocaleDateString() || 'N/A'}
                            </p>
                          </div>
                          <Badge variant="outline" className="text-sm px-3 py-1">
                            ₱{fine.fineAmount.toLocaleString()}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {pendingFines.length === 0 && excusedFines.length === 0 && (
                <Card>
                  <CardContent className="p-12 text-center">
                    <CheckCircle className="h-16 w-16 text-green-500 mx-auto mb-4" />
                    <p className="text-lg font-semibold text-foreground">No Fines Recorded</p>
                    <p className="text-muted-foreground mt-2">This student has no pending or excused fines.</p>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
