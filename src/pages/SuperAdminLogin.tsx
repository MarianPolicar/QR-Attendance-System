
import React, { useState, useRef } from 'react';
import ReCAPTCHA from 'react-google-recaptcha';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Crown, ArrowLeft, Loader2 } from 'lucide-react';
import { SidebarProvider, Sidebar, SidebarContent, SidebarTrigger } from '@/components/ui/sidebar';
import { UserManual } from '../components/UserManual';

const RECAPTCHA_SITE_KEY = '6Lc15forAAAAAFCaYflcOQsoIOFgE7C4hMTPkZK4';

const SuperAdminLogin: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null);
  const recaptchaRef = useRef<ReCAPTCHA>(null);
  const navigate = useNavigate();
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    // Verify reCAPTCHA
    if (!recaptchaToken) {
      setError("Please verify you're not a robot");
      setIsLoading(false);
      return;
    }

    console.log('Super Admin login attempt with:', { email });

    try {
      const result = await login(email, password, 'owner');
      
      if (result.success) {
        console.log('Super Admin login successful, navigating to dashboard');
        navigate('/super-admin/dashboard');
      } else {
        console.log('Super Admin login failed');
        setError(result.error || 'Invalid Super Admin credentials. Please verify:\n1. Your account exists in Firebase Authentication\n2. Your Firestore document has role "owner"\n3. Your email and password are correct');
        // Reset reCAPTCHA after failed login
        recaptchaRef.current?.reset();
        setRecaptchaToken(null);
      }
    } catch (error) {
      console.error('Super Admin login error:', error);
      setError('Login failed. Please check your credentials and try again.');
      // Reset reCAPTCHA after error
      recaptchaRef.current?.reset();
      setRecaptchaToken(null);
    }
    
    setIsLoading(false);
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-gradient-to-br from-purple-50 to-purple-100">
        {/* Main Content - Takes full width and centers login card */}
        <div className="flex-1 flex flex-col min-w-0 w-full">
          {/* Header */}
          <div className="bg-purple-800 text-white p-6 shrink-0">
            <div className="max-w-6xl mx-auto flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center">
                  <Crown className="w-6 h-6 text-purple-800" />
                </div>
                <div>
                  <h1 className="text-xl font-bold">SUPER ADMIN LOGIN</h1>
                  <p className="text-purple-200">System Administration Access</p>
                </div>
              </div>
              <Button 
                variant="outline" 
                className="bg-white text-purple-800 border-white hover:bg-purple-100 hover:text-purple-900 opacity-100"
                onClick={() => navigate('/')}
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Main
              </Button>
            </div>
          </div>

          {/* Login Form - Centered in available space */}
          <div className="flex-1 flex items-center justify-center p-4 w-full">
            <Card className="w-full max-w-md shadow-xl mx-auto">
              <CardHeader className="text-center">
                <div className="w-16 h-16 rounded-full bg-purple-600 flex items-center justify-center mx-auto mb-4">
                  <Crown className="w-8 h-8 text-white" />
                </div>
                <CardTitle className="text-2xl font-bold text-gray-900">Super Admin Access</CardTitle>
                <CardDescription className="text-gray-600">
                  Enter your credentials to access the Super Admin Dashboard
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="email">Email Address</Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="Enter super admin email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full"
                      required
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="password">Password</Label>
                    <Input
                      id="password"
                      type="password"
                      placeholder="Enter super admin password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full"
                      required
                    />
                  </div>

                  {error && (
                    <Alert className="border-red-200 bg-red-50">
                      <AlertDescription className="text-red-800 whitespace-pre-line">{error}</AlertDescription>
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
                    className="w-full bg-purple-600 hover:bg-purple-700 text-white"
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Signing In...
                      </>
                    ) : (
                      'Access Dashboard'
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* User Manual Sidebar - Overlays on right side */}
        <Sidebar side="right" className="border-l">
          <SidebarContent>
            <UserManual role="owner" />
          </SidebarContent>
        </Sidebar>

        {/* Sidebar Trigger - Floating button */}
        <SidebarTrigger className="fixed bottom-4 right-4 z-50 shadow-lg" />
      </div>
    </SidebarProvider>
  );
};

export default SuperAdminLogin;
