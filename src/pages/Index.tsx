
import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { RoleSelector } from '../components/RoleSelector';
import { LoginForm } from '../components/LoginForm';
import { StudentDashboard } from '../components/dashboards/StudentDashboard';
import { AdminDashboard } from '../components/dashboards/AdminDashboard';
import { UnifiedDeanDSASDashboard } from '../components/dashboards/UnifiedDeanDSASDashboard';
import { LSGDashboard } from '../components/dashboards/LSGDashboard';
import { Navigate } from 'react-router-dom';

const Index = () => {
  const { user, isLoading } = useAuth();
  const [selectedRole, setSelectedRole] = useState<'student' | 'admin' | 'owner' | 'dean' | 'lsg' | 'dsas' | null>(null);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-green-50 to-green-100">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-green-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  // If user is logged in, show appropriate dashboard
  if (user) {
    console.log('Index: User is logged in with role:', user.role, user);
    console.log('Index: User object keys:', Object.keys(user));
    console.log('Index: User status:', user);
    
    switch (user.role) {
      case 'student':
        console.log('Index: Rendering Student Dashboard');
        return <StudentDashboard />;
      case 'admin':
        console.log('Index: Rendering Admin Dashboard');
        return <AdminDashboard />;
      case 'dean':
        console.log('Index: Rendering Dean Dashboard');
        return <UnifiedDeanDSASDashboard />;
      case 'lsg':
        console.log('Index: Rendering LSG Dashboard');
        return <LSGDashboard />;
      case 'dsas':
        console.log('Index: Rendering DSAS Dashboard for user:', user.name);
        console.log('Index: DSAS user full object:', JSON.stringify(user, null, 2));
        return <UnifiedDeanDSASDashboard />;
      case 'owner':
        console.log('Index: Redirecting to Super Admin Dashboard');
        // Owner role users are redirected to Super Admin Dashboard via routing
        return <Navigate to="/super-admin/dashboard" replace />;
      default:
        console.log('Index: Unknown role, showing role selector. Role was:', user.role);
        return <RoleSelector onRoleSelect={setSelectedRole} />;
    }
  }

  // If a role is selected, show login form
  if (selectedRole) {
    return <LoginForm role={selectedRole} onBack={() => setSelectedRole(null)} />;
  }

  // Default: show role selector
  return <RoleSelector onRoleSelect={setSelectedRole} />;
};

export default Index;
