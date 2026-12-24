'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MailCheck, Lock, Loader2, CheckCircle2, AlertCircle, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { AuthShell } from '@/components/auth/AuthShell';
import { PasswordField, FormAlert, SubmitButton } from '@/components/ui/FormControls';

interface InviteInfo {
  name: string;
  email: string;
  businessName: string | null;
  invitedByEmail: string | null;
  accessLevel?: 'READ_ONLY' | 'EDIT' | 'ADMIN' | null;
  expiresAt: string | null;
}

export default function AcceptInvitePage() {
  const router = useRouter();
  const [token, setToken] = useState('');
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState('');
  const [declining, setDeclining] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('token') || '';
    setToken(t);
    setAction(params.get('action') || '');
    if (!t) {
      setError('Invitation link is invalid. Ask the account owner to resend the invitation.');
      setLoading(false);
      return;
    }
    api
      .get('/auth/invite', { params: { token: t } })
      .then((res) => setInvite(res.data?.data || null))
      .catch((err: any) =>
        setError(err.response?.data?.error || 'Invitation link is invalid or has expired.')
      )
      .finally(() => setLoading(false));
  }, []);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setAccepting(true);
    try {
      await api.post('/auth/invite/accept', {
        token,
        password
      });
      router.push('/login?invited=1');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not accept the invitation. Please try again.');
      setAccepting(false);
    }
  };

  const handleDecline = async () => {
    setError(null);
    setDeclining(true);
    try {
      await api.post('/auth/invite/decline', { token });
      setDeclined(true);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not cancel the invitation. Please try again.');
    } finally {
      setDeclining(false);
    }
  };

  return (
    <AuthShell
      variant="client"
      icon={MailCheck}
      eyebrow="Invitation"
      title={declined ? "Invitation cancelled" : action === "cancel" ? "Cancel your invitation" : "Accept your invitation"}
      subtitle="Activate your sub-user account to sign in to Unified Mail."
      footer={
        <p className="text-slate-500 dark:text-slate-400">
          Already accepted?{' '}
          <Link href="/login" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : !invite ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl border bg-red-50 border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300 text-sm font-bold">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error || 'Invitation link is invalid or has expired.'}</span>
          </div>
          <Link
            href="/login"
            className="block text-center py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            Go to Sign In
          </Link>
        </div>
      ) : declined ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl border bg-red-50 border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300 text-sm font-bold">
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Invitation cancelled. This link no longer works. The owner will need to send a new invitation if you want to join.</span>
          </div>
          <Link href="/login" className="block text-center py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
            Go to Sign In
          </Link>
        </div>
      ) : action === 'cancel' ? (
        <div className="space-y-4">
          <div className="px-4 py-3 rounded-2xl border bg-red-50 border-red-100 dark:bg-red-500/10 dark:border-red-500/20 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            <p className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
              <XCircle className="w-4 h-4 text-red-500" />
              Cancel invitation from {invite.businessName || 'this business'}?
            </p>
            <p className="mt-1 text-xs">
              Account: <strong>{invite.email}</strong>
              {invite.invitedByEmail ? <> · Invited by {invite.invitedByEmail}</> : null}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              After cancelling, this link will no longer work for accepting. If you want to join, the owner will need to send a new invitation.
            </p>
          </div>
          <FormAlert message={error} />
          <button type="button" onClick={handleDecline} disabled={declining} className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-sm font-extrabold transition flex items-center justify-center gap-2">
            {declining ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
            Yes, Cancel Invitation
          </button>
          <Link href={`/accept-invite?token=${encodeURIComponent(token)}`} className="block text-center py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
            No, I want to Accept
          </Link>
        </div>
      ) : (
        <form onSubmit={handleAccept} className="space-y-4">
          <div className="px-4 py-3 rounded-2xl border bg-indigo-50 border-indigo-100 dark:bg-indigo-500/10 dark:border-indigo-500/20 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            <p className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              {invite.businessName || 'A business'} invited you
            </p>
            <p className="mt-1 text-xs">
              Account: <strong>{invite.email}</strong>
              {invite.invitedByEmail ? <> · Invited by {invite.invitedByEmail}</> : null}
            </p>
            <p className="mt-1 text-xs">
              Access level: <strong>{invite.accessLevel === 'READ_ONLY' ? 'Read-only (view only)' : invite.accessLevel === 'ADMIN' ? 'Admin (full access)' : 'Edit'}</strong>
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Accept to activate your login. Set your password below.
            </p>
          </div>

          <FormAlert message={error} />

          <PasswordField
            label="Set your password"
            icon={Lock}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
          />
          <PasswordField
            label="Confirm password"
            icon={Lock}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repeat your password"
          />

          <div className="pt-1">
            <SubmitButton loading={accepting} loadingText="Accepting…">
              Accept Invitation
            </SubmitButton>
            <Link href={`/accept-invite?token=${encodeURIComponent(token)}&action=cancel`} className="mt-3 block text-center text-xs font-extrabold text-red-600 dark:text-red-400 hover:underline">
              Cancel this invitation
            </Link>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
