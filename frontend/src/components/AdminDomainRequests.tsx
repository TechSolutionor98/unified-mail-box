'use client';

import React, { useEffect, useRef, useState } from 'react';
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
  Send,
  Plus,
  Trash2,
  Server,
  ArrowLeftRight,
  ShoppingCart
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
  /** NEW = mail only; TRANSFER = move the registration to our Hostinger account. */
  requestType: 'NEW' | 'TRANSFER';
  transferStatus?: string | null;
  transferStartedAt?: string | null;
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
  // Domain transfer: per-row "use the plan's free transfer" choice + status-check busy state.
  const [freeTransferById, setFreeTransferById] = useState<Record<string, boolean>>({});
  const [checkingTransferId, setCheckingTransferId] = useState<string | null>(null);
  // Buy a transfer service from the Hostinger catalog (paid, via the API).
  const [serviceItems, setServiceItems] = useState<Array<{ id: string; name: string; category: string; prices: Array<{ id: string; name: string; currency: string; priceCents: number }> }> | null>(null);
  const [serviceForId, setServiceForId] = useState<string | null>(null);
  const [serviceLoading, setServiceLoading] = useState(false);
  const [serviceBuying, setServiceBuying] = useState(false);
  const [serviceConfirm, setServiceConfirm] = useState<{ rowId: string; priceItemId: string; label: string } | null>(null);
  const [serviceNoteById, setServiceNoteById] = useState<Record<string, string>>({});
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

  /**
   * "Start Transfer" — starts moving the domain to Hostinger via the API.
   * Transfers take days, so there is no polling here: the admin checks the
   * status with "Check status" later. No DNS gate — transfer comes first
   * (Transfer → DNS → Add to Hostinger → Approve).
   */
  const startTransfer = async (r: DomainRequestRow) => {
    setBusyId(r.id);
    setFeedback(null);
    try {
      const res = await api.post(`/admin/domain-requests/${r.id}/start-transfer`, { useFreeTransfer: freeTransferById[r.id] === true });
      setFeedback({ type: 'success', message: res.data?.message || `Transfer started for ${r.domain}.` });
      await load();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Failed to start the transfer.' });
    } finally {
      setBusyId(null);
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

  const fmtPrice = (cents: number, currency: string) => `${currency} ${(cents / 100).toFixed(2)}`;

  /**
   * "Buy service" — lists the transfer services in Hostinger's billing
   * catalog so the admin can buy one from this panel. Read-only: nothing
   * is charged until the admin confirms a price below.
   */
  const loadTransferService = async (r: DomainRequestRow) => {
    setServiceForId(r.id);
    setServiceConfirm(null);
    setServiceLoading(true);
    setFeedback(null);
    try {
      const res = await api.get('/admin/hostinger/transfer-service');
      setServiceItems(res.data?.data?.items || []);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Could not load the transfer service from the Hostinger catalog.' });
      setServiceForId(null);
    } finally {
      setServiceLoading(false);
    }
  };

  /** Confirmed purchase — charges the account's default Hostinger payment method. */
  const buyTransferService = async (r: DomainRequestRow) => {
    if (!serviceConfirm || serviceConfirm.rowId !== r.id) return;
    setServiceBuying(true);
    setFeedback(null);
    try {
      const res = await api.post('/admin/hostinger/transfer-service/buy', { priceItemId: serviceConfirm.priceItemId });
      const msg = res.data?.message || 'Transfer service ordered.';
      setFeedback({ type: 'success', message: msg });
      setServiceNoteById((prev) => ({ ...prev, [r.id]: msg }));
      setServiceForId(null);
      setServiceConfirm(null);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.response?.data?.error || 'Could not buy the transfer service.' });
    } finally {
      setServiceBuying(false);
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
    if (r.requestType === 'TRANSFER' && r.transferStatus !== 'COMPLETED') missing.push('transfer the domain first');
    if (!r.dnsSent) missing.push('send DNS to the client');
    if (!r.hostinger.onHostinger) missing.push('add the domain to Hostinger (button below) or in hPanel + Sync Domains');
    return missing;
  };

  const syncedAt = rows.find((r) => r.hostinger.syncedAt)?.hostinger.syncedAt || null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">New Domain Requests</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Users who want business email on a new domain. For a <strong>transfer</strong> request, start the transfer first (the client must unlock the domain and give the authorization code). Then send <strong>DNS to the client</strong>, add the domain to Hostinger with the <strong>Add to Hostinger</strong> button (or in hPanel), press <strong>Sync Domains</strong>, then <strong>Approve</strong>.
          </p>
          {syncedAt && <p className="text-[11px] text-slate-400 mt-1">Hostinger status as of {new Date(syncedAt).toLocaleString()}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden text-xs font-bold">
            {(['PENDING', 'DELETED', 'ALL'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 transition flex items-center gap-1.5 ${
                  filter === f ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-[#0c121e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>{f === 'PENDING' ? 'Pending' : f === 'DELETED' ? 'Deleted' : 'All'}</span>
                {f === 'DELETED' && deletedCount > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${filter === f ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'}`}>
                    {deletedCount}
                  </span>
                )}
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
          {filter === 'PENDING'
            ? 'No pending domain requests.'
            : filter === 'DELETED'
            ? 'No deleted/cancelled domains.'
            : 'No domain requests yet.'}
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.id} className="p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="space-y-2 min-w-0">
                  {/* Domain */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Globe className="w-4 h-4 text-purple-500 shrink-0" />
                    <span className="font-mono font-extrabold text-base text-slate-900 dark:text-white break-all">{r.domain}</span>
                    <button
                      type="button"
                      onClick={() => copy(r.domain, `d-${r.id}`)}
                      className="p-1 rounded-md text-slate-400 hover:text-purple-600"
                      aria-label={`Copy ${r.domain}`}
                    >
                      {copied === `d-${r.id}` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <span className={`px-2 py-0.5 rounded-full whitespace-nowrap text-[10px] font-extrabold uppercase border ${statusChip(r.status)}`}>{r.status}</span>
                    {r.requestType === 'TRANSFER' && (
                      <span className="px-2 py-0.5 rounded-full whitespace-nowrap text-[10px] font-extrabold uppercase border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/30">Transfer</span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full whitespace-nowrap text-[10px] font-bold border ${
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
                  {r.dnsSent && (
                    <div className="inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        DNS sent to client ({new Date(r.dnsSent.updatedAt).toLocaleString()})
                        {r.dnsSent.verificationTxt ? ` · TXT: ${r.dnsSent.verificationTxt.slice(0, 12)}…` : ''}
                        {r.dnsSent.emailSent ? ' · ✉ Emailed' : ''}
                      </span>
                    </div>
                  )}
                  {r.requestType === 'TRANSFER' && (
                    <div className="inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-lg bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/25 text-[11px] text-violet-700 dark:text-violet-300 font-semibold">
                      <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {r.transferStatus === 'COMPLETED'
                          ? 'Transfer completed — domain is on Hostinger. Send DNS, then Add to Hostinger.'
                          : r.transferStatus === 'IN_PROGRESS'
                            ? `Transfer in progress${r.transferStartedAt ? ` (started ${new Date(r.transferStartedAt).toLocaleString()})` : ''} — it can take a few days. Check the status to update it.`
                            : r.transferStatus === 'FAILED'
                              ? 'Transfer failed — check the domain in hPanel, then start it again.'
                              : 'Transfer requested — the client unlocked the domain and gave the authorization code. Start the transfer to begin.'}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openSendDnsModal(r)}
                    className="px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center gap-1.5 transition"
                    title="Enter hPanel TXT verification code & send DNS records to client"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>{r.dnsSent ? 'Update / Resend DNS' : 'Send DNS to Client'}</span>
                  </button>

                  {r.requestType === 'TRANSFER' && (r.status === 'PENDING' || r.status === 'DELETED') && r.transferStatus !== 'COMPLETED' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                        title="Use the plan's free transfer — claiming it removes the plan's free-domain offer"
                      >
                        <input
                          type="checkbox"
                          checked={freeTransferById[r.id] === true}
                          onChange={(e) => setFreeTransferById((prev) => ({ ...prev, [r.id]: e.target.checked }))}
                          className="rounded border-slate-300 text-violet-600 focus:ring-violet-500 cursor-pointer w-3.5 h-3.5"
                        />
                        Free transfer from plan
                      </label>
                      <button
                        type="button"
                        onClick={() => startTransfer(r)}
                        disabled={busyId === r.id || r.transferStatus === 'IN_PROGRESS'}
                        className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                        title="Start moving this domain to Hostinger via the API — the client must have unlocked it and given the authorization code"
                      >
                        {busyId === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ArrowLeftRight className="w-3.5 h-3.5" />}
                        {r.transferStatus === 'IN_PROGRESS' ? 'Transfer running…' : 'Start Transfer'}
                      </button>
                      <button
                        type="button"
                        onClick={() => loadTransferService(r)}
                        disabled={busyId === r.id || (serviceLoading && serviceForId === r.id)}
                        className="px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                        title="Buy a domain transfer service from Hostinger's catalog — charged to the default payment method only after you confirm the price"
                      >
                        {serviceLoading && serviceForId === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShoppingCart className="w-3.5 h-3.5" />}
                        Buy service
                      </button>
                    </div>
                  )}

                  {r.requestType === 'TRANSFER' && r.transferStatus === 'IN_PROGRESS' && (
                    <button
                      type="button"
                      onClick={() => checkTransferStatus(r)}
                      disabled={checkingTransferId === r.id}
                      className="px-3 py-2 rounded-xl border border-violet-200 dark:border-violet-500/30 bg-violet-50/70 dark:bg-violet-500/10 hover:bg-violet-100 dark:hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                      title="Ask Hostinger for the current transfer status"
                    >
                      {checkingTransferId === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      Check status
                    </button>
                  )}

                  {r.requestType === 'TRANSFER' && serviceForId === r.id && (
                    <div className="basis-full rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/5 p-3 space-y-2">
                      {serviceLoading ? (
                        <p className="text-xs text-slate-600 dark:text-slate-300 font-semibold">Checking the Hostinger catalog…</p>
                      ) : !serviceItems || serviceItems.length === 0 ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-slate-600 dark:text-slate-300 font-semibold">No transfer service found in the Hostinger catalog — buy it in hPanel instead.</p>
                          <button type="button" onClick={() => setServiceForId(null)} className="text-[11px] font-bold text-slate-500 dark:text-slate-400 underline">Close</button>
                        </div>
                      ) : (
                        <>
                          <p className="text-xs text-slate-600 dark:text-slate-300 font-semibold">Transfer service from Hostinger&apos;s catalog — buying charges the default payment method:</p>
                          {serviceItems.map((item) => (
                            <div key={item.id} className="space-y-1.5">
                              {item.prices.map((p) => (
                                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{item.name}{p.name && p.name !== item.name ? ` — ${p.name}` : ''}</span>
                                  <span className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-amber-700 dark:text-amber-300">{fmtPrice(p.priceCents, p.currency)}</span>
                                    <button type="button" onClick={() => setServiceConfirm({ rowId: r.id, priceItemId: p.id, label: `${item.name} — ${fmtPrice(p.priceCents, p.currency)}` })} className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-white text-xs font-bold">Buy</button>
                                  </span>
                                </div>
                              ))}
                            </div>
                          ))}
                          {serviceConfirm && serviceConfirm.rowId === r.id && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-200 dark:border-amber-500/30">
                              <p className="text-xs text-slate-700 dark:text-slate-200 font-semibold">Buy {serviceConfirm.label}? This charges the default Hostinger payment method.</p>
                              <span className="flex items-center gap-2">
                                <button type="button" onClick={() => buyTransferService(r)} disabled={serviceBuying} className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-white text-xs font-bold disabled:opacity-50">{serviceBuying ? 'Buying…' : 'Confirm purchase'}</button>
                                <button type="button" onClick={() => setServiceConfirm(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-600 dark:text-slate-300">Cancel</button>
                              </span>
                            </div>
                          )}
                          <button type="button" onClick={() => { setServiceForId(null); setServiceConfirm(null); }} className="text-[11px] font-bold text-slate-500 dark:text-slate-400 underline">Close</button>
                        </>
                      )}
                    </div>
                  )}
                  {r.requestType === 'TRANSFER' && serviceNoteById[r.id] && (
                    <p className="basis-full text-[11px] text-amber-700 dark:text-amber-300 font-semibold">{serviceNoteById[r.id]}</p>
                  )}

                  {(r.status === 'PENDING' || r.status === 'DELETED') && r.dnsSent && !r.hostinger.onHostinger && (
                    <button
                      type="button"
                      onClick={() => addToHostinger(r)}
                      disabled={addingState?.id === r.id || busyId === r.id}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                      title="Add this domain to Hostinger via the API — no hPanel visit needed"
                    >
                      {addingState?.id === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Server className="w-3.5 h-3.5" />}
                      {addingState?.id === r.id ? 'Adding…' : 'Add to Hostinger'}
                    </button>
                  )}

                  {r.status === 'DELETED' && (
                    <button
                      type="button"
                      onClick={() => approve(r)}
                      disabled={busyId === r.id || approveBlockers(r).length > 0}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                      title={approveBlockers(r).length > 0 ? `Locked — first ${approveBlockers(r).join(' and ')}.` : 'Restore and assign this domain back to the user'}
                    >
                      {busyId === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      Restore &amp; Assign
                    </button>
                  )}

                  {r.status === 'PENDING' && (
                    <>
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
                        disabled={busyId === r.id || approveBlockers(r).length > 0}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                        title={approveBlockers(r).length > 0 ? `Locked — first ${approveBlockers(r).join(' and ')}.` : 'Approve and assign this domain'}
                      >
                        {busyId === r.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        Approve &amp; Assign
                      </button>
                    </>
                  )}

              </div>

              {(r.status === 'PENDING' || r.status === 'DELETED') && approveBlockers(r).length > 0 && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
                  <span>Approve is locked — first {approveBlockers(r).join(' and ')}.</span>
                </p>
              )}

              {addingState?.id === r.id && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 mt-px" />
                  <span>{addingState.note}</span>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Send DNS to Client modal */}
      {sendingDnsRow && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4" onClick={() => setSendingDnsRow(null)}>
          <form
            onSubmit={handleSendDnsSubmit}
            className="w-full max-w-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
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
                    className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 text-xs font-bold text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 flex items-center gap-1 shrink-0"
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
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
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
