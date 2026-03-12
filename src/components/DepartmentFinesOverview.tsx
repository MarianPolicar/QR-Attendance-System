import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Eye } from 'lucide-react';
import { PesoIcon } from '@/components/ui/peso-icon';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';

interface DepartmentFinesData {
  departmentId: number;
  departmentName: string;
  totalAmount: number;
  pendingCount: number;
  excusedCount: number;
  color: string;
}

interface DepartmentFinesOverviewProps {
  onViewDepartmentFines: (departmentId: number, departmentName: string) => void;
}

export const DepartmentFinesOverview: React.FC<DepartmentFinesOverviewProps> = ({ onViewDepartmentFines }) => {
  const [finesData, setFinesData] = useState<DepartmentFinesData[]>([]);
  const [loading, setLoading] = useState(true);

  const departments = [
    { id: 1, name: 'CECE', color: 'from-blue-400 to-blue-500', bgColor: 'bg-gradient-to-br from-blue-50 to-blue-100' },
    { id: 2, name: 'CBA', color: 'from-pink-400 to-pink-500', bgColor: 'bg-gradient-to-br from-pink-50 to-pink-100' },
    { id: 3, name: 'CTELAN', color: 'from-red-400 to-red-500', bgColor: 'bg-gradient-to-br from-red-50 to-red-100' },
  ];

  useEffect(() => {
    const fetchDepartmentFines = async () => {
      try {
        setLoading(true);
        
        // Fetch all student accounts to get department info
        const studentsSnapshot = await getDocs(collection(db, 'studentAccounts'));
        const studentDepartments = new Map<string, number>();
        studentsSnapshot.forEach(doc => {
          studentDepartments.set(doc.id, doc.data().departmentId);
        });

        // Fetch all fines
        const finesSnapshot = await getDocs(collection(db, 'studentFines'));
        
        const departmentData: Record<number, { total: number; pending: number; excused: number }> = {
          1: { total: 0, pending: 0, excused: 0 },
          2: { total: 0, pending: 0, excused: 0 },
          3: { total: 0, pending: 0, excused: 0 },
        };

        finesSnapshot.forEach(doc => {
          const fine = doc.data();
          const departmentId = studentDepartments.get(fine.studentId);
          
          if (departmentId && departmentData[departmentId]) {
            // Only count pending fines in the total amount
            if (fine.status === 'pending') {
              departmentData[departmentId].total += fine.fineAmount || 0;
              departmentData[departmentId].pending += 1;
            } else if (fine.status === 'excused') {
              departmentData[departmentId].excused += 1;
            }
          }
        });

        const formattedData: DepartmentFinesData[] = departments.map(dept => ({
          departmentId: dept.id,
          departmentName: dept.name,
          totalAmount: departmentData[dept.id].total,
          pendingCount: departmentData[dept.id].pending,
          excusedCount: departmentData[dept.id].excused,
          color: dept.color,
        }));

        setFinesData(formattedData);
      } catch (error) {
        console.error('Error fetching department fines:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchDepartmentFines();
  }, []);

  if (loading) {
    return (
      <Card className="mb-8 border-0 shadow-xl bg-white/80 backdrop-blur-sm">
        <CardHeader>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl flex items-center justify-center">
              <PesoIcon className="w-5 h-5 text-white" />
            </div>
            <CardTitle className="text-2xl font-bold text-slate-800">Department Fines Overview</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8 text-slate-600">Loading fines data...</div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mb-8 border-0 shadow-xl bg-white/80 backdrop-blur-sm">
      <CardHeader>
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl flex items-center justify-center">
            <PesoIcon className="w-5 h-5 text-white" />
          </div>
          <CardTitle className="text-2xl font-bold text-slate-800">Department Fines Overview</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {finesData.map((dept) => {
            const deptInfo = departments.find(d => d.id === dept.departmentId);
            return (
              <div
                key={dept.departmentId}
                className={`group relative ${deptInfo?.bgColor} border-0 rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 p-6 hover:-translate-y-1`}
              >
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-2xl font-bold text-slate-800">{dept.departmentName}</h3>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 w-8 p-0 hover:bg-white/50"
                    onClick={() => onViewDepartmentFines(dept.departmentId, dept.departmentName)}
                  >
                    <Eye className="h-4 w-4 text-slate-700" />
                  </Button>
                </div>
                
                <div className="mb-4">
                  <p className="text-4xl font-bold text-slate-900">₱{dept.totalAmount.toLocaleString()}</p>
                  <p className="text-sm text-slate-600 mt-1">Total Fines Amount</p>
                </div>

                <div className="flex items-center gap-3">
                  <Badge className="bg-red-500 hover:bg-red-600 text-white px-3 py-1">
                    {dept.pendingCount} pending
                  </Badge>
                  <Badge className="bg-green-600 hover:bg-green-700 text-white px-3 py-1">
                    {dept.excusedCount} excused
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};
