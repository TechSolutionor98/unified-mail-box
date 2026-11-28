'use client';

import React, { useState, useEffect } from 'react';
import {
  Globe,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Copy,
  Check,
  Shield,
  Layers,
  Plus,
  PlusCircle,
  Trash2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Sparkles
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

  // Add DNS Record Form State
  const [showAddRecord, setShowAddRecord] = useState(false);
  const [recordType, setRecordType] = useState<'MX' | 'TXT' | 'CNAME' | 'A'>('MX');
  const [recordName, setRecordName] = useState('@');
  const [recordValue, setRecordValue] = useState('');
  const [recordPriority, setRecordPriority] = useState<number>(10);
  const [recordTtl, setRecordTtl] = useState<number>(3600);
  const [addingRecord, setAddingRecord] = useState(false);

  // Filter state for records table
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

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

  const fetchDomainDns = async (domainToFetch: string) => {
    if (!domainToFetch) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/hostinger/dns/${domainToFetch.trim()}`);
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
      const res = await api.post('/hostinger/sync-dns', { domain: selectedDomain.trim() });
      if (res.data?.success) {
        setSuccessMessage(`Hostinger Mail DNS (MX, SPF, CNAME) successfully synchronized for ${selectedDomain}!`);
        await fetchDomainDns(selectedDomain);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to sync DNS records to Hostinger.');
    } finally {
      setSyncing(false);
      setTimeout(() => setSuccessMessage(null), 5000);
    }
  };

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDomain || !recordValue.trim()) return;

    setAddingRecord(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await api.post(`/hostinger/dns/${selectedDomain.trim()}/records`, {
        type: recordType,
        name: recordName.trim() || '@',
        content: recordValue.trim(),
        priority: recordType === 'MX' ? Number(recordPriority) : undefined,
        ttl: Number(recordTtl)
      });

      if (res.data?.success) {
        setSuccessMessage(`DNS Record (${recordType} ${recordName}) saved directly to Hostinger!`);
        setShowAddRecord(false);
        setRecordValue('');
        await fetchDomainDns(selectedDomain);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to add DNS record to Hostinger.');
    } finally {
      setAddingRecord(false);
      setTimeout(() => setSuccessMessage(null), 5000);
    }
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const filteredRecords = React.useMemo(() => {
    const list = dnsData?.records || [];
    if (typeFilter === 'ALL') return list;
    return list.filter((r: any) => r.type?.toUpperCase().includes(typeFilter));
  }, [dnsData, typeFilter]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in-50 duration-150">
      <div className="w-full max-w-3xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Hostinger Domain DNS Manager
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25 text-[10px] font-extrabold uppercase tracking-wider">
                  Live Cloud API
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add, configure, and synchronize DNS records directly with Hostinger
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
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Top Control Bar: Domain Selector + Sync + Add Record Button */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800">
            <div className="w-full sm:w-auto">
              <label className="block text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-1">
                Domain
              </label>
              {domainsList.length > 1 ? (
                <select
                  value={selectedDomain}
                  onChange={(e) => setSelectedDomain(e.target.value)}
                  className="bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 shadow-sm font-mono cursor-pointer"
                >
                  {domainsList.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-mono text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                  {selectedDomain || 'techsolutionor.com'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => setShowAddRecord(!showAddRecord)}
                className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-600/20 dark:hover:bg-indigo-600/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>+ Add DNS Record</span>
              </button>

              <button
                type="button"
                onClick={handleSyncHostinger}
                disabled={syncing || !selectedDomain}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-extrabold transition shadow-md shadow-indigo-600/20 flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'Syncing...' : 'Auto-Sync Mail DNS'}</span>
              </button>
            </div>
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

          {/* ADD NEW DNS RECORD FORM (Direct Hostinger Save) */}
          {showAddRecord && (
            <form onSubmit={handleAddRecord} className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-500/30 space-y-3 animate-in fade-in-50 duration-150">
              <div className="flex items-center justify-between pb-2 border-b border-indigo-200/60 dark:border-indigo-500/20">
                <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-indigo-600" />
                  Add New DNS Record to Hostinger ({selectedDomain})
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddRecord(false)}
                  className="text-slate-400 hover:text-slate-600 text-xs font-bold"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {/* Record Type */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Type
                  </label>
                  <select
                    value={recordType}
                    onChange={(e) => setRecordType(e.target.value as any)}
                    className="w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 font-bold text-slate-900 dark:text-white focus:outline-none"
                  >
                    <option value="MX">MX (Mail Exchange)</option>
                    <option value="TXT">TXT (SPF / DMARC / Verification)</option>
                    <option value="CNAME">CNAME (Alias)</option>
                    <option value="A">A (IP Address)</option>
                  </select>
                </div>

                {/* Name / Host */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Name / Host
                  </label>
                  <input
                    type="text"
                    value={recordName}
                    onChange={(e) => setRecordName(e.target.value)}
                    placeholder="@ or mail or sub"
                    className="w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 font-mono text-slate-900 dark:text-white focus:outline-none"
                    required
                  />
                </div>

                {/* Priority (If MX) or TTL */}
                {recordType === 'MX' ? (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Priority
                    </label>
                    <input
                      type="number"
                      value={recordPriority}
                      onChange={(e) => setRecordPriority(Number(e.target.value))}
                      placeholder="10"
                      className="w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 font-mono text-slate-900 dark:text-white focus:outline-none"
                      required
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      TTL (Seconds)
                    </label>
                    <input
                      type="number"
                      value={recordTtl}
                      onChange={(e) => setRecordTtl(Number(e.target.value))}
                      placeholder="3600"
                      className="w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 font-mono text-slate-900 dark:text-white focus:outline-none"
                    />
                  </div>
                )}

                {/* Value / Points To */}
                <div className={recordType === 'MX' ? 'col-span-1 sm:col-span-1' : 'col-span-1 sm:col-span-1'}>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    TTL
                  </label>
                  <input
                    type="number"
                    value={recordTtl}
                    onChange={(e) => setRecordTtl(Number(e.target.value))}
                    className="w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 font-mono text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Value Input (Full width) */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Value / Points To / Content
                </label>
                <input
                  type="text"
                  value={recordValue}
                  onChange={(e) => setRecordValue(e.target.value)}
                  placeholder={
                    recordType === 'MX'
                      ? 'mx1.hostinger.com'
                      : recordType === 'TXT'
                      ? 'v=spf1 include:_spf.mail.hostinger.com ~all'
                      : recordType === 'CNAME'
                      ? 'mail.hostinger.com'
                      : 'IP address (e.g. 77.37.34.164)'
                  }
                  className="w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 font-mono text-xs text-slate-900 dark:text-white focus:outline-none"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddRecord(false)}
                  className="px-3 py-1.5 text-xs text-slate-500 font-bold hover:underline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingRecord}
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs transition shadow flex items-center gap-1.5 disabled:opacity-50"
                >
                  {addingRecord ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>Save Record to Hostinger</span>
                </button>
              </div>
            </form>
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
                Active on Hostinger
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              When your domain points to these nameservers, all DNS records added here apply to Hostinger automatically in real-time.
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

          {/* DNS Records Filter & Table */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-500" />
                Live Hostinger DNS Zone Records ({filteredRecords.length})
              </span>

              {/* Record Type Filters */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-xl text-[10px] font-bold">
                {['ALL', 'MX', 'TXT', 'CNAME', 'A'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setTypeFilter(f)}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      typeFilter === f
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm font-extrabold'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
                <RefreshCw className="w-6 h-6 animate-spin text-indigo-600" />
                <span className="text-xs">Fetching live DNS zone from Hostinger API...</span>
              </div>
            ) : filteredRecords.length === 0 ? (
              <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 text-xs text-slate-400">
                No DNS records found for filter &ldquo;{typeFilter}&rdquo;. Click &ldquo;+ Add DNS Record&rdquo; above to add one.
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-[#0c121e]">
                {filteredRecords.map((rec: any, idx: number) => (
                  <div key={idx} className="p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs hover:bg-slate-50/50 dark:hover:bg-[#0e1626]/50 transition">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-extrabold ${
                          rec.type === 'MX'
                            ? 'bg-purple-50 text-purple-700 dark:bg-purple-500/10 dark:text-purple-400'
                            : rec.type === 'TXT'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                            : rec.type === 'CNAME'
                            ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}>
                          {rec.type}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 text-xs">
                          Host: <strong className="text-slate-900 dark:text-white font-bold">{rec.name}</strong>
                        </span>
                        {rec.priority !== undefined && (
                          <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-mono font-bold">
                            Pri: {rec.priority}
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-all pt-0.5">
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
