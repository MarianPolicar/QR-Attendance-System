
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { User, Shield, Crown, GraduationCap, Users } from 'lucide-react';

interface RoleSelectorProps {
  onRoleSelect: (role: 'student' | 'admin' | 'owner' | 'dean' | 'lsg' | 'dsas') => void;
}

const roles = [
  {
    id: 'student' as const,
    title: 'Student',
    description: 'Access your event attendance records and upcoming events',
    icon: User,
    color: 'bg-green-600 hover:bg-green-700',
    bgColor: 'hover:bg-green-50'
  },
  {
    id: 'admin' as const,
    title: 'SSG',
    description: 'Manage events, track attendance, and generate reports',
    icon: Shield,
    color: 'bg-blue-600 hover:bg-blue-700',
    bgColor: 'hover:bg-blue-50'
  },
  {
    id: 'dean' as const,
    title: 'Dean',
    description: 'Monitor student attendance and view attendance records',
    icon: GraduationCap,
    color: 'bg-indigo-600 hover:bg-indigo-700',
    bgColor: 'hover:bg-indigo-50'
  },
  {
    id: 'lsg' as const,
    title: 'LSG',
    description: 'Local Student Government - manage your department attendance',
    icon: Users,
    color: 'bg-orange-600 hover:bg-orange-700',
    bgColor: 'hover:bg-orange-50'
  },
  {
    id: 'dsas' as const,
    title: 'OSA',
    description: 'Office of Student Affairs - manage department activities',
    icon: Users,
    color: 'bg-teal-600 hover:bg-teal-700',
    bgColor: 'hover:bg-teal-50'
  },
  {
    id: 'owner' as const,
    title: 'Administrator',
    description: 'Full system administration, analytics, and user management',
    icon: Crown,
    color: 'bg-purple-600 hover:bg-purple-700',
    bgColor: 'hover:bg-purple-50'
  }
];

export const RoleSelector: React.FC<RoleSelectorProps> = ({ onRoleSelect }) => {
  const navigate = useNavigate();

  const handleRoleClick = (roleId: 'student' | 'admin' | 'owner' | 'dean' | 'lsg' | 'dsas') => {
    if (roleId === 'owner') {
      navigate('/super-admin/login');
    } else {
      onRoleSelect(roleId);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-green-100">
      {/* Header */}
      <div className="bg-primary text-primary-foreground p-3 sm:p-4 lg:p-6">
        <div className="responsive-container">
          <div className="flex items-center space-x-2 sm:space-x-4">
            <div className="w-8 h-8 sm:w-10 sm:h-10 lg:w-12 lg:h-12 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 bg-white">
              <img src="/lovable-uploads/NDKC.png" alt="NDKC Logo" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg lg:text-xl font-bold truncate">NOTRE DAME OF KIDAPAWAN COLLEGE</h1>
              <p className="text-xs sm:text-sm text-primary-foreground/80">Datu Ingkal St., 9400, Kidapawan City,
Cotabato Province, Philippines</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="responsive-container py-8 sm:py-12 lg:py-16">
        <div className="max-w-4xl mx-auto">
          {/* Welcome Section */}
          <div className="text-center mb-12">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent mb-4">
              NDKC Event Attendance System
            </h2>
            <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto">
              Please select your role to access the appropriate dashboard and features.
            </p>
          </div>
          
          {/* Role Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {roles.map((role) => {
              const IconComponent = role.icon;
              return (
                <Card
                  key={role.id}
                  className="cursor-pointer transition-all duration-300 hover:shadow-2xl hover:shadow-primary/10 border-2 hover:border-primary/20 group relative overflow-hidden hover:-translate-y-1"
                  onClick={() => handleRoleClick(role.id)}
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-accent/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                  <CardContent className="p-6 sm:p-8 relative z-10">
                    <div className="text-center space-y-4">
                      <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl ${role.color} flex items-center justify-center mx-auto group-hover:scale-110 transition-all duration-300 shadow-lg`}>
                        <IconComponent className="w-8 h-8 sm:w-10 sm:h-10 text-white" />
                      </div>
                      <div>
                        <h3 className="text-xl sm:text-2xl font-bold text-foreground mb-2 group-hover:text-primary transition-colors">{role.title}</h3>
                        <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">{role.description}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
          
          {/* Footer Text */}
          <div className="text-center mt-12">
            <p className="text-sm text-muted-foreground">
              Secure access to your personalized dashboard and event management tools
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
