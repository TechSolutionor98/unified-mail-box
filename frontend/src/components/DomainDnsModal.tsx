'use client';

import React, { useState, useEffect } from 'react';
import {
  Globe,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Server,
  Copy,
  Check,
  Shield,
  ExternalLink,
  Layers
} from 'lucide-react';
import { api } from '@/lib/api';

interface DomainDnsModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDomain?: string;
  domainsList?: string[];
}

export const DomainDnsModal: React.FC<DomainDnsModalProps> = ({
  isOpen,
  onClose,
  defaultDomain,
  domainsList = []
}) => {
  const [selectedDomain, setSelectedDomain] = useState<string>(defaultDomain || '');
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [dnsData, setDnsData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Initialize selected domain
  useEffect(() => {
    if (defaultDomain) {
      setSelectedDomain(defaultDomain);
    } else if (domainsList.length > 0) {
      setSelectedDomain(domainsList[0]);
    }
  }, [defaultDomain, domainsList]);

  // Fetch DNS status when domain is selected
  useEffect(() => {
    if (isOpen && selectedDomain) {
      fetchDomainDns(selectedDomain);
    }
  }, [isOpen, selectedDomain]);

  const fetchDomainDns = async (domain: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/hostinger/dns/${domain}`);
      if (res.data?.success) {
        setDnsData(res.data.data);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to fetch domain DNS configuration.');
    } finally {
      setLoading(false);
    }
  };

  const handleSyncHostinger = async () => {
    if (!selectedDomain) return;
    setSyncing(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await api.post('/hostinger/sync-dns', { domain: selectedDomain });
      if (res.data?.success) {
        setSuccessMessage(`DNS records successfully synchronized with Hostinger for ${selectedDomain}!`);
        await fetchDomainDns(selectedDomain);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to sync DNS records to Hostinger.');
    } finally {
      setSyncing(false);
      setTimeout(() => setSuccessMessage(null), 5000);
    }
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in-50 duration-150">
      <div className="w-full max-w-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Hostinger Domain &amp; DNS Manager
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25 text-[10px] font-extrabold uppercase tracking-wider">
                  Live Cloud Sync
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatic DNS synchronization with Hostinger mail infrastructure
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

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Domain Selector & Sync Action */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800">
            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                Selected Domain
              </label>
              {domainsList.length > 1 ? (
                <select
                  value={selectedDomain}
                  onChange={(e) => setSelectedDomain(e.target.value)}
                  className="bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 shadow-sm font-mono"
                >
                  {domainsList.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-mono text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                  {selectedDomain || 'No domain registered'}
                </span>
              )}
            </div>

            <button
              onClick={handleSyncHostinger}
              disabled={syncing || !selectedDomain}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-extrabold transition shadow-md shadow-indigo-600/20 flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing to Hostinger...' : 'Sync DNS to Hostinger'}</span>
            </button>
          </div>

          {/* Feedback alerts */}
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-400 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed font-medium">{error}</div>
            </div>
          )}

          {successMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed font-bold">{successMessage}</div>
            </div>
          )}

          {/* Nameservers Box (Crucial for Hostinger DNS takeover) */}
          <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-500/25 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Hostinger Authoritative Nameservers
                </span>
              </div>
              <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold uppercase tracking-wider">
                Required for Auto-Sync
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              Ensure your domain&apos;s DNS provider (Namecheap, GoDaddy, etc.) points to these Hostinger nameservers. Once pointed, all DNS records added in our UI are saved automatically to Hostinger!
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-xs">
              {(dnsData?.nameservers || ['ns1.dns-parking.com', 'ns2.dns-parking.com']).map((ns: string, idx: number) => (
                <div
                  key={ns}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800"
                >
                  <span className="text-slate-700 dark:text-slate-300 font-semibold">{ns}</span>
                  <button
                    onClick={() => copyToClipboard(ns, `ns-${idx}`)}
                    className="text-slate-400 hover:text-indigo-600 transition"
                    title="Copy Nameserver"
                  >
                    {copiedKey === `ns-${idx}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* DNS Records Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-500" />
                Hostinger Email &amp; Webmail DNS Records
              </span>
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Synchronized
              </span>
            </div>

            {loading ? (
              <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
                <RefreshCw className="w-6 h-6 animate-spin text-indigo-600" />
                <span className="text-xs">Fetching Hostinger DNS zone...</span>
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-[#0c121e]">
                {(dnsData?.records || []).map((rec: any, idx: number) => (
                  <div key={idx} className="p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[10px] font-bold">
                          {rec.type}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          Host: <strong className="text-slate-800 dark:text-white">{rec.name}</strong>
                        </span>
                        {rec.priority !== undefined && (
                          <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-mono font-bold">
                            Pri: {rec.priority}
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-all">
                        {rec.value}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                        Active
                      </span>
                      <button
                        onClick={() => copyToClipboard(rec.value, `rec-${idx}`)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-white"
                        title="Copy Value"
                      >
                        {copiedKey === `rec-${idx}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] flex items-center justify-between">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Records are managed automatically via Hostinger Cloud Integration.
          </p>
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
