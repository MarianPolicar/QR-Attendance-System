import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Textarea } from './ui/textarea';
import { Loader2, Users, ArrowLeft, AlertTriangle, CheckCircle, Search, UserX } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import { query, where, collection, getDocs, updateDoc, doc, deleteDoc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useToast } from './ui/use-toast';
import { useAuth } from '../contexts/AuthContext';
import { ExcuseReasonDialog } from './ExcuseReasonDialog';
import { markAttendanceAsExcused, markEntireDayAsExcused, undoExcuseFine, undoAllExcusesForEvent, undoAllExcusesForDay, type StudentFine } from '../services/firebaseService';

interface EventFinesViewProps {
  event: {
    id?: string | number;
    title: string;
    date: string;
    fineAmount?: number;
  };
  onBack: () => void;
  userDepartmentId?: number; // For Dean filtering
  userRole?: string; // To check if DSAS (sees all) or Dean (sees own dept only)
}

export const EventFinesView: React.FC<EventFinesViewProps> = ({ event, onBack, userDepartmentId, userRole }) => {
  const [fines, setFines] = useState<StudentFine[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [studentNames, setStudentNames] = useState<{[key: string]: string}>({});
  const [studentDepartments, setStudentDepartments] = useState<{[key: string]: number}>({});
  const [excuseDialogOpen, setExcuseDialogOpen] = useState(false);
  const [excuseDayDialogOpen, setExcuseDayDialogOpen] = useState(false);
  const [selectedFine, setSelectedFine] = useState<StudentFine | null>(null);
  const [undoDialogOpen, setUndoDialogOpen] = useState(false);
  const [undoAllDialogOpen, setUndoAllDialogOpen] = useState(false);
  const [undoDayDialogOpen, setUndoDayDialogOpen] = useState(false);
  const [fineToUndo, setFineToUndo] = useState<StudentFine | null>(null);
  const [excuseReasonDialogOpen, setExcuseReasonDialogOpen] = useState(false);
  const [excuseDayReasonDialogOpen, setExcuseDayReasonDialogOpen] = useState(false);
  const [excuseType, setExcuseType] = useState<'session' | 'day'>('session');
  const { toast } = useToast();
  const { user } = useAuth();

  const isDean = userRole?.toLowerCase() === 'dean';
  const isDSAS = userRole?.toLowerCase() === 'dsas';

  useEffect(() => {
    if (!event.id) return;
    setLoading(true);

    const finesQueryRef = query(
      collection(db, 'studentFines'),
      where('eventId', '==', event.id.toString())
    );

    const unsubscribe = onSnapshot(finesQueryRef, async (snapshot) => {
      const eventFines = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as StudentFine[];

      // Fetch student names and departments for all fines
      const names: Record<string, string> = { ...studentNames };
      const departments: Record<string, number> = { ...studentDepartments };
      
      await Promise.all(eventFines.map(async (fine) => {
        // Always fetch department data, even if we already have the name
        if (!names[fine.studentId] || !departments[fine.studentId]) {
          try {
            const studentDoc = await getDoc(doc(db, 'studentAccounts', fine.studentId));
            if (studentDoc.exists()) {
              const studentData = studentDoc.data() as any;
              names[fine.studentId] = studentData.name || 'Unknown Student';
              departments[fine.studentId] = Number(studentData.departmentId) || 0;
            } else {
              names[fine.studentId] = 'Unknown Student';
              departments[fine.studentId] = 0;
            }
          } catch (e) {
            names[fine.studentId] = 'Unknown Student';
            departments[fine.studentId] = 0;
          }
        }
      }));
      
      setStudentNames(names);
      setStudentDepartments(departments);

      // Filter fines by department if user is Dean
      let filteredEventFines = eventFines;
      if (isDean && userDepartmentId) {
        filteredEventFines = eventFines.filter(fine => {
          const studentDeptId = departments[fine.studentId];
          return Number(studentDeptId) === Number(userDepartmentId);
        });
      }

      // Sort: pending first, then excused, then paid; within each, by name
      const statusOrder = (s: string) => (s === 'pending' ? 0 : s === 'excused' ? 1 : 2);
      const sorted = [...filteredEventFines].sort((a, b) => {
        const so = statusOrder(a.status) - statusOrder(b.status);
        if (so !== 0) return so;
        const na = names[a.studentId] || '';
        const nb = names[b.studentId] || '';
        return na.localeCompare(nb);
      });
      setFines(sorted);
      setLoading(false);
    }, (error) => {
      console.error('Error subscribing to event fines:', error);
      toast({ title: 'Error', description: 'Failed to load fines for this event', variant: 'destructive' });
      setLoading(false);
    });

    return () => unsubscribe();
  }, [event.id, isDean, userDepartmentId]);

  const handleMarkAsPaid = async (fineId: string) => {
    try {
      await updateDoc(doc(db, 'studentFines', fineId), {
        status: 'paid'
      });
      
      setFines(prev => prev.map(fine => 
        fine.id === fineId ? { ...fine, status: 'paid' as const } : fine
      ));

      toast({
        title: "Success",
        description: "Fine marked as paid",
      });
    } catch (error) {
      console.error('Error updating fine status:', error);
      toast({
        title: "Error",
        description: "Failed to update fine status",
        variant: "destructive",
      });
    }
  };

  const handleExcuseFine = (fine: StudentFine) => {
    setSelectedFine(fine);
    setExcuseType('session');
    setExcuseReasonDialogOpen(true);
  };

  const handleExcuseEntireDay = (fine: StudentFine) => {
    setSelectedFine(fine);
    setExcuseType('day');
    setExcuseDayReasonDialogOpen(true);
  };

  const submitExcuseFine = async (reason: string) => {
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
        reason,
        user?.name || 'Unknown', // excuser's name
        (user?.adminRole || user?.role || 'Dean') as 'Dean' | 'DSAS',
        selectedFine.sessionType,
        selectedFine.dayNumber
      );

      toast({
        title: "Success",
        description: `Student successfully excused for ${selectedFine.sessionType}${selectedFine.dayNumber ? ` (Day ${selectedFine.dayNumber})` : ''} (Reason: ${reason})`,
      });

      // Close dialog; real-time listeners will refresh the list
      setExcuseReasonDialogOpen(false);
      setSelectedFine(null);
    } catch (error) {
      console.error('Error excusing student:', error);
      toast({
        title: "Error",
        description: "Failed to excuse student. Please try again.",
        variant: "destructive",
      });
    }
  };

  const submitExcuseEntireDay = async (reason: string) => {
    if (!selectedFine || !selectedFine.dayNumber) {
      toast({
        title: "Error",
        description: "No fine or day number selected",
        variant: "destructive",
      });
      return;
    }

    try {
      const count = await markEntireDayAsExcused(
        selectedFine.eventId,
        selectedFine.studentId,
        selectedFine.dayNumber,
        reason,
        user?.name || 'Unknown',
        (user?.adminRole || user?.role || 'Dean') as 'Dean' | 'DSAS'
      );

      toast({
        title: "Success",
        description: `Student successfully excused for entire Day ${selectedFine.dayNumber} (Reason: ${reason}). (${count} session(s) excused)`,
      });

      setExcuseDayReasonDialogOpen(false);
      setSelectedFine(null);
    } catch (error) {
      console.error('Error excusing entire day:', error);
      toast({
        title: "Error",
        description: "Failed to excuse entire day. Please try again.",
        variant: "destructive",
      });
    }
  };

  // Check if user can excuse students (Dean or DSAS only)
  const roleLower = (user?.adminRole || user?.role || '').toString().toLowerCase();
  const canExcuseStudents = roleLower === 'dean' || roleLower === 'dsas';

  const handleUndoExcuse = (fine: StudentFine) => {
    setFineToUndo(fine);
    setUndoDialogOpen(true);
  };

  const confirmUndoExcuse = async () => {
    if (!fineToUndo?.id) {
      toast({
        title: "Error",
        description: "No fine selected",
        variant: "destructive",
      });
      return;
    }

    try {
      await undoExcuseFine(fineToUndo.id);
      
      toast({
        title: "Success",
        description: "Fine successfully marked as active.",
      });

      setUndoDialogOpen(false);
      setFineToUndo(null);
    } catch (error) {
      console.error('Error undoing excuse:', error);
      toast({
        title: "Error",
        description: "Failed to undo excuse. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleUndoAllExcuses = () => {
    setUndoAllDialogOpen(true);
  };

  const confirmUndoAllExcuses = async () => {
    if (!event.id) {
      toast({
        title: "Error",
        description: "Event ID not found",
        variant: "destructive",
      });
      return;
    }

    try {
      const count = await undoAllExcusesForEvent(event.id.toString());
      
      toast({
        title: "Success",
        description: `All fines for this event successfully marked as active. (${count} fines updated)`,
      });

      setUndoAllDialogOpen(false);
    } catch (error) {
      console.error('Error undoing all excuses:', error);
      toast({
        title: "Error",
        description: "Failed to undo excuses. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleUndoDayExcuses = (fine: StudentFine) => {
    setFineToUndo(fine);
    setUndoDayDialogOpen(true);
  };

  const confirmUndoDayExcuses = async () => {
    if (!fineToUndo || !fineToUndo.dayNumber) {
      toast({
        title: "Error",
        description: "No fine or day number selected",
        variant: "destructive",
      });
      return;
    }

    try {
      const count = await undoAllExcusesForDay(
        fineToUndo.eventId,
        fineToUndo.studentId,
        fineToUndo.dayNumber
      );
      
      toast({
        title: "Success",
        description: `All excuses for Day ${fineToUndo.dayNumber} successfully reverted. (${count} fines updated)`,
      });

      setUndoDayDialogOpen(false);
      setFineToUndo(null);
    } catch (error) {
      console.error('Error undoing day excuses:', error);
      toast({
        title: "Error",
        description: "Failed to undo day excuses. Please try again.",
        variant: "destructive",
      });
    }
  };

  // Filter fines based on search term
  const filteredFines = fines.filter(fine => {
    const studentName = studentNames[fine.studentId] || '';
    return studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
           fine.studentId.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const pendingFines = filteredFines.filter(f => f.status === 'pending');
  const paidFines = filteredFines.filter(f => f.status === 'paid');
  const excusedFines = filteredFines.filter(f => f.status === 'excused');
  const totalPendingAmount = pendingFines.reduce((sum, fine) => sum + fine.fineAmount, 0);
  const totalAmount = fines.reduce((sum, fine) => sum + fine.fineAmount, 0);
  const totalPaidAmount = fines.filter(f => f.status === 'paid').reduce((sum, fine) => sum + fine.fineAmount, 0);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-green-100 p-4">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-green-100 p-4">
      <div className="max-w-6xl mx-auto">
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
          <h1 className="text-3xl font-bold text-green-800">Event Fines</h1>
          <p className="text-green-600">{event.title} - {event.date}</p>
        </div>

        {/* Search Bar */}
        <div className="mb-6">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
            <Input
              type="text"
              placeholder="Search students by name or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {/* Undo All Excuses Button */}
        {canExcuseStudents && excusedFines.length > 0 && (
          <div className="mb-4">
            <Button
              variant="outline"
              onClick={handleUndoAllExcuses}
              className="bg-orange-50 hover:bg-orange-100 text-orange-600 border-orange-300"
            >
              Undo All Excused
            </Button>
          </div>
        )}

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-6 gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <Users className="h-8 w-8 text-blue-600" />
                <div>
                  <p className="text-2xl font-bold text-foreground">{fines.length}</p>
                  <p className="text-sm text-muted-foreground">Total Fines</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <AlertTriangle className="h-8 w-8 text-orange-600" />
                <div>
                  <p className="text-2xl font-bold text-foreground">{pendingFines.length}</p>
                  <p className="text-sm text-muted-foreground">Pending</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <CheckCircle className="h-8 w-8 text-green-600" />
                <div>
                  <p className="text-2xl font-bold text-foreground">{paidFines.length}</p>
                  <p className="text-sm text-muted-foreground">Paid</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <PesoIcon className="h-8 w-8 text-green-600" />
                <div>
                  <p className="text-2xl font-bold text-foreground">₱{totalPaidAmount.toFixed(2)}</p>
                  <p className="text-sm text-muted-foreground">Paid Amount</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <UserX className="h-8 w-8 text-blue-600" />
                <div>
                  <p className="text-2xl font-bold text-foreground">{excusedFines.length}</p>
                  <p className="text-sm text-muted-foreground">Excused</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <PesoIcon className="h-8 w-8 text-red-600" />
                <div>
                  <p className="text-2xl font-bold text-foreground">₱{totalPendingAmount.toFixed(2)}</p>
                  <p className="text-sm text-muted-foreground">Outstanding</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Fines List */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PesoIcon className="h-5 w-5" />
              Fine Details
            </CardTitle>
          </CardHeader>
          <CardContent>
            {filteredFines.length === 0 ? (
              <div className="text-center py-8">
                <PesoIcon className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-lg font-medium text-muted-foreground mb-2">
                  {searchTerm ? 'No students match your search criteria.' : 'No Fines for This Event'}
                </p>
                <p className="text-sm text-muted-foreground">
                  {!searchTerm && event.fineAmount ? 'All students attended this event.' : !searchTerm ? 'This event does not have fines configured.' : 'Try adjusting your search terms.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredFines.map((fine) => (
                  <div 
                    key={fine.id} 
                    className={`border rounded-lg p-4 ${
                      fine.status === 'pending' ? 'border-orange-200 bg-orange-50' : 
                      fine.status === 'excused' ? 'border-blue-200 bg-blue-50' : 'border-green-200 bg-green-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <h4 className="font-medium text-foreground">
                            {studentNames[fine.studentId] || 'Unknown Student'}
                          </h4>
                          <Badge variant="outline" className="text-xs">
                            ID: {fine.studentId}
                          </Badge>
                          <Badge variant={fine.status === 'pending' ? 'destructive' : fine.status === 'excused' ? 'outline' : 'secondary'}>
                            {fine.status === 'pending' ? 'UNPAID' : fine.status === 'excused' ? 'EXCUSED' : 'PAID'}
                          </Badge>
                          {fine.status === 'excused' && (
                            <>
                              <Badge variant="outline" className="bg-blue-50 text-blue-600 border-blue-200">
                                {`Excused by ${((fine as any).excusedByRole || (((fine as any).excusedBy || '').toLowerCase() === 'dean' ? 'Dean' : 'DSAS'))}${(fine as any).excusedByName ? ` ${ (fine as any).excusedByName }` : ''}`}
                              </Badge>
                              {canExcuseStudents && (
                                <div className="flex gap-1">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleUndoExcuse(fine)}
                                    className="text-orange-600 hover:text-orange-700 hover:bg-orange-50 h-6 px-2 text-xs"
                                  >
                                    Undo
                                  </Button>
                                  {fine.dayNumber && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => handleUndoDayExcuses(fine)}
                                      className="text-red-600 hover:text-red-700 hover:bg-red-50 h-6 px-2 text-xs"
                                    >
                                      Undo Day
                                    </Button>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                        
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                          <div>
                            <p className="text-muted-foreground">Amount</p>
                            <p className="font-semibold text-foreground">₱{fine.fineAmount.toFixed(2)}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Created</p>
                            <p className="text-foreground">
                              {fine.createdAt instanceof Date 
                                ? fine.createdAt.toLocaleDateString()
                                : (fine.createdAt as any)?.toDate?.()?.toLocaleDateString() ?? 'N/A'
                              }
                            </p>
                          </div>
                          {fine.dueDate && (
                            <div>
                              <p className="text-muted-foreground">Due Date</p>
                              <p className="text-foreground">
                                {new Date(fine.dueDate).toLocaleDateString()}
                              </p>
                            </div>
                          )}
                          <div>
                            <p className="text-muted-foreground">Event</p>
                            <p className="text-foreground">{fine.eventTitle}</p>
                          </div>
                          {fine.facilitatorName && (
                            <div>
                              <p className="text-muted-foreground">Facilitator</p>
                              <p className="text-foreground">{fine.facilitatorName}</p>
                            </div>
                          )}
                        </div>
                      </div>
                      
                      {fine.status === 'pending' && canExcuseStudents && (
                        <div className="ml-4 flex flex-col sm:flex-row gap-2">
                          <Button
                            size="sm"
                            onClick={() => handleExcuseFine(fine)}
                            className="bg-blue-600 hover:bg-blue-700 text-xs sm:text-sm"
                          >
                            🕒 Excuse Session
                          </Button>
                          {fine.dayNumber && (
                            <Button
                              size="sm"
                              onClick={() => handleExcuseEntireDay(fine)}
                              className="bg-purple-600 hover:bg-purple-700 text-xs sm:text-sm"
                            >
                              📅 Excuse Entire Day
                            </Button>
                          )}
                        </div>
                      )}
                      {fine.status === 'excused' && (
                        <div className="ml-4">
                          <p className="text-sm text-blue-600">
                            Excused by {((fine as any).excusedByRole || (((fine as any).excusedBy || '').toLowerCase() === 'dean' ? 'Dean' : 'DSAS'))}
                            {(fine as any).excuseReason && ` (Reason: ${(fine as any).excuseReason})`}
                            {(fine as any).excusedByName && ` - ${(fine as any).excusedByName}`}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Excuse Student Dialog - replaced with reason dialog */}
      <ExcuseReasonDialog
        open={excuseReasonDialogOpen}
        onOpenChange={setExcuseReasonDialogOpen}
        onConfirm={submitExcuseFine}
        title="Excuse Session"
        description={selectedFine ? `Excusing ${studentNames[selectedFine.studentId] || 'Unknown'} for ${selectedFine.sessionType}${selectedFine.dayNumber ? ` (Day ${selectedFine.dayNumber})` : ''}. Select a reason:` : ''}
        confirmButtonText="Excuse Session"
      />

      {/* Excuse Entire Day Dialog - replaced with reason dialog */}
      <ExcuseReasonDialog
        open={excuseDayReasonDialogOpen}
        onOpenChange={setExcuseDayReasonDialogOpen}
        onConfirm={submitExcuseEntireDay}
        title="Excuse Entire Day"
        description={selectedFine ? `Excusing ${studentNames[selectedFine.studentId] || 'Unknown'} for entire Day ${selectedFine.dayNumber}. This will excuse ALL sessions (Morning In/Out, Afternoon In/Out) on this day. Select a reason:` : ''}
        confirmButtonText="Excuse Entire Day"
      />


      {/* Undo Excuse Dialog */}
      <Dialog open={undoDialogOpen} onOpenChange={setUndoDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Undo Excuse</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {fineToUndo && (
              <div className="p-4 bg-orange-50 rounded-lg border border-orange-200">
                <p className="text-sm text-gray-700">Student: {studentNames[fineToUndo.studentId] || 'Unknown'}</p>
                <p className="text-sm text-gray-700">Event: {event.title}</p>
                <p className="text-sm text-gray-700">Fine Amount: ₱{fineToUndo.fineAmount}</p>
                <p className="text-sm text-orange-600 font-medium mt-2">Are you sure you want to mark this fine as active again?</p>
              </div>
            )}
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setUndoDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={confirmUndoExcuse} className="bg-orange-600 hover:bg-orange-700">
                Undo Excuse
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Undo All Excuses Dialog */}
      <Dialog open={undoAllDialogOpen} onOpenChange={setUndoAllDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Undo All Excuses</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 bg-orange-50 rounded-lg border border-orange-200">
              <p className="text-sm text-gray-700">Event: {event.title}</p>
              <p className="text-sm text-gray-700">Excused Fines: {excusedFines.length}</p>
              <p className="text-sm text-orange-600 font-medium mt-2">Are you sure you want to mark all excused fines in this event as active?</p>
              <p className="text-xs text-gray-500 mt-1">This action will revert all {excusedFines.length} excused fine(s) back to pending status.</p>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setUndoAllDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={confirmUndoAllExcuses} className="bg-orange-600 hover:bg-orange-700">
                Undo All Excuses
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Undo Day Excuses Dialog */}
      <Dialog open={undoDayDialogOpen} onOpenChange={setUndoDayDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Undo Day Excuses</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {fineToUndo && (
              <div className="p-4 bg-red-50 rounded-lg border border-red-200">
                <p className="text-sm text-gray-700">Student: {studentNames[fineToUndo.studentId] || 'Unknown'}</p>
                <p className="text-sm text-gray-700">Event: {event.title}</p>
                <p className="text-sm text-gray-700">Day: {fineToUndo.dayNumber}</p>
                <p className="text-sm text-red-600 font-medium mt-2">This will revert ALL excused sessions for Day {fineToUndo.dayNumber} back to pending.</p>
              </div>
            )}
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setUndoDayDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={confirmUndoDayExcuses} className="bg-red-600 hover:bg-red-700">
                Undo Day Excuses
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};