import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Printer, Search } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';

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

interface ThermalPrintReportsProps {
  students: Student[];
  departmentFines: StudentFine[];
  attendanceRecords: AttendanceRecord[];
  eventMap: { [key: string]: any };
  departmentId: number;
}

const getDepartmentName = (deptId?: number) => {
  if (deptId === 1) return 'CECE';
  if (deptId === 2) return 'CBA';
  if (deptId === 3) return 'CTELAN';
  return 'Unknown';
};

export const ThermalPrintDeanReport: React.FC<ThermalPrintReportsProps> = ({ 
  students, 
  departmentFines,
  attendanceRecords,
  eventMap,
  departmentId
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>('80mm');
  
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
    
    const presentCount = studentAttendance.filter(a => a.status === 'present').length;
    const absentCount = studentAttendance.filter(a => a.status === 'absent' && !a.isExcused).length;
    
    const pendingFines = studentFines.filter(f => f.status === 'pending');
    const excusedFines = studentFines.filter(f => f.status === 'excused');
    const paidFines = studentFines.filter(f => f.status === 'paid');
    
    const pendingTotal = pendingFines.reduce((sum, f) => sum + f.fineAmount, 0);

    const widthChars = paperWidth === '58mm' ? 32 : 42;
    const widthPx = paperWidth === '58mm' ? '58mm' : '80mm';

    // Helper to create dotted line between label and amount
    const createDottedLine = (label: string, amount: number, maxChars: number) => {
      const amountStr = `₱${amount}`;
      const dotsNeeded = maxChars - label.length - amountStr.length;
      const dots = '.'.repeat(Math.max(2, dotsNeeded));
      return `${label} ${dots} ${amountStr}`;
    };

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Student Fines Report - ${student.name}</title>
          <meta charset="UTF-8">
          <style>
            @media print {
              @page { 
                size: ${widthPx} auto;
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
              font-size: 12px;
              line-height: 1.5;
              color: #000;
              background: #fff;
              width: 100%;
              padding: 8px;
              font-weight: 900 !important;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .center {
              text-align: center;
            }
            .extra-bold {
              font-weight: 900;
              -webkit-text-stroke: 1px black;
              text-stroke: 1px black;
            }
            .super-bold {
              font-weight: 900;
              -webkit-text-stroke: 1.5px black;
              text-stroke: 1.5px black;
              letter-spacing: 0.5px;
            }
            .divider {
              border-top: 2px dashed #000;
              margin: 8px 0;
            }
            .line {
              margin: 5px 0;
              line-height: 1.6;
              font-weight: 900 !important;
            }
            .two-col {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              margin: 4px 0;
              font-weight: 900 !important;
            }
            .two-col .left {
              flex: 1;
              padding-right: 8px;
              font-weight: 900 !important;
            }
            .two-col .right {
              flex-shrink: 0;
              text-align: right;
              min-width: 60px;
              font-weight: 900 !important;
            }
            .right {
              text-align: right;
              font-weight: 900 !important;
            }
            .logo {
              font-size: 20px;
              font-weight: 900;
              letter-spacing: 3px;
              margin: 6px 0;
              -webkit-text-stroke: 1.5px black;
              text-stroke: 1.5px black;
            }
            .header {
              font-size: 13px;
              font-weight: 900;
              margin: 4px 0;
              -webkit-text-stroke: 1px black;
              text-stroke: 1px black;
            }
            .section-title {
              font-weight: 900;
              font-size: 12px;
              margin: 10px 0 6px 0;
              -webkit-text-stroke: 1px black;
              text-stroke: 1px black;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
            .fine-item {
              font-size: 11px;
              margin: 4px 0;
              word-wrap: break-word;
              line-height: 1.5;
              font-weight: 900 !important;
            }
            .label {
              font-weight: 900;
              -webkit-text-stroke: 0.8px black;
              text-stroke: 0.8px black;
            }
            .info-section {
              margin: 8px 0;
            }
            .info-section div {
              font-weight: 900 !important;
            }
            .footer {
              margin-top: 10px;
              font-size: 11px;
              font-weight: 900 !important;
            }
            .footer div {
              font-weight: 900 !important;
            }
            .total-amount {
              font-weight: 900;
              -webkit-text-stroke: 1px black;
              text-stroke: 1px black;
              font-size: 13px;
            }
            .italic {
              font-style: italic;
              font-weight: 900 !important;
            }
            .no-fines {
              text-align: center;
              font-style: italic;
              font-weight: 900 !important;
            }
            * {
              font-weight: 900 !important;
            }
          </style>
        </head>
        <body>
          <div class="center logo super-bold">NDKC</div>
          <div class="center header super-bold">NDKC - OSA</div>
          <div class="center header super-bold">STUDENT FINES REPORT</div>
          <div class="divider"></div>
          
          <div class="info-section">
            <div class="line"><span class="label extra-bold">Name:</span> ${student.name.toUpperCase()}</div>
            <div class="line"><span class="label extra-bold">ID:</span> ${student.studentId}</div>
            <div class="line"><span class="label extra-bold">Dept:</span> ${getDepartmentName(student.departmentId)}</div>
          </div>
          <div class="divider"></div>
          
          <div class="section-title super-bold">Attendance Summary</div>
          <div class="info-section">
            <div class="line"><span class="label">Present:</span> ${presentCount}</div>
            <div class="line"><span class="label">Absent:</span> ${absentCount}</div>
          </div>
          <div class="divider"></div>
          
          <div class="section-title super-bold">Pending Fines</div>
          <div class="line" style="margin: 8px 0;"><span class="total-amount super-bold">Total: ₱${pendingTotal.toFixed(2)}</span></div>
          ${pendingFines.length === 0 ? '<div class="line no-fines">No pending fines</div>' : ''}
           ${pendingFines.map(fine => {
             const eventTitle = eventMap[fine.eventId]?.title || 'Unknown Event';
             const sessionInfo = fine.sessionType || '';
             const description = `${sessionInfo}${sessionInfo && eventTitle ? ' - ' : ''}${eventTitle}`;
             return `<div class="two-col fine-item">
               <div class="left">${description}</div>
               <div class="right">₱${fine.fineAmount.toFixed(2)}</div>
             </div>`;
           }).join('')}
          ${pendingFines.length > 0 ? '<div class="divider"></div>' : ''}
          
          ${excusedFines.length > 0 ? `
            <div class="section-title super-bold">Excused Fines</div>
            ${excusedFines[0]?.reason ? `<div class="line italic" style="font-size: 11px; margin-bottom: 6px;">${excusedFines[0].reason}</div>` : ''}
            ${excusedFines.map(fine => {
              const eventTitle = eventMap[fine.eventId]?.title || 'Unknown Event';
              const sessionInfo = fine.sessionType || '';
              const description = `${sessionInfo}${sessionInfo && eventTitle ? ' - ' : ''}${eventTitle}`;
              return `<div class="two-col fine-item">
                <div class="left">${description}</div>
                <div class="right">₱${fine.fineAmount.toFixed(2)}</div>
              </div>`;
            }).join('')}
            <div class="divider"></div>
          ` : ''}
          
          ${paidFines.length > 0 ? `
            <div class="section-title super-bold">Paid Fines</div>
            ${paidFines.map(fine => {
              const eventTitle = eventMap[fine.eventId]?.title || 'Unknown Event';
              const sessionInfo = fine.sessionType || '';
              const description = `${sessionInfo}${sessionInfo && eventTitle ? ' - ' : ''}${eventTitle}`;
              return `<div class="two-col fine-item">
                <div class="left">${description}</div>
                <div class="right">₱${fine.fineAmount.toFixed(2)}</div>
              </div>`;
            }).join('')}
            <div class="divider"></div>
          ` : ''}
          
          <div class="footer">
            <div class="center" style="margin: 8px 0;">${new Date().toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'short', 
              day: 'numeric'
            })}</div>
            <div class="center super-bold">NDKC Attendance System</div>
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
    
    setIsOpen(false);
    setSelectedStudent(null);
  };

  const handlePrintDepartmentSummary = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const deptName = getDepartmentName(departmentId);
    const deptStudents = students.filter(s => Number(s.departmentId) === departmentId);
    const totalPresent = deptStudents.reduce((sum, s) => sum + s.totalTimeIn, 0);
    const totalAbsent = deptStudents.reduce((sum, s) => sum + s.totalTimeOut, 0);

    const deptStudentIds = deptStudents.map(s => s.id);
    const deptFines = departmentFines.filter(f => deptStudentIds.includes(f.studentId));
    const totalFines = deptFines.reduce((sum, f) => sum + f.fineAmount, 0);
    const pendingFines = deptFines.filter(f => f.status === 'pending');
    const paidFines = deptFines.filter(f => f.status === 'paid');
    const excusedFines = deptFines.filter(f => f.status === 'excused');

    const widthChars = paperWidth === '58mm' ? 32 : 42;
    const widthPx = paperWidth === '58mm' ? '58mm' : '80mm';
    
    const pendingTotal = pendingFines.reduce((sum, f) => sum + f.fineAmount, 0);
    const paidTotal = paidFines.reduce((sum, f) => sum + f.fineAmount, 0);
    const excusedTotal = excusedFines.reduce((sum, f) => sum + f.fineAmount, 0);

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Department Summary - ${deptName}</title>
          <meta charset="UTF-8">
          <style>
            @media print {
              @page { 
                size: ${widthPx} auto;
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
              font-size: 12px;
              line-height: 1.5;
              color: #000;
              background: #fff;
              width: 100%;
              padding: 8px;
              font-weight: 900 !important;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .center {
              text-align: center;
            }
            .extra-bold {
              font-weight: 900;
              -webkit-text-stroke: 1px black;
              text-stroke: 1px black;
            }
            .super-bold {
              font-weight: 900;
              -webkit-text-stroke: 1.5px black;
              text-stroke: 1.5px black;
              letter-spacing: 0.5px;
            }
            .divider {
              border-top: 2px dashed #000;
              margin: 8px 0;
            }
            .line {
              margin: 5px 0;
              display: flex;
              justify-content: space-between;
              align-items: center;
              line-height: 1.6;
              font-weight: 900 !important;
            }
            .right {
              text-align: right;
              font-weight: 900 !important;
            }
            .logo {
              font-size: 20px;
              font-weight: 900;
              letter-spacing: 3px;
              margin: 6px 0;
              -webkit-text-stroke: 1.5px black;
              text-stroke: 1.5px black;
            }
            .header {
              font-size: 13px;
              font-weight: 900;
              margin: 4px 0;
              -webkit-text-stroke: 1px black;
              text-stroke: 1px black;
            }
            .section-title {
              font-weight: 900;
              font-size: 12px;
              margin: 10px 0 6px 0;
              -webkit-text-stroke: 1px black;
              text-stroke: 1px black;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
            .total-line {
              border-top: 3px solid #000;
              padding-top: 8px;
              margin-top: 8px;
              font-weight: 900;
              -webkit-text-stroke: 1px black;
              text-stroke: 1px black;
              font-size: 13px;
            }
            .footer {
              margin-top: 10px;
              font-size: 11px;
              font-weight: 900 !important;
            }
            .footer div {
              font-weight: 900 !important;
            }
            * {
              font-weight: 900 !important;
            }
          </style>
        </head>
        <body>
          <div class="center logo super-bold">NDKC</div>
          <div class="center header super-bold">NDKC - OSA</div>
          <div class="center header super-bold">${deptName} DEPT SUMMARY</div>
          <div class="divider"></div>
          
          <div class="section-title super-bold">Attendance Summary</div>
          <div class="line">
            <span>Total Students:</span>
            <span>${deptStudents.length}</span>
          </div>
          <div class="line">
            <span>Present Sessions:</span>
            <span>${totalPresent}</span>
          </div>
          <div class="line">
            <span>Absent Sessions:</span>
            <span>${totalAbsent}</span>
          </div>
          <div class="divider"></div>

          <div class="section-title super-bold">Fines Summary</div>
          <div class="line">
            <span>Pending (${pendingFines.length}):</span>
            <span>₱${pendingTotal.toFixed(2)}</span>
          </div>
          <div class="line">
            <span>Paid (${paidFines.length}):</span>
            <span>₱${paidTotal.toFixed(2)}</span>
          </div>
          <div class="line">
            <span>Excused (${excusedFines.length}):</span>
            <span>₱${excusedTotal.toFixed(2)}</span>
          </div>
          <div class="divider"></div>
          <div class="line total-line super-bold">
            <span>GRAND TOTAL:</span>
            <span>₱${totalFines.toFixed(2)}</span>
          </div>
          <div class="divider"></div>
          
          <div class="footer">
            <div class="center" style="margin: 8px 0;">${new Date().toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'short', 
              day: 'numeric'
            })}</div>
            <div class="center super-bold">NDKC Attendance System</div>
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

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="space-y-4">
            <div>
              <Label>Thermal Paper Size</Label>
              <Select value={paperWidth} onValueChange={(value: '58mm' | '80mm') => setPaperWidth(value)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="58mm">58mm (Compact)</SelectItem>
                  <SelectItem value="80mm">80mm (Standard)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex gap-2">
              <Button onClick={handlePrintDepartmentSummary} variant="outline" className="gap-2">
                <Printer className="h-4 w-4" />
                Print Department Summary
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className="gap-2 w-full">
            <Printer className="h-4 w-4" />
            Print Individual Student Report
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Select Student to Print (Thermal)</DialogTitle>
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
    </div>
  );
};
