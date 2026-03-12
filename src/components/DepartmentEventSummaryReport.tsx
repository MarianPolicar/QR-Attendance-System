import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { PesoIcon } from '@/components/ui/peso-icon';
import { Loader2, FileText, Download } from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { toast } from 'sonner';

interface DepartmentEventSummaryReportProps {
  departmentName: string;
}

export const DepartmentEventSummaryReport: React.FC<DepartmentEventSummaryReportProps> = ({ 
  departmentName
}) => {
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<any[]>([]);
  const [grandTotal, setGrandTotal] = useState(0);
  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchEventSummaries = async () => {
      try {
        setLoading(true);

        // Fetch all events
        const eventsSnapshot = await getDocs(collection(db, 'events'));
        const allEvents = eventsSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as any[];

        // Fetch all fines
        const finesSnapshot = await getDocs(collection(db, 'studentFines'));
        const allFines = finesSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as any[];

        // Filter events by department
        const departmentEvents = allEvents.filter((event: any) => 
          (event.role || 'SSG') === departmentName
        );

        // Calculate summaries for each event
        const eventSummaries = departmentEvents.map((event: any) => {
          const eventFines = allFines.filter((fine: any) => fine.eventId === event.id);
          const totalAmount = eventFines.reduce((sum: number, fine: any) => sum + (fine.fineAmount || 0), 0);
          const uniqueStudents = new Set(eventFines.map((fine: any) => fine.studentId));

          return {
            eventName: event.title || 'Untitled Event',
            eventId: event.id || '',
            participants: uniqueStudents.size,
            totalAmount
          };
        });

        const total = eventSummaries.reduce((sum, event) => sum + event.totalAmount, 0);

        setEvents(eventSummaries);
        setGrandTotal(total);
      } catch (error) {
        console.error('Error fetching event summaries:', error);
        toast.error('Failed to load event summaries');
      } finally {
        setLoading(false);
      }
    };

    fetchEventSummaries();
  }, [departmentName]);

  const handleDownloadPDF = async () => {
    try {
      toast.loading('Generating PDF...', { id: 'pdf-download' });

      if (!reportRef.current) {
        toast.error('Could not find report', { id: 'pdf-download' });
        return;
      }

      const canvas = await html2canvas(reportRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        logging: false,
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const imgWidth = 210; // A4 width in mm
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, imgHeight);
      pdf.save(`${departmentName}_Events_Summary_${new Date().toISOString().split('T')[0]}.pdf`);

      toast.success('PDF downloaded successfully!', { id: 'pdf-download' });
    } catch (error) {
      console.error('Error generating PDF:', error);
      toast.error('Failed to generate PDF', { id: 'pdf-download' });
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          <span className="ml-2 text-muted-foreground">Loading event summaries...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="animate-fade-in-up" ref={reportRef}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center">
              <FileText className="w-5 h-5 mr-2" />
              {departmentName} Events Summary
            </CardTitle>
            <CardDescription>
              {events.length} event{events.length !== 1 ? 's' : ''} · Grand Total: ₱{grandTotal.toFixed(2)}
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleDownloadPDF}
            className="ml-4"
          >
            <Download className="w-4 h-4 mr-2" />
            Download PDF
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            No events found for {departmentName}
          </p>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50%]">Event Name</TableHead>
                  <TableHead className="text-center">Participants</TableHead>
                  <TableHead className="text-right">Total Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((event) => (
                  <TableRow key={event.eventId}>
                    <TableCell className="font-medium">{event.eventName}</TableCell>
                    <TableCell className="text-center">{event.participants}</TableCell>
                    <TableCell className="text-right font-mono">
                      <div className="flex items-center justify-end">
                        <PesoIcon className="w-3 h-3 mr-1" />
                        {event.totalAmount.toFixed(2)}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2} className="font-bold text-right">Grand Total:</TableCell>
                  <TableCell className="text-right font-bold">
                    <div className="flex items-center justify-end">
                      <PesoIcon className="w-4 h-4 mr-1" />
                      {grandTotal.toFixed(2)}
                    </div>
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
