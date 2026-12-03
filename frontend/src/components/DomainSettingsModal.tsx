'use client';

import React, { useState, useEffect } from 'react';
import {
  Globe,
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Sparkles,
  Mail,
  Shield,
  Trash2,
  ExternalLink,
  Settings,
  Inbox
} from 'lucide-react';
import { api } from '@/lib/api';

interface DomainSettingsModalProps {
  isOpen: boolean;
  domain: string;
  initialTab?: 'settings' | 'cancel';
  onClose: () => void;
  onDomainCancelled: (domain: string) => void;
  onOpenDnsForDomain: (domain: string) => void;
}

export const DomainSettingsModal: React.FC<DomainSettingsModalProps> = ({
  isOpen,
  domain,
  initialTab = 'settings',
  onClose,
  onDomainCancelled,
  onOpenDnsForDomain
}) => {
  const cleanDomain = (domain || '').trim().toLowerCase();
  const [activeTab, setActiveTab] = useState<'settings' | 'cancel'>(initialTab);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Catch-all state
  const [selectedCatchallMailboxId, setSelectedCatchallMailboxId] = useState('');
  const [savingCatchall, setSavingCatchall] = useState(false);

  // Cancel plan state
  const [deleteHostingerMailboxes, setDeleteHostingerMailboxes] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelResult, setCancelResult] = useState<any>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, isOpen]);

  useEffect(() => {
    if (isOpen && cleanDomain) {
      setCancelResult(null);
      setDeleteHostingerMailboxes(false);
      setError(null);
      setSuccess(null);
      fetchSettings();
    }
  }, [isOpen, cleanDomain]);

  const fetchSettings = async () => {
    if (!cleanDomain) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/hostinger/domain-settings/${encodeURIComponent(cleanDomain)}`);
      if (res.data?.success) {
        setData(res.data.data);
        const firstBox = res.data.data?.hostingerMailboxes?.[0]?.id || '';
        setSelectedCatchallMailboxId(firstBox);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not load domain settings.');
    } finally {
      setLoading(false);
    }
  };

  const handleEnableCatchall = async () => {
    if (!selectedCatchallMailboxId || !cleanDomain) return;
    setSavingCatchall(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.post(`/hostinger/domain-settings/${encodeURIComponent(cleanDomain)}/catchall`, {
        mailboxId: selectedCatchallMailboxId
      });
      if (res.data?.success) {
        setSuccess(res.data.message || 'Catch-All email updated on Hostinger.');
        await fetchSettings();
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to update Catch-All setting.');
    } finally {
      setSavingCatchall(false);
    }
  };

  const handleRemoveCatchall = async (catchallId: string) => {
    if (!cleanDomain) return;
    setSavingCatchall(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.delete(
        `/hostinger/domain-settings/${encodeURIComponent(cleanDomain)}/catchall/${encodeURIComponent(catchallId)}`
      );
      if (res.data?.success) {
        setSuccess('Catch-All rule removed from Hostinger.');
        await fetchSettings();
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to remove Catch-All rule.');
    } finally {
      setSavingCatchall(false);
    }
  };

  const handleCancelPlan = async () => {
    if (!cleanDomain) return;
    setCancelling(true);
    setError(null);
    try {
      const res = await api.post(`/hostinger/domain-settings/${encodeURIComponent(cleanDomain)}/cancel-plan`, {
        deleteMailboxesOnHostinger: deleteHostingerMailboxes
      });
      if (res.data?.success) {
        setCancelResult(res.data.data);
        onDomainCancelled(cleanDomain);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not cancel domain plan.');
    } finally {
      setCancelling(false);
    }
  };

  if (!isOpen) return null;

  const currentCatchall = Array.isArray(data?.catchalls) && data.catchalls.length > 0 ? data.catchalls[0] : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-slate-50 dark:bg-[#070a13] border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HERO HEADER */}
        <div className="px-6 py-5 bg-gradient-to-br from-purple-900 via-indigo-950 to-slate-950 text-white relative overflow-hidden shrink-0 border-b border-indigo-500/20">
          <div className="absolute -top-12 -right-12 w-56 h-56 bg-purple-500/20 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 text-white flex items-center justify-center shadow-lg shrink-0">
                {activeTab === 'cancel' ? <Trash2 className="w-5 h-5" /> : <Settings className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/30 text-purple-200 text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> {activeTab === 'cancel' ? 'Cancel Domain Plan' : 'Domain Settings'}
                </span>
                <h3 className="font-mono font-extrabold text-lg sm:text-xl text-white truncate mt-0.5">
                  {cleanDomain}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-indigo-100 hover:text-white transition"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mode Tabs */}
          {!cancelResult && (
            <div className="relative z-10 flex items-center gap-2 mt-4">
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
                  activeTab === 'settings'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'bg-white/10 text-indigo-100 hover:bg-white/20'
                }`}
              >
                Domain settings
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cancel')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
                  activeTab === 'cancel'
                    ? 'bg-red-500 text-white shadow-sm'
                    : 'bg-white/10 text-red-200 hover:bg-red-500/25'
                }`}
              >
                Cancel plan
              </button>
            </div>
          )}
        </div>

        {/* BODY */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-300 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span className="font-bold">{success}</span>
            </div>
          )}

          {cancelResult ? (
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-emerald-200 dark:border-emerald-500/30 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-extrabold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>{cancelResult.domain} disconnected from your portal</span>
              </div>
              <ul className="space-y-1 text-slate-600 dark:text-slate-300 text-xs list-disc list-inside">
                <li>Removed {cancelResult.removedLocalAccounts} mailbox(es) from your portal.</li>
                {cancelResult.deletedHostingerMailboxes > 0 && (
                  <li>Deleted {cancelResult.deletedHostingerMailboxes} mailbox(es) from Hostinger Mail.</li>
                )}
                {cancelResult.autoRenewalDisabled && (
                  <li>Disabled Hostinger subscription auto-renewal.</li>
                )}
              </ul>
              {cancelResult.hPanelRequired && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 text-[11px] space-y-2">
                  <p>
                    <strong>Note:</strong> Hostinger&apos;s API does not allow deleting the email plan/order itself automatically. Open Hostinger hPanel if you also want to cancel the plan in hPanel:
                  </p>
                  <a
                    href={cancelResult.hPanelUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold transition"
                  >
                    <span>Open Hostinger hPanel</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          ) : loading && !data ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs font-bold text-slate-500">Loading domain details from Hostinger...</p>
            </div>
          ) : activeTab === 'settings' ? (
            <div className="space-y-4">
              {/* Plan Summary */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-indigo-500" />
                    Email Plan Details
                  </h4>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                      data?.onHostinger
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                        : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                    }`}
                  >
                    {data?.onHostinger ? `Active (${data?.order?.status})` : 'Pending hPanel Setup'}
                  </span>
                </div>

                {data?.order ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200/80 dark:border-slate-800">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Plan</span>
                      <strong className="text-slate-900 dark:text-white mt-0.5 block">{data.order.planName}</strong>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200/80 dark:border-slate-800">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Mailboxes</span>
                      <strong className="font-mono text-slate-900 dark:text-white mt-0.5 block">
                        {data.hostingerMailboxes?.length || 0} / {data.plan?.domain?.mailbox_quota ?? data.order.seats}
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200/80 dark:border-slate-800">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Protocols</span>
                      <strong className="text-slate-900 dark:text-white mt-0.5 block">
                        {[
                          data.plan?.domain?.is_imap_enabled ? 'IMAP' : null,
                          data.plan?.domain?.is_pop3_enabled ? 'POP3' : null
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'IMAP / SMTP'}
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200/80 dark:border-slate-800">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Expires</span>
                      <strong className="font-mono text-slate-900 dark:text-white mt-0.5 block">
                        {data.order.expiresAt ? new Date(data.order.expiresAt).toLocaleDateString() : '—'}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    This domain is not active on Hostinger Mail API yet.
                  </p>
                )}
              </div>

              {/* Catch-All Email Management */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Inbox className="w-4 h-4 text-purple-500" />
                    Catch-All Email Address
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Route emails sent to any non-existent address on <strong className="font-mono">@{cleanDomain}</strong> into one mailbox.
                  </p>
                </div>

                {currentCatchall ? (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-200">
                      <Mail className="w-4 h-4 text-emerald-600" />
                      <span>Active Catch-All:</span>
                      <span className="font-mono">{currentCatchall.mailbox?.address}</span>
                    </div>
                    <button
                      type="button"
                      disabled={savingCatchall}
                      onClick={() => handleRemoveCatchall(currentCatchall.id)}
                      className="px-3 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-[11px] font-bold transition disabled:opacity-50"
                    >
                      Disable
                    </button>
                  </div>
                ) : null}

                {Array.isArray(data?.hostingerMailboxes) && data.hostingerMailboxes.length > 0 ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <select
                      value={selectedCatchallMailboxId}
                      onChange={(e) => setSelectedCatchallMailboxId(e.target.value)}
                      className="flex-1 bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white"
                    >
                      {data.hostingerMailboxes.map((mb: any) => (
                        <option key={mb.id} value={mb.id}>
                          {mb.address}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={savingCatchall || !selectedCatchallMailboxId}
                      onClick={handleEnableCatchall}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-extrabold transition shrink-0 disabled:opacity-50"
                    >
                      {savingCatchall ? 'Saving...' : currentCatchall ? 'Switch Catch-All' : 'Enable Catch-All'}
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    Create at least one active mailbox on @{cleanDomain} first to enable Catch-All routing.
                  </p>
                )}
              </div>

              {/* DNS Shortcut */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shadow-xs">
                <div className="space-y-0.5 text-xs">
                  <h4 className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-sky-500" />
                    DNS Configuration
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {data?.dnsSummary?.isConfigured
                      ? 'All Mail DNS records are active in public DNS.'
                      : data?.dnsSummary?.totalCount > 0
                      ? `${data.dnsSummary.pendingCount} of ${data.dnsSummary.totalCount} mail DNS records remaining.`
                      : 'View DNS verification & configuration records.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDnsForDomain(cleanDomain);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-500/10 hover:bg-sky-100 text-sky-700 dark:text-sky-300 text-xs font-bold transition shrink-0"
                >
                  Open DNS Records
                </button>
              </div>
            </div>
          ) : (
            /* CANCEL PLAN TAB */
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-red-200 dark:border-red-500/30 space-y-4 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-red-100 dark:bg-red-500/15 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1 text-xs">
                  <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">
                    Cancel Plan &amp; Disconnect {cleanDomain}?
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    This will remove <strong className="font-mono">{cleanDomain}</strong> and all linked mailboxes for this domain from your portal.
                  </p>
                </div>
              </div>

              {data?.onHostinger && (data?.hostingerMailboxes?.length || 0) > 0 && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50/70 dark:bg-red-950/20 border border-red-200/80 dark:border-red-500/25 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={deleteHostingerMailboxes}
                    onChange={(e) => setDeleteHostingerMailboxes(e.target.checked)}
                    className="mt-0.5 rounded border-red-300 text-red-600 focus:ring-red-500"
                  />
                  <span className="text-red-900 dark:text-red-200 leading-relaxed">
                    <strong>Also permanently delete all {data.hostingerMailboxes.length} mailbox(es) from Hostinger Mail</strong> (via Hostinger API — cannot be undone).
                  </span>
                </label>
              )}

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                <strong>Hostinger Note:</strong> Hostinger API supports deleting mailboxes and disabling paid auto-renewal, while deleting a Free Business Email order completely must be done inside{' '}
                <a
                  href="https://hpanel.hostinger.com/emails"
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-600 dark:text-indigo-400 font-bold underline"
                >
                  Hostinger hPanel
                </a>
                .
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  Keep Domain
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleCancelPlan}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold transition flex items-center gap-1.5 shadow-md shadow-red-600/25 disabled:opacity-50"
                >
                  {cancelling ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>{cancelling ? 'Cancelling...' : 'Cancel Plan & Remove'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16] flex items-center justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-extrabold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
