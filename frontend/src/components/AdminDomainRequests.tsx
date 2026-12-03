'use client';

import React, { useEffect, useState } from 'react';
import {
  RefreshCw,
  Globe,
  Mail,
  User as UserIcon,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  Clock,
  Bell,
  Send
} from 'lucide-react';
import { api } from '@/lib/api';

type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

interface DomainRequestRow {
  id: string;
  domain: string;
  status: RequestStatus;
  userNote: string | null;
  adminNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  user: { id: string; name: string; email: string };
  requestedMailboxes: Array<{ email: string; displayName: string | null; status: string; createdAt: string }>;
  hostinger: { onHostinger: boolean; status: string | null; syncedAt: string | null };
  alreadyAssignedTo: string[];
}

interface AdminDomainRequestsProps {
  /** Lets the parent show the pending count on the tab. */
  onPendingCountChange?: (count: number) => void;
}

const HPANEL_EMAILS_URL = 'https://hpanel.hostinger.com/emails';

const statusChip = (s: RequestStatus) =>
  s === 'PENDING'
    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30'
    : s === 'APPROVED'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
    : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/30';

export const AdminDomainRequests: React.FC<AdminDomainRequestsProps> = ({ onPendingCountChange }) => {
  const [filter, setFilter] = useState<'PENDING' | 'ALL'>('PENDING');
  const [rows, setRows] = useState<DomainRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<DomainRequestRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Alert Email Settings state
  const [showAlertSettings, setShowAlertSettings] = useState(false);
  const [alertEmail, setAlertEmail] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [hasSmtpPass, setHasSmtpPass] = useState(false);
  const [fallbackMailbox, setFallbackMailbox] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  const loadAlertConfig = async () => {
    try {
      const res = await api.get('/admin/notifications/config');
      const d = res.data?.data;
      if (d) {
        setAlertEmail(d.adminNotificationEmail || '');
        setSmtpHost(d.smtpHost || '');
        setSmtpPort(d.smtpPort || 465);
        setSmtpUser(d.smtpUser || '');
        setHasSmtpPass(Boolean(d.hasSmtpPass));
        setFallbackMailbox(d.detectedFallbackEmail || null);
      }
    } catch {}
  };

  useEffect(() => {
    loadAlertConfig();
  }, []);

  const saveAlertConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setFeedback(null);
    try {
      const res = await api.put('/admin/notifications/config', {
        adminNotificationEmail: alertEmail,
        smtpHost,
        smtpPort,
        smtpSecure: smtpPort === 465,
        smtpUser,
        ...(smtpPass.trim() ? { smtpPass: smtpPass.trim() } : {})
      });
      setSmtpPass('');
      if (res.data?.data) {
        setHasSmtpPass(Boolean(res.data.data.hasSmtpPass));
      }
      setFeedback({ type: 'success', message: res.data?.message || 'Admin alert email settings saved!' });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Failed to save alert settings' });
    } finally {
      setSavingConfig(false);
    }
  };

  const sendTestAlert = async () => {
    setSendingTest(true);
    setFeedback(null);
    try {
      const res = await api.post('/admin/notifications/test-email', {
        recipient: alertEmail.trim() || undefined
      });
      setFeedback({ type: 'success', message: res.data?.message || 'Test alert email sent!' });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Failed to send test alert email' });
    } finally {
      setSendingTest(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/domain-requests?status=${filter}`);
      setRows(res.data?.data || []);
      onPendingCountChange?.(res.data?.meta?.pending ?? 0);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Failed to load domain requests' });
    } finally {
      setLoading(false);
    }
  };

  const syncDomains = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await api.post('/admin/hostinger/sync-domains');
      setFeedback({ type: 'success', message: res.data?.message || 'Domains synced' });
      await load();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Failed to sync domains from Hostinger' });
    } finally {
      setSyncing(false);
    }
  };

  const approve = async (r: DomainRequestRow) => {
    if (
      !r.hostinger.onHostinger &&
      !window.confirm(
        `${r.domain} was not found on Hostinger at the last sync.\n\nApprove anyway? The domain will be assigned now, and the requested mailbox(es) will be created automatically once you add the domain in hPanel.`
      )
    )
      return;
    setBusyId(r.id);
    setFeedback(null);
    try {
      const res = await api.post(`/admin/domain-requests/${r.id}/approve`);
      setFeedback({ type: 'success', message: res.data?.message || 'Request approved' });
      await load();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Failed to approve request' });
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = async () => {
    if (!rejecting) return;
    setBusyId(rejecting.id);
    setFeedback(null);
    try {
      const res = await api.post(`/admin/domain-requests/${rejecting.id}/reject`, { reason: rejectReason });
      setFeedback({ type: 'success', message: res.data?.message || 'Request rejected' });
      setRejecting(null);
      setRejectReason('');
      await load();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Failed to reject request' });
    } finally {
      setBusyId(null);
    }
  };

  const copy = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const syncedAt = rows.find((r) => r.hostinger.syncedAt)?.hostinger.syncedAt || null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">New Domain Requests</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Users who want business email on a new domain. Add the domain in Hostinger hPanel, press <strong>Sync Domains</strong>, then <strong>Approve</strong>.
          </p>
          {syncedAt && <p className="text-[11px] text-slate-400 mt-1">Hostinger status as of {new Date(syncedAt).toLocaleString()}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden text-xs font-bold">
            {(['PENDING', 'ALL'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 transition ${
                  filter === f ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-[#0c121e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {f === 'PENDING' ? 'Pending' : 'All'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowAlertSettings(!showAlertSettings)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition ${
              showAlertSettings
                ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Bell className="w-3.5 h-3.5 text-amber-500" /> Alert Email Settings
          </button>
          <a
            href={HPANEL_EMAILS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Open hPanel
          </a>
          <button
            type="button"
            onClick={syncDomains}
            disabled={syncing}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} /> {syncing ? 'Syncing…' : 'Sync Domains'}
          </button>
          <button
            type="button"
            onClick={load}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {showAlertSettings && (
        <form
          onSubmit={saveAlertConfig}
          className="p-5 rounded-2xl bg-amber-50/40 dark:bg-[#0c121e] border border-amber-200 dark:border-amber-500/30 shadow-sm space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-amber-500" />
                Admin Email Alert Destination &amp; SMTP
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Receive an automatic email whenever any user requests a new domain to create emails.
                {fallbackMailbox && !smtpHost && (
                  <span className="ml-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                    (Auto-sending via connected mailbox: {fallbackMailbox})
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={sendTestAlert}
              disabled={sendingTest}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 shrink-0"
            >
              <Send className={`w-3.5 h-3.5 text-indigo-500 ${sendingTest ? 'animate-pulse' : ''}`} />
              <span>{sendingTest ? 'Sending Test…' : 'Send Test Email'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Admin Notification Email(s) <span className="text-slate-400 font-normal">(comma-separated)</span>
              </label>
              <input
                type="text"
                value={alertEmail}
                onChange={(e) => setAlertEmail(e.target.value)}
                placeholder="e.g. yourname@gmail.com, admin@techsolutionor.com"
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Custom SMTP Host <span className="text-slate-400 font-normal">(optional — auto-uses connected mailbox if blank)</span>
              </label>
              <input
                type="text"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="e.g. smtp.hostinger.com or smtp.gmail.com"
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                SMTP Port
              </label>
              <input
                type="number"
                value={smtpPort}
                onChange={(e) => setSmtpPort(Number(e.target.value) || 465)}
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                SMTP Username / Email
              </label>
              <input
                type="text"
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="alerts@yourdomain.com"
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                SMTP Password {hasSmtpPass && <span className="text-emerald-600">(saved — leave blank to keep)</span>}
              </label>
              <input
                type="password"
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder={hasSmtpPass ? '••••••••••••' : 'SMTP password / App password'}
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAlertSettings(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={savingConfig}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition"
            >
              {savingConfig ? 'Saving…' : 'Save Alert Settings'}
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
              : 'bg-red-50 text-red-800 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span className="flex-1">{feedback.message}</span>
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="py-16 flex flex-col items-center gap-3 text-slate-500 text-sm">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" /> Loading requests…
        </div>
      ) : rows.length === 0 ? (
        <p className="text-center text-sm text-slate-500 py-12">
          {filter === 'PENDING' ? 'No pending domain requests.' : 'No domain requests yet.'}
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.id} className="p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                <div className="space-y-2 min-w-0">
                  {/* Domain */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Globe className="w-4 h-4 text-purple-500 shrink-0" />
                    <span className="font-mono font-extrabold text-base text-slate-900 dark:text-white">{r.domain}</span>
                    <button
                      type="button"
                      onClick={() => copy(r.domain, `d-${r.id}`)}
                      className="p-1 rounded-md text-slate-400 hover:text-purple-600"
                      aria-label={`Copy ${r.domain}`}
                    >
                      {copied === `d-${r.id}` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${statusChip(r.status)}`}>{r.status}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        r.hostinger.onHostinger
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
                          : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {r.hostinger.onHostinger ? `On Hostinger (${r.hostinger.status?.replace('_', ' ')})` : 'Not on Hostinger yet'}
                    </span>
                  </div>

                  {/* Requester */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <span className="flex items-center gap-1.5">
                      <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                      <strong>{r.user.name || 'Unnamed user'}</strong>
                    </span>
                    <span className="flex items-center gap-1 font-mono">
                      {r.user.email}
                      <button
                        type="button"
                        onClick={() => copy(r.user.email, `u-${r.id}`)}
                        className="p-0.5 rounded text-slate-400 hover:text-purple-600"
                        aria-label={`Copy ${r.user.email}`}
                      >
                        {copied === `u-${r.id}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </span>
                    <span className="flex items-center gap-1 text-slate-400">
                      <Clock className="w-3 h-3" /> {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </div>

                  {/* Requested mailboxes */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5" /> Requested:
                    </span>
                    {r.requestedMailboxes.length === 0 ? (
                      <span className="text-[11px] text-slate-400 italic">no mailbox</span>
                    ) : (
                      r.requestedMailboxes.map((m) => (
                        <span key={m.email} className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-200">
                          {m.email}
                          {m.status !== 'PENDING_SETUP' && <span className="ml-1 text-[9px] uppercase text-slate-400">({m.status.replace('_', ' ').toLowerCase()})</span>}
                        </span>
                      ))
                    )}
                  </div>

                  {r.alreadyAssignedTo.length > 0 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
                      This domain is already assigned to: {r.alreadyAssignedTo.join(', ')}. Make sure this user really owns it.
                    </p>
                  )}
                  {r.userNote && <p className="text-[11px] text-slate-500">User note: {r.userNote}</p>}
                  {r.adminNote && r.status !== 'PENDING' && <p className="text-[11px] text-slate-500">Admin note: {r.adminNote}</p>}
                </div>

                {r.status === 'PENDING' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRejecting(r);
                        setRejectReason('');
                      }}
                      disabled={busyId === r.id}
                      className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => approve(r)}
                      disabled={busyId === r.id}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {busyId === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      Approve &amp; Assign
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reject dialog */}
      {rejecting && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setRejecting(null)}>
          <div
            className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-extrabold text-slate-900 dark:text-white">Reject {rejecting.domain}?</h3>
            <p className="text-xs text-slate-500">
              The requested mailbox(es) for {rejecting.user.email} will be marked as rejected.
            </p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              placeholder="Reason (optional)"
              className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejecting(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmReject}
                disabled={busyId === rejecting.id}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold disabled:opacity-50"
              >
                Reject request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
