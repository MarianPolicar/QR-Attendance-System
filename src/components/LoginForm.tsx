
import React, { useState, useRef } from 'react';
import ReCAPTCHA from 'react-google-recaptcha';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Loader2, User, Shield, Crown, GraduationCap } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { SidebarProvider, Sidebar, SidebarContent, SidebarTrigger } from '@/components/ui/sidebar';
import { UserManual } from './UserManual';

const RECAPTCHA_SITE_KEY = '6Lc15forAAAAAFCaYflcOQsoIOFgE7C4hMTPkZK4';

interface LoginFormProps {
  role: 'student' | 'admin' | 'owner' | 'dean' | 'lsg' | 'dsas';
  onBack: () => void;
}

const roleConfig = {
  student: {
    title: 'Student Login',
    description: 'Access your student dashboard and event attendance',
    icon: User,
    color: 'bg-green-600 hover:bg-green-700'
  },
  admin: {
    title: 'SSG Login',
    description: 'Manage events and monitor attendance',
    icon: Shield,
    color: 'bg-blue-600 hover:bg-blue-700'
  },
  dean: {
    title: 'Dean Login',
    description: 'Monitor student attendance and view records',
    icon: GraduationCap,
    color: 'bg-indigo-600 hover:bg-indigo-700'
  },
  owner: {
    title: 'Administrator Login',
    description: 'Full system administration and analytics',
    icon: Crown,
    color: 'bg-purple-600 hover:bg-purple-700'
  },
  lsg: {
    title: 'LSG Login',
    description: 'Local Student Government - manage your department',
    icon: Shield,
    color: 'bg-orange-600 hover:bg-orange-700'
  },
  dsas: {
    title: 'OSA Login',
    description: 'Office of Student Affairs',
    icon: Shield,
    color: 'bg-teal-600 hover:bg-teal-700'
  }
};

export const LoginForm: React.FC<LoginFormProps> = ({ role, onBack }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null);
  const recaptchaRef = useRef<ReCAPTCHA>(null);
  const { login, isLoading } = useAuth();
  const { toast } = useToast();

  const config = roleConfig[role as keyof typeof roleConfig] ?? roleConfig.student;
  const IconComponent = config.icon;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    console.log('Form submitted with:', { email, role });

    if (!email || !password) {
      const errorMsg = 'Please fill in all fields';
      setError(errorMsg);
      toast({
        title: "Missing Information",
        description: errorMsg,
        variant: "destructive",
      });
      // Auto-dismiss error after 3 seconds
      setTimeout(() => setError(''), 3000);
      return;
    }

    // Verify reCAPTCHA
    if (!recaptchaToken) {
      const errorMsg = "Please verify you're not a robot";
      setError(errorMsg);
      toast({
        title: "Verification Required",
        description: errorMsg,
        variant: "destructive",
      });
      setTimeout(() => setError(''), 3000);
      return;
    }

    console.log('Attempting login...');
    
    // For dean role, we need to pass 'admin' to the login function since deans are stored as admin role
    // For lsg role, we pass 'lsg' directly
    // For dsas role, we pass 'dsas' directly
    const loginRole = role === 'dean' ? 'admin' : role;
    const result = await login(email.trim().toLowerCase(), password, loginRole);
    
    if (!result.success) {
      const errorMsg = result.error?.includes('auth/invalid-credential') || result.error?.includes('auth/user-not-found') || result.error?.includes('auth/wrong-password')
        ? 'Your email or password is incorrect'
        : result.error || `Unable to login as ${role}. Please check your credentials.`;
      
      setError(errorMsg);
      toast({
        title: "Login Failed",
        description: errorMsg,
        variant: "destructive",
      });
      // Reset reCAPTCHA after failed login
      recaptchaRef.current?.reset();
      setRecaptchaToken(null);
      // Auto-dismiss error after 5 seconds
      setTimeout(() => setError(''), 5000);
    } else {
      // Show success toast
      toast({
        title: "Login Successful",
        description: `Welcome back! Redirecting to your ${role} dashboard.`,
        className: "border-green-200 bg-green-50 text-green-900",
      });
    }
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-gradient-to-br from-green-50 to-green-100">
        {/* User Manual Sidebar */}
        <Sidebar side="right" className="border-l">
          <SidebarContent>
            <UserManual role={role} />
          </SidebarContent>
        </Sidebar>

        {/* Main Content */}
        <div className="flex-1 flex items-center justify-center p-3 sm:p-4 lg:p-6 min-w-0">
          <Card className="w-full max-w-sm sm:max-w-md shadow-xl">
            <CardHeader className="text-center responsive-card-padding">
              <div className={`w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 rounded-full ${config.color} flex items-center justify-center mx-auto mb-3 sm:mb-4`}>
                <IconComponent className="w-6 h-6 sm:w-7 sm:h-7 lg:w-8 lg:h-8 text-white" />
              </div>
              <CardTitle className="text-xl sm:text-2xl font-bold text-foreground">{config.title}</CardTitle>
              <CardDescription className="text-sm sm:text-base text-muted-foreground mt-2">{config.description}</CardDescription>
            </CardHeader>
            <CardContent className="responsive-card-padding pt-0">
              <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-sm sm:text-base">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="Enter your email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-10 sm:h-11 text-sm sm:text-base"
                  />
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="password" className="text-sm sm:text-base">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-10 sm:h-11 text-sm sm:text-base"
                  />
                </div>

                {error && (
                  <Alert className="border-destructive/20 bg-destructive/10">
                    <AlertDescription className="text-destructive text-sm whitespace-pre-line">{error}</AlertDescription>
                  </Alert>
                )}

                {/* Google reCAPTCHA */}
                <div className="flex justify-center">
                  <ReCAPTCHA
                    ref={recaptchaRef}
                    sitekey={RECAPTCHA_SITE_KEY}
                    onChange={(token) => setRecaptchaToken(token)}
                    onExpired={() => setRecaptchaToken(null)}
                  />
                </div>

                <Button
                  type="submit"
                  className={`w-full h-10 sm:h-11 ${config.color} text-white text-sm sm:text-base font-medium`}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Signing In...
                    </>
                  ) : (
                    'Sign In'
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full h-10 sm:h-11 text-sm sm:text-base"
                  onClick={onBack}
                >
                  Back to Role Selection
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar Trigger - Floating button */}
        <SidebarTrigger className="fixed bottom-4 right-4 z-50 shadow-lg" />
      </div>
    </SidebarProvider>
  );
};
