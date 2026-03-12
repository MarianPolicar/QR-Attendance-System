import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Download, Upload, Database, Clock, FileArchive, Loader2, AlertTriangle, CheckCircle2, Calendar, RefreshCw } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, setDoc, deleteDoc, writeBatch, Timestamp, query, orderBy, limit } from 'firebase/firestore';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';

interface BackupRecord {
  id: string;
  timestamp: Date;
  fileSize: number;
  collectionCount: number;
  totalRecords: number;
  status: 'completed' | 'failed';
  autoBackup: boolean;
}

interface BackupData {
  metadata: {
    timestamp: string;
    version: string;
    collections: string[];
  };
  data: {
    [collectionName: string]: any[];
  };
}

const COLLECTIONS_TO_BACKUP = [
  'users',
  'events',
  'attendance',
  'fines',
  'excuses',
  'departments',
  'adminAccounts',
  'attendanceLogs'
];

export const BackupManagement: React.FC = () => {
  const { toast } = useToast();
  const [backupHistory, setBackupHistory] = useState<BackupRecord[]>([]);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(false);
  const [autoBackupFrequency, setAutoBackupFrequency] = useState<'daily' | 'weekly'>('daily');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupData | null>(null);
  const [restoreProgress, setRestoreProgress] = useState<number>(0);
  const [currentCollection, setCurrentCollection] = useState<string>('');
  const [collectionProgress, setCollectionProgress] = useState<Record<string, { processed: number; total: number }>>({});

  useEffect(() => {
    loadBackupHistory();
    loadAutoBackupSettings();
  }, []);

  const loadBackupHistory = async () => {
    try {
      const backupsRef = collection(db, 'backups');
      const q = query(backupsRef, orderBy('timestamp', 'desc'), limit(20));
      const snapshot = await getDocs(q);
      
      const history: BackupRecord[] = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          timestamp: data.timestamp.toDate(),
          fileSize: data.fileSize,
          collectionCount: data.collectionCount,
          totalRecords: data.totalRecords,
          status: data.status,
          autoBackup: data.autoBackup || false
        };
      });
      
      setBackupHistory(history);
    } catch (error) {
      console.error('Error loading backup history:', error);
    }
  };

  const loadAutoBackupSettings = async () => {
    try {
      const settingsRef = doc(db, 'systemSettings', 'autoBackup');
      const settingsSnap = await getDocs(collection(db, 'systemSettings'));
      
      settingsSnap.forEach(doc => {
        if (doc.id === 'autoBackup') {
          const data = doc.data();
          setAutoBackupEnabled(data.enabled || false);
          setAutoBackupFrequency(data.frequency || 'daily');
        }
      });
    } catch (error) {
      console.error('Error loading auto-backup settings:', error);
    }
  };

  const createBackup = async (isAuto = false) => {
    setIsBackingUp(true);
    
    try {
      toast({
        title: "Backup Started",
        description: "Creating backup of all collections...",
        className: "border-blue-200 bg-blue-50 text-blue-900",
      });

      const backupData: BackupData = {
        metadata: {
          timestamp: new Date().toISOString(),
          version: '1.0',
          collections: COLLECTIONS_TO_BACKUP
        },
        data: {}
      };

      let totalRecords = 0;

      // Fetch all collections
      for (const collectionName of COLLECTIONS_TO_BACKUP) {
        try {
          const collectionRef = collection(db, collectionName);
          const snapshot = await getDocs(collectionRef);
          
          const records = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          }));
          
          backupData.data[collectionName] = records;
          totalRecords += records.length;
        } catch (error) {
          console.warn(`Failed to backup collection ${collectionName}:`, error);
          backupData.data[collectionName] = [];
        }
      }

      // Create ZIP file
      const zip = new JSZip();
      
      // Add metadata
      zip.file('metadata.json', JSON.stringify(backupData.metadata, null, 2));
      
      // Add each collection as separate JSON file
      for (const [collectionName, records] of Object.entries(backupData.data)) {
        zip.file(`${collectionName}.json`, JSON.stringify(records, null, 2));
      }
      
      // Add complete backup file
      zip.file('complete-backup.json', JSON.stringify(backupData, null, 2));

      // Generate ZIP
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const fileSize = zipBlob.size;

      // Save backup record to Firestore
      const backupId = `backup_${Date.now()}`;
      await setDoc(doc(db, 'backups', backupId), {
        timestamp: Timestamp.now(),
        fileSize,
        collectionCount: COLLECTIONS_TO_BACKUP.length,
        totalRecords,
        status: 'completed',
        autoBackup: isAuto
      });

      // Download the ZIP file
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
      saveAs(zipBlob, `ndkc-attendance-backup-${timestamp}.zip`);

      // Refresh history
      await loadBackupHistory();

      toast({
        title: "Backup Complete",
        description: `Successfully backed up ${totalRecords} records from ${COLLECTIONS_TO_BACKUP.length} collections.`,
        className: "border-green-200 bg-green-50 text-green-900",
      });

    } catch (error) {
      console.error('Backup error:', error);
      toast({
        title: "Backup Failed",
        description: error instanceof Error ? error.message : "An error occurred during backup.",
        variant: "destructive",
      });
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);

    try {
      // Read and preview the backup file
      const zip = new JSZip();
      const zipContent = await zip.loadAsync(file);
      
      // Try to read metadata
      const metadataFile = zipContent.file('metadata.json');
      if (metadataFile) {
        const metadataText = await metadataFile.async('text');
        const metadata = JSON.parse(metadataText);
        
        // Read complete backup
        const completeFile = zipContent.file('complete-backup.json');
        if (completeFile) {
          const backupText = await completeFile.async('text');
          const backupData = JSON.parse(backupText);
          setRestorePreview(backupData);
          
          toast({
            title: "Backup File Loaded",
            description: `Valid backup from ${new Date(metadata.timestamp).toLocaleString()}`,
            className: "border-blue-200 bg-blue-50 text-blue-900",
          });
        }
      } else {
        throw new Error('Invalid backup file format');
      }
    } catch (error) {
      toast({
        title: "Invalid Backup File",
        description: "The selected file is not a valid backup file.",
        variant: "destructive",
      });
      setSelectedFile(null);
      setRestorePreview(null);
    }
  };

  const restoreFromBackup = async () => {
    if (!restorePreview) return;

    setIsRestoring(true);
    setRestoreProgress(0);
    setCollectionProgress({});
    setCurrentCollection('');

    try {
      toast({
        title: "Restore Started",
        description: "Restoring data from backup. This may take a few minutes...",
        className: "border-blue-200 bg-blue-50 text-blue-900",
      });

      let totalRestored = 0;
      const BATCH_SIZE = 500; // Firestore batch limit
      const totalRecords = Object.values(restorePreview.data).reduce((sum, arr) => sum + arr.length, 0);

      // Initialize collection progress tracking
      const initialProgress: Record<string, { processed: number; total: number }> = {};
      Object.entries(restorePreview.data).forEach(([collectionName, records]) => {
        if (records.length > 0) {
          initialProgress[collectionName] = { processed: 0, total: records.length };
        }
      });

      // Restore each collection
      for (const [collectionName, records] of Object.entries(restorePreview.data)) {
        if (records.length === 0) continue;

        setCurrentCollection(collectionName);
        const collectionRef = collection(db, collectionName);
        
        // Process records in batches of 500
        for (let i = 0; i < records.length; i += BATCH_SIZE) {
          const batch = writeBatch(db);
          const batchRecords = records.slice(i, i + BATCH_SIZE);
          
          batchRecords.forEach((record: any) => {
            const { id, ...data } = record;
            const docRef = doc(collectionRef, id);
            batch.set(docRef, data);
          });

          await batch.commit();
          totalRestored += batchRecords.length;
          
          // Update collection-specific progress
          setCollectionProgress(prev => ({
            ...prev,
            [collectionName]: {
              processed: Math.min(i + BATCH_SIZE, records.length),
              total: records.length
            }
          }));
          
          // Update overall progress
          const progress = Math.round((totalRestored / totalRecords) * 100);
          setRestoreProgress(progress);
        }
      }

      setRestoreProgress(100);
      setCurrentCollection('');

      toast({
        title: "Restore Complete",
        description: `Successfully restored ${totalRestored} records.`,
        className: "border-green-200 bg-green-50 text-green-900",
      });

      // Clear selections
      setSelectedFile(null);
      setRestorePreview(null);
      setRestoreProgress(0);
      setCollectionProgress({});
      
      // Reload backup history
      await loadBackupHistory();

    } catch (error) {
      console.error('Restore error:', error);
      toast({
        title: "Restore Failed",
        description: error instanceof Error ? error.message : "An error occurred during restore.",
        variant: "destructive",
      });
      setRestoreProgress(0);
      setCurrentCollection('');
      setCollectionProgress({});
    } finally {
      setIsRestoring(false);
    }
  };

  const toggleAutoBackup = async () => {
    try {
      const newStatus = !autoBackupEnabled;
      const settingsRef = doc(db, 'systemSettings', 'autoBackup');
      
      await setDoc(settingsRef, {
        enabled: newStatus,
        frequency: autoBackupFrequency,
        lastUpdated: Timestamp.now()
      });

      setAutoBackupEnabled(newStatus);

      toast({
        title: newStatus ? "Auto-Backup Enabled" : "Auto-Backup Disabled",
        description: newStatus 
          ? `Automatic backups will run ${autoBackupFrequency}.` 
          : "Automatic backups have been disabled.",
        className: "border-green-200 bg-green-50 text-green-900",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update auto-backup settings.",
        variant: "destructive",
      });
    }
  };

  const updateAutoBackupFrequency = async (frequency: 'daily' | 'weekly') => {
    try {
      const settingsRef = doc(db, 'systemSettings', 'autoBackup');
      
      await setDoc(settingsRef, {
        enabled: autoBackupEnabled,
        frequency,
        lastUpdated: Timestamp.now()
      });

      setAutoBackupFrequency(frequency);

      toast({
        title: "Frequency Updated",
        description: `Auto-backup frequency set to ${frequency}.`,
        className: "border-blue-200 bg-blue-50 text-blue-900",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update backup frequency.",
        variant: "destructive",
      });
    }
  };

  const deleteBackupRecord = async (backupId: string) => {
    try {
      await deleteDoc(doc(db, 'backups', backupId));
      await loadBackupHistory();
      
      toast({
        title: "Record Deleted",
        description: "Backup record has been removed from history.",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to delete backup record.",
        variant: "destructive",
      });
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  return (
    <div className="space-y-6">
      {/* Warning Banner */}
      <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5" />
        <div>
          <p className="text-sm font-medium text-amber-900">
            Important: Ensure you securely store backups. Restoring will overwrite existing data.
          </p>
        </div>
      </div>

      {/* Backup Actions */}
      <div className="grid md:grid-cols-2 gap-6">
        {/* Create Backup */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="w-5 h-5 text-green-600" />
              Create Backup
            </CardTitle>
            <CardDescription>
              Download a complete backup of all system data
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => createBackup(false)}
              disabled={isBackingUp}
              className="w-full bg-green-600 hover:bg-green-700"
            >
              {isBackingUp ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Creating Backup...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 mr-2" />
                  Backup Now
                </>
              )}
            </Button>
            <p className="text-xs text-muted-foreground mt-3">
              Backup includes: {COLLECTIONS_TO_BACKUP.join(', ')}
            </p>
          </CardContent>
        </Card>

        {/* Restore Backup */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="w-5 h-5 text-blue-600" />
              Restore Backup
            </CardTitle>
            <CardDescription>
              Upload and restore data from a backup file
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Input
                type="file"
                accept=".zip"
                onChange={handleFileSelect}
                disabled={isRestoring}
                className="cursor-pointer"
              />
            </div>
            
            {restorePreview && (
              <div className="bg-blue-50 border border-blue-200 rounded p-3 text-sm">
                <p className="font-medium text-blue-900">Backup Preview:</p>
                <p className="text-blue-700">
                  Date: {new Date(restorePreview.metadata.timestamp).toLocaleString()}
                </p>
                <p className="text-blue-700">
                  Collections: {restorePreview.metadata.collections.length}
                </p>
                <p className="text-blue-700">
                  Total Records: {Object.values(restorePreview.data).reduce((sum, arr) => sum + arr.length, 0)}
                </p>
              </div>
            )}

            {isRestoring && restoreProgress > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Overall Progress</span>
                  <span className="font-medium">{restoreProgress}%</span>
                </div>
                <Progress value={restoreProgress} className="h-2" />
                
                {currentCollection && (
                  <div className="text-sm text-blue-700 font-medium">
                    Currently restoring: {currentCollection}
                  </div>
                )}
                
                <div className="max-h-32 overflow-y-auto space-y-1 text-xs">
                  {Object.entries(collectionProgress).map(([collection, { processed, total }]) => (
                    <div key={collection} className="flex items-center justify-between py-1 border-b border-border/50">
                      <span className="text-muted-foreground capitalize">{collection}</span>
                      <span className={processed === total ? "text-green-600 font-medium" : "text-foreground"}>
                        {processed.toLocaleString()} / {total.toLocaleString()}
                        {processed === total && " ✓"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  disabled={!selectedFile || isRestoring}
                  variant="destructive"
                  className="w-full"
                >
                  {isRestoring ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Restoring...
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 mr-2" />
                      Restore Data
                    </>
                  )}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Confirm Data Restore</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will overwrite all existing data with the backup data. This action cannot be undone. 
                    Are you sure you want to proceed?
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={restoreFromBackup} className="bg-destructive hover:bg-destructive/90">
                    Yes, Restore Data
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardContent>
        </Card>
      </div>

      {/* Auto-Backup Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-purple-600" />
            Automatic Backup
          </CardTitle>
          <CardDescription>
            Schedule automatic backups of your system data
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <Label htmlFor="auto-backup-toggle">Enable Auto-Backup</Label>
              <Badge variant={autoBackupEnabled ? "default" : "secondary"}>
                {autoBackupEnabled ? "Enabled" : "Disabled"}
              </Badge>
            </div>
            <Button
              id="auto-backup-toggle"
              onClick={toggleAutoBackup}
              variant={autoBackupEnabled ? "default" : "outline"}
            >
              {autoBackupEnabled ? "Disable" : "Enable"}
            </Button>
          </div>

          {autoBackupEnabled && (
            <div className="space-y-2">
              <Label>Backup Frequency</Label>
              <Select value={autoBackupFrequency} onValueChange={updateAutoBackupFrequency}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Backup History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-gray-600" />
            Backup History
          </CardTitle>
          <CardDescription>
            View and manage previous backups
          </CardDescription>
        </CardHeader>
        <CardContent>
          {backupHistory.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <FileArchive className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p>No backups found. Create your first backup to get started.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date & Time</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Collections</TableHead>
                    <TableHead>Records</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {backupHistory.map((backup) => (
                    <TableRow key={backup.id}>
                      <TableCell className="font-medium">
                        {backup.timestamp.toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Badge variant={backup.autoBackup ? "secondary" : "outline"}>
                          {backup.autoBackup ? "Auto" : "Manual"}
                        </Badge>
                      </TableCell>
                      <TableCell>{backup.collectionCount}</TableCell>
                      <TableCell>{backup.totalRecords.toLocaleString()}</TableCell>
                      <TableCell>{formatFileSize(backup.fileSize)}</TableCell>
                      <TableCell>
                        <Badge variant={backup.status === 'completed' ? "default" : "destructive"}>
                          {backup.status === 'completed' ? (
                            <><CheckCircle2 className="w-3 h-3 mr-1" /> Completed</>
                          ) : (
                            'Failed'
                          )}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="sm">
                              Delete
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete Backup Record</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will remove the backup record from history. The backup file itself 
                                (if downloaded) will not be affected.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => deleteBackupRecord(backup.id)}>
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
