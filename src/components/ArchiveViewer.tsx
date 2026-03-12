import React, { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Archive, Download, Loader2, RefreshCw, Search, Calendar, User, FileText } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';
import { useToast } from './ui/use-toast';
import { getArchives, restoreFromArchive, type ArchiveMetadata } from '../services/archiveService';

interface ArchiveViewerProps {
  currentUserRole: string;
  canRestore?: boolean;
}

export const ArchiveViewer: React.FC<ArchiveViewerProps> = ({
  currentUserRole,
  canRestore = false
}) => {
  const { toast } = useToast();
  const [archives, setArchives] = useState<ArchiveMetadata[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [selectedArchive, setSelectedArchive] = useState<ArchiveMetadata | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  useEffect(() => {
    loadArchives();
  }, [yearFilter]);

  const loadArchives = async () => {
    setIsLoading(true);
    try {
      const filters: any = {};
      if (yearFilter !== 'all') {
        filters.academicYear = yearFilter;
      }

      const data = await getArchives(filters);
      setArchives(data);
    } catch (error) {
      console.error('Error loading archives:', error);
      toast({
        title: 'Error',
        description: 'Failed to load archives. Please try again.',
        variant: 'destructive'
      });
    } finally {
      setIsLoading(false);
    }
  };

  const filteredArchives = archives.filter(archive =>
    archive.eventName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    archive.archivedBy.toLowerCase().includes(searchTerm.toLowerCase()) ||
    archive.academicYear.includes(searchTerm)
  );

  // Get unique years for filter
  const availableYears = Array.from(new Set(archives.map(a => a.academicYear))).sort().reverse();

  const handleDownload = (archive: ArchiveMetadata) => {
    window.open(archive.downloadURL, '_blank');
    toast({
      title: 'Opening Archive',
      description: `Opening archive folder for "${archive.eventName}"`,
    });
  };

  const handleRestoreClick = (archive: ArchiveMetadata) => {
    setSelectedArchive(archive);
    setRestoreDialogOpen(true);
  };

  const handleConfirmRestore = async () => {
    if (!selectedArchive) return;

    setIsRestoring(true);
    setRestoreDialogOpen(false);

    try {
      const result = await restoreFromArchive(
        selectedArchive.downloadURL,
        selectedArchive.eventId
      );

      if (result.success) {
        toast({
          title: 'Restore Successful',
          description: `"${selectedArchive.eventName}" has been restored from archive.`,
        });
      } else {
        toast({
          title: 'Restore Failed',
          description: result.message,
          variant: 'destructive'
        });
      }
    } catch (error) {
      console.error('Restore error:', error);
      toast({
        title: 'Error',
        description: 'An unexpected error occurred while restoring.',
        variant: 'destructive'
      });
    } finally {
      setIsRestoring(false);
      setSelectedArchive(null);
    }
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return 'N/A';
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Archive className="w-5 h-5 text-primary" />
              <CardTitle>Archived Events</CardTitle>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={loadArchives}
              disabled={isLoading}
            >
              <RefreshCw className={`w-4 h-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
          <CardDescription>
            View and download archived event data stored on cPanel hosting
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search archives..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <Select value={yearFilter} onValueChange={setYearFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Filter by year" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Years</SelectItem>
                {availableYears.map(year => (
                  <SelectItem key={year} value={year}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Archives Table */}
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredArchives.length === 0 ? (
            <div className="text-center py-12">
              <Archive className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No Archives Found</h3>
              <p className="text-sm text-muted-foreground">
                {archives.length === 0
                  ? 'No events have been archived yet.'
                  : 'No archives match your search criteria.'}
              </p>
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event Name</TableHead>
                    <TableHead>Academic Year</TableHead>
                    <TableHead>Records</TableHead>
                    <TableHead>Archived By</TableHead>
                    <TableHead>Archived Date</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredArchives.map((archive) => (
                    <TableRow key={archive.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center space-x-2">
                          <FileText className="w-4 h-4 text-muted-foreground" />
                          <span>{archive.eventName}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          <Calendar className="w-3 h-3 mr-1" />
                          {archive.academicYear}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">
                          <div>Attendance: {archive.recordCounts?.attendance || 0}</div>
                          <div>Fines: {archive.recordCounts?.fines || 0}</div>
                          <div>Excuses: {archive.recordCounts?.excuses || 0}</div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center space-x-2">
                          <User className="w-4 h-4 text-muted-foreground" />
                          <div>
                            <div className="text-sm font-medium">{archive.archivedBy}</div>
                            {archive.archivedByRole && (
                              <div className="text-xs text-muted-foreground">
                                {archive.archivedByRole}
                              </div>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(archive.archivedAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center space-x-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownload(archive)}
                          >
                            <Download className="w-4 h-4 mr-1" />
                            Download
                          </Button>
                          {canRestore && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleRestoreClick(archive)}
                              disabled={isRestoring}
                            >
                              {isRestoring ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <>
                                  <RefreshCw className="w-4 h-4 mr-1" />
                                  Restore
                                </>
                              )}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Restore Confirmation Dialog */}
      <AlertDialog open={restoreDialogOpen} onOpenChange={setRestoreDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore Archive</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to restore "{selectedArchive?.eventName}"?
              <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200">
                <p className="text-sm text-amber-900 font-medium">⚠️ Warning:</p>
                <p className="text-sm text-amber-800 mt-1">
                  This will re-import all archived data (attendance, fines, excuses) back into Firebase.
                  This action may create duplicate records if the data already exists.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmRestore}>
              Confirm Restore
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
