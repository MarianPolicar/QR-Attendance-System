import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Printer, Search } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface Student {
  id: string;
  name: string;
  email: string;
  studentId: string;
  totalTimeIn: number;
  totalTimeOut: number;
  totalFines: number;
  departmentId?: number;
  status?: 'Active' | 'Inactive';
}

interface StudentFine {
  id?: string;
  studentId: string;
  eventId: string;
  fineAmount: number;
  status: 'pending' | 'paid' | 'excused';
  createdAt: any;
  recordedByName?: string;
  dayNumber?: number;
  sessionType?: string;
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

interface ExcusedAttendance {
  id?: string;
  eventId: string;
  studentId: string;
  sessionType?: string;
  dayNumber?: number;
  reason?: string;
}

interface PrintReportsProps {
  students: Student[];
  departmentFines: StudentFine[];
  attendanceRecords: AttendanceRecord[];
  eventMap: { [key: string]: any };
  excusedAttendance: ExcusedAttendance[];
}

const getDepartmentName = (deptId?: number) => {
  if (deptId === 1) return 'CECE';
  if (deptId === 2) return 'CBA';
  if (deptId === 3) return 'CTELAN';
  return 'Unknown';
};

const PrintHeader: React.FC = () => (
  <div className="flex flex-col items-center mb-8 pb-6 border-b-2 border-gray-800">
    <img 
      src="/lovable-uploads/NDKC.png" 
      alt="NDKC Logo" 
      className="h-24 w-24 mb-4"
    />
    <h1 className="text-2xl font-bold text-gray-900">
      Notre Dame of Kidapawan College
    </h1>
    <h2 className="text-xl font-semibold text-gray-700 mt-2">
      Office of Student Affairs (OSA)
    </h2>
  </div>
);

export const PrintAttendanceSummary: React.FC<PrintReportsProps> = ({ 
  students, 
  attendanceRecords,
  excusedAttendance
}) => {
  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const departments = [
      { id: 1, name: 'CECE' },
      { id: 2, name: 'CBA' },
      { id: 3, name: 'CTELAN' }
    ];

    const summaryData = departments.map(dept => {
      const deptStudents = students.filter(s => Number(s.departmentId) === dept.id);
      const totalPresent = deptStudents.reduce((sum, s) => sum + s.totalTimeIn, 0);
      const totalAbsent = deptStudents.reduce((sum, s) => sum + s.totalTimeOut, 0);

      return {
        department: dept.name,
        totalStudents: deptStudents.length,
        totalPresent,
        totalAbsent
      };
    });

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Attendance Summary per College</title>
          <style>
            @media print {
              @page { margin: 1in; }
              body { margin: 0; }
            }
            body {
              font-family: 'Times New Roman', serif;
              color: #000;
              background: #fff;
              padding: 20px;
            }
            .header {
              text-align: center;
              margin-bottom: 40px;
              padding-bottom: 20px;
              border-bottom: 3px solid #000;
            }
            .logo {
              width: 100px;
              height: 100px;
              margin: 0 auto 20px;
            }
            h1 {
              font-size: 24px;
              margin: 10px 0;
              font-weight: bold;
            }
            h2 {
              font-size: 20px;
              margin: 10px 0;
              font-weight: 600;
            }
            h3 {
              font-size: 18px;
              margin: 30px 0 20px;
              text-align: center;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 20px 0;
            }
            th, td {
              border: 1px solid #000;
              padding: 12px;
              text-align: left;
            }
            th {
              background-color: #f0f0f0;
              font-weight: bold;
            }
            .footer {
              margin-top: 50px;
              font-size: 12px;
              text-align: center;
            }
            .date {
              text-align: right;
              margin-top: 30px;
              font-size: 14px;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <img src="/lovable-uploads/NDKC.png" alt="NDKC Logo" class="logo" />
            <h1>Notre Dame of Kidapawan College</h1>
            <h2>Office of Student Affairs (OSA)</h2>
          </div>
          
          <h3>Attendance Summary per College</h3>
          
          <table>
            <thead>
              <tr>
                <th>Department</th>
                <th>Total Students</th>
                <th>Total Present</th>
                <th>Total Absent</th>
              </tr>
            </thead>
            <tbody>
              ${summaryData.map(data => `
                <tr>
                  <td><strong>${data.department}</strong></td>
                  <td>${data.totalStudents}</td>
                  <td>${data.totalPresent}</td>
                  <td>${data.totalAbsent}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          
          <div class="date">
            <p>Generated on: ${new Date().toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'long', 
              day: 'numeric' 
            })}</p>
          </div>
          
          <div class="footer">
            <p>This is a computer-generated report from the NDKC Attendance System</p>
          </div>
        </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.onload = () => {
      printWindow.print();
    };
  };

  return (
    <Button onClick={handlePrint} variant="outline" className="gap-2">
      <Printer className="h-4 w-4" />
      Print Attendance Summary per College
    </Button>
  );
};

export const PrintFinesSummary: React.FC<PrintReportsProps> = ({ 
  students, 
  departmentFines 
}) => {
  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const departments = [
      { id: 1, name: 'CECE' },
      { id: 2, name: 'CBA' },
      { id: 3, name: 'CTELAN' }
    ];

    const finesData = departments.map(dept => {
      const deptStudents = students.filter(s => Number(s.departmentId) === dept.id);
      const deptStudentIds = deptStudents.map(s => s.id);
      const deptFines = departmentFines.filter(f => deptStudentIds.includes(f.studentId));

      const studentFinesList = deptStudents
        .map(student => {
          const studentFines = deptFines.filter(f => f.studentId === student.id);
          const totalAmount = studentFines.reduce((sum, f) => sum + f.fineAmount, 0);
          const pendingCount = studentFines.filter(f => f.status === 'pending').length;
          const paidCount = studentFines.filter(f => f.status === 'paid').length;

          return {
            name: student.name,
            studentId: student.studentId,
            totalAmount,
            pendingCount,
            paidCount,
            status: pendingCount > 0 ? 'Pending' : 'Paid'
          };
        })
        .filter(s => s.totalAmount > 0)
        .sort((a, b) => b.totalAmount - a.totalAmount);

      return { department: dept.name, students: studentFinesList };
    });

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Fines Summary per College</title>
          <style>
            @media print {
              @page { margin: 1in; }
              body { margin: 0; }
            }
            body {
              font-family: 'Times New Roman', serif;
              color: #000;
              background: #fff;
              padding: 20px;
            }
            .header {
              text-align: center;
              margin-bottom: 40px;
              padding-bottom: 20px;
              border-bottom: 3px solid #000;
            }
            .logo {
              width: 100px;
              height: 100px;
              margin: 0 auto 20px;
            }
            h1 {
              font-size: 24px;
              margin: 10px 0;
              font-weight: bold;
            }
            h2 {
              font-size: 20px;
              margin: 10px 0;
              font-weight: 600;
            }
            h3 {
              font-size: 18px;
              margin: 30px 0 20px;
              text-align: center;
            }
            h4 {
              font-size: 16px;
              margin: 30px 0 15px;
              font-weight: bold;
              background-color: #f0f0f0;
              padding: 10px;
              border-left: 4px solid #000;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 20px 0;
            }
            th, td {
              border: 1px solid #000;
              padding: 10px;
              text-align: left;
            }
            th {
              background-color: #f0f0f0;
              font-weight: bold;
            }
            .footer {
              margin-top: 50px;
              font-size: 12px;
              text-align: center;
            }
            .date {
              text-align: right;
              margin-top: 30px;
              font-size: 14px;
            }
            .page-break {
              page-break-before: always;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <img src="/lovable-uploads/NDKC.png" alt="NDKC Logo" class="logo" />
            <h1>Notre Dame of Kidapawan College</h1>
            <h2>Office of Student Affairs (OSA)</h2>
          </div>
          
          <h3>Fines Summary per College</h3>
          
          ${finesData.map((dept, index) => `
            ${index > 0 ? '<div class="page-break"></div>' : ''}
            <h4>${dept.department} Department</h4>
            ${dept.students.length > 0 ? `
              <table>
                <thead>
                  <tr>
                    <th>Student Name</th>
                    <th>Student ID</th>
                    <th>Total Fine Amount</th>
                    <th>Pending Fines</th>
                    <th>Paid Fines</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${dept.students.map(student => `
                    <tr>
                      <td>${student.name}</td>
                      <td>${student.studentId}</td>
                      <td>₱${student.totalAmount.toLocaleString()}</td>
                      <td>${student.pendingCount}</td>
                      <td>${student.paidCount}</td>
                      <td><strong>${student.status}</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : '<p style="text-align: center; padding: 20px;">No fines recorded for this department.</p>'}
          `).join('')}
          
          <div class="date">
            <p>Generated on: ${new Date().toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'long', 
              day: 'numeric' 
            })}</p>
          </div>
          
          <div class="footer">
            <p>This is a computer-generated report from the NDKC Attendance System</p>
          </div>
        </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.onload = () => {
      printWindow.print();
    };
  };

  return (
    <Button onClick={handlePrint} variant="outline" className="gap-2">
      <Printer className="h-4 w-4" />
      Print Fines Summary per College
    </Button>
  );
};

// Dean-specific print components
interface DeanPrintReportsProps extends PrintReportsProps {
  departmentId: number;
}

export const PrintDeanDepartmentSummary: React.FC<DeanPrintReportsProps> = ({ 
  students, 
  departmentFines,
  attendanceRecords,
  excusedAttendance,
  departmentId
}) => {
  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const deptStudents = students.filter(s => Number(s.departmentId) === departmentId);
    const deptName = getDepartmentName(departmentId);
    const totalPresent = deptStudents.reduce((sum, s) => sum + s.totalTimeIn, 0);
    const totalAbsent = deptStudents.reduce((sum, s) => sum + s.totalTimeOut, 0);

    const deptStudentIds = deptStudents.map(s => s.id);
    const deptFines = departmentFines.filter(f => deptStudentIds.includes(f.studentId));
    const totalFines = deptFines.reduce((sum, f) => sum + f.fineAmount, 0);
    const pendingFines = deptFines.filter(f => f.status === 'pending');
    const paidFines = deptFines.filter(f => f.status === 'paid');
    const excusedFines = deptFines.filter(f => f.status === 'excused');

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Department Summary - ${deptName}</title>
          <style>
            @media print {
              @page { margin: 1in; }
              body { margin: 0; }
            }
            body {
              font-family: 'Times New Roman', serif;
              color: #000;
              background: #fff;
              padding: 20px;
            }
            .header {
              text-align: center;
              margin-bottom: 40px;
              padding-bottom: 20px;
              border-bottom: 3px solid #000;
            }
            .logo {
              width: 100px;
              height: 100px;
              margin: 0 auto 20px;
            }
            h1 {
              font-size: 24px;
              margin: 10px 0;
              font-weight: bold;
            }
            h2 {
              font-size: 20px;
              margin: 10px 0;
              font-weight: 600;
            }
            h3 {
              font-size: 18px;
              margin: 30px 0 20px;
              text-align: center;
              background-color: #f0f0f0;
              padding: 15px;
              border-left: 5px solid #000;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 20px 0;
            }
            th, td {
              border: 1px solid #000;
              padding: 12px;
              text-align: left;
            }
            th {
              background-color: #f0f0f0;
              font-weight: bold;
            }
            .section {
              margin: 30px 0;
            }
            .footer {
              margin-top: 50px;
              font-size: 12px;
              text-align: center;
            }
            .date {
              text-align: right;
              margin-top: 30px;
              font-size: 14px;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <img src="/lovable-uploads/NDKC.png" alt="NDKC Logo" class="logo" />
            <h1>Notre Dame of Kidapawan College</h1>
            <h2>Office of Student Affairs (OSA)</h2>
          </div>
          
          <h3>${deptName} Department - Summary Report</h3>
          
          <div class="section">
            <h4 style="font-size: 16px; font-weight: bold; margin: 20px 0 10px;">Attendance Summary</h4>
            <table>
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Count</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Total Students</strong></td>
                  <td>${deptStudents.length}</td>
                </tr>
                <tr>
                  <td><strong>Total Present Sessions</strong></td>
                  <td>${totalPresent}</td>
                </tr>
                <tr>
                  <td><strong>Total Absent Sessions</strong></td>
                  <td>${totalAbsent}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="section">
            <h4 style="font-size: 16px; font-weight: bold; margin: 20px 0 10px;">Fines Summary</h4>
            <table>
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Count</th>
                  <th>Total Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Pending Fines</strong></td>
                  <td>${pendingFines.length}</td>
                  <td>₱${pendingFines.reduce((sum, f) => sum + f.fineAmount, 0).toLocaleString()}</td>
                </tr>
                <tr>
                  <td><strong>Paid Fines</strong></td>
                  <td>${paidFines.length}</td>
                  <td>₱${paidFines.reduce((sum, f) => sum + f.fineAmount, 0).toLocaleString()}</td>
                </tr>
                <tr>
                  <td><strong>Excused Fines</strong></td>
                  <td>${excusedFines.length}</td>
                  <td>₱${excusedFines.reduce((sum, f) => sum + f.fineAmount, 0).toLocaleString()}</td>
                </tr>
                <tr style="background-color: #f9f9f9;">
                  <td><strong>Total Fines</strong></td>
                  <td>${deptFines.length}</td>
                  <td><strong>₱${totalFines.toLocaleString()}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
          
          <div class="date">
            <p>Generated on: ${new Date().toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'long', 
              day: 'numeric' 
            })}</p>
          </div>
          
          <div class="footer">
            <p>This is a computer-generated report from the NDKC Attendance System</p>
          </div>
        </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.onload = () => {
      printWindow.print();
    };
  };

  return (
    <Button onClick={handlePrint} variant="outline" className="gap-2">
      <Printer className="h-4 w-4" />
      Print Department Summary
    </Button>
  );
};

export const PrintDeanSingleStudentReport: React.FC<DeanPrintReportsProps> = ({ 
  students, 
  departmentFines,
  attendanceRecords,
  eventMap,
  departmentId
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  // Filter students by department
  const departmentStudents = students.filter(s => Number(s.departmentId) === departmentId);
  
  const filteredStudents = departmentStudents.filter(s => 
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.studentId.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handlePrintStudent = (student: Student) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const studentFines = departmentFines.filter(f => f.studentId === student.id);
    const studentAttendance = attendanceRecords.filter(a => a.studentId === student.id);

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Individual Student Report - ${student.name}</title>
          <style>
            @media print {
              @page { margin: 1in; }
              body { margin: 0; }
            }
            body {
              font-family: 'Times New Roman', serif;
              color: #000;
              background: #fff;
              padding: 20px;
            }
            .header {
              text-align: center;
              margin-bottom: 40px;
              padding-bottom: 20px;
              border-bottom: 3px solid #000;
            }
            .logo {
              width: 100px;
              height: 100px;
              margin: 0 auto 20px;
            }
            h1 {
              font-size: 24px;
              margin: 10px 0;
              font-weight: bold;
            }
            h2 {
              font-size: 20px;
              margin: 10px 0;
              font-weight: 600;
            }
            h3 {
              font-size: 18px;
              margin: 30px 0 20px;
            }
            .student-info {
              background-color: #f9f9f9;
              padding: 20px;
              margin: 20px 0;
              border: 2px solid #000;
            }
            .info-row {
              display: flex;
              padding: 8px 0;
              border-bottom: 1px solid #ddd;
            }
            .info-label {
              font-weight: bold;
              width: 150px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 20px 0;
            }
            th, td {
              border: 1px solid #000;
              padding: 10px;
              text-align: left;
            }
            th {
              background-color: #f0f0f0;
              font-weight: bold;
            }
            .footer {
              margin-top: 50px;
              font-size: 12px;
              text-align: center;
            }
            .date {
              text-align: right;
              margin-top: 30px;
              font-size: 14px;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <img src="/lovable-uploads/NDKC.png" alt="NDKC Logo" class="logo" />
            <h1>Notre Dame of Kidapawan College</h1>
            <h2>Office of Student Affairs (OSA)</h2>
          </div>
          
          <h3 style="text-align: center;">Individual Student Report</h3>
          
          <div class="student-info">
            <div class="info-row">
              <div class="info-label">Student Name:</div>
              <div>${student.name}</div>
            </div>
            <div class="info-row">
              <div class="info-label">Student ID:</div>
              <div>${student.studentId}</div>
            </div>
            <div class="info-row">
              <div class="info-label">Email:</div>
              <div>${student.email}</div>
            </div>
            <div class="info-row">
              <div class="info-label">Department:</div>
              <div>${getDepartmentName(student.departmentId)}</div>
            </div>
            <div class="info-row">
              <div class="info-label">Status:</div>
              <div>${student.status}</div>
            </div>
          </div>

          <h3>Attendance Summary</h3>
          <table>
            <tr>
              <td><strong>Total Present Sessions</strong></td>
              <td>${student.totalTimeIn}</td>
            </tr>
            <tr>
              <td><strong>Total Absent Sessions</strong></td>
              <td>${student.totalTimeOut}</td>
            </tr>
            <tr>
              <td><strong>Total Fines</strong></td>
              <td>₱${student.totalFines.toLocaleString()}</td>
            </tr>
          </table>

          <h3>Attendance Records</h3>
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>Status</th>
                <th>Session</th>
                <th>Day</th>
                <th>Check-in Time</th>
              </tr>
            </thead>
            <tbody>
              ${studentAttendance.length > 0 ? studentAttendance.map(record => `
                <tr>
                  <td>${eventMap[record.eventId]?.title || 'Unknown Event'}</td>
                  <td>${record.status === 'present' ? 'Present' : 'Absent'}${record.isExcused ? ' (Excused)' : ''}</td>
                  <td>${record.sessionType || 'N/A'}</td>
                  <td>${record.dayNumber ? `Day ${record.dayNumber}` : 'N/A'}</td>
                  <td>${record.checkInTime?.toDate ? new Date(record.checkInTime.toDate()).toLocaleString() : 'N/A'}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" style="text-align: center;">No attendance records found</td></tr>'}
            </tbody>
          </table>

          <h3>Fines Records</h3>
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Session</th>
                <th>Day</th>
                <th>Date Created</th>
              </tr>
            </thead>
            <tbody>
              ${studentFines.length > 0 ? studentFines.map(fine => `
                <tr>
                  <td>${eventMap[fine.eventId]?.title || 'Unknown Event'}</td>
                  <td>₱${fine.fineAmount.toLocaleString()}</td>
                  <td><strong>${fine.status.toUpperCase()}</strong></td>
                  <td>${fine.sessionType || 'N/A'}</td>
                  <td>${fine.dayNumber ? `Day ${fine.dayNumber}` : 'N/A'}</td>
                  <td>${fine.createdAt?.toDate ? new Date(fine.createdAt.toDate()).toLocaleDateString() : 'N/A'}</td>
                </tr>
              `).join('') : '<tr><td colspan="6" style="text-align: center;">No fines records found</td></tr>'}
            </tbody>
          </table>
          
          <div class="date">
            <p>Generated on: ${new Date().toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'long', 
              day: 'numeric' 
            })}</p>
          </div>
          
          <div class="footer">
            <p>This is a computer-generated report from the NDKC Attendance System</p>
          </div>
        </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.onload = () => {
      printWindow.print();
    };
    
    setIsOpen(false);
    setSelectedStudent(null);
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Printer className="h-4 w-4" />
          Print Single Student Report
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Select Student to Print Report</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search by name or student ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
          
          {filteredStudents.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No students found in your department
            </div>
          ) : (
            <div className="space-y-2 max-h-[400px] overflow-y-auto">
              {filteredStudents.map(student => (
                <Card 
                  key={student.id} 
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => handlePrintStudent(student)}
                >
                  <CardContent className="p-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <h4 className="font-semibold">{student.name}</h4>
                        <p className="text-sm text-muted-foreground">ID: {student.studentId}</p>
                        <p className="text-sm text-muted-foreground">{student.email}</p>
                      </div>
                      <div className="text-right">
                        <Badge variant="outline">{getDepartmentName(student.departmentId)}</Badge>
                        <p className="text-sm mt-2">
                          <span className="text-green-600 font-medium">{student.totalTimeIn} present</span>
                          {' · '}
                          <span className="text-red-600 font-medium">{student.totalTimeOut} absent</span>
                        </p>
                        <p className="text-sm font-bold text-destructive">
                          ₱{student.totalFines.toLocaleString()} fines
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export const PrintIndividualReport: React.FC<PrintReportsProps> = ({ 
  students, 
  departmentFines,
  attendanceRecords,
  eventMap
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const filteredStudents = students.filter(s => 
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.studentId.toLowerCase().includes(searchTerm.toLowerCase()) ||
    getDepartmentName(s.departmentId).toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handlePrintStudent = (student: Student) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const studentFines = departmentFines.filter(f => f.studentId === student.id);
    const studentAttendance = attendanceRecords.filter(a => a.studentId === student.id);

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Individual Student Report - ${student.name}</title>
          <style>
            @media print {
              @page { margin: 1in; }
              body { margin: 0; }
            }
            body {
              font-family: 'Times New Roman', serif;
              color: #000;
              background: #fff;
              padding: 20px;
            }
            .header {
              text-align: center;
              margin-bottom: 40px;
              padding-bottom: 20px;
              border-bottom: 3px solid #000;
            }
            .logo {
              width: 100px;
              height: 100px;
              margin: 0 auto 20px;
            }
            h1 {
              font-size: 24px;
              margin: 10px 0;
              font-weight: bold;
            }
            h2 {
              font-size: 20px;
              margin: 10px 0;
              font-weight: 600;
            }
            h3 {
              font-size: 18px;
              margin: 30px 0 20px;
            }
            .student-info {
              background-color: #f9f9f9;
              padding: 20px;
              margin: 20px 0;
              border: 2px solid #000;
            }
            .info-row {
              margin: 10px 0;
              display: flex;
              justify-content: space-between;
            }
            .info-label {
              font-weight: bold;
              width: 40%;
            }
            .info-value {
              width: 60%;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 20px 0;
            }
            th, td {
              border: 1px solid #000;
              padding: 10px;
              text-align: left;
              font-size: 12px;
            }
            th {
              background-color: #f0f0f0;
              font-weight: bold;
            }
            .section-title {
              background-color: #000;
              color: #fff;
              padding: 10px;
              margin: 30px 0 15px;
              font-weight: bold;
              font-size: 16px;
            }
            .footer {
              margin-top: 50px;
              font-size: 12px;
              text-align: center;
            }
            .date {
              text-align: right;
              margin-top: 30px;
              font-size: 14px;
            }
            .summary-grid {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              gap: 15px;
              margin: 20px 0;
            }
            .summary-card {
              border: 1px solid #000;
              padding: 15px;
              text-align: center;
            }
            .summary-label {
              font-size: 12px;
              margin-bottom: 5px;
            }
            .summary-value {
              font-size: 24px;
              font-weight: bold;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <img src="/lovable-uploads/NDKC.png" alt="NDKC Logo" class="logo" />
            <h1>Notre Dame of Kidapawan College</h1>
            <h2>Office of Student Affairs (OSA)</h2>
          </div>
          
          <h3 style="text-align: center;">Individual Student Report</h3>
          
          <div class="student-info">
            <div class="info-row">
              <span class="info-label">Student Name:</span>
              <span class="info-value">${student.name}</span>
            </div>
            <div class="info-row">
              <span class="info-label">Student ID:</span>
              <span class="info-value">${student.studentId}</span>
            </div>
            <div class="info-row">
              <span class="info-label">Department:</span>
              <span class="info-value">${getDepartmentName(student.departmentId)}</span>
            </div>
            <div class="info-row">
              <span class="info-label">Email:</span>
              <span class="info-value">${student.email}</span>
            </div>
          </div>
          
          <div class="summary-grid">
            <div class="summary-card">
              <div class="summary-label">Total Present</div>
              <div class="summary-value">${student.totalTimeIn}</div>
            </div>
            <div class="summary-card">
              <div class="summary-label">Total Absent</div>
              <div class="summary-value">${student.totalTimeOut}</div>
            </div>
            <div class="summary-card">
              <div class="summary-label">Total Fines</div>
              <div class="summary-value">₱${student.totalFines.toLocaleString()}</div>
            </div>
          </div>
          
          <div class="section-title">Attendance Records</div>
          ${studentAttendance.length > 0 ? `
            <table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Session</th>
                  <th>Day</th>
                  <th>Status</th>
                  <th>Date/Time</th>
                </tr>
              </thead>
              <tbody>
                ${studentAttendance.slice(0, 50).map(record => `
                  <tr>
                    <td>${eventMap[record.eventId]?.title || 'Unknown Event'}</td>
                    <td>${record.sessionType || 'N/A'}</td>
                    <td>${record.dayNumber ? `Day ${record.dayNumber}` : 'N/A'}</td>
                    <td><strong>${record.status === 'present' ? 'Present' : record.isExcused ? 'Excused' : 'Absent'}</strong></td>
                    <td>${record.checkInTime?.toDate?.()?.toLocaleString() || 'N/A'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          ` : '<p style="text-align: center; padding: 20px;">No attendance records found.</p>'}
          
          <div class="section-title">Fine Records</div>
          ${studentFines.length > 0 ? `
            <table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Session</th>
                  <th>Day</th>
                  <th>Fine Amount</th>
                  <th>Status</th>
                  <th>Date Recorded</th>
                </tr>
              </thead>
              <tbody>
                ${studentFines.map(fine => `
                  <tr>
                    <td>${eventMap[fine.eventId]?.title || 'Unknown Event'}</td>
                    <td>${fine.sessionType || 'N/A'}</td>
                    <td>${fine.dayNumber ? `Day ${fine.dayNumber}` : 'N/A'}</td>
                    <td>₱${fine.fineAmount.toLocaleString()}</td>
                    <td><strong>${fine.status === 'pending' ? 'PENDING' : fine.status === 'paid' ? 'PAID' : 'EXCUSED'}</strong></td>
                    <td>${fine.createdAt?.toDate?.()?.toLocaleString() || 'N/A'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          ` : '<p style="text-align: center; padding: 20px;">No fines recorded.</p>'}
          
          <div class="date">
            <p>Generated on: ${new Date().toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'long', 
              day: 'numeric' 
            })}</p>
          </div>
          
          <div class="footer">
            <p>This is a computer-generated report from the NDKC Attendance System</p>
          </div>
        </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.onload = () => {
      printWindow.print();
    };
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Printer className="h-4 w-4" />
          Print Individual Report
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Print Individual Student Report</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search by name, ID, or department..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>

          {searchTerm && (
            <div className="space-y-2 max-h-[400px] overflow-y-auto">
              {filteredStudents.length > 0 ? (
                filteredStudents.map(student => (
                  <Card 
                    key={student.id}
                    className="cursor-pointer hover:shadow-md transition-shadow"
                    onClick={() => handlePrintStudent(student)}
                  >
                    <CardContent className="p-4">
                      <div className="flex justify-between items-start">
                        <div>
                          <p className="font-semibold text-foreground">{student.name}</p>
                          <p className="text-sm text-muted-foreground">ID: {student.studentId}</p>
                          <Badge variant="outline" className="mt-1">
                            {getDepartmentName(student.departmentId)}
                          </Badge>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-muted-foreground">Total Fines</p>
                          <p className="text-lg font-bold text-foreground">
                            ₱{student.totalFines.toLocaleString()}
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))
              ) : (
                <p className="text-center text-muted-foreground py-8">
                  No students found matching your search.
                </p>
              )}
            </div>
          )}

          {!searchTerm && (
            <p className="text-center text-muted-foreground py-8">
              Start typing to search for a student
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
