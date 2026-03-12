
import React, { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { User, LogOut, Clock, Receipt, History, AlertTriangle, Printer, Download, Sunrise, Sunset, Sun, Moon } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import QRCode from 'qrcode';
import { getStudentFines, getStudentAttendance, type StudentFine, type AttendanceRecord } from '../../services/firebaseService';
import { doc, getDoc, collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useToast } from '@/hooks/use-toast';

export const StudentDashboard: React.FC = () => {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeSection, setActiveSection] = useState('profile');
  const [studentFines, setStudentFines] = useState<StudentFine[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [finesLoading, setFinesLoading] = useState(false);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);

  // PWA Install prompt handler
  useEffect(() => {
    const handleBeforeInstallPrompt = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      toast({
        title: "Already Installed",
        description: "The app is already installed or not installable on this device.",
        variant: "default"
      });
      return;
    }

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    
    if (outcome === 'accepted') {
      toast({
        title: "Success!",
        description: "App installed successfully. You can now use it from your home screen.",
      });
      setIsInstallable(false);
    }
    
    setDeferredPrompt(null);
  };

  useEffect(() => {
    const generateQRCode = async () => {
      if (!user) { 
        setIsLoading(false); 
        return; 
      }
      
      try {
        // Generate QR code with student's unique identifier
        const qrData = JSON.stringify({
          studentId: user.id,
          uid: user.id,
          name: user.name,
          timestamp: Date.now()
        });
        
        const qrCodeUrl = await QRCode.toDataURL(qrData, {
          width: 300,
          margin: 2,
          color: {
            dark: '#000000',
            light: '#FFFFFF'
          }
        });
        
        setQrCodeDataUrl(qrCodeUrl);
      } catch (error) {
        console.error('Error generating QR code:', error);
      } finally {
        setIsLoading(false);
      }
    };

    generateQRCode();
  }, [user]);

  // Real-time student fines when fines section is active
  useEffect(() => {
    if (!user || activeSection !== 'receipt') return;

    setFinesLoading(true);
    const q = query(collection(db, 'studentFines'), where('studentId', '==', user.id));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fines = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as StudentFine[];
      // Sort: pending first, then excused, then paid, by date desc
      const sorted = fines.sort((a, b) => {
        const order = (s: string) => (s === 'pending' ? 0 : s === 'excused' ? 1 : 2);
        const ad = (a as any).createdAt?.toDate?.()?.getTime?.() || 0;
        const bd = (b as any).createdAt?.toDate?.()?.getTime?.() || 0;
        const byStatus = order(a.status) - order(b.status);
        return byStatus !== 0 ? byStatus : bd - ad;
      });
      setStudentFines(sorted);
      setFinesLoading(false);
    }, (err) => {
      console.error('Error subscribing to student fines:', err);
      setFinesLoading(false);
    });

    return () => unsubscribe();
  }, [user?.id, activeSection]);

  // Fetch attendance records when attendance section is active
  useEffect(() => {
    const fetchAttendanceRecords = async () => {
      if (!user || activeSection !== 'attendance') return;
      
      setAttendanceLoading(true);
      try {
        const records = await getStudentAttendance(user.id);
        console.log('📋 Fetched attendance records:', records.length, 'records');
        
        // Fetch event details for each attendance record
        const recordsWithEventInfo = await Promise.all(
          records.map(async (record) => {
            try {
              if (!record.eventId) {
                console.warn('⚠️ Attendance record missing eventId:', record);
                return {
                  ...record,
                  eventTitle: 'Unknown Event (No Event ID)'
                };
              }

              console.log('🔍 Fetching event for eventId:', record.eventId);
              const eventRef = doc(db, 'events', String(record.eventId));
              const eventDoc = await getDoc(eventRef);
              
              if (eventDoc.exists()) {
                const eventData = eventDoc.data();
                console.log('✅ Event found:', eventData.title);
                return {
                  ...record,
                  eventTitle: eventData.title || 'Untitled Event',
                  eventDate: eventData.date,
                  eventTime: eventData.time
                };
              } else {
                console.error('❌ Event document NOT FOUND for eventId:', record.eventId);
                return {
                  ...record,
                  eventTitle: 'Unknown Event (Event Not Found)'
                };
              }
            } catch (error) {
              console.error('💥 Error fetching event for eventId:', record.eventId, error);
              return {
                ...record,
                eventTitle: 'Unknown Event (Fetch Error)'
              };
            }
          })
        );
        
        console.log('✅ Processed records with event info:', recordsWithEventInfo);
        setAttendanceRecords(recordsWithEventInfo);
      } catch (error) {
        console.error('💥 Error fetching attendance records:', error);
      } finally {
        setAttendanceLoading(false);
      }
    };

    fetchAttendanceRecords();
  }, [user, activeSection]);

  const totalFines = studentFines.reduce((sum, fine) => fine.status === 'pending' ? sum + fine.fineAmount : sum, 0);
  const paidFines = studentFines.filter(fine => fine.status === 'paid').length;
  const pendingFines = studentFines.filter(fine => fine.status === 'pending').length;
  const excusedFines = studentFines.filter(fine => fine.status === 'excused').length;

  const printReceipt = (fine: StudentFine) => {
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      const receiptHTML = `
        <!DOCTYPE html>
        <html>
        <head>
          <title>Fine Receipt</title>
          <style>
            body {
              font-family: Arial, sans-serif;
              max-width: 400px;
              margin: 0 auto;
              padding: 20px;
              line-height: 1.4;
              font-weight: bold;
            }
            .header {
              text-align: center;
              border-bottom: 2px solid #000;
              padding-bottom: 10px;
              margin-bottom: 20px;
            }
            .college-name {
              font-weight: 900;
              font-size: 16px;
              margin-bottom: 5px;
            }
            .receipt-title {
              font-size: 14px;
              margin-bottom: 10px;
              font-weight: 900;
            }
            .receipt-details {
              margin-bottom: 20px;
            }
            .detail-row {
              display: flex;
              justify-content: space-between;
              margin-bottom: 5px;
              padding: 2px 0;
            }
            .detail-row.total {
              border-top: 1px solid #000;
              font-weight: 900;
              padding-top: 8px;
              margin-top: 10px;
            }
            .status {
              font-weight: 900;
              text-transform: uppercase;
            }
            .status.paid {
              color: green;
            }
            .status.pending {
              color: red;
            }
            .footer {
              text-align: center;
              margin-top: 20px;
              padding-top: 10px;
              border-top: 1px solid #000;
              font-size: 12px;
            }
            @media print {
              body { margin: 0; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="college-name">NOTRE DAME OF KIDAPAWAN COLLEGE</div>
            <div class="receipt-title">FINE RECEIPT</div>
          </div>
          
          <div class="receipt-details">
            <div class="detail-row">
              <span>Student Name:</span>
              <span>${user?.name || 'N/A'}</span>
            </div>
            <div class="detail-row">
              <span>Student ID:</span>
              <span>${user?.schoolId || 'N/A'}</span>
            </div>
            <div class="detail-row">
              <span>Event:</span>
              <span>${fine.eventTitle}</span>
            </div>
            <div class="detail-row">
              <span>Fine Amount:</span>
              <span>₱${fine.fineAmount.toFixed(2)}</span>
            </div>
            <div class="detail-row">
              <span>Status:</span>
              <span class="status ${fine.status}">${fine.status.toUpperCase()}</span>
            </div>
            <div class="detail-row">
              <span>Due Date:</span>
              <span>${fine.dueDate ? new Date(fine.dueDate).toLocaleDateString() : 'N/A'}</span>
            </div>
            <div class="detail-row">
              <span>Issue Date:</span>
              <span>${fine.createdAt?.toDate?.()?.toLocaleDateString() || 'N/A'}</span>
            </div>
            
            <div class="detail-row total">
              <span>Amount ${fine.status === 'paid' ? 'Paid' : 'Due'}:</span>
              <span>₱${fine.fineAmount.toFixed(2)}</span>
            </div>
          </div>
          
          <div class="footer">
            <p>Receipt Date: ${new Date().toLocaleDateString()}</p>
            <p>Keep this receipt for your records</p>
          </div>
        </body>
        </html>
      `;
      
      printWindow.document.write(receiptHTML);
      printWindow.document.close();
      printWindow.focus();
      printWindow.print();
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center p-4">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
          {/* Header */}
          <div className="bg-primary text-primary-foreground shadow-md">
        <div className="responsive-container flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 py-4 sm:py-5">
          <div className="flex items-center space-x-3 sm:space-x-4 min-w-0 flex-1">
            <img 
              src="/lovable-uploads/NDKC.png" 
              alt="College Logo" 
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-primary-foreground p-1.5 flex-shrink-0 shadow-lg"
            />
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl lg:text-2xl font-bold truncate">NOTRE DAME OF KIDAPAWAN COLLEGE</h1>
              <p className="text-xs sm:text-sm text-primary-foreground/90">Student Dashboard</p>
            </div>
          </div>
          
          {/* Action Buttons - Always Visible */}
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full sm:w-auto">
            {/* Download App Button */}
            {isInstallable && (
              <Button 
                onClick={handleInstallClick}
                className="bg-white/90 text-primary font-semibold shadow-lg border-2 border-white/90 w-full sm:w-auto px-4 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base rounded-lg transition-all hover:bg-white hover:scale-105 flex items-center justify-center gap-2 shrink-0"
              >
                <Download className="w-4 h-4 sm:w-5 sm:h-5" />
                <span>📲 Download App</span>
              </Button>
            )}
            
            {/* Logout Button */}
            <Button 
              onClick={logout} 
              className="bg-white text-primary font-semibold shadow-lg border-2 border-white w-full sm:w-auto px-4 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base rounded-lg transition-none flex items-center justify-center gap-2 shrink-0"
            >
              <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
              <span>Log Out</span>
            </Button>
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row min-h-[calc(100vh-64px)] sm:min-h-[calc(100vh-80px)]">
        {/* Sidebar - Mobile Menu / Desktop Sidebar */}
        <div className="w-full lg:w-64 bg-muted border-b lg:border-b-0 lg:border-r">
          {/* Mobile Navigation Tabs */}
          <div className="lg:hidden flex overflow-x-auto">
            <button
              onClick={() => setActiveSection('profile')}
              className={`flex-1 flex items-center justify-center space-x-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeSection === 'profile' 
                  ? 'border-primary text-primary bg-primary/10' 
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <User className="w-4 h-4" />
              <span>Profile</span>
            </button>
            
            <button
              onClick={() => setActiveSection('attendance')}
              className={`flex-1 flex items-center justify-center space-x-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeSection === 'attendance' 
                  ? 'border-primary text-primary bg-primary/10' 
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <History className="w-4 h-4" />
              <span>History</span>
            </button>
            
            <button
              onClick={() => setActiveSection('receipt')}
              className={`flex-1 flex items-center justify-center space-x-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap relative ${
                activeSection === 'receipt' 
                  ? 'border-primary text-primary bg-primary/10' 
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <PesoIcon className="w-4 h-4" />
              <span>Fines</span>
              {pendingFines > 0 && (
                <Badge variant="destructive" className="absolute -top-1 -right-1 text-xs min-w-5 h-5 p-0 flex items-center justify-center">
                  {pendingFines}
                </Badge>
              )}
            </button>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden lg:block p-4 space-y-2">
            <button
              onClick={() => setActiveSection('profile')}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg text-left transition-colors ${
                activeSection === 'profile' 
                  ? 'bg-primary text-primary-foreground' 
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              }`}
            >
              <User className="w-5 h-5" />
              <span className="font-medium">Profile</span>
            </button>
            
            <button
              onClick={() => setActiveSection('attendance')}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg text-left transition-colors ${
                activeSection === 'attendance' 
                  ? 'bg-primary text-primary-foreground' 
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              }`}
            >
              <History className="w-5 h-5" />
              <span className="font-medium">Attendance History</span>
            </button>
            
            <button
              onClick={() => setActiveSection('receipt')}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg text-left transition-colors ${
                activeSection === 'receipt' 
                  ? 'bg-primary text-primary-foreground' 
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              }`}
            >
              <PesoIcon className="w-5 h-5" />
              <span className="font-medium">Fines & Payments</span>
              {pendingFines > 0 && (
                <Badge variant="destructive" className="ml-auto text-xs">
                  {pendingFines}
                </Badge>
              )}
            </button>
          </nav>
        </div>

        {/* Main Content */}
        <div className="flex-1 p-4 sm:p-6 lg:p-8">
          {activeSection === 'profile' && (
            <div className="max-w-2xl mx-auto">
              <Card className="responsive-card-padding">
                <div className="text-center">
                  {/* Profile Info */}
                  <div className="mb-4 sm:mb-6">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 bg-primary rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-4">
                      <User className="w-8 h-8 sm:w-10 sm:h-10 text-primary-foreground" />
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-foreground mb-1">
                      {user?.name || 'Student Name'}
                    </h2>
                    <p className="text-sm sm:text-base text-muted-foreground">
                      {user?.schoolId || 'Student ID'}
                    </p>
                  </div>

                  {/* Download App Button */}
                  {isInstallable && (
                    <div className="mb-4 sm:mb-6">
                      <Button
                        onClick={handleInstallClick}
                        className="w-full sm:w-auto bg-primary text-primary-foreground hover:bg-primary/90 shadow-lg"
                      >
                        <Download className="w-4 h-4 mr-2" />
                        Download App
                      </Button>
                      <p className="text-xs text-muted-foreground mt-2">Install for quick access from your home screen</p>
                    </div>
                  )}

                  {/* QR Code */}
                  <div className="mb-4 sm:mb-6">
                    {qrCodeDataUrl ? (
                      <div className="inline-block p-3 sm:p-4 bg-card border-2 border-border rounded-lg shadow-sm">
                        <img
                          src={qrCodeDataUrl}
                          alt={`QR code for ${user?.name}`}
                          className="w-36 h-36 sm:w-48 sm:h-48"
                        />
                      </div>
                    ) : (
                      <div className="inline-block p-3 sm:p-4 bg-muted border-2 border-border rounded-lg">
                        <div className="w-36 h-36 sm:w-48 sm:h-48 bg-muted flex items-center justify-center rounded">
                          <div className="w-6 h-6 sm:w-8 sm:h-8 border-2 border-muted-foreground border-t-transparent rounded-full animate-spin"></div>
                        </div>
                      </div>
                    )}
                  </div>

                  <p className="text-sm sm:text-base text-muted-foreground mb-2">
                    Show this unique QR code at events to check in
                  </p>
                  <p className="text-xs sm:text-sm text-muted-foreground/70">
                    This QR code is automatically generated and linked to your account
                  </p>
                </div>
              </Card>
            </div>
          )}

          {activeSection === 'attendance' && (
            <div className="max-w-4xl mx-auto">
              <Card className="responsive-card-padding">
                <h2 className="text-xl sm:text-2xl font-bold text-foreground mb-4 sm:mb-6">Attendance History</h2>
                {attendanceLoading ? (
                  <div className="text-center py-8 sm:py-12">
                    <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-muted-foreground">Loading attendance records...</p>
                  </div>
                ) : attendanceRecords.length > 0 ? (
                  <div className="space-y-3 sm:space-y-4">
                     {attendanceRecords.map((record, index) => {
                       // Helper function to derive session type from check-in time if not stored
                       const deriveSessionType = (timestamp?: any): string => {
                         if (!timestamp) return '';
                         const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp);
                         const hours = date.getHours();
                         
                         if (hours >= 6 && hours < 11) return 'Morning Time In';
                         if (hours >= 11 && hours < 13) return 'Morning Time Out';
                         if (hours >= 13 && hours < 17) return 'Afternoon Time In';
                         if (hours >= 17 && hours <= 20) return 'Afternoon Time Out';
                         return '';
                       };

                       // Use stored sessionType or derive from check-in time
                       const sessionType = record.sessionType || deriveSessionType(record.checkInTime);
                       
                       // Helper function to get session icon and color
                       const getSessionStyle = (sessionType?: string) => {
                         switch (sessionType) {
                           case 'Morning Time In':
                             return { icon: Sunrise, color: 'text-orange-500', bg: 'bg-orange-50 dark:bg-orange-950/20' };
                           case 'Morning Time Out':
                             return { icon: Sun, color: 'text-yellow-500', bg: 'bg-yellow-50 dark:bg-yellow-950/20' };
                           case 'Afternoon Time In':
                             return { icon: Sunset, color: 'text-blue-500', bg: 'bg-blue-50 dark:bg-blue-950/20' };
                           case 'Afternoon Time Out':
                             return { icon: Moon, color: 'text-indigo-500', bg: 'bg-indigo-50 dark:bg-indigo-950/20' };
                           default:
                             return { icon: Clock, color: 'text-muted-foreground', bg: 'bg-muted' };
                         }
                       };

                       const sessionStyle = getSessionStyle(sessionType);
                       const SessionIcon = sessionStyle.icon;

                       return (
                         <Card key={record.id || index} className="hover:shadow-md transition-shadow">
                           <CardContent className="p-4">
                            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
                              <div className="min-w-0 flex-1 space-y-2">
                                {/* Day Number Header (if multi-day event) - only show if Day 2 or higher */}
                                {record.dayNumber && record.dayNumber > 1 && (
                                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                    Day {record.dayNumber}
                                  </div>
                                )}
                                
                                {/* Session Type Badge - Prominent */}
                                {sessionType && (
                                  <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg ${sessionStyle.bg}`}>
                                    <SessionIcon className={`w-4 h-4 ${sessionStyle.color}`} />
                                    <span className={`text-sm font-semibold ${sessionStyle.color}`}>
                                      {sessionType}
                                    </span>
                                  </div>
                                )}
                                
                                {/* Check-in Time */}
                                <p className="text-xs sm:text-sm text-muted-foreground">
                                  Check-in: {record.checkInTime ? new Date(record.checkInTime.seconds * 1000).toLocaleString() : 'N/A'}
                                </p>
                                
                                {/* Event Title */}
                                <h3 className="font-semibold text-sm sm:text-base">
                                  {(record as any).eventTitle || 'Unknown Event'}
                                </h3>
                                
                                {/* Session Date */}
                                {record.sessionDate && (
                                  <p className="text-xs sm:text-sm text-muted-foreground/70">
                                    Session Date: {new Date(record.sessionDate).toLocaleDateString()}
                                  </p>
                                )}
                                
                                {/* Event Date (if different from session date) */}
                                {(record as any).eventDate && !record.sessionDate && (
                                  <p className="text-xs sm:text-sm text-muted-foreground/70">
                                    Event Date: {new Date((record as any).eventDate).toLocaleDateString()}
                                  </p>
                                )}
                                
                                {/* Facilitator Name */}
                                {record.facilitatorName && (
                                  <p className="text-xs sm:text-sm text-muted-foreground/70">
                                    Facilitated by: {record.facilitatorName}
                                  </p>
                                )}
                              </div>
                              
                              {/* Status Badge */}
                              <div className="flex-shrink-0">
                                <Badge variant={record.status === 'present' ? 'default' : 'secondary'}>
                                  {record.status}
                                </Badge>
                              </div>
                            </div>
                           </CardContent>
                         </Card>
                       );
                     })}
                  </div>
                ) : (
                  <div className="text-center py-8 sm:py-12">
                    <Clock className="w-12 h-12 sm:w-16 sm:h-16 text-muted-foreground mx-auto mb-4" />
                    <p className="text-muted-foreground mb-2">No attendance records available</p>
                    <p className="text-xs sm:text-sm text-muted-foreground/70">
                      Your attendance history will appear here after you check in to events
                    </p>
                  </div>
                )}
              </Card>
            </div>
          )}

          {activeSection === 'receipt' && (
            <div className="max-w-4xl mx-auto space-y-4 sm:space-y-6">
              <Card className="responsive-card-padding">
                <h2 className="text-xl sm:text-2xl font-bold text-foreground mb-4 sm:mb-6">Fines & Payments</h2>
                
                {/* Fines Summary */}
                <div className="responsive-grid mb-6 sm:mb-8">
                  <Card>
                    <CardHeader className="pb-2 sm:pb-3">
                      <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">Total Pending</CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <div className="text-lg sm:text-2xl font-bold text-destructive">₱{totalFines.toFixed(2)}</div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2 sm:pb-3">
                      <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">Pending Fines</CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <div className="text-lg sm:text-2xl font-bold text-warning">{pendingFines}</div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2 sm:pb-3">
                      <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">Excused Fines</CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <div className="text-lg sm:text-2xl font-bold text-blue-600">{excusedFines}</div>
                    </CardContent>
                  </Card>
                </div>

                {/* Fines List */}
                {finesLoading ? (
                  <div className="text-center py-8 sm:py-12">
                    <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-muted-foreground">Loading fines...</p>
                  </div>
                ) : studentFines.length > 0 ? (
                  <div className="space-y-3 sm:space-y-4">
                    <h3 className="text-base sm:text-lg font-semibold text-foreground mb-3 sm:mb-4">Fine Details</h3>
                    {studentFines.map((fine, index) => {
                      // Helper function to get session icon
                      const getSessionIcon = (sessionType?: string) => {
                        switch (sessionType) {
                          case 'Morning Time In': return Sunrise;
                          case 'Morning Time Out': return Sun;
                          case 'Afternoon Time In': return Sunset;
                          case 'Afternoon Time Out': return Moon;
                          default: return AlertTriangle;
                        }
                      };

                      const SessionIcon = getSessionIcon(fine.sessionType);
                      
                      return (
                        <Card key={fine.id || index} className="hover:shadow-md transition-shadow">
                          <CardContent className="p-4">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
                              <div className="min-w-0 flex-1 space-y-1">
                                {/* Day Number for multi-day events - only show if Day 2 or higher */}
                                {fine.dayNumber && fine.dayNumber > 1 && (
                                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                    Day {fine.dayNumber}
                                  </div>
                                )}
                                
                                {/* Session Type - if available */}
                                {fine.sessionType && (
                                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-muted-foreground">
                                    <SessionIcon className="w-3.5 h-3.5" />
                                    <span>Missed {fine.sessionType}</span>
                                  </div>
                                )}
                                
                                {/* Event Title */}
                                <h4 className="font-semibold text-sm sm:text-base">{fine.eventTitle}</h4>
                                
                                {/* Excuse/Fine Status Info */}
                                <div className="flex items-center text-xs sm:text-sm text-muted-foreground/70 mt-1">
                                  <AlertTriangle className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />
                                  {fine.status === 'excused' 
                                    ? `Excused by ${((fine as any).excusedByRole || (((fine as any).excusedBy || '').toLowerCase() === 'dean' ? 'Dean' : 'DSAS'))}${(fine as any).excusedByName ? ` ${(fine as any).excusedByName}` : ''}${fine.excuseReason ? ` (Reason: ${fine.excuseReason})` : ''}` 
                                    : !fine.sessionType 
                                      ? 'Fine issued for missed attendance'
                                      : `Fine issued for missed ${fine.sessionType}`
                                  }
                                </div>
                                
                                {/* Session Date */}
                                {fine.sessionDate && (
                                  <p className="text-xs sm:text-sm text-muted-foreground/70">
                                    Session Date: {new Date(fine.sessionDate).toLocaleDateString()}
                                  </p>
                                )}
                                
                                {/* Facilitator Name */}
                                {fine.facilitatorName && (
                                  <p className="text-xs sm:text-sm text-muted-foreground/70">
                                    Recorded by: {fine.facilitatorName}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-1">
                                {fine.status !== 'excused' && (
                                  <div className="text-base sm:text-lg font-bold text-destructive">₱{fine.fineAmount.toFixed(2)}</div>
                                )}
                                <div className="flex items-center gap-2">
                                  <Badge variant={
                                    fine.status === 'paid' ? 'default' : 
                                    fine.status === 'excused' ? 'secondary' : 
                                    'destructive'
                                  } className="text-xs">
                                    {fine.status === 'excused' 
                                      ? `Excused${fine.excuseReason ? ` (${fine.excuseReason})` : ''}`
                                      : fine.status}
                                  </Badge>
                                  {fine.status !== 'excused' && (
                                    <Button 
                                      variant="outline" 
                                      size="sm" 
                                      onClick={() => printReceipt(fine)}
                                      className="text-xs px-2 py-1"
                                    >
                                      <Printer className="w-3 h-3 mr-1" />
                                      Print
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-8 sm:py-12">
                    <PesoIcon className="w-12 h-12 sm:w-16 sm:h-16 text-muted-foreground mx-auto mb-4" />
                    <p className="text-muted-foreground mb-2">No fines on record</p>
                    <p className="text-xs sm:text-sm text-muted-foreground/70">
                      Keep attending events to maintain a clean record!
                    </p>
                  </div>
                )}
              </Card>
            </div>
          )}
          </div>
        </div>
        </div>
  );
};
