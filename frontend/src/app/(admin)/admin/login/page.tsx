'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Shield, Lock, Mail } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { AuthShell } from '@/components/auth/AuthShell';
import { TextField, PasswordField, FormAlert, SubmitButton } from '@/components/ui/FormControls';

export default function AdminLoginPage() {
  const router = useRouter();
  const { user, login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If already logged in as Admin, redirect directly to /admin
  useEffect(() => {
    if (user && (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN')) {
      router.push('/admin');
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await api.post('/auth/login', {
        email: email.trim(),
        password
      });

      if (res.data?.success) {
        const { token, user: loggedUser } = res.data.data;

        // Strict role validation: Only allow SUPER_ADMIN or ADMIN
        if (loggedUser.role !== 'SUPER_ADMIN' && loggedUser.role !== 'ADMIN') {
          setError('This account does not have administrator access.');
          setLoading(false);
          return;
        }

        login(token, loggedUser);
        router.push('/admin');
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Sign in failed. Please check the administrator email and password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      variant="admin"
      icon={Shield}
      eyebrow="Restricted"
      title="Administrator sign in"
      subtitle="Only administrator accounts can access the console."
      footer={
        <p className="text-slate-500 dark:text-slate-400">
          Not an administrator?{' '}
          <Link href="/login" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
            Go to the client portal
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormAlert message={error} />
        <TextField
          label="Admin email"
          icon={Mail}
          type="email"
          required
          autoComplete="username"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="admin@yourcompany.com"
        />
        <PasswordField
          label="Password"
          icon={Lock}
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Administrator password"
        />
        <div className="pt-1">
          <SubmitButton loading={loading} loadingText="Verifying…">
            Sign in to console
          </SubmitButton>
        </div>
      </form>
    </AuthShell>
  );
}
