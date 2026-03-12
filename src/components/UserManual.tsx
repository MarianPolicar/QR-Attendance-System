import React from 'react';
import { BookOpen, CheckCircle } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';

interface UserManualProps {
  role: 'student' | 'lsg' | 'dean' | 'dsas' | 'admin' | 'owner';
}

const manualContent = {
  student: {
    title: 'STUDENT MODULE',
    functions: [
      'See QR Code',
      'View Attendance Logs and Events',
      'Update Profile',
      'View Pending Fines',
      'Generate Attendance Receipts'
    ],
    instructions: [
      'To sign in, enter your school email, password, and captcha, then click the login button.',
      'To change the captcha, just refresh the page.',
      'The default password is NDKC123.',
      'Keep your account credentials secure at all times.'
    ]
  },
  lsg: {
    title: 'LSG MODULE',
    functions: [
      'Manage Student Attendance Records',
      'Monitor Pending Fines',
      'Generate Attendance Reports',
      'Monitor Student Payments'
    ],
    instructions: [
      'To sign in, enter your email, password, and captcha, then click the login button.',
      'To change the captcha, just refresh the page.',
      'Keep your account credentials secure at all times.'
    ]
  },
  dean: {
    title: 'DEAN MODULE',
    functions: [
      'View All Department Attendance Records',
      'Review Events',
      'Monitor Total Pending Fines',
      'Generate Department Reports',
      'Approve Excused Students'
    ],
    instructions: [
      'To sign in, enter your email, password, and captcha, then click the login button.',
      'To change the captcha, just refresh the page.',
      'Keep your account credentials secure at all times.'
    ]
  },
  dsas: {
    title: 'OSA MODULE',
    functions: [
      'Monitor Overall Attendance Records',
      'Review Student Fines',
      'Generate Official OSA Reports',
      'Verify Attendance and Event Logs'
    ],
    instructions: [
      'To sign in, enter your email, password, and captcha, then click the login button.',
      'To change the captcha, just refresh the page.',
      'Keep your account credentials secure at all times.'
    ]
  },
  admin: {
    title: 'SSG MODULE',
    functions: [
      'Monitor Student Attendance',
      'View Department Reports',
      'Assist LSG in Event Management',
      'Report Attendance Concerns to Dean',
      'Create Events and Add Students'
    ],
    instructions: [
      'To sign in, enter your email, password, and captcha, then click the login button.',
      'To change the captcha, just refresh the page.',
      'Keep your account credentials secure at all times.'
    ]
  },
  owner: {
    title: 'OWNER MODULE',
    functions: [
      'Manage All Admin Accounts',
      'View Total Account Statistics',
      'Add New Admins (Dean or SSG)',
      'Activate or Deactivate Accounts'
    ],
    instructions: [
      'To sign in, enter your email, password, and captcha, then click the login button.',
      'To change the captcha, just refresh the page.',
      'Keep your account credentials secure at all times.'
    ]
  }
};

export const UserManual: React.FC<UserManualProps> = ({ role }) => {
  const content = manualContent[role];

  return (
    <ScrollArea className="h-full w-full">
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="border-b pb-4">
          <div className="flex items-center gap-2 mb-2">
            <BookOpen className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-bold text-foreground">User Manual</h2>
          </div>
          <h3 className="text-xl font-bold text-primary">{content.title}</h3>
        </div>

        {/* Functions Section */}
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-foreground uppercase tracking-wide">
            Functions Included
          </h4>
          <ul className="space-y-2">
            {content.functions.map((func, index) => (
              <li key={index} className="flex items-start gap-2 text-sm text-muted-foreground">
                <CheckCircle className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <span>{func}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Instructions Section */}
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-foreground uppercase tracking-wide">
            Instructions
          </h4>
          <ol className="space-y-3 list-decimal list-inside">
            {content.instructions.map((instruction, index) => (
              <li key={index} className="text-sm text-muted-foreground leading-relaxed pl-1">
                {instruction}
              </li>
            ))}
          </ol>
        </div>

        {/* Footer Note */}
        <div className="pt-4 border-t">
          <p className="text-xs text-muted-foreground italic">
            For technical support or additional assistance, please contact your system administrator.
          </p>
        </div>
      </div>
    </ScrollArea>
  );
};
