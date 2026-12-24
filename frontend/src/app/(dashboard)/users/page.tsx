'use client';

import React, { useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import {
  Users,
  Plus,
  RefreshCw,
  Mail,
  KeyRound,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Globe,
  Clock,
  Send,
  XCircle,
  Eye,
  Pencil,
  Crown,
} from 'lucide-react';

type AccessLevel = 'READ_ONLY' | 'EDIT' | 'ADMIN';

const ACCESS_LEVELS: { value: AccessLevel; label: string; description: string; icon: any; badge: string }[] = [
  {
    value: 'READ_ONLY',
    label: 'Read-only',
    description: 'Can only view mail, mailboxes and domains. Cannot send, edit or delete anything.',
    icon: Eye,
    badge: 'bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
  },
  {
    value: 'EDIT',
    label: 'Edit',
    description: 'Day-to-day work: send mail, create/edit mailboxes and DNS. Cannot manage sub-users, packages or domains purchase.',
    icon: Pencil,
    badge: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30'
  },
  {
    value: 'ADMIN',
    label: 'Admin',
    description: 'Full access like the account owner, including managing other sub-users.',
    icon: Crown,
    badge: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
  }
];

const levelMeta = (level?: string | null) => ACCESS_LEVELS.find((l) => l.value === level) || ACCESS_LEVELS[1];

interface SubUser {
  id: string;
  name: string;
  email: string;
  status: string;
  accessLevel?: AccessLevel;
  createdAt: string;
  lastLoginAt?: string | null;
  domains: string[];
  mailboxes: { id: string; email: string; status: string }[];
  inviteExpiresAt?: string | null;
  inviteAcceptedAt?: string | null;
  inviteDeclinedAt?: string | null;
}

interface MyMailbox {
  id: string;
  email: string;
  status: string;
}

const inputClass =
  'w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:border-indigo-500 transition';
const labelClass = 'block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5';

export default function UsersPage() {
  const { user } = useAuth();
  const [subUsers, setSubUsers] = useState<SubUser[]>([]);
  const [myMailboxes, setMyMailboxes] = useState<MyMailbox[]>([]);
  const [myDomains, setMyDomains] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({ name: '', email: '' });
  const [addDomains, setAddDomains] = useState<string[]>([]);
  const [addAccessLevel, setAddAccessLevel] = useState<AccessLevel>('EDIT');
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [accessFor, setAccessFor] = useState<SubUser | null>(null);
  const [accessDomains, setAccessDomains] = useState<string[]>([]);
  const [accessLevel, setAccessLevel] = useState<AccessLevel>('EDIT');
  const [accessBusy, setAccessBusy] = useState(false);

  const [resetFor, setResetFor] = useState<SubUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 6000);
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [subsRes, accRes] = await Promise.all([
        api.get('/accounts/sub-users'),
        api.get('/accounts/my-requests')
      ]);
      if (subsRes.data?.success) {
        setSubUsers(subsRes.data.data?.subUsers || []);
        setMyDomains(subsRes.data.data?.myDomains || []);
      }
      if (accRes.data?.success) {
        const accounts = accRes.data.data?.accounts || [];
        setMyMailboxes(accounts.filter((a: any) => a.status === 'ACTIVE'));
      }
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const toggleId = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const submitAdd = async () => {
    setAddError(null);
    if (!addForm.name.trim()) return setAddError('Name is required');
    if (!addForm.email.trim()) return setAddError('Email is required');
    setAddBusy(true);
    try {
      const res = await api.post('/accounts/sub-users', {
        name: addForm.name.trim(),
        email: addForm.email.trim(),
        domains: addDomains,
        accessLevel: addAccessLevel
      });
      showFeedback(
        res.data?.data?.invitationSent === false ? 'error' : 'success',
        res.data?.message || 'Sub-user created'
      );
      setShowAdd(false);
      setAddForm({ name: '', email: '' });
      setAddDomains([]);
      setAddAccessLevel('EDIT');
      fetchAll();
    } catch (err: any) {
      setAddError(err.response?.data?.error || err.message || 'Failed to create sub-user');
    } finally {
      setAddBusy(false);
    }
  };

  const openAccess = (sub: SubUser) => {
    setAccessDomains(sub.domains || []);
    setAccessLevel(sub.accessLevel || 'EDIT');
    setAccessFor(sub);
  };

  const submitAccess = async () => {
    if (!accessFor) return;
    setAccessBusy(true);
    try {
      const res = await api.put(`/accounts/sub-users/${accessFor.id}/domains`, { domains: accessDomains });
      if (accessLevel !== (accessFor.accessLevel || 'EDIT')) {
        await api.put(`/accounts/sub-users/${accessFor.id}/access-level`, { accessLevel });
      }
      showFeedback('success', res.data?.message || 'Mailbox access updated');
      setAccessFor(null);
      fetchAll();
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Failed to update access');
    } finally {
      setAccessBusy(false);
    }
  };

  const submitReset = async () => {
    if (!resetFor) return;
    setResetError(null);
    if (resetPassword.length < 8) return setResetError('Password must be at least 8 characters');
    setResetBusy(true);
    try {
      const res = await api.post(`/accounts/sub-users/${resetFor.id}/reset-password`, { password: resetPassword });
      showFeedback('success', res.data?.message || 'Password reset');
      setResetFor(null);
      setResetPassword('');
    } catch (err: any) {
      setResetError(err.response?.data?.error || err.message || 'Failed to reset password');
    } finally {
      setResetBusy(false);
    }
  };

  const resendInvite = async (sub: SubUser) => {
    setResendingId(sub.id);
    try {
      const res = await api.post(`/accounts/sub-users/${sub.id}/resend-invite`);
      showFeedback(
        res.data?.data?.invitationSent === false ? 'error' : 'success',
        res.data?.message || 'Invitation resent'
      );
      fetchAll();
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Failed to resend invitation');
    } finally {
      setResendingId(null);
    }
  };

  const removeSubUser = async (sub: SubUser) => {
    if (!window.confirm(`Remove sub-user ${sub.email}? Their login and mailbox access will be deleted. Your mailboxes stay untouched.`)) return;
    try {
      const res = await api.delete(`/accounts/sub-users/${sub.id}`);
      showFeedback('success', res.data?.message || 'Sub-user removed');
      fetchAll();
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Failed to remove sub-user');
    }
  };

  const domainCheckboxes = (selected: string[], setSelected: (v: string[]) => void) => (
    <div className="max-h-44 overflow-y-auto space-y-1.5 rounded-xl border border-slate-200 dark:border-slate-800 p-2">
      {myDomains.length === 0 ? (
        <p className="text-xs text-slate-400 px-2 py-1">You have no domains yet. Add a domain from the Domains page first, then share it here.</p>
      ) : (
        myDomains.map((domain) => {
          const count = myMailboxes.filter((m) => m.email.split('@')[1]?.toLowerCase() === domain).length;
          return (
            <label key={domain} className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
              <input
                type="checkbox"
                checked={selected.includes(domain)}
                onChange={() => toggleId(selected, setSelected, domain)}
                className="w-4 h-4 accent-indigo-600"
              />
              <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{domain}</span>
              <span className="ml-auto text-[10px] font-bold text-slate-400 shrink-0">{count} mailbox{count === 1 ? '' : 'es'}</span>
            </label>
          );
        })
      )}
    </div>
  );

  const accessLevelCards = (selected: AccessLevel, setSelected: (v: AccessLevel) => void) => (
    <div className="space-y-2">
      {ACCESS_LEVELS.map((level) => {
        const Icon = level.icon;
        const active = selected === level.value;
        return (
          <label
            key={level.value}
            className={`flex items-start gap-3 px-3.5 py-3 rounded-2xl border cursor-pointer transition ${
              active
                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 ring-1 ring-indigo-500/40'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <input
              type="radio"
              name="access-level"
              checked={active}
              onChange={() => setSelected(level.value)}
              className="mt-0.5 w-4 h-4 accent-indigo-600 shrink-0"
            />
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-400'}`} />
            <span className="min-w-0">
              <span className="block text-xs font-extrabold text-slate-800 dark:text-slate-100">{level.label}</span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">{level.description}</span>
            </span>
          </label>
        );
      })}
    </div>
  );

  const canManageSubUsers = !user?.parentId || user?.accessLevel === 'ADMIN';

  const modalShell = (title: string, subtitle: string, onClose: () => void, body: React.ReactNode) => (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
      <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{title}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>
        {body}
      </div>
    </div>
  );

  return (
    <DashboardShell mailboxCount={myMailboxes.length}>
      <div className="space-y-4 animate-rise">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600" />
              User Management ({subUsers.length})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Create sub-users under your account and assign them your domains — the domain and all its mailboxes go to them. They get an invitation email and must accept it before they can sign in.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchAll}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canManageSubUsers && (
              <button
                type="button"
                onClick={() => { setShowAdd(true); setAddError(null); }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-lg shadow-indigo-500/25 transition"
              >
                <Plus className="w-3.5 h-3.5" /> Add Sub-User
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-2rem)] max-w-lg shadow-2xl animate-pop flex items-start gap-2.5 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
              : 'bg-red-50 border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300'
          }`}>
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{feedback.message}</span>
          </div>
        )}

        {!canManageSubUsers ? (
          <div className="text-center py-14 px-6 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/40">
            <ShieldCheck className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-extrabold text-slate-700 dark:text-slate-200">
              Your access level is {levelMeta(user?.accessLevel).label}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Only the account owner or an admin-level sub-user can manage sub-users.
            </p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : subUsers.length === 0 ? (
          <div className="text-center py-14 px-6 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/40">
            <Users className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-extrabold text-slate-700 dark:text-slate-200">No sub-users yet</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add a sub-user for your team member and assign the domains they should work on.
            </p>
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold transition"
            >
              <Plus className="w-3.5 h-3.5" /> Add Sub-User
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {subUsers.map((sub) => (
              <div key={sub.id} className="bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20 text-indigo-600 dark:text-indigo-300 font-extrabold text-sm flex items-center justify-center shrink-0">
                      {(sub.name || sub.email).charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate flex items-center gap-2 flex-wrap">
                        {sub.name}
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border shrink-0 ${levelMeta(sub.accessLevel).badge}`}>
                          {(() => { const Icon = levelMeta(sub.accessLevel).icon; return <Icon className="w-3 h-3" />; })()}
                          {levelMeta(sub.accessLevel).label}
                        </span>
                        {sub.status === 'PENDING_INVITE' && (sub.inviteDeclinedAt ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/30 shrink-0">
                            <XCircle className="w-3 h-3" /> Invitation Cancelled
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 shrink-0">
                            <Clock className="w-3 h-3" /> Invitation Pending
                          </span>
                        ))}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{sub.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {sub.status === 'PENDING_INVITE' && (
                      <button
                        type="button"
                        onClick={() => resendInvite(sub)}
                        disabled={resendingId === sub.id}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-extrabold hover:bg-amber-100 dark:hover:bg-amber-500/20 disabled:opacity-60 transition"
                      >
                        {resendingId === sub.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        Resend Invitation
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openAccess(sub)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> Manage Access
                    </button>
                    <button
                      type="button"
                      onClick={() => { setResetFor(sub); setResetPassword(''); setResetError(null); }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 text-[11px] font-extrabold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Reset Password
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSubUser(sub)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 text-[11px] font-extrabold hover:bg-red-100 dark:hover:bg-red-500/20 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">Assigned:</span>
                  {(sub.domains || []).length === 0 ? (
                    <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">No domain assigned yet — use Manage Access</span>
                  ) : (
                    <>
                      {(sub.domains || []).map((d) => (
                        <span key={d} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-500/20">
                          <Globe className="w-3 h-3" /> {d}
                        </span>
                      ))}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showAdd && modalShell('Add Sub-User', 'An invitation email will be sent to this address. They must accept it before they can sign in.', () => setShowAdd(false), (
        <div className="space-y-4">
          <div>
            <label className={labelClass}>Name</label>
            <input value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} placeholder="e.g. Ahmed Khan" className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Login Email</label>
            <input type="email" value={addForm.email} onChange={(e) => setAddForm({ ...addForm, email: e.target.value })} placeholder="ahmed@example.com" className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Access Level</label>
            {accessLevelCards(addAccessLevel, setAddAccessLevel)}
          </div>
          <div>
            <label className={labelClass}>Assign these domains (with all their mailboxes)</label>
            {domainCheckboxes(addDomains, setAddDomains)}
          </div>
          {addError && <p className="text-xs font-bold text-red-600 dark:text-red-400">{addError}</p>}
          <button
            type="button"
            onClick={submitAdd}
            disabled={addBusy}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-extrabold transition flex items-center justify-center gap-2"
          >
            {addBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            Create &amp; Send Invitation
          </button>
        </div>
      ))}

      {accessFor && modalShell(`Manage Access — ${accessFor.name}`, 'Choose the access level and tick the domains to assign. The domain and all its mailboxes go to this sub-user.', () => setAccessFor(null), (
        <div className="space-y-4">
          <div>
            <label className={labelClass}>Access Level</label>
            {accessLevelCards(accessLevel, setAccessLevel)}
          </div>
          <div>
            <label className={labelClass}>Domains</label>
            {domainCheckboxes(accessDomains, setAccessDomains)}
          </div>
          <button
            type="button"
            onClick={submitAccess}
            disabled={accessBusy}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-extrabold transition flex items-center justify-center gap-2"
          >
            {accessBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Access
          </button>
        </div>
      ))}

      {resetFor && modalShell(`Reset Password — ${resetFor.name}`, `New password for ${resetFor.email}. Their current sessions will be signed out.`, () => setResetFor(null), (
        <div className="space-y-4">
          <div>
            <label className={labelClass}>New Password (min 8 characters)</label>
            <input type="text" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} placeholder="Type the new password" className={inputClass} />
          </div>
          {resetError && <p className="text-xs font-bold text-red-600 dark:text-red-400">{resetError}</p>}
          <button
            type="button"
            onClick={submitReset}
            disabled={resetBusy}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-extrabold transition flex items-center justify-center gap-2"
          >
            {resetBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            Reset Password
          </button>
        </div>
      ))}
    </DashboardShell>
  );
}
