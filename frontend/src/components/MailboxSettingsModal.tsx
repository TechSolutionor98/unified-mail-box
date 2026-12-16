'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  AtSign,
  Forward,
  Reply,
  Trash2,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Settings,
  Clock
} from 'lucide-react';
import { api } from '@/lib/api';

interface MailboxRef {
  id: string;
  address: string;
}

interface Alias {
  id: string;
  address: string;
  is_active: boolean;
}

interface Forwarder {
  id: string;
  destination: string;
  is_keep_copy_enabled: boolean;
  is_active: boolean;
  is_confirmed: boolean;
}

interface Autoreply {
  id: string;
  subject: string;
  body: string;
  display_name: string | null;
  starts_at: string;
  ends_at: string | null;
}

interface Overview {
  accountId: string;
  email: string;
  mailbox: (MailboxRef & {
    status: 'active' | 'suspended';
    status_reason: string | null;
    usage?: { storage_used: number; storage_quota: number; messages_used: number };
  }) | null;
  limits: { planName?: string; aliasQuota: number | null; forwarderQuota: number | null } | null;
  aliases: Alias[];
  forwarders: Forwarder[];
  autoreplies: Autoreply[];
}

type Tab = 'password' | 'aliases' | 'forwarders' | 'autoreply' | 'delete';

interface MailboxSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  accountId: string | null;
  email: string;
  initialTab?: Tab;
  /** Called after the mailbox was deleted so the parent can refresh its list. */
  onDeleted?: () => void;
}

const errMsg = (err: any, fallback: string) => err?.response?.data?.error || err?.message || fallback;

const kbToHuman = (kb?: number) => {
  if (!kb || kb <= 0) return '0 MB';
  if (kb < 1024 * 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${(kb / (1024 * 1024)).toFixed(2)} GB`;
};

const toLocalInput = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const inputCls =
  'w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500';
const primaryBtn =
  'px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold transition flex items-center justify-center gap-1.5';
const iconBtn =
  'p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-50 transition';

export const MailboxSettingsModal: React.FC<MailboxSettingsModalProps> = ({ isOpen, onClose, accountId, email, initialTab = 'password', onDeleted }) => {
  const [tab, setTab] = useState<Tab>('password');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Password
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Alias / forwarder
  const [aliasLocal, setAliasLocal] = useState('');
  const [fwdDestination, setFwdDestination] = useState('');
  const [fwdKeepCopy, setFwdKeepCopy] = useState(true);

  // Autoreply
  const [arSubject, setArSubject] = useState('');
  const [arBody, setArBody] = useState('');
  const [arName, setArName] = useState('');
  const [arStart, setArStart] = useState('');
  const [arEnd, setArEnd] = useState('');

  // Delete
  const [deleteConfirm, setDeleteConfirm] = useState('');

  const domain = email.split('@')[1] || '';
  const existingReply = overview?.autoreplies[0] || null;

  useEffect(() => {
    if (isOpen && accountId) {
      setTab(initialTab);
      setFeedback(null);
      setPassword('');
      setConfirmPassword('');
      setAliasLocal('');
      setFwdDestination('');
      setDeleteConfirm('');
      loadOverview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, accountId, initialTab]);

  useEffect(() => {
    setArSubject(existingReply?.subject || '');
    setArBody(existingReply?.body || '');
    setArName(existingReply?.display_name || '');
    setArStart(toLocalInput(existingReply?.starts_at));
    setArEnd(toLocalInput(existingReply?.ends_at));
  }, [existingReply?.id]);

  const loadOverview = async () => {
    if (!accountId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.get(`/accounts/${accountId}/hostinger`);
      setOverview(res.data?.data || null);
    } catch (err: any) {
      setOverview(null);
      setLoadError(errMsg(err, 'Could not load mailbox details'));
    } finally {
      setLoading(false);
    }
  };

  /** Runs an action, shows the result and reloads the overview. */
  const run = async (fn: () => Promise<any>, successFallback: string, reload = true) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fn();
      setFeedback({ type: 'success', message: res?.data?.message || successFallback });
      if (reload) await loadOverview();
      return true;
    } catch (err: any) {
      setFeedback({ type: 'error', message: errMsg(err, 'Something went wrong') });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen || !accountId) return null;

  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8 || password.length > 50) {
      setFeedback({ type: 'error', message: 'Password must be between 8 and 50 characters.' });
      return;
    }
    if (password !== confirmPassword) {
      setFeedback({ type: 'error', message: 'Passwords do not match.' });
      return;
    }
    const ok = await run(() => api.patch(`/accounts/${accountId}/password`, { password }), 'Password updated', false);
    if (ok) {
      setPassword('');
      setConfirmPassword('');
    }
  };

  const handleAddAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => api.post(`/accounts/${accountId}/aliases`, { localPart: aliasLocal.trim().toLowerCase() }), 'Alias created');
    if (ok) setAliasLocal('');
  };

  const handleAddForwarder = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(
      () => api.post(`/accounts/${accountId}/forwarders`, { destination: fwdDestination.trim(), keepCopy: fwdKeepCopy }),
      'Forwarder created'
    );
    if (ok) setFwdDestination('');
  };

  const handleSaveAutoreply = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      subject: arSubject,
      body: arBody,
      display_name: arName || null,
      starts_at: arStart ? new Date(arStart).toISOString() : null,
      ends_at: arEnd ? new Date(arEnd).toISOString() : null
    };
    await run(
      () =>
        existingReply
          ? api.put(`/accounts/${accountId}/autoreplies/${existingReply.id}`, payload)
          : api.post(`/accounts/${accountId}/autoreplies`, payload),
      'Auto-reply saved'
    );
  };

  const handleDelete = async (fromHostinger: boolean) => {
    const ok = await run(
      () => api.delete(`/accounts/${accountId}${fromHostinger ? '?removeFromHostinger=true' : ''}`),
      'Mailbox removed',
      false
    );
    if (ok) {
      onDeleted?.();
      onClose();
    }
  };

  const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'password', label: 'Password', icon: <KeyRound className="w-3.5 h-3.5" /> },
    { id: 'aliases', label: 'Aliases', icon: <AtSign className="w-3.5 h-3.5" />, count: overview?.aliases.length },
    { id: 'forwarders', label: 'Forwarders', icon: <Forward className="w-3.5 h-3.5" />, count: overview?.forwarders.length },
    { id: 'autoreply', label: 'Auto-reply', icon: <Reply className="w-3.5 h-3.5" /> },
    { id: 'delete', label: 'Delete', icon: <Trash2 className="w-3.5 h-3.5" /> }
  ];

  const usage = overview?.mailbox?.usage;
  const usagePct = usage && usage.storage_quota > 0 ? Math.min(100, Math.round((usage.storage_used / usage.storage_quota) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in-50 zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-slate-900 dark:text-white text-base">Mailbox Settings</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">{email}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-1 overflow-x-auto shrink-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setFeedback(null);
              }}
              className={`px-3 py-2 text-xs font-bold rounded-t-lg border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                tab === t.id
                  ? t.id === 'delete'
                    ? 'border-red-500 text-red-600 dark:text-red-400'
                    : 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {t.icon}
              {t.label}
              {typeof t.count === 'number' && t.count > 0 && (
                <span className="px-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px]">{t.count}</span>
              )}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {loading && !overview ? (
            <div className="py-12 flex flex-col items-center gap-3 text-slate-500 text-sm">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
              Loading mailbox details…
            </div>
          ) : loadError ? (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-sm space-y-3">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{loadError}</span>
              </div>
              <button type="button" onClick={loadOverview} className="text-xs font-bold underline">
                Try again
              </button>
            </div>
          ) : (
            <>
              {/* Mailbox summary */}
              {overview?.mailbox && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      Mailbox status:{' '}
                      <span className={overview.mailbox.status === 'active' ? 'text-emerald-600' : 'text-red-600'}>
                        {overview.mailbox.status}
                      </span>
                      {overview.limits?.planName && <span className="text-slate-400 font-normal"> · {overview.limits.planName}</span>}
                    </span>
                    <span className="font-mono text-slate-500">
                      {kbToHuman(usage?.storage_used)} / {kbToHuman(usage?.storage_quota)}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div style={{ width: `${Math.max(2, usagePct)}%` }} className="h-full bg-gradient-to-r from-indigo-500 to-sky-500" />
                  </div>
                  {overview.mailbox.status_reason && (
                    <p className="text-xs text-red-600 dark:text-red-400">{overview.mailbox.status_reason}</p>
                  )}
                </div>
              )}

              {feedback && (
                <div
                  role="alert"
                  className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-2rem)] max-w-md shadow-2xl animate-pop p-3.5 rounded-2xl text-xs font-semibold flex items-start gap-2 border ${
                    feedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                      : 'bg-red-50 text-red-800 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
                  }`}
                >
                  {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                  <span>{feedback.message}</span>
                </div>
              )}

              {/* PASSWORD */}
              {tab === 'password' && (
                <form onSubmit={handlePassword} className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Changes your mailbox password. Use the new password for webmail, phone, and mail apps from now on.
                  </p>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="New password (8–50 characters)"
                      autoComplete="new-password"
                      className={`${inputCls} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    autoComplete="new-password"
                    className={inputCls}
                  />
                  <button type="submit" disabled={busy || !password} className={primaryBtn}>
                    {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                    Update password
                  </button>
                </form>
              )}

              {/* ALIASES */}
              {tab === 'aliases' && (
                <div className="space-y-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    An alias is an extra address that delivers into this same inbox (e.g. sales@{domain} → {email}).
                    {overview?.limits?.aliasQuota != null && ` Your plan allows ${overview.limits.aliasQuota} per mailbox.`}
                  </p>
                  <form onSubmit={handleAddAlias} className="flex gap-2">
                    <div className="flex-1 flex items-center bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden focus-within:border-indigo-500">
                      <input
                        value={aliasLocal}
                        onChange={(e) => setAliasLocal(e.target.value)}
                        placeholder="sales"
                        className="flex-1 bg-transparent px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none min-w-0"
                      />
                      <span className="pr-3.5 text-sm text-slate-400 font-mono">@{domain}</span>
                    </div>
                    <button type="submit" disabled={busy || !aliasLocal.trim()} className={primaryBtn}>
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </form>
                  <ItemList empty="No aliases yet.">
                    {overview?.aliases.map((a) => (
                      <Row key={a.id}>
                        <span className="font-mono text-sm text-slate-800 dark:text-slate-200 truncate">{a.address}</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => run(() => api.delete(`/accounts/${accountId}/aliases/${a.id}`), 'Alias deleted')}
                          className={iconBtn}
                          aria-label={`Delete alias ${a.address}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </Row>
                    ))}
                  </ItemList>
                </div>
              )}

              {/* FORWARDERS */}
              {tab === 'forwarders' && (
                <div className="space-y-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Forward incoming mail to another address. A confirmation link is emailed to the destination; forwarding starts once confirmed.
                  </p>
                  <form onSubmit={handleAddForwarder} className="space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="email"
                        value={fwdDestination}
                        onChange={(e) => setFwdDestination(e.target.value)}
                        placeholder="someone@gmail.com"
                        className={inputCls}
                      />
                      <button type="submit" disabled={busy || !fwdDestination.trim()} className={primaryBtn}>
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <input type="checkbox" checked={fwdKeepCopy} onChange={(e) => setFwdKeepCopy(e.target.checked)} />
                      Keep a copy in this mailbox
                    </label>
                  </form>
                  <ItemList empty="No forwarders yet.">
                    {overview?.forwarders.map((f) => (
                      <Row key={f.id}>
                        <div className="min-w-0 space-y-1">
                          <div className="font-mono text-sm text-slate-800 dark:text-slate-200 truncate">→ {f.destination}</div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            {f.is_confirmed ? (
                              <span className="text-emerald-600 font-bold">Confirmed</span>
                            ) : (
                              <>
                                <span className="text-amber-600 font-bold flex items-center gap-1">
                                  <Clock className="w-3 h-3" /> Awaiting confirmation
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => run(() => api.post(`/accounts/${accountId}/forwarders/${f.id}/resend`), 'Confirmation re-sent', false)}
                                  className="text-indigo-600 hover:underline font-bold"
                                >
                                  Resend
                                </button>
                              </>
                            )}
                            <label className="flex items-center gap-1 text-slate-500">
                              <input
                                type="checkbox"
                                checked={f.is_keep_copy_enabled}
                                disabled={busy}
                                onChange={(e) =>
                                  run(
                                    () => api.patch(`/accounts/${accountId}/forwarders/${f.id}/keep-copy`, { enabled: e.target.checked }),
                                    'Forwarder updated'
                                  )
                                }
                              />
                              Keep copy
                            </label>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => run(() => api.delete(`/accounts/${accountId}/forwarders/${f.id}`), 'Forwarder deleted')}
                          className={iconBtn}
                          aria-label={`Delete forwarder to ${f.destination}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </Row>
                    ))}
                  </ItemList>
                </div>
              )}

              {/* AUTOREPLY */}
              {tab === 'autoreply' && (
                <form onSubmit={handleSaveAutoreply} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Automatically answer incoming emails, e.g. while you are on holiday.
                    </p>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        existingReply ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                      }`}
                    >
                      {existingReply ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <input value={arName} onChange={(e) => setArName(e.target.value)} placeholder="Sender name (optional)" className={inputCls} />
                  <input value={arSubject} onChange={(e) => setArSubject(e.target.value)} placeholder="Subject, e.g. Out of office" className={inputCls} />
                  <textarea
                    value={arBody}
                    onChange={(e) => setArBody(e.target.value)}
                    placeholder="Thanks for your email. I'm away until Monday and will reply when I'm back."
                    rows={5}
                    className={inputCls}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs text-slate-500 space-y-1">
                      <span>Starts (optional)</span>
                      <input type="datetime-local" value={arStart} onChange={(e) => setArStart(e.target.value)} className={inputCls} />
                    </label>
                    <label className="text-xs text-slate-500 space-y-1">
                      <span>Ends (optional)</span>
                      <input type="datetime-local" value={arEnd} onChange={(e) => setArEnd(e.target.value)} className={inputCls} />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={busy || !arSubject.trim() || !arBody.trim()} className={primaryBtn}>
                      {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Reply className="w-3.5 h-3.5" />}
                      {existingReply ? 'Update auto-reply' : 'Turn on auto-reply'}
                    </button>
                    {existingReply && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => run(() => api.delete(`/accounts/${accountId}/autoreplies/${existingReply.id}`), 'Auto-reply turned off')}
                        className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        Turn off
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* DELETE */}
              {tab === 'delete' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Remove from dashboard only</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Removes it from this dashboard and deletes synced local copies. Your mailbox stays active on the mail server.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(false)}
                      className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                    >
                      Remove from dashboard
                    </button>
                  </div>

                  <div className="p-4 rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50/50 dark:bg-red-500/5 space-y-3">
                    <h3 className="text-sm font-bold text-red-700 dark:text-red-400">Delete mailbox permanently</h3>
                    <p className="text-xs text-red-700/80 dark:text-red-300/80">
                      Deletes the mailbox and all of its emails from the mail server. This cannot be undone. Type <strong className="font-mono">{email}</strong> to confirm.
                    </p>
                    <input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder={email} className={inputCls} />
                    <button
                      type="button"
                      disabled={busy || deleteConfirm.trim().toLowerCase() !== email.toLowerCase()}
                      onClick={() => handleDelete(true)}
                      className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold transition flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete mailbox permanently
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const ItemList: React.FC<{ empty: string; children?: React.ReactNode }> = ({ empty, children }) => {
  const items = React.Children.toArray(children);
  if (items.length === 0) {
    return <p className="text-xs text-slate-400 text-center py-6 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">{empty}</p>;
  }
  return <div className="space-y-2">{items}</div>;
};

const Row: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0a0f1a]">
    {children}
  </div>
);
