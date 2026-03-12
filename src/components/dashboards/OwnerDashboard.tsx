
import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Crown, LogOut, Users, Shield, BarChart3, Settings, Database, Activity, TrendingUp } from 'lucide-react';
import { DataOverview } from '../DataOverview';

export const OwnerDashboard: React.FC = () => {
  const { user, logout } = useAuth();
  const [dataFilterPeriod, setDataFilterPeriod] = useState<'thisMonth' | 'lastMonth' | 'overall'>('overall');

  const systemStats = {
    totalUsers: 450,
    totalAdmins: 8,
    totalEvents: 25,
    systemUptime: '99.9%',
    monthlyGrowth: '+12%',
    avgEngagement: '85%'
  };

  const userActivity = [
    { period: 'Today', users: 156, events: 3, attendance: 89 },
    { period: 'This Week', users: 389, events: 12, attendance: 342 },
    { period: 'This Month', users: 450, events: 25, attendance: 1205 }
  ];

  const systemHealth = [
    { component: 'Database', status: 'healthy', uptime: '100%' },
    { component: 'Authentication', status: 'healthy', uptime: '99.9%' },
    { component: 'File Storage', status: 'healthy', uptime: '99.8%' },
    { component: 'API Services', status: 'warning', uptime: '98.5%' }
  ];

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
              <h1 className="text-2xl font-bold">Owner Dashboard</h1>
              <p className="text-purple-200">System Administration - {user?.name}</p>
            </div>
          </div>
          <Button onClick={logout} variant="outline" className="text-white border-white hover:bg-white hover:text-purple-800">
            <LogOut className="w-4 h-4 mr-2" />
            Logout
          </Button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto p-6">
        {/* Data Overview Section */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-primary" />
              Data Overview
            </h2>
            
            {/* Filter Toggle */}
            <div className="flex gap-2">
              <Button
                variant={dataFilterPeriod === 'thisMonth' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setDataFilterPeriod('thisMonth')}
                className={dataFilterPeriod === 'thisMonth' ? 'bg-blue-600 hover:bg-blue-700' : ''}
              >
                This Month
              </Button>
              <Button
                variant={dataFilterPeriod === 'lastMonth' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setDataFilterPeriod('lastMonth')}
                className={dataFilterPeriod === 'lastMonth' ? 'bg-orange-600 hover:bg-orange-700' : ''}
              >
                Last Month
              </Button>
              <Button
                variant={dataFilterPeriod === 'overall' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setDataFilterPeriod('overall')}
                className={dataFilterPeriod === 'overall' ? 'bg-purple-600 hover:bg-purple-700' : ''}
              >
                All Time
              </Button>
            </div>
          </div>
          
          <DataOverview filterPeriod={dataFilterPeriod} />
        </div>

        {/* System Overview */}
        <div className="grid md:grid-cols-6 gap-6 mb-8">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center">
                <Users className="w-4 h-4 mr-2" />
                Total Users
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-blue-600">{systemStats.totalUsers}</div>
              <p className="text-xs text-gray-600">+5% this month</p>
            </CardContent>
          </Card>
          
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center">
                <Shield className="w-4 h-4 mr-2" />
                Admins
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">{systemStats.totalAdmins}</div>
              <p className="text-xs text-gray-600">Active roles</p>
            </CardContent>
          </Card>
          
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center">
                <BarChart3 className="w-4 h-4 mr-2" />
                Events
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-purple-600">{systemStats.totalEvents}</div>
              <p className="text-xs text-gray-600">Total created</p>
            </CardContent>
          </Card>
          
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Uptime</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-600">{systemStats.systemUptime}</div>
              <p className="text-xs text-gray-600">Last 30 days</p>
            </CardContent>
          </Card>
          
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center">
                <TrendingUp className="w-4 h-4 mr-2" />
                Growth
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-orange-600">{systemStats.monthlyGrowth}</div>
              <p className="text-xs text-gray-600">Monthly</p>
            </CardContent>
          </Card>
          
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Engagement</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-indigo-600">{systemStats.avgEngagement}</div>
              <p className="text-xs text-gray-600">Average rate</p>
            </CardContent>
          </Card>
        </div>

        <div className="grid md:grid-cols-2 gap-8 mb-8">
          {/* User Activity Analytics */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Activity className="w-5 h-5 mr-2" />
                User Activity Analytics
              </CardTitle>
              <CardDescription>Detailed activity breakdown</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {userActivity.map((period, index) => (
                  <div key={index} className="grid grid-cols-4 gap-4 p-4 border rounded-lg">
                    <div>
                      <p className="font-medium text-sm">{period.period}</p>
                    </div>
                    <div className="text-center">
                      <p className="text-lg font-bold text-blue-600">{period.users}</p>
                      <p className="text-xs text-gray-600">Users</p>
                    </div>
                    <div className="text-center">
                      <p className="text-lg font-bold text-green-600">{period.events}</p>
                      <p className="text-xs text-gray-600">Events</p>
                    </div>
                    <div className="text-center">
                      <p className="text-lg font-bold text-purple-600">{period.attendance}</p>
                      <p className="text-xs text-gray-600">Attendance</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* System Health Monitor */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Database className="w-5 h-5 mr-2" />
                System Health Monitor
              </CardTitle>
              <CardDescription>Real-time system status</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {systemHealth.map((component, index) => (
                  <div key={index} className="flex items-center justify-between p-4 border rounded-lg">
                    <div>
                      <h3 className="font-medium">{component.component}</h3>
                      <p className="text-sm text-gray-600">Uptime: {component.uptime}</p>
                    </div>
                    <Badge 
                      variant={component.status === 'healthy' ? 'default' : 'destructive'}
                      className={component.status === 'healthy' ? 'bg-green-100 text-green-800' : ''}
                    >
                      {component.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Management Actions */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Settings className="w-5 h-5 mr-2" />
              System Management
            </CardTitle>
            <CardDescription>Administrative controls and settings</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-5 gap-4">
              <Button className="h-24 flex-col bg-blue-600 hover:bg-blue-700">
                <Users className="w-6 h-6 mb-2" />
                User Management
              </Button>
              <Button className="h-24 flex-col bg-green-600 hover:bg-green-700">
                <Shield className="w-6 h-6 mb-2" />
                Admin Roles
              </Button>
              <Button className="h-24 flex-col bg-purple-600 hover:bg-purple-700">
                <Database className="w-6 h-6 mb-2" />
                Database
              </Button>
              <Button className="h-24 flex-col bg-orange-600 hover:bg-orange-700">
                <BarChart3 className="w-6 h-6 mb-2" />
                Analytics
              </Button>
              <Button className="h-24 flex-col bg-gray-600 hover:bg-gray-700">
                <Settings className="w-6 h-6 mb-2" />
                System Config
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
