import { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2, CheckCircle, XCircle, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';
import { notifySuccess, notifyError } from '@/lib/notify';
import { acceptInvitationSchema, type AcceptInvitationFormData } from '@/lib/validations/kyb';
import type { OrgAdminInvitation } from '@/types';

export default function AcceptInvitationPage() {
  const { token: pathToken } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const token = pathToken || searchParams.get('token') || undefined;
  // Staff invites carry ?type=staff and use the staff endpoints; everything else is the
  // org-admin invitation flow. Only the endpoints differ — the password-setting UI is shared.
  const isStaff = searchParams.get('type') === 'staff';
  const navigate = useNavigate();

  const [isValidating, setIsValidating] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [invitation, setInvitation] = useState<
    Pick<OrgAdminInvitation, 'email' | 'firstName' | 'lastName' | 'organizationName'> | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const form = useForm<AcceptInvitationFormData>({
    resolver: zodResolver(acceptInvitationSchema),
    defaultValues: {
      password: '',
      confirmPassword: '',
    },
  });

  // Validate token on mount
  useEffect(() => {
    const validateToken = async () => {
      if (!token) {
        setError('Invalid invitation link');
        setIsValidating(false);
        return;
      }

      try {
        if (isStaff) {
          const info = await api.getStaffInvitation(token);
          setInvitation({
            email: info.email,
            firstName: info.firstName,
            lastName: info.lastName,
            organizationName: info.organizationName ?? undefined,
          });
        } else {
          const result = await api.validateInvitationToken(token);
          if (result.valid && result.invitation) {
            setInvitation(result.invitation);
          } else {
            setError(result.error || 'Invalid invitation');
          }
        }
      } catch (err) {
        setError('This invitation is invalid or has expired');
      } finally {
        setIsValidating(false);
      }
    };

    validateToken();
  }, [token, isStaff]);

  const onSubmit = async (data: AcceptInvitationFormData) => {
    if (!token) return;

    setIsSubmitting(true);
    try {
      if (isStaff) {
        await api.acceptStaffInvitation(token, data.password);
      } else {
        await api.acceptInvitation(token, data.password);
      }
      setIsSuccess(true);
      notifySuccess('Account created!', 'Your account has been set up successfully. You can now log in.');
    } catch (err) {
      notifyError(err, "Couldn't accept the invitation. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Loading state
  if (isValidating) {
    return (
      <div className="flex min-h-screen items-start justify-center bg-gradient-to-br sm:items-center from-background via-secondary/20 to-background p-4 py-8">
        <Card className="w-full max-w-md text-center">
          <CardContent className="py-12">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" aria-hidden="true" />
            <p className="mt-4 text-muted-foreground">Validating invitation\u2026</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="flex min-h-screen items-start justify-center bg-gradient-to-br sm:items-center from-background via-secondary/20 to-background p-4 py-8">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
              <XCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
            </div>
            <CardTitle>Invalid Invitation</CardTitle>
            <CardDescription>{error}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
              <p>This invitation link may be:</p>
              <ul className="mt-2 list-inside list-disc text-left">
                <li>Already used</li>
                <li>Expired</li>
                <li>Invalid or corrupted</li>
              </ul>
            </div>

            <Button asChild className="mt-6 w-full">
              <Link to="/login">Go to Login</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Success state
  if (isSuccess) {
    return (
      <div className="flex min-h-screen items-start justify-center bg-gradient-to-br sm:items-center from-background via-secondary/20 to-background p-4 py-8">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success/10">
              <CheckCircle className="h-8 w-8 text-success" aria-hidden="true" />
            </div>
            <CardTitle>Account Created!</CardTitle>
            <CardDescription>
              Your password has been set and your account is ready
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg bg-muted p-4 text-sm">
              <p className="font-medium">Account Details:</p>
              <p className="mt-2 text-muted-foreground">
                Email: <span className="break-all">{invitation?.email}</span>
              </p>
              <p className="text-muted-foreground">
                Organization: {invitation?.organizationName}
              </p>
            </div>

            <Button
              className="w-full"
              onClick={() => navigate('/login')}
            >
              Continue to Login
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Form state
  return (
    <div className="flex min-h-screen items-start justify-center bg-gradient-to-br sm:items-center from-background via-secondary/20 to-background p-4 py-8">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <Link to="/" className="mx-auto mb-4 inline-flex items-center gap-2">
            <img
              src="/microcropsymb.png"
              alt="MicroCrop"
              className="h-10 w-10 object-contain"
              loading="lazy"
            />
          </Link>
          <CardTitle>Welcome to MicroCrop</CardTitle>
          <CardDescription>
            Set up your password to access{' '}
            <span className="font-medium text-foreground">
              {invitation?.organizationName}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* Invitation Info */}
          <div className="mb-6 rounded-lg bg-muted p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                {invitation?.firstName?.[0]}{invitation?.lastName?.[0]}
              </div>
              {/* An email address has no break opportunity, so without min-w-0 + break-all
                  it sets the column's minimum width and pushes the box past the card. */}
              <div className="min-w-0">
                <p className="font-medium break-words">
                  {invitation?.firstName} {invitation?.lastName}
                </p>
                <p className="break-all text-sm text-muted-foreground">{invitation?.email}</p>
              </div>
            </div>
          </div>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Create Password</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input
                          type={showPassword ? 'text' : 'password'}
                          placeholder="Enter your password"
                          autoComplete="new-password"
                          {...field}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label="Toggle password visibility"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                          )}
                        </Button>
                      </div>
                    </FormControl>
                    <FormDescription>
                      Must be at least 8 characters with uppercase, lowercase, and number
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Confirm Password</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input
                          type={showConfirmPassword ? 'text' : 'password'}
                          placeholder="Confirm your password"
                          autoComplete="new-password"
                          {...field}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          aria-label="Toggle password visibility"
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                          )}
                        </Button>
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                Create Account
              </Button>
            </form>
          </Form>

          <div className="mt-6 flex items-start gap-2 rounded-lg bg-info/10 p-3 text-sm text-info">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              By creating an account, you agree to our Terms of Service and Privacy Policy.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
