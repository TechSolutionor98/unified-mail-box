'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, User, UserPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { AuthShell } from '@/components/auth/AuthShell';
import { TextField, PasswordField, FormAlert, SubmitButton } from '@/components/ui/FormControls';

export default function RegisterPage() {
  const router = useRouter();
  const { login } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await api.post('/auth/register', {
        name,
        email: email.trim(),
        password
      });

      if (res.data?.success) {
        const { token, user } = res.data.data;
        login(token, user);
        router.push('/dashboard');
      }
    } catch (err: any) {
      const details = err.response?.data?.details;
      if (details && Array.isArray(details)) {
        setError(details.map((d: any) => d.message).join('. '));
      } else {
        setError(err.response?.data?.error || 'Registration failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      variant="client"
      icon={UserPlus}
      eyebrow="Get started"
      title="Create your account"
      subtitle="Set up business email on your domain in a few minutes."
      footer={
        <p className="text-slate-500 dark:text-slate-400">
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormAlert message={error} />
        <TextField
          label="Full name"
          icon={User}
          type="text"
          required
          autoComplete="name"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Jane Doe"
        />
        <TextField
          label="Email"
          icon={Mail}
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
        />
        <PasswordField
          label="Password"
          icon={Lock}
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
        />
        <div className="pt-1">
          <SubmitButton loading={loading} loadingText="Creating account…">
            Create account
          </SubmitButton>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 text-center">Every mailbox includes 1 GB of storage.</p>
      </form>
    </AuthShell>
  );
}
