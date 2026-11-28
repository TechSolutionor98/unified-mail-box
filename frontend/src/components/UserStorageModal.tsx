'use client';

import React, { useEffect, useState } from 'react';
import {
  HardDrive,
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Database,
  ArrowUpRight,
  Sliders,
  Mail,
  ShieldAlert,
  Clock
} from 'lucide-react';
import { api } from '@/lib/api';

interface UserQuotaInfo {
  totalBytes: string;
  allocatedBytes: string;
  usedBytes: string;
  remainingBytes: string;
}

interface AccountItem {
  id: string;
  email: string;
  displayName?: string | null;
  provider: string;
  status: 'PENDING_SETUP' | 'ACTIVE' | 'REJECTED' | 'SYNCING' | 'ERROR' | 'NEEDS_RECONNECT' | 'PAUSED';
  storageQuotaBytes: string;
  storageUsedBytes: string;
  emailCount?: number;
  adminNotes?: string | null;
}

interface UserStorageModalProps {
  isOpen: boolean;
  onClose: () => void;
  onQuotaUpdated?: () => void;
}

export const UserStorageModal: React.FC<UserStorageModalProps> = ({
  isOpen,
  onClose,
  onQuotaUpdated
}) => {
  const [loading, setLoading] = useState(true);
  const [quotaInfo, setQuotaInfo] = useState<UserQuotaInfo | null>(null);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newQuotaGB, setNewQuotaGB] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadStorageData();
    }
  }, [isOpen]);

  const loadStorageData = async () => {
    try {
      setLoading(true);
      setFeedback(null);
      const res = await api.get('/accounts/my-requests');
      if (res.data?.success) {
        setQuotaInfo(res.data.data.userQuota);
        setAccounts(res.data.data.accounts);
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || 'Failed to load storage allocations'
      });
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const toGB = (bytesStr?: string | bigint | number) => {
    if (!bytesStr) return 0;
    const num = typeof bytesStr === 'bigint' ? Number(bytesStr) : Number(bytesStr);
    return Number((num / (1024 * 1024 * 1024)).toFixed(2));
  };

  const formatStorage = (bytesStr?: string | bigint | number) => {
    if (!bytesStr) return '0 MB';
    const num = typeof bytesStr === 'bigint' ? Number(bytesStr) : Number(bytesStr);
    if (isNaN(num) || num <= 0) return '0 MB';
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(0)} KB`;
    if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
    return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  const totalGB = toGB(quotaInfo?.totalBytes);
  const allocatedGB = toGB(quotaInfo?.allocatedBytes);
  const usedGB = toGB(quotaInfo?.usedBytes);
  const remainingGB = Math.max(0, Number((totalGB - allocatedGB).toFixed(2)));
  const allocatedPercent = totalGB > 0 ? Math.min(100, Math.round((allocatedGB / totalGB) * 100)) : 0;

  const handleStartEdit = (acc: AccountItem) => {
    setEditingId(acc.id);
    setNewQuotaGB(Math.max(1, Math.round(toGB(acc.storageQuotaBytes))));
    setFeedback(null);
  };

  const handleSaveQuota = async (accountId: string) => {
    try {
      setSaving(true);
      setFeedback(null);
      const newQuotaBytes = Math.round(newQuotaGB * 1024 * 1024 * 1024);

      const res = await api.patch(`/accounts/${accountId}/quota`, {
        storageQuotaBytes: newQuotaBytes
      });

      if (res.data?.success) {
        setFeedback({
          type: 'success',
          message: `Storage quota updated to ${newQuotaGB} GB!`
        });
        setEditingId(null);
        await loadStorageData();
        onQuotaUpdated?.();
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || 'Failed to update storage quota'
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in-50 zoom-in-95 duration-150">
        {/* Header */}
        <div className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-600/20 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                Storage &amp; Mailbox Quota Manager
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Allocate storage per email from your total account capacity
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {feedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                  : 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="leading-relaxed font-medium">{feedback.message}</div>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-3">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
              <p className="text-xs">Calculating storage allocations...</p>
            </div>
          ) : (
            <>
              {/* Overall Quota Progress Card */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-indigo-500" />
                    Total Account Storage Capacity
                  </span>
                  <span className="text-sm font-extrabold text-slate-900 dark:text-white font-mono">
                    {totalGB} GB
                  </span>
                </div>

                {/* Multi-segmented Progress Bar */}
                <div className="space-y-1.5">
                  <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                    <div
                      style={{ width: `${allocatedPercent}%` }}
                      className="h-full bg-gradient-to-r from-indigo-500 to-violet-600 transition-all duration-300"
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    <span>
                      Allocated: <strong className="text-indigo-600 dark:text-indigo-400">{allocatedGB} GB</strong> ({allocatedPercent}%)
                    </span>
                    <span>
                      Free to Allocate: <strong className="text-emerald-600 dark:text-emerald-400">{remainingGB} GB</strong>
                    </span>
                  </div>
                </div>

                {/* 3 Metric Pills */}
                <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800/80">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Allocated
                    </span>
                    <span className="text-base font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">
                      {allocatedGB} GB
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Used Data
                    </span>
                    <span className="text-base font-extrabold text-sky-600 dark:text-sky-400 font-mono">
                      {usedGB} GB
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Available
                    </span>
                    <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400 font-mono">
                      {remainingGB} GB
                    </span>
                  </div>
                </div>
              </div>

              {/* Mailbox Breakdown */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Your Mailboxes &amp; Assigned Storage ({accounts.length})
                  </h4>
                  <span className="text-[11px] text-slate-400">
                    By default, each mailbox receives 1 GB
                  </span>
                </div>

                {accounts.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 text-slate-400 text-xs">
                    No mailboxes added yet. Click &ldquo;Add / Request Mail&rdquo; to connect your first domain email.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {accounts.map((acc) => {
                      const accQuotaGB = toGB(acc.storageQuotaBytes);
                      const isEditing = editingId === acc.id;
                      const maxAllowedForThis = accQuotaGB + remainingGB;

                      return (
                        <div
                          key={acc.id}
                          className="p-4 rounded-2xl bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-800/80 shadow-sm space-y-3 transition"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                                <Mail className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <h5 className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white">
                                    {acc.email}
                                  </h5>
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide border ${
                                      acc.status === 'ACTIVE'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
                                        : acc.status === 'PENDING_SETUP'
                                        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30'
                                        : acc.status === 'REJECTED'
                                        ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/30'
                                        : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                                    }`}
                                  >
                                    {acc.status === 'PENDING_SETUP' ? '⏳ Pending DNS Setup' : acc.status}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                  {acc.displayName || acc.email} &bull; {acc.emailCount || 0} messages synced
                                </p>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <div className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">
                                {accQuotaGB} GB
                              </div>
                              <span className="text-[10px] text-slate-400 block">Allocated Quota</span>
                            </div>
                          </div>

                          {/* Admin Notes / Rejection explanation if any */}
                          {acc.adminNotes && (
                            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
                              <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                              <div className="leading-relaxed">
                                <strong className="font-bold">Admin Status Note:</strong> {acc.adminNotes}
                              </div>
                            </div>
                          )}

                          {/* Storage Adjustment Controls */}
                          {isEditing ? (
                            <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 space-y-3">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-slate-700 dark:text-slate-300">
                                  Adjust Mailbox Quota:
                                </span>
                                <span className="font-extrabold text-indigo-600 dark:text-indigo-400 font-mono text-sm">
                                  {newQuotaGB} GB
                                </span>
                              </div>

                              <input
                                type="range"
                                min={1}
                                max={Math.max(1, Math.floor(maxAllowedForThis))}
                                step={1}
                                value={newQuotaGB}
                                onChange={(e) => setNewQuotaGB(Number(e.target.value))}
                                className="w-full accent-indigo-600 cursor-pointer"
                              />

                              <div className="flex items-center justify-between text-[11px] text-slate-400">
                                <span>Min: 1 GB</span>
                                <span>Max Available: {Math.floor(maxAllowedForThis)} GB</span>
                              </div>

                              <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handleSaveQuota(acc.id)}
                                  className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
                                >
                                  {saving ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                                  Save New Quota
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between">
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                                Storage Used: <strong className="text-slate-700 dark:text-slate-200">{formatStorage(acc.storageUsedBytes)}</strong> of {accQuotaGB} GB (Local Platform Vault)
                              </span>
                              <button
                                type="button"
                                onClick={() => handleStartEdit(acc)}
                                className="px-3 py-1 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-600/10 flex items-center gap-1.5 transition"
                              >
                                <Sliders className="w-3 h-3" /> Adjust Quota
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="h-16 px-6 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Need more overall account storage? Contact support or system administrator.
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
