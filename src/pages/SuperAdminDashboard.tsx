
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Crown, LogOut, Users, Plus, Loader2, Eye, EyeOff, Trash2, History, Filter, Calendar, RefreshCw, BarChart3, Database, Edit } from 'lucide-react';
import { adminService } from '../services/adminService';
import { AdminAccount, CreateAdminRequest } from '../types/admin';
import { getAllAttendanceHistory, getAttendanceLogs, AttendanceRecord } from '../services/firebaseService';
import { useToast } from '@/hooks/use-toast';
import { AdminMetricsSummary } from '../components/AdminMetricsSummary';
import { BackupManagement } from '../components/BackupManagement';
import { db } from '../lib/firebase';
import { collection, getDocs, doc, setDoc, Timestamp } from 'firebase/firestore';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { Download } from 'lucide-react';

const SuperAdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user, logout } = useAuth();

  // Form state for adding new admin
  const [showAddForm, setShowAddForm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    role: 'SSG' as 'Dean' | 'SSG' | 'LSG' | 'DSAS',
    password: '',
    departmentId: 1
  });

  // Edit admin state
  const [editingAdmin, setEditingAdmin] = useState<AdminAccount | null>(null);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editFormData, setEditFormData] = useState({
    name: '',
    email: '',
    role: 'SSG' as 'Dean' | 'SSG' | 'LSG' | 'DSAS',
    password: '',
    departmentId: 1
  });

  // Data overview filter state
  const [dataFilterPeriod, setDataFilterPeriod] = useState<'thisMonth' | 'lastMonth' | 'overall'>('overall');

  // Attendance history state
  const [showAttendanceHistory, setShowAttendanceHistory] = useState(false);
  const [attendanceHistory, setAttendanceHistory] = useState<(AttendanceRecord & { studentName?: string; eventTitle?: string; departmentName?: string })[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceFilters, setAttendanceFilters] = useState({
    eventId: '',
    departmentId: 'all',
    attendanceType: 'all'
  });

  // Attendance logs state
  const [attendanceLogs, setAttendanceLogs] = useState<any[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logFilters, setLogFilters] = useState({
    eventId: '',
    reopenerRole: 'all',
    startDate: '',
    endDate: ''
  });

  // Backup state
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);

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

  // Check if user is authenticated and has proper role
  const isAuthenticated = !!(user && user.role === 'owner');

  // Queries - only run if authenticated
  const { data: adminCount, isLoading: countLoading } = useQuery({
    queryKey: ['adminCount'],
    queryFn: adminService.getAdminCount,
    enabled: isAuthenticated
  });

  const { data: admins, isLoading: adminsLoading, refetch: refetchAdmins } = useQuery({
    queryKey: ['admins'],
    queryFn: adminService.getAllAdmins,
    enabled: isAuthenticated
  });

  // Mutations
  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'Active' | 'Inactive' }) =>
      adminService.updateAdminStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admins'] });
      toast({
        title: "Status Updated",
        description: "Admin account status has been updated successfully.",
      });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: "Failed to update admin status. Please try again.",
        variant: "destructive",
      });
    }
  });

  const createAdminMutation = useMutation({
    mutationFn: (adminData: CreateAdminRequest & { password: string }) => adminService.createAdmin(adminData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admins'] });
      queryClient.invalidateQueries({ queryKey: ['adminCount'] });
      setShowAddForm(false);
      setFormData({ name: '', email: '', role: 'SSG', password: '', departmentId: 1 });
      toast({
        title: "Admin Created",
        description: "New admin account has been created successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create admin account. Please try again.",
        variant: "destructive",
      });
    }
  });

  const deleteAdminMutation = useMutation({
    mutationFn: (id: string) => adminService.deleteAdmin(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admins'] });
      queryClient.invalidateQueries({ queryKey: ['adminCount'] });
      toast({
        title: "Admin Deleted",
        description: "Admin account has been permanently deleted.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to delete admin account. Please try again.",
        variant: "destructive",
      });
    }
  });

  const updateAdminMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: any }) => 
      adminService.updateAdminDetails(id, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admins'] });
      setShowEditDialog(false);
      setEditingAdmin(null);
      toast({
        title: "Admin Updated",
        description: "Admin account has been updated successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update admin account. Please try again.",
        variant: "destructive",
      });
    }
  });

  // Redirect if not authenticated - but do it in useEffect to avoid hook issues
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/super-admin/login');
    }
  }, [isAuthenticated, navigate]);

  const handleStatusToggle = (admin: AdminAccount) => {
    const newStatus = admin.status === 'Active' ? 'Inactive' : 'Active';
    updateStatusMutation.mutate({ id: admin.id, status: newStatus });
  };

  const handleDeleteAdmin = (id: string) => {
    deleteAdminMutation.mutate(id);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validate Gmail
    if (!formData.email.endsWith('@ndkc.edu.ph')) {
      toast({
        title: "Invalid Email",
        description: "Please use a valid NDKC Gmail address ending with @ndkc.edu.ph",
        variant: "destructive",
      });
      return;
    }

    // Validate password
    if (!formData.password || formData.password.length < 6) {
      toast({
        title: "Invalid Password",
        description: "Password must be at least 6 characters long",
        variant: "destructive",
      });
      return;
    }

    createAdminMutation.mutate({ ...formData, schoolYear: '2024-2025' });
  };

  const handleEditAdmin = (admin: AdminAccount) => {
    setEditingAdmin(admin);
    setEditFormData({
      name: admin.name,
      email: admin.email,
      role: admin.role,
      password: '',
      departmentId: admin.departmentId || 1
    });
    setShowEditDialog(true);
    setShowEditPassword(false);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!editingAdmin) return;
    
    // Validate Gmail
    if (!editFormData.email.endsWith('@ndkc.edu.ph')) {
      toast({
        title: "Invalid Email",
        description: "Please use a valid NDKC Gmail address ending with @ndkc.edu.ph",
        variant: "destructive",
      });
      return;
    }

    // Validate password if provided
    if (editFormData.password && editFormData.password.length < 6) {
      toast({
        title: "Invalid Password",
        description: "Password must be at least 6 characters long",
        variant: "destructive",
      });
      return;
    }

    const updates: any = {
      name: editFormData.name,
      email: editFormData.email,
      role: editFormData.role,
      departmentId: editFormData.departmentId
    };

    // If password is provided, store it temporarily
    if (editFormData.password) {
      adminService.storeTemporaryPassword(editingAdmin.id, editFormData.password)
        .then(() => {
          toast({
            title: "Password Updated",
            description: "Password has been stored. Note: The admin will need to reset it on next login for security.",
          });
        })
        .catch((error) => {
          console.error('Error storing password:', error);
        });
    }

    updateAdminMutation.mutate({ id: editingAdmin.id, updates });
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const createQuickBackup = async () => {
    setIsCreatingBackup(true);
    
    try {
      toast({
        title: "Backup Started",
        description: "Creating backup of all system data...",
      });

      const backupData: any = {
        metadata: {
          timestamp: new Date().toISOString(),
          version: '1.0',
          collections: COLLECTIONS_TO_BACKUP
        },
        data: {}
      };

      let totalRecords = 0;
      const failedCollections: string[] = [];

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
        } catch (error: any) {
          console.error(`Failed to backup collection ${collectionName}:`, error);
          failedCollections.push(collectionName);
          backupData.data[collectionName] = [];
          
          // Log detailed error information
          if (error.code === 'permission-denied') {
            console.error(`Permission denied for collection: ${collectionName}`);
          }
        }
      }

      // If any collections failed, show warning
      if (failedCollections.length > 0) {
        toast({
          title: "Partial Backup Warning",
          description: `Failed to backup ${failedCollections.length} collection(s): ${failedCollections.join(', ')}. Check permissions.`,
          variant: "destructive",
        });
      }

      const zip = new JSZip();
      zip.file('metadata.json', JSON.stringify(backupData.metadata, null, 2));
      
      for (const [collectionName, records] of Object.entries(backupData.data)) {
        zip.file(`${collectionName}.json`, JSON.stringify(records, null, 2));
      }
      
      zip.file('complete-backup.json', JSON.stringify(backupData, null, 2));

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const fileSize = zipBlob.size;

      const backupId = `backup_${Date.now()}`;
      await setDoc(doc(db, 'backups', backupId), {
        timestamp: Timestamp.now(),
        fileSize,
        collectionCount: COLLECTIONS_TO_BACKUP.length,
        totalRecords,
        status: 'completed',
        autoBackup: false
      });

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
      saveAs(zipBlob, `ndkc-attendance-backup-${timestamp}.zip`);

      toast({
        title: "Backup Created Successfully",
        description: `Successfully backed up ${totalRecords} records from ${COLLECTIONS_TO_BACKUP.length} collections.`,
      });

    } catch (error: any) {
      console.error('Backup error:', error);
      
      let errorMessage = "An error occurred during backup.";
      if (error.code === 'permission-denied') {
        errorMessage = "Missing or insufficient permissions. Please check Firestore security rules.";
      } else if (error instanceof Error) {
        errorMessage = error.message;
      }
      
      toast({
        title: "Backup Failed",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsCreatingBackup(false);
    }
  };

  // Load attendance history
  const loadAttendanceHistory = async () => {
    setAttendanceLoading(true);
    try {
      console.log('Loading attendance history with filters:', attendanceFilters);
      const history = await getAllAttendanceHistory(
        attendanceFilters.eventId || undefined,
        attendanceFilters.departmentId !== 'all' ? Number(attendanceFilters.departmentId) : undefined,
        attendanceFilters.attendanceType !== 'all' ? attendanceFilters.attendanceType as 'SSG' | 'Department' : undefined
      );
      console.log('Loaded attendance history:', history);
      setAttendanceHistory(history);
      
      if (history.length === 0) {
        toast({
          title: "No Records Found",
          description: "No attendance records found matching the current filters.",
          className: "border-blue-200 bg-blue-50 text-blue-900",
        });
      } else {
        // Only show success toast if there are actual records
        if (history.length > 0) {
          toast({
            title: "Data Loaded",
            description: `Successfully loaded ${history.length} attendance records.`,
            className: "border-green-200 bg-green-50 text-green-900",
          });
        }
      }
    } catch (error) {
      console.error('Error loading attendance history:', error);
      toast({
        title: "Error Loading Data",
        description: error instanceof Error ? error.message : "Failed to load attendance history. Please try again.",
        variant: "destructive",
      });
      setAttendanceHistory([]); // Clear any existing data
    } finally {
      setAttendanceLoading(false);
    }
  };

  // Load attendance history when filters change
  useEffect(() => {
    if (showAttendanceHistory) {
      loadAttendanceHistory();
    }
  }, [showAttendanceHistory, attendanceFilters]);

  // Fetch attendance logs
  const fetchAttendanceLogs = async () => {
    try {
      setLogsLoading(true);
      const logs = await getAttendanceLogs(
        logFilters.eventId || undefined,
        logFilters.reopenerRole !== 'all' ? logFilters.reopenerRole as 'admin' | 'SSG' : undefined,
        logFilters.startDate ? new Date(logFilters.startDate) : undefined,
        logFilters.endDate ? new Date(logFilters.endDate) : undefined
      );
      setAttendanceLogs(logs);
    } catch (error) {
      console.error('Error fetching attendance logs:', error);
    } finally {
      setLogsLoading(false);
    }
  };

  useEffect(() => {
    fetchAttendanceLogs();
  }, [logFilters]);

  // Show loading spinner while checking authentication
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Verifying access...</p>
        </div>
      </div>
    );
  }

  // Show unauthorized message if not owner
  if (user.role !== 'owner') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Crown className="w-8 h-8 text-red-600" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Access Denied</h2>
          <p className="text-gray-600 mb-4">You don't have permission to access this page.</p>
          <Button onClick={() => navigate('/')} variant="outline">
            Go Back Home
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-purple-800 text-white p-6">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center">
              <Crown className="w-6 h-6 text-purple-800" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Super Admin Dashboard</h1>
              <p className="text-purple-200">NDKC Event Attendance System Administration</p>
            </div>
          </div>
          <Button 
            onClick={handleLogout} 
            className="bg-white text-purple-800 hover:bg-purple-100 font-semibold border-2 border-white shadow-md"
          >
            <LogOut className="w-4 h-4 mr-2" />
            Logout
          </Button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto p-6">
        <Tabs defaultValue="overview" className="w-full">
          <TabsList className="grid w-full grid-cols-4 mb-6">
            <TabsTrigger value="overview">
              <BarChart3 className="w-4 h-4 mr-2" />
              Overview
            </TabsTrigger>
            <TabsTrigger value="admins">
              <Users className="w-4 h-4 mr-2" />
              Admin Management
            </TabsTrigger>
            <TabsTrigger value="history">
              <History className="w-4 h-4 mr-2" />
              Attendance History
            </TabsTrigger>
            <TabsTrigger value="backup">
              <Database className="w-4 h-4 mr-2" />
              Backup & Restore
            </TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview">
            {/* Quick Backup Button */}
            <Card className="mb-6 border-green-200 bg-green-50">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-green-600 rounded-full flex items-center justify-center">
                      <Database className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-green-900">System Backup</h3>
                      <p className="text-sm text-green-700">Create a full backup of all system data</p>
                    </div>
                  </div>
                  <Button
                    onClick={createQuickBackup}
                    disabled={isCreatingBackup}
                    className="bg-green-600 hover:bg-green-700 text-white"
                  >
                    {isCreatingBackup ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Creating...
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4 mr-2" />
                        Create Backup
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Admin Metrics Summary */}
            <div className="mb-8">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold flex items-center gap-2">
                  <BarChart3 className="w-6 h-6 text-purple-600" />
                  Performance Overview
                </h2>
                
                {/* Month Filter Toggle */}
                <div className="flex gap-2 bg-white rounded-lg p-1 shadow-sm border border-gray-200">
                  <Button
                    variant={dataFilterPeriod === 'thisMonth' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setDataFilterPeriod('thisMonth')}
                    className={dataFilterPeriod === 'thisMonth' 
                      ? 'bg-blue-500 hover:bg-blue-600 text-white' 
                      : 'text-gray-700 hover:text-blue-600 hover:bg-blue-50'}
                  >
                    <Calendar className="w-4 h-4 mr-2" />
                    This Month
                  </Button>
                  <Button
                    variant={dataFilterPeriod === 'lastMonth' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setDataFilterPeriod('lastMonth')}
                    className={dataFilterPeriod === 'lastMonth' 
                      ? 'bg-orange-500 hover:bg-orange-600 text-white' 
                      : 'text-gray-700 hover:text-orange-600 hover:bg-orange-50'}
                  >
                    <Calendar className="w-4 h-4 mr-2" />
                    Last Month
                  </Button>
                  <Button
                    variant={dataFilterPeriod === 'overall' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setDataFilterPeriod('overall')}
                    className={dataFilterPeriod === 'overall' 
                      ? 'bg-purple-600 hover:bg-purple-700 text-white' 
                      : 'text-gray-700 hover:text-purple-600 hover:bg-purple-50'}
                  >
                    <BarChart3 className="w-4 h-4 mr-2" />
                    Overall
                  </Button>
                </div>
              </div>
              <AdminMetricsSummary filterPeriod={dataFilterPeriod} />
            </div>

            {/* Total Account Widget */}
            <div className="mb-8">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <Users className="w-5 h-5 mr-2" />
                    Total Admin Accounts
                  </CardTitle>
                  <CardDescription>Overview of all admin accounts in the system</CardDescription>
                </CardHeader>
                <CardContent>
                  {countLoading ? (
                    <div className="flex items-center">
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Loading...
                    </div>
                  ) : (
                    <div className="text-3xl font-bold text-purple-600">{adminCount || 0}</div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Admin Management Tab */}
          <TabsContent value="admins">
            {/* Action Buttons */}
            <div className="mb-6">
              <Button
                onClick={() => setShowAddForm(!showAddForm)}
                className="bg-purple-600 hover:bg-purple-700"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Admin Account
              </Button>
            </div>

            {/* Add Admin Form */}
            {showAddForm && (
              <Card className="mb-8">
                <CardHeader>
                  <CardTitle>Add New Admin Account</CardTitle>
                  <CardDescription>Create a new admin account for the system</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="name">Name</Label>
                        <Input
                          id="name"
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          placeholder="Enter admin name"
                          required
                        />
                      </div>
                      
                      <div className="space-y-2">
                        <Label htmlFor="email">School Gmail</Label>
                        <Input
                          id="email"
                          type="email"
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          placeholder="admin@ndkc.edu.ph"
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="role">Role</Label>
                      <select
                        id="role"
                        value={formData.role}
                        onChange={(e) => setFormData({ ...formData, role: e.target.value as 'Dean' | 'SSG' | 'LSG' | 'DSAS' })}
                        className="w-full h-10 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-purple-500"
                        required
                      >
                        <option value="SSG">SSG Account</option>
                        <option value="Dean">Dean Account</option>
                        <option value="LSG">LSG Account</option>
                        <option value="DSAS">DSAS Account</option>
                      </select>
                    </div>

                    {(formData.role === 'Dean' || formData.role === 'LSG') && (
                      <div className="space-y-2">
                        <Label htmlFor="department">Department</Label>
                        <select
                          id="department"
                          value={formData.departmentId}
                          onChange={(e) => setFormData({ ...formData, departmentId: Number(e.target.value) })}
                          className="w-full h-10 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-purple-500"
                          required
                        >
                          <option value={1}>CECE - College of Engineering and Computer Education</option>
                          <option value={2}>CBA - College of Business Administration</option>
                          <option value={3}>CTELAN - College of Teacher Education and Liberal Arts</option>
                        </select>
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label htmlFor="password">Password</Label>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? 'text' : 'password'}
                          value={formData.password}
                          onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                          placeholder="Enter password (min 6 characters)"
                          required
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="absolute right-0 top-0 h-full px-3"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </Button>
                      </div>
                    </div>

                    <div className="flex space-x-2">
                      <Button
                        type="submit"
                        disabled={createAdminMutation.isPending}
                        className="bg-purple-600 hover:bg-purple-700"
                      >
                        {createAdminMutation.isPending ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Creating...
                          </>
                        ) : (
                          'Create Admin Account'
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setShowAddForm(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Edit Admin Dialog */}
            <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>Edit Admin Account</DialogTitle>
                  <DialogDescription>
                    Update admin account details. Changes will be saved after confirmation.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleEditSubmit} className="space-y-4">
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="edit-name">Name</Label>
                      <Input
                        id="edit-name"
                        value={editFormData.name}
                        onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                        placeholder="Enter admin name"
                        required
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <Label htmlFor="edit-email">School Gmail</Label>
                      <Input
                        id="edit-email"
                        type="email"
                        value={editFormData.email}
                        onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                        placeholder="admin@ndkc.edu.ph"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="edit-role">Role</Label>
                    <select
                      id="edit-role"
                      value={editFormData.role}
                      onChange={(e) => setEditFormData({ ...editFormData, role: e.target.value as 'Dean' | 'SSG' | 'LSG' | 'DSAS' })}
                      className="w-full h-10 px-3 py-2 border border-input bg-background rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
                      required
                    >
                      <option value="SSG">SSG Account</option>
                      <option value="Dean">Dean Account</option>
                      <option value="LSG">LSG Account</option>
                      <option value="DSAS">DSAS Account</option>
                    </select>
                  </div>

                  {(editFormData.role === 'Dean' || editFormData.role === 'LSG') && (
                    <div className="space-y-2">
                      <Label htmlFor="edit-department">Department</Label>
                      <select
                        id="edit-department"
                        value={editFormData.departmentId}
                        onChange={(e) => setEditFormData({ ...editFormData, departmentId: Number(e.target.value) })}
                        className="w-full h-10 px-3 py-2 border border-input bg-background rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
                        required
                      >
                        <option value={1}>CECE - College of Engineering and Computer Education</option>
                        <option value={2}>CBA - College of Business Administration</option>
                        <option value={3}>CTELAN - College of Teacher Education and Liberal Arts</option>
                      </select>
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="edit-password">New Password (Optional)</Label>
                    <div className="relative">
                      <Input
                        id="edit-password"
                        type={showEditPassword ? 'text' : 'password'}
                        value={editFormData.password}
                        onChange={(e) => setEditFormData({ ...editFormData, password: e.target.value })}
                        placeholder="Leave empty to keep current password"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="absolute right-0 top-0 h-full px-3"
                        onClick={() => setShowEditPassword(!showEditPassword)}
                      >
                        {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Minimum 6 characters. Admin will need to reset password on next login for security.
                    </p>
                  </div>

                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowEditDialog(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={updateAdminMutation.isPending}
                      className="bg-purple-600 hover:bg-purple-700"
                    >
                      {updateAdminMutation.isPending ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Updating...
                        </>
                      ) : (
                        'Update Account'
                      )}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>

            {/* Admin Account List */}
            <Card>
              <CardHeader>
                <CardTitle>Admin Account Management</CardTitle>
                <CardDescription>Manage all admin accounts and their status</CardDescription>
              </CardHeader>
              <CardContent>
                {adminsLoading ? (
                  <div className="flex items-center justify-center p-8">
                    <Loader2 className="w-6 h-6 mr-2 animate-spin" />
                    Loading admin accounts...
                  </div>
                ) : admins && admins.length > 0 ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>School Gmail</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Department</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {admins.map((admin) => (
                        <TableRow key={admin.id}>
                          <TableCell className="font-medium">{admin.name}</TableCell>
                          <TableCell>{admin.email}</TableCell>
                          <TableCell>
                            <Badge variant={
                              admin.role === 'Dean' ? 'default' : 
                              admin.role === 'LSG' ? 'secondary' : 
                              admin.role === 'DSAS' ? 'destructive' :
                              'outline'
                            }>
                              {admin.role}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {(admin.role === 'Dean' || admin.role === 'LSG') && admin.departmentId ? (
                              <span className="text-sm text-gray-600">
                                {admin.departmentId === 1 ? 'CECE' :
                                 admin.departmentId === 2 ? 'CBA' :
                                 admin.departmentId === 3 ? 'CTELAN' : 'Unknown'}
                              </span>
                            ) : (
                              <span className="text-gray-400">-</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant={admin.status === 'Active' ? 'default' : 'destructive'}>
                              {admin.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center space-x-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleEditAdmin(admin)}
                                className="text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                              >
                                <Edit className="w-4 h-4" />
                              </Button>
                              <Switch
                                checked={admin.status === 'Active'}
                                onCheckedChange={() => handleStatusToggle(admin)}
                                disabled={updateStatusMutation.isPending}
                              />
                              <span className="text-sm text-gray-600">
                                {admin.status === 'Active' ? 'Active' : 'Inactive'}
                              </span>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="ml-2 text-red-600 hover:text-red-700 hover:bg-red-50"
                                    disabled={deleteAdminMutation.isPending}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Delete Admin Account</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Are you sure you want to permanently delete this account? This action cannot be undone.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction
                                      onClick={() => handleDeleteAdmin(admin.id)}
                                      className="bg-red-600 hover:bg-red-700"
                                      disabled={deleteAdminMutation.isPending}
                                    >
                                      {deleteAdminMutation.isPending ? (
                                        <>
                                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                          Deleting...
                                        </>
                                      ) : (
                                        'Confirm'
                                      )}
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <div className="text-center py-8">
                    <Users className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                    <p className="text-gray-600">No admin accounts found</p>
                    <p className="text-sm text-gray-500">Create your first admin account to get started</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Attendance History Tab */}
          <TabsContent value="history">
            <Card className="mb-8">
              <CardHeader>
                <CardTitle className="flex items-center">
                  <History className="w-5 h-5 mr-2" />
                  Attendance History
                </CardTitle>
                <CardDescription>Complete record of all attendance sessions across departments and events</CardDescription>
              </CardHeader>
              <CardContent>
                {/* Filters */}
                <div className="mb-6 grid md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="eventFilter">Filter by Event</Label>
                    <Input
                      id="eventFilter"
                      placeholder="Enter event ID"
                      value={attendanceFilters.eventId}
                      onChange={(e) => setAttendanceFilters({ ...attendanceFilters, eventId: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="departmentFilter">Filter by Department</Label>
                    <Select 
                      value={attendanceFilters.departmentId} 
                      onValueChange={(value) => setAttendanceFilters({ ...attendanceFilters, departmentId: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="All Departments" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Departments</SelectItem>
                        <SelectItem value="1">CECE</SelectItem>
                        <SelectItem value="2">CBA</SelectItem>
                        <SelectItem value="3">CTELAN</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="typeFilter">Filter by Attendance Type</Label>
                    <Select 
                      value={attendanceFilters.attendanceType} 
                      onValueChange={(value) => setAttendanceFilters({ ...attendanceFilters, attendanceType: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="All Types" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Types</SelectItem>
                        <SelectItem value="SSG">SSG Attendance</SelectItem>
                        <SelectItem value="Department">Department Attendance</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="mb-4">
                  <Button onClick={loadAttendanceHistory} disabled={attendanceLoading}>
                    {attendanceLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Loading...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4 mr-2" />
                        Refresh Data
                      </>
                    )}
                  </Button>
                </div>

                {attendanceLoading ? (
                  <div className="flex items-center justify-center p-8">
                    <Loader2 className="w-6 h-6 mr-2 animate-spin" />
                    Loading attendance history...
                  </div>
                ) : attendanceHistory.length > 0 ? (
                  <div className="border rounded-lg">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date & Time</TableHead>
                          <TableHead>Student</TableHead>
                          <TableHead>Event</TableHead>
                          <TableHead>Department</TableHead>
                          <TableHead>Facilitator</TableHead>
                          <TableHead>Session Start</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {attendanceHistory.map((record) => (
                          <TableRow key={record.id}>
                            <TableCell>
                              {record.createdAt?.toDate?.()?.toLocaleString() || 'Unknown'}
                            </TableCell>
                            <TableCell className="font-medium">
                              {record.studentName || `Student ID: ${record.studentId}`}
                            </TableCell>
                            <TableCell>
                              {record.eventTitle || record.eventId}
                            </TableCell>
                            <TableCell>
                              {record.departmentName || 'Unknown'}
                            </TableCell>
                            <TableCell>{record.facilitatorName || 'N/A'}</TableCell>
                            <TableCell>
                              {record.sessionStartTime?.toDate?.()?.toLocaleString() || 'N/A'}
                            </TableCell>
                            <TableCell>
                              <Badge variant={record.status === 'present' ? 'default' : 'secondary'}>
                                {record.status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="text-center py-8 text-gray-500">
                    <History className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p>No attendance records found</p>
                    <p className="text-sm">Try adjusting your filters or create new attendance sessions</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Backup & Restore Tab */}
          <TabsContent value="backup">
            <BackupManagement />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default SuperAdminDashboard;
