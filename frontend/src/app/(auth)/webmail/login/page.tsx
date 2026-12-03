'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, Inbox } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { AuthShell } from '@/components/auth/AuthShell';
import { TextField, PasswordField, FormAlert, SubmitButton } from '@/components/ui/FormControls';

export default function WebmailLoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [hasPrefilledEmail, setHasPrefilledEmail] = useState(false);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paramEmail = params.get('email');
    const paramAccountId = params.get('accountId');
    if (paramEmail) {
      setEmail(paramEmail.trim());
      setHasPrefilledEmail(true);
    }
    if (paramAccountId) {
      setAccountId(paramAccountId.trim());
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await api.post('/auth/webmail/login', {
        email: email.trim(),
        password,
        ...(accountId ? { accountId } : {})
      });

      if (res.data?.success) {
        const { token, user, mailbox } = res.data.data;

        // Save active mailbox specifically for Webmail view
        if (typeof window !== 'undefined') {
          localStorage.setItem('webmail_active_account_id', mailbox.id);
          localStorage.setItem('webmail_mailbox_email', mailbox.email);
        }

        login(token, user);
        router.push(`/webmail?accountId=${encodeURIComponent(mailbox.id)}`);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not sign in. Please check your mailbox address and password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      variant="webmail"
      icon={Inbox}
      eyebrow="Webmail"
      title="Sign in to your mailbox"
      subtitle="Use your full email address and mailbox password."
      topLinks={
        <Link href="/login" className="btn-ghost px-3 py-2 text-[13px]">
          Client portal
        </Link>
      }
      footer={
        <p className="text-slate-500 dark:text-slate-400">
          Managing domains and storage?{' '}
          <Link href="/login" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
            Sign in to the client portal
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormAlert message={error} />
        <TextField
          label="Email address"
          icon={Mail}
          type="email"
          required
          autoComplete="username"
          autoFocus={!hasPrefilledEmail}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@yourcompany.com"
        />
        <PasswordField
          label="Mailbox password"
          icon={Lock}
          required
          autoComplete="current-password"
          autoFocus={hasPrefilledEmail}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Your mailbox password"
        />
        <div className="pt-1">
          <SubmitButton loading={loading} loadingText="Opening your inbox…">
            Open inbox
          </SubmitButton>
        </div>
      </form>
    </AuthShell>
  );
}
