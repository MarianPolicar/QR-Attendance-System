import React, { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Badge } from './ui/badge';
import { Archive, Loader2, Download, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';
import { useToast } from './ui/use-toast';
import { archiveEvent } from '../services/archiveService';
import { updateEventInFirebase } from '../services/eventService';
import type { Event } from '../services/firebaseService';

interface ArchiveManagementProps {
  events: Event[];
  currentUserName: string;
  currentUserRole: string;
  onArchiveComplete?: () => void;
}

export const ArchiveManagement: React.FC<ArchiveManagementProps> = ({
  events,
  currentUserName,
  currentUserRole,
  onArchiveComplete
}) => {
  const { toast } = useToast();
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [academicYear, setAcademicYear] = useState<string>(new Date().getFullYear().toString());
  const [isArchiving, setIsArchiving] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);

  // Filter active events (not archived) - show all events that can be archived
  const activeEvents = events.filter(event => event.status !== 'archived');

  const selectedEvent = activeEvents.find(e => e.id === selectedEventId);

  const handleArchiveClick = () => {
    if (!selectedEventId) {
      toast({
        title: 'No Event Selected',
        description: 'Please select an event to archive.',
        variant: 'destructive'
      });
      return;
    }

    if (!academicYear) {
      toast({
        title: 'Academic Year Required',
        description: 'Please enter the academic year.',
        variant: 'destructive'
      });
      return;
    }

    setConfirmDialogOpen(true);
  };

  const handleConfirmArchive = async () => {
    if (!selectedEvent) return;

    setIsArchiving(true);
    setConfirmDialogOpen(false);

    try {
      // Step 1: Archive event data to cPanel
      const result = await archiveEvent(
        selectedEvent.id!.toString(),
        selectedEvent.title,
        academicYear,
        currentUserName,
        currentUserRole
      );

      if (result.success) {
        // Step 2: Mark event as archived in Firestore
        try {
          await updateEventInFirebase(selectedEvent.id!.toString(), {
            status: 'archived',
            archivedAt: new Date().toISOString(),
            archivedBy: currentUserName
          });
        } catch (error) {
          console.error('Failed to update event status:', error);
          // Continue even if status update fails
        }

        toast({
          title: 'Event Successfully Archived',
          description: `"${selectedEvent.title}" has been archived to cloud storage.`,
        });

        // Reset form
        setSelectedEventId('');
        
        if (onArchiveComplete) {
          onArchiveComplete();
        }
      } else {
        toast({
          title: 'Archive Failed',
          description: result.message,
          variant: 'destructive'
        });
      }
    } catch (error) {
      console.error('Archive error:', error);
      toast({
        title: 'Error',
        description: 'An unexpected error occurred while archiving.',
        variant: 'destructive'
      });
    } finally {
      setIsArchiving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center space-x-2">
            <Archive className="w-5 h-5 text-primary" />
            <CardTitle>Archive Event</CardTitle>
          </div>
          <CardDescription>
            Archive completed events to cPanel hosting. All attendance records, fines, and excuses will be exported and stored.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="event-select">Select Event to Archive</Label>
            <Select
              value={selectedEventId}
              onValueChange={setSelectedEventId}
              disabled={isArchiving || isLoadingEvents}
            >
              <SelectTrigger id="event-select">
                <SelectValue placeholder={isLoadingEvents ? "Loading events..." : "Choose an event to archive"} />
              </SelectTrigger>
              <SelectContent>
                {isLoadingEvents ? (
                  <div className="p-4 flex items-center justify-center">
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    <span className="text-sm text-muted-foreground">Loading events...</span>
                  </div>
                ) : activeEvents.length === 0 ? (
                  <div className="p-4 text-center text-muted-foreground">
                    No events available for archiving
                  </div>
                ) : (
                  activeEvents.map(event => (
                    <SelectItem key={event.id} value={event.id!.toString()}>
                      <div className="flex items-center justify-between w-full">
                        <span>{event.title}</span>
                        {event.date && (
                          <span className="text-xs text-muted-foreground ml-2">• {event.date}</span>
                        )}
                      </div>
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Showing {activeEvents.length} active event{activeEvents.length !== 1 ? 's' : ''} available for archiving
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="academic-year">Academic Year</Label>
            <Input
              id="academic-year"
              type="text"
              placeholder="e.g., 2025"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              disabled={isArchiving}
            />
          </div>

          {selectedEvent && (
            <div className="rounded-lg border p-4 space-y-2 bg-muted/50">
              <h4 className="font-medium text-sm">Event Details</h4>
              <div className="text-sm space-y-1 text-muted-foreground">
                <p><span className="font-medium">Title:</span> {selectedEvent.title}</p>
                <p><span className="font-medium">Date:</span> {selectedEvent.date}</p>
                <p><span className="font-medium">Status:</span> <Badge variant="secondary">{selectedEvent.status}</Badge></p>
              </div>
            </div>
          )}

          <div className="flex items-start space-x-2 rounded-lg border border-blue-200 bg-blue-50 p-4">
            <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-blue-900">
              <p className="font-medium mb-1">Archive Process</p>
              <p>The following data will be exported and uploaded to cPanel:</p>
              <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Event details</li>
                <li>Attendance records</li>
                <li>Student fines</li>
                <li>Excused attendance</li>
                <li>Attendance status</li>
                <li>Attendance logs</li>
              </ul>
            </div>
          </div>

          <Button
            onClick={handleArchiveClick}
            disabled={!selectedEventId || !academicYear || isArchiving}
            className="w-full"
          >
            {isArchiving ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Archiving...
              </>
            ) : (
              <>
                <Archive className="w-4 h-4 mr-2" />
                Archive Event
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      <AlertDialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>⚠️ Confirm Archive</AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <p>Are you sure you want to archive <strong>"{selectedEvent?.title}"</strong>?</p>
              
              <div className="rounded-lg border p-3 bg-muted/50">
                <p className="font-medium text-sm mb-2">This will:</p>
                <ul className="list-disc list-inside space-y-1 text-sm">
                  <li>Export all event data as JSON files</li>
                  <li>Upload to cloud storage: /archives/{academicYear}/{selectedEventId}/</li>
                  <li>Mark event as "archived" in Firebase</li>
                  <li>Remove from active events list</li>
                </ul>
              </div>
              
              <div className="flex items-start space-x-2 text-sm">
                <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5 flex-shrink-0" />
                <p className="text-green-700">Original data will be safely stored and can be restored by admins.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isArchiving}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmArchive} disabled={isArchiving}>
              {isArchiving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Archiving...
                </>
              ) : (
                'Confirm Archive'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
