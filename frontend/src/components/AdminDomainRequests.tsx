'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  RefreshCw,
  Globe,
  Mail,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  Clock,
  Bell,
  Send,
  Plus,
  Trash2,
  Server,
  ArrowLeftRight,
  Lock,
  Inbox
} from 'lucide-react';
import { api } from '@/lib/api';





type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DELETED';

interface DnsRecordInput {
  type: 'TXT' | 'MX' | 'CNAME' | 'A' | 'NS';
  name: string;
  value: string;
  priority: number | null;
  ttl: number;
  required?: boolean;
  label?: string;
}

interface DomainRequestRow {
  id: string;
  domain: string;
  status: RequestStatus;
  /** NEW = mail only; TRANSFER = move the registration to our Hostinger account; BUY = client wants us to buy it. */
  requestType: 'NEW' | 'TRANSFER' | 'BUY';
  transferStatus?: string | null;
  transferStartedAt?: string | null;
  /** EPP code + WHOIS contact details from the transfer popup — admin only, for the manual transfer in hPanel. */
  transferAuthCode?: string | null;
  transferContacts?: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
  } | null;
  userNote: string | null;
  adminNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  user: { id: string; name: string; email: string };
  requestedMailboxes: Array<{ email: string; displayName: string | null; status: string; createdAt: string }>;
  hostinger: { onHostinger: boolean; status: string | null; syncedAt: string | null };
  dnsSent?: {
    updatedAt: string;
    verificationTxt: string;
    emailSent: boolean;
    sentToEmail: string | null;
    records: DnsRecordInput[];
  } | null;
  alreadyAssignedTo: string[];
}

const createEmptyDnsRow = (): DnsRecordInput => ({
  type: 'TXT',
  name: '@',
  value: '',
  priority: null,
  ttl: 3600
});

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
    : s === 'DELETED'
    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/30'
    : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/30';

const initialsOf = (name: string, email: string) => {
  const base = (name || email || '?').trim();
  const parts = base.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

const accentBar = (r: DomainRequestRow) =>
  r.status === 'APPROVED'
    ? 'from-emerald-400 to-teal-500'
    : r.status === 'DELETED' || r.status === 'REJECTED'
    ? 'from-rose-400 to-red-500'
    : r.dnsSent && r.hostinger.onHostinger
    ? 'from-emerald-400 to-indigo-500'
    : 'from-amber-400 to-orange-500';

export const AdminDomainRequests: React.FC<AdminDomainRequestsProps> = ({ onPendingCountChange }) => {
  const [filter, setFilter] = useState<'PENDING' | 'DELETED' | 'ALL'>('PENDING');
  const [deletedCount, setDeletedCount] = useState(0);
  const [rows, setRows] = useState<DomainRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  // "Add to Hostinger" progress: which request is being added + what step it is on.
  const [addingState, setAddingState] = useState<{ id: string; note: string } | null>(null);
  const addPollRef = useRef<{ cancelled: boolean }>({ cancelled: false });
  // Domain transfer: status-check busy state (transfers are started manually in hPanel).
  const [checkingTransferId, setCheckingTransferId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<DomainRequestRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Send DNS to Client Modal state (100% dynamic — zero static records)
  const [sendingDnsRow, setSendingDnsRow] = useState<DomainRequestRow | null>(null);
  const [dnsRecords, setDnsRecords] = useState<DnsRecordInput[]>([createEmptyDnsRow()]);
  const [dnsClientNote, setDnsClientNote] = useState('');
  const [dnsAlsoEmail, setDnsAlsoEmail] = useState(true);
  const [submittingDns, setSubmittingDns] = useState(false);

  const openSendDnsModal = (row: DomainRequestRow) => {
    setSendingDnsRow(row);
    setDnsRecords(
      row.dnsSent?.records && row.dnsSent.records.length > 0
        ? row.dnsSent.records.map((r) => ({ ...r }))
        : [createEmptyDnsRow()]
    );
    setDnsClientNote('');
    setDnsAlsoEmail(true);
  };

  const handleSendDnsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendingDnsRow) return;
    const validRows = dnsRecords.filter((r) => r.name.trim() && r.value.trim());
    if (validRows.length === 0) {
      setFeedback({ type: 'error', message: 'Please enter at least one DNS record (Type, Host, and Value).' });
      return;
    }
    setSubmittingDns(true);
    setFeedback(null);
    try {
      const res = await api.post(`/admin/domain-requests/${sendingDnsRow.id}/send-dns`, {
        records: validRows,
        adminNote: dnsClientNote.trim() || undefined,
        sendEmail: dnsAlsoEmail
      });
      setFeedback({ type: 'success', message: res.data?.message || `DNS records sent to ${sendingDnsRow.user.email}` });
      setSendingDnsRow(null);
      await load();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Failed to send DNS records to client' });
    } finally {
      setSubmittingDns(false);
    }
  };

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

  // Stop any running "Add to Hostinger" poll if this panel unmounts.
  useEffect(() => () => { addPollRef.current.cancelled = true; }, []);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/domain-requests?status=${filter}`);
      setRows(res.data?.data || []);
      setDeletedCount(res.data?.meta?.deleted ?? 0);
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

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  /**
   * "Add to Hostinger" — adds the domain to the hosting plan via the Hostinger
   * API (no hPanel visit), then polls the setup until it completes and checks
   * whether a mail order for the domain is visible. Only runs after DNS was
   * sent to the client, keeping the enforced order (DNS → Hostinger → Approve).
   */
  const addToHostinger = async (r: DomainRequestRow) => {
    if (!r.dnsSent) {
      setFeedback({ type: 'error', message: `Send the DNS records to the client first — use "Send DNS to Client" for ${r.domain}, then add it to Hostinger.` });
      return;
    }
    setAddingState({ id: r.id, note: `Adding ${r.domain} to Hostinger…` });
    setFeedback(null);
    try {
      const res = await api.post(`/admin/domain-requests/${r.id}/add-to-hostinger`);
      const data = res.data?.data;
      if (data?.alreadyOnHostinger) {
        await syncDomains();
        setFeedback({ type: 'success', message: res.data?.message || `${r.domain} is already on Hostinger.` });
        setAddingState(null);
        return;
      }
      // Setup runs async on Hostinger — poll every 15s, up to ~5 minutes.
      const poll = { cancelled: false };
      addPollRef.current = poll;
      for (let attempt = 0; attempt < 20; attempt++) {
        if (poll.cancelled) return;
        await sleep(15000);
        if (poll.cancelled) return;
        let statusRes;
        try {
          statusRes = await api.get(`/admin/domain-requests/${r.id}/hostinger-setup-status`);
        } catch (e: any) {
          setFeedback({ type: 'error', message: e?.response?.data?.error || 'Could not check the Hostinger setup status.' });
          setAddingState(null);
          return;
        }
        const st = statusRes.data?.data;
        if (st?.setupStatus === 'completed') {
          if (st.mailOrderFound) {
            setAddingState({ id: r.id, note: 'Finishing up — syncing domains…' });
            await syncDomains();
            setFeedback({ type: 'success', message: `${r.domain} is now on Hostinger with a mail order — you can Approve it now.` });
          } else {
            setFeedback({ type: 'error', message: st.message || `${r.domain} was added as a website, but no mail order is visible yet. Press Sync Domains and check again.` });
            await load();
          }
          setAddingState(null);
          return;
        }
        if (st?.setupStatus === 'failed') {
          setFeedback({ type: 'error', message: st.message || `Hostinger setup for ${r.domain} failed.` });
          setAddingState(null);
          return;
        }
        setAddingState({ id: r.id, note: `Hostinger setup running… (${attempt + 1}/20 checks)` });
      }
      setFeedback({ type: 'error', message: `Setup for ${r.domain} is still running after ~5 minutes. Press Sync Domains to check again later.` });
      setAddingState(null);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Failed to add the domain to Hostinger' });
      setAddingState(null);
    }
  };

  const checkTransferStatus = async (r: DomainRequestRow) => {
    setCheckingTransferId(r.id);
    setFeedback(null);
    try {
      const res = await api.get(`/admin/domain-requests/${r.id}/transfer-status`);
      const data = res.data?.data;
      setFeedback({
        type: data?.transferStatus === 'FAILED' ? 'error' : 'success',
        message: data?.message || `Transfer status for ${r.domain}: ${data?.transferStatus || 'unknown'}.`
      });
      await load();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Could not check the transfer status.' });
    } finally {
      setCheckingTransferId(null);
    }
  };

  const approve = async (r: DomainRequestRow) => {
    // Enforced order: DNS sent to the client first, domain on Hostinger second, then approve.
    if (!r.dnsSent) {
      setFeedback({ type: 'error', message: `Send the DNS records to the client first — use "Send DNS to Client" for ${r.domain}, then approve.` });
      return;
    }
    if (!r.hostinger.onHostinger) {
      setFeedback({ type: 'error', message: `${r.domain} is not on Hostinger yet. Use "Add to Hostinger" (or add it in hPanel), press "Sync Domains", then approve.` });
      return;
    }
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

  // What is still missing before this request can be approved.
  const approveBlockers = (r: DomainRequestRow): string[] => {
    const missing: string[] = [];
    // TRANSFER SETUP COMMENTED OUT (2026-12-16, Muhammad: abhi ke liye transfer setup band) — uncomment to re-enable: transfer approve-blocker off, old transfer requests approve via normal flow.
    // if (r.requestType === 'TRANSFER' && r.transferStatus !== 'COMPLETED') missing.push('transfer the domain first');
    if (r.requestType === 'BUY' && !r.hostinger.onHostinger) missing.push('buy the domain first (take payment, then buy it in hPanel)');
    if (!r.dnsSent) missing.push('send DNS to the client');
    if (!r.hostinger.onHostinger) missing.push('add the domain to Hostinger (button below) or in hPanel + Sync Domains');
    return missing;
  };

  const syncedAt = rows.find((r) => r.hostinger.syncedAt)?.hostinger.syncedAt || null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="animate-rise rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03] overflow-hidden">
        <div className="p-5 pb-4 flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 shrink-0">
              <Globe className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white leading-tight">New Domain Requests</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-xl">
                Users who want business email on a new domain. For a <strong>transfer</strong>, start it manually in hPanel first — the client must unlock the domain and give the authorization code.
              </p>
              {syncedAt && (
                <span className="inline-flex items-center gap-1.5 mt-2 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  <Clock className="w-3 h-3" /> Hostinger status as of {new Date(syncedAt).toLocaleString()}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAlertSettings(!showAlertSettings)}
              className={`press px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition ${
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
              className="press px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open hPanel
            </a>
            <button
              type="button"
              onClick={load}
              className="press px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={syncDomains}
              disabled={syncing}
              className="press px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60 text-white text-xs font-extrabold shadow-md shadow-indigo-600/25 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} /> {syncing ? 'Syncing…' : 'Sync Domains'}
            </button>
          </div>
        </div>

        {/* Step strip + filter */}
        <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-900/40 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {['Send DNS to client', 'Add to Hostinger', 'Sync Domains', 'Approve'].map((step, i) => (
              <li key={step} className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold flex items-center justify-center">{i + 1}</span>
                <span className="whitespace-nowrap">{step}</span>
                {i < 3 && <span className="text-slate-300 dark:text-slate-600 mx-0.5">→</span>}
              </li>
            ))}
          </ol>
          <div className="flex rounded-xl bg-slate-200/60 dark:bg-slate-800/80 p-1 text-xs font-bold self-start lg:self-auto" role="tablist" aria-label="Filter domain requests">
            {(['PENDING', 'DELETED', 'ALL'] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={`press px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                  filter === f
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-extrabold shadow-md shadow-indigo-600/25'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{f === 'PENDING' ? 'Pending' : f === 'DELETED' ? 'Deleted' : 'All'}</span>
                {f === 'DELETED' && deletedCount > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none ${filter === f ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'}`}>
                    {deletedCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {showAlertSettings && (
        <form
          onSubmit={saveAlertConfig}
          className="animate-rise p-5 rounded-3xl bg-amber-50/40 dark:bg-[#0c121e] border border-amber-200 dark:border-amber-500/30 shadow-sm space-y-4"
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
              className="press px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 shrink-0"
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
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10 transition"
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
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10 transition"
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
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10 transition"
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
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10 transition"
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
                className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10 transition"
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
          className={`animate-pop p-3.5 rounded-2xl text-xs font-semibold flex items-start gap-2 border shadow-sm ${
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
        <div className="animate-rise rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm py-16 flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400 text-sm font-semibold">
          <span className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center">
            <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
          </span>
          Loading requests…
        </div>
      ) : rows.length === 0 ? (
        <div className="animate-rise rounded-3xl bg-white dark:bg-[#0c121e] border border-dashed border-slate-300 dark:border-slate-700 py-14 px-6 flex flex-col items-center text-center gap-2">
          <span className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50 dark:from-indigo-500/10 dark:to-violet-500/10 text-indigo-500 flex items-center justify-center">
            <Inbox className="w-7 h-7" />
          </span>
          <p className="font-extrabold text-sm text-slate-900 dark:text-white">
            {filter === 'PENDING'
              ? 'No pending domain requests'
              : filter === 'DELETED'
              ? 'No deleted/cancelled domains'
              : 'No domain requests yet'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
            {filter === 'PENDING'
              ? 'All caught up — new requests from users will appear here for approval.'
              : filter === 'DELETED'
              ? 'Domains users deleted or cancelled will show up here, ready to restore.'
              : 'When a user requests a new business domain, it will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r, idx) => {
            const blockers = approveBlockers(r);
            const steps = [
              { label: 'DNS sent', done: Boolean(r.dnsSent) },
              { label: 'On Hostinger', done: r.hostinger.onHostinger },
              { label: r.status === 'DELETED' ? 'Restored' : 'Approved', done: r.status === 'APPROVED' }
            ];
            return (
            <div
              key={r.id}
              className="animate-rise card-hover relative overflow-hidden rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03]"
              style={{ animationDelay: `${Math.min(idx, 8) * 60}ms` }}
            >
              <span className={`absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b ${accentBar(r)}`} aria-hidden="true" />
              <div className="p-5 pl-6 space-y-3.5">
              <div className="space-y-2.5 min-w-0">
                  {/* Domain */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-50 to-violet-50 dark:from-indigo-500/10 dark:to-violet-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                      <Globe className="w-[18px] h-[18px]" />
                    </span>
                    <span className="font-mono font-extrabold text-lg text-slate-900 dark:text-white break-all leading-tight">{r.domain}</span>
                    <button
                      type="button"
                      onClick={() => copy(r.domain, `d-${r.id}`)}
                      className="press p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10"
                      aria-label={`Copy ${r.domain}`}
                      title="Copy domain"
                    >
                      {copied === `d-${r.id}` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <span className={`px-2.5 py-1 rounded-full whitespace-nowrap text-[10px] font-extrabold uppercase tracking-wide border ${statusChip(r.status)}`}>{r.status}</span>
                    {r.requestType === 'TRANSFER' && (
                      <span className="px-2.5 py-1 rounded-full whitespace-nowrap text-[10px] font-extrabold uppercase tracking-wide border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/30">Transfer</span>
                    )}
                    {r.requestType === 'BUY' && (
                      <span className="px-2.5 py-1 rounded-full whitespace-nowrap text-[10px] font-extrabold uppercase tracking-wide border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30">Buy</span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full whitespace-nowrap text-[10px] font-extrabold border ${
                        r.hostinger.onHostinger
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
                          : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <Server className="w-3 h-3" />
                      {r.hostinger.onHostinger ? `On Hostinger (${r.hostinger.status?.replace('_', ' ')})` : 'Not on Hostinger yet'}
                    </span>
                  </div>

                  {/* Requester */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <span className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-white text-[10px] font-extrabold flex items-center justify-center shrink-0">
                        {initialsOf(r.user.name, r.user.email)}
                      </span>
                      <strong className="text-slate-800 dark:text-slate-100">{r.user.name || 'Unnamed user'}</strong>
                    </span>
                    <span className="flex items-center gap-1 font-mono">
                      {r.user.email}
                      <button
                        type="button"
                        onClick={() => copy(r.user.email, `u-${r.id}`)}
                        className="press p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10"
                        aria-label={`Copy ${r.user.email}`}
                        title="Copy email"
                      >
                        {copied === `u-${r.id}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <Clock className="w-3 h-3" /> {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </div>

                  {/* Progress stepper — real fields only: dnsSent, hostinger.onHostinger, status */}
                  {(r.status === 'PENDING' || r.status === 'DELETED') && (
                    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 pt-0.5" aria-label="Approval progress">
                      {steps.map((step, i) => (
                        <li key={step.label} className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                              step.done
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                                : 'bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-900 dark:text-slate-500 dark:border-slate-800'
                            }`}
                          >
                            <span className={`w-[18px] h-[18px] rounded-full flex items-center justify-center text-[9px] ${step.done ? 'bg-emerald-500 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
                              {step.done ? <Check className="w-3 h-3" /> : i + 1}
                            </span>
                            {step.label}
                          </span>
                          {i < steps.length - 1 && <span className={`w-4 h-0.5 rounded-full ${steps[i + 1].done || step.done ? 'bg-emerald-300 dark:bg-emerald-500/40' : 'bg-slate-200 dark:bg-slate-800'}`} aria-hidden="true" />}
                        </li>
                      ))}
                    </ol>
                  )}

                  {/* Requested mailboxes */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5" /> Requested:
                    </span>
                    {r.requestedMailboxes.length === 0 ? (
                      <span className="text-[11px] text-slate-400 italic">no mailbox</span>
                    ) : (
                      r.requestedMailboxes.map((m) => (
                        <span key={m.email} className="px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20 text-[11px] font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                          {m.email}
                          {m.status !== 'PENDING_SETUP' && <span className="ml-1 text-[9px] uppercase text-indigo-400">({m.status.replace('_', ' ').toLowerCase()})</span>}
                        </span>
                      ))
                    )}
                  </div>

                  {r.alreadyAssignedTo.length > 0 && (
                    <p className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
                      <span>This domain is already assigned to: {r.alreadyAssignedTo.join(', ')}. Make sure this user really owns it.</span>
                    </p>
                  )}
                  {r.userNote && (
                    <p className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-extrabold text-slate-500 dark:text-slate-400">User note: </span>{r.userNote}
                    </p>
                  )}
                  {r.adminNote && r.status !== 'PENDING' && (
                    <p className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-extrabold text-slate-500 dark:text-slate-400">Admin note: </span>{r.adminNote}
                    </p>
                  )}
                  {r.dnsSent && (
                    <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        DNS sent to client ({new Date(r.dnsSent.updatedAt).toLocaleString()})
                        {r.dnsSent.verificationTxt ? ` · TXT: ${r.dnsSent.verificationTxt.slice(0, 12)}…` : ''}
                        {r.dnsSent.emailSent ? ' · ✉ Emailed' : ''}
                      </span>
                    </div>
                  )}
                  {r.requestType === 'TRANSFER' && (
                    <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/25 text-[11px] text-violet-700 dark:text-violet-300 font-semibold">
                      <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {r.transferStatus === 'COMPLETED'
                          ? 'Transfer completed — domain is on Hostinger. Send DNS, then Add to Hostinger.'
                          : r.transferStatus === 'IN_PROGRESS'
                            ? `Transfer in progress${r.transferStartedAt ? ` (started ${new Date(r.transferStartedAt).toLocaleString()})` : ''} — it can take a few days. Check the status to update it.`
                            : r.transferStatus === 'FAILED'
                              ? 'Transfer failed — check the domain in hPanel, then start it again.'
                              : 'Transfer requested — start it manually in hPanel using the details below, then check the status.'}
                      </span>
                    </div>
                  )}
                  {r.requestType === 'BUY' && (
                    <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                      <Globe className="w-3.5 h-3.5 shrink-0" />
                      <span>Buy request — the client found this domain in search. Take the payment, buy it in hPanel, then send DNS, Add to Hostinger, and Approve.</span>
                    </div>
                  )}
                  {/* TRANSFER SETUP COMMENTED OUT (2026-12-16, Muhammad: abhi ke liye transfer setup band) — uncomment to re-enable
                  {r.requestType === 'TRANSFER' && (r.transferAuthCode || r.transferContacts) && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080d17] p-3 space-y-2">
                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">Transfer details — use these to start the transfer manually in hPanel:</p>
                      {r.transferAuthCode && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">Authorization (EPP) code</span>
                          <span className="flex items-center gap-1.5 min-w-0">
                            <code className="text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100 break-all">{r.transferAuthCode}</code>
                            <button
                              type="button"
                              onClick={() => copy(r.transferAuthCode!, `epp-${r.id}`)}
                              title="Copy the authorization code"
                              className="p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 shrink-0"
                            >
                              {copied === `epp-${r.id}` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </span>
                        </div>
                      )}
                      {r.transferContacts && (
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                          <span><span className="font-bold text-slate-700 dark:text-slate-200">Name:</span> {r.transferContacts.firstName} {r.transferContacts.lastName}</span>
                          <span className="break-all"><span className="font-bold text-slate-700 dark:text-slate-200">Email:</span> {r.transferContacts.email}</span>
                          {r.transferContacts.phone && <span><span className="font-bold text-slate-700 dark:text-slate-200">Phone:</span> {r.transferContacts.phone}</span>}
                          {r.transferContacts.country && <span><span className="font-bold text-slate-700 dark:text-slate-200">Country:</span> {r.transferContacts.country}</span>}
                          {r.transferContacts.address && <span className="col-span-2"><span className="font-bold text-slate-700 dark:text-slate-200">Address:</span> {r.transferContacts.address}</span>}
                          {r.transferContacts.city && <span><span className="font-bold text-slate-700 dark:text-slate-200">City:</span> {r.transferContacts.city}</span>}
                          {r.transferContacts.zip && <span><span className="font-bold text-slate-700 dark:text-slate-200">Postal code:</span> {r.transferContacts.zip}</span>}
                          {r.transferContacts.state && <span><span className="font-bold text-slate-700 dark:text-slate-200">State:</span> {r.transferContacts.state}</span>}
                        </div>
                      )}
                    </div>
                  )}
                  {r.requestType === 'TRANSFER' && !r.transferAuthCode && !r.transferContacts && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">No transfer details on this request — it was sent before the popup collected them. Ask the client to re-submit it from the transfer popup.</p>
                  )}
                  */}
                </div>

                {(r.status === 'PENDING' || r.status === 'DELETED') && blockers.length > 0 && (
                  <p className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    <Lock className="w-3.5 h-3.5 shrink-0 mt-px" />
                    <span><strong>Approve is locked</strong> — first {blockers.join(' and ')}.</span>
                  </p>
                )}

                {addingState?.id === r.id && (
                  <p className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 mt-px" />
                    <span>{addingState.note}</span>
                  </p>
                )}

                <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openSendDnsModal(r)}
                    className="press px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold flex items-center gap-1.5 transition"
                    title="Enter hPanel TXT verification code & send DNS records to client"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>{r.dnsSent ? 'Update / Resend DNS' : 'Send DNS to Client'}</span>
                  </button>

                  {/* TRANSFER SETUP COMMENTED OUT (2026-12-16, Muhammad: abhi ke liye transfer setup band) — uncomment to re-enable
                  {r.requestType === 'TRANSFER' && (r.status === 'PENDING' || r.status === 'DELETED') && r.transferStatus !== 'COMPLETED' && (
                    <button
                      type="button"
                      onClick={() => checkTransferStatus(r)}
                      disabled={checkingTransferId === r.id}
                      className="px-3 py-2 rounded-xl border border-violet-200 dark:border-violet-500/30 bg-violet-50/70 dark:bg-violet-500/10 hover:bg-violet-100 dark:hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                      title="Ask Hostinger for the current transfer status — also picks up a transfer started manually in hPanel"
                    >
                      {checkingTransferId === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      Check status
                    </button>
                  )}
                  */}

                  {(r.status === 'PENDING' || r.status === 'DELETED') && r.dnsSent && !r.hostinger.onHostinger && (
                    <button
                      type="button"
                      onClick={() => addToHostinger(r)}
                      disabled={addingState?.id === r.id || busyId === r.id}
                      className="press px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white text-xs font-extrabold shadow-md shadow-amber-500/25 flex items-center gap-1.5 disabled:opacity-50 disabled:shadow-none"
                      title="Add this domain to Hostinger via the API — no hPanel visit needed"
                    >
                      {addingState?.id === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Server className="w-3.5 h-3.5" />}
                      {addingState?.id === r.id ? 'Adding…' : 'Add to Hostinger'}
                    </button>
                  )}

                  <span className="flex-1" />

                  {r.status === 'DELETED' && (
                    <button
                      type="button"
                      onClick={() => approve(r)}
                      disabled={busyId === r.id || blockers.length > 0}
                      className="press px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold shadow-md shadow-indigo-600/25 flex items-center gap-1.5 disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed"
                      title={blockers.length > 0 ? `Locked — first ${blockers.join(' and ')}.` : 'Restore and assign this domain back to the user'}
                    >
                      {busyId === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : blockers.length > 0 ? <Lock className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      Restore &amp; Assign
                    </button>
                  )}

                  {r.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        onClick={() => approve(r)}
                        disabled={busyId === r.id || blockers.length > 0}
                        className="press px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold shadow-md shadow-emerald-600/25 flex items-center gap-1.5 disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed"
                        title={blockers.length > 0 ? `Locked — first ${blockers.join(' and ')}.` : 'Approve and assign this domain'}
                      >
                        {busyId === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : blockers.length > 0 ? <Lock className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        Approve &amp; Assign
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejecting(r);
                          setRejectReason('');
                        }}
                        disabled={busyId === r.id}
                        className="press px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Send DNS to Client modal */}
      {sendingDnsRow && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4" onClick={() => setSendingDnsRow(null)}>
          <form
            onSubmit={handleSendDnsSubmit}
            className="animate-pop w-full max-w-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#090d16]">
              <div>
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-indigo-500" />
                  Send DNS Records to Client
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Domain: <strong className="font-mono text-indigo-600 dark:text-indigo-400">{sendingDnsRow.domain}</strong> &bull; Client: <strong className="font-mono">{sendingDnsRow.user.email}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setSendingDnsRow(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white text-lg px-2">
                &times;
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {/* Dynamic DNS Record Builder (Zero static defaults) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-extrabold text-slate-900 dark:text-white block">
                      Add DNS Records to Send
                    </label>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Select record type (TXT, MX, CNAME, A, NS), enter Host/Name and Value. Only what you add here will be sent to the client.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDnsRecords((prev) => [...prev, createEmptyDnsRow()])}
                    className="press px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 text-xs font-bold text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Record
                  </button>
                </div>

                {/* Column labels */}
                <div className="hidden sm:grid grid-cols-12 gap-2 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <div className="col-span-2">Type</div>
                  <div className="col-span-3">Host / Name</div>
                  <div className="col-span-4">Value / Points To</div>
                  <div className="col-span-1 text-center">Priority</div>
                  <div className="col-span-1 text-center">TTL</div>
                  <div className="col-span-1 text-center">Del</div>
                </div>

                <div className="space-y-2">
                  {dnsRecords.map((rec, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 dark:bg-[#070b14] p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                      <select
                        value={rec.type}
                        onChange={(e) => {
                          const v = e.target.value as DnsRecordInput['type'];
                          setDnsRecords((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, type: v, priority: v === 'MX' ? (r.priority ?? 10) : null } : r
                            )
                          );
                        }}
                        className="sm:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 font-mono text-xs font-bold text-slate-900 dark:text-white"
                      >
                        <option value="TXT">TXT</option>
                        <option value="MX">MX</option>
                        <option value="CNAME">CNAME</option>
                        <option value="A">A</option>
                        <option value="NS">NS</option>
                      </select>
                      <input
                        type="text"
                        value={rec.name}
                        onChange={(e) => setDnsRecords((prev) => prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))}
                        placeholder="@ or host"
                        required
                        className="sm:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={rec.value}
                        onChange={(e) => setDnsRecords((prev) => prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)))}
                        placeholder={
                          rec.type === 'TXT'
                            ? 'Paste TXT code or SPF value'
                            : rec.type === 'MX'
                            ? 'e.g. mx1.domain.com'
                            : rec.type === 'NS'
                            ? 'e.g. ns1.domain.com'
                            : 'Value / Target'
                        }
                        required
                        className="sm:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        value={rec.priority ?? ''}
                        disabled={rec.type !== 'MX'}
                        onChange={(e) =>
                          setDnsRecords((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, priority: e.target.value === '' ? null : Number(e.target.value) } : r))
                          )
                        }
                        placeholder={rec.type === 'MX' ? '10' : '-'}
                        className="sm:col-span-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-2 font-mono text-xs text-center disabled:opacity-40"
                      />
                      <input
                        type="number"
                        value={rec.ttl ?? 3600}
                        onChange={(e) =>
                          setDnsRecords((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, ttl: Number(e.target.value) || 3600 } : r))
                          )
                        }
                        placeholder="3600"
                        className="sm:col-span-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-2 font-mono text-xs text-center"
                      />
                      <button
                        type="button"
                        disabled={dnsRecords.length <= 1}
                        onClick={() => setDnsRecords((prev) => prev.filter((_, i) => i !== idx))}
                        className="sm:col-span-1 text-red-500 hover:text-red-700 disabled:opacity-30 flex justify-center p-1.5"
                        title="Remove row"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Note & Email Toggle */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Note / Instructions for Client <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <textarea
                    value={dnsClientNote}
                    onChange={(e) => setDnsClientNote(e.target.value)}
                    rows={2}
                    placeholder="e.g. Please add the TXT record and MX records in GoDaddy, then click Check Status in your dashboard."
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dnsAlsoEmail}
                    onChange={(e) => setDnsAlsoEmail(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                  />
                  <span>Also send these DNS records directly to client&apos;s email ({sendingDnsRow.user.email})</span>
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSendingDnsRow(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingDns}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingDns ? 'Sending…' : 'Save & Send DNS to Client'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject dialog */}
      {rejecting && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setRejecting(null)}>
          <div
            className="animate-pop w-full max-w-md bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4"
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
              className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition"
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
