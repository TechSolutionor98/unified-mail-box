'use client';

import React, { useState, useEffect, useMemo } from 'react';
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
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Info,
  Clock
} from 'lucide-react';
import { api } from '@/lib/api';

interface DomainDnsModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDomain?: string;
  domainsList?: string[];
}

interface StandardDnsRecord {
  type: 'MX' | 'TXT' | 'CNAME' | 'A' | 'NS';
  name: string;
  value: string;
  priority: number | null;
  ttl: number;
  required: boolean;
  label: string;
  description: string;
  status?: 'ACTIVE' | 'PENDING';
}

const REGISTRAR_OPTIONS = ['Other', 'GoDaddy', 'Namecheap', 'Spaceship', 'Cloudflare'];
const CHECK_COOLDOWN_SECONDS = 60;

export const DomainDnsModal: React.FC<DomainDnsModalProps> = ({
  isOpen,
  onClose,
  defaultDomain
}) => {
  const selectedDomain = (defaultDomain || '').trim().toLowerCase();
  const [loading, setLoading] = useState(false);
  const [dnsData, setDnsData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [verifyingNs, setVerifyingNs] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [nsVerifyResult, setNsVerifyResult] = useState<any>(null);
  const [selectedRegistrar, setSelectedRegistrar] = useState<string>('Other');

  const cooldownStorageKey = selectedDomain ? `dns_check_cooldown_${selectedDomain}` : '';

  // Restore active 60s countdown for this domain & fetch DNS status
  useEffect(() => {
    if (isOpen && selectedDomain) {
      setDnsData(null);
      setNsVerifyResult(null);
      setError(null);
      setSuccessMessage(null);
      if (typeof window !== 'undefined' && cooldownStorageKey) {
        const storedUntil = Number(localStorage.getItem(cooldownStorageKey) || '0');
        const remaining = storedUntil > Date.now() ? Math.ceil((storedUntil - Date.now()) / 1000) : 0;
        setCooldownSeconds(remaining);
      } else {
        setCooldownSeconds(0);
      }
      fetchDomainDns(selectedDomain);
    }
  }, [isOpen, selectedDomain]);

  // Tick down the 60s cooldown timer every second
  useEffect(() => {
    if (!isOpen || cooldownSeconds <= 0) return;

    const timer = setInterval(() => {
      if (typeof window !== 'undefined' && cooldownStorageKey) {
        const storedUntil = Number(localStorage.getItem(cooldownStorageKey) || '0');
        const remaining = storedUntil > Date.now() ? Math.ceil((storedUntil - Date.now()) / 1000) : 0;
        setCooldownSeconds(remaining);
        if (remaining <= 0) {
          localStorage.removeItem(cooldownStorageKey);
        }
      } else {
        setCooldownSeconds((prev) => Math.max(0, prev - 1));
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [isOpen, cooldownSeconds > 0, cooldownStorageKey]);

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

  const effectiveRecords: StandardDnsRecord[] = useMemo(() => {
    if (Array.isArray(dnsData?.records) && dnsData.records.length > 0) {
      return dnsData.records.map((r: any) => ({
        type: r.type || 'TXT',
        name: r.name || '@',
        value: r.value || '',
        priority: r.priority ?? null,
        ttl: r.ttl || 3600,
        required: r.required !== undefined ? Boolean(r.required) : true,
        label: r.label || r.type,
        description: '',
        status: r.status === 'ACTIVE' ? 'ACTIVE' : 'PENDING'
      }));
    }
    const raw = dnsData?.adminProvidedDns?.records;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((r: any) => ({
        type: r.type || 'TXT',
        name: r.name || '@',
        value: r.value || '',
        priority: r.priority ?? null,
        ttl: r.ttl || 3600,
        required: r.required !== undefined ? Boolean(r.required) : true,
        label: r.label || r.type,
        description: '',
        status: 'PENDING'
      }));
    }
    const txt = (dnsData?.adminProvidedDns?.verificationTxt || '').trim();
    if (txt) {
      return [
        {
          type: 'TXT',
          name: dnsData?.adminProvidedDns?.verificationHost || '@',
          value: txt,
          priority: null,
          ttl: 3600,
          required: true,
          label: 'TXT Verification',
          description: '',
          status: 'PENDING'
        }
      ];
    }
    return [];
  }, [dnsData]);

  const hasAdminRecords = effectiveRecords.length > 0;

  const handleCopyAllRecords = () => {
    if (!hasAdminRecords) return;
    const lines = [
      `=== EMAIL DNS CONFIGURATION FOR ${selectedDomain.toUpperCase()} ===`,
      `Add these records in your domain registrar's DNS Management (GoDaddy, Namecheap, Spaceship, Cloudflare, etc.):`,
      ''
    ];
    effectiveRecords.forEach((rec, i) => {
      lines.push(
        `${i + 1}. ${rec.label || rec.type}`,
        `Type: ${rec.type}`,
        `Name/Host: ${rec.name}`,
        `Points To/Value: ${rec.value}`,
        ...(rec.priority !== null && rec.priority !== undefined ? [`Priority: ${rec.priority}`] : []),
        `TTL: ${rec.ttl || 3600}`,
        ''
      );
    });

    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2500);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleVerifyNameservers = async () => {
    if (!selectedDomain || verifyingNs || cooldownSeconds > 0) return;
    setVerifyingNs(true);
    setError(null);
    setSuccessMessage(null);
    setNsVerifyResult(null);

    try {
      const res = await api.post('/hostinger/verify-and-onboard', {
        domain: selectedDomain.trim()
      });
      if (res.data?.success) {
        const result = res.data.data;
        setNsVerifyResult(result);
        if (result?.verified) {
          setSuccessMessage(result.message || `All DNS records verified for ${selectedDomain}!`);
        }
        await fetchDomainDns(selectedDomain);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.response?.data?.message || 'DNS verification check failed.');
    } finally {
      const until = Date.now() + CHECK_COOLDOWN_SECONDS * 1000;
      if (typeof window !== 'undefined' && cooldownStorageKey) {
        localStorage.setItem(cooldownStorageKey, String(until));
      }
      setCooldownSeconds(CHECK_COOLDOWN_SECONDS);
      setVerifyingNs(false);
    }
  };

  if (!isOpen) return null;

  const activeCount = effectiveRecords.filter((r) => r.status === 'ACTIVE').length;
  const pendingCount = effectiveRecords.length - activeCount;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-slate-50 dark:bg-[#070a13] border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* THEMED HERO HEADER (Matches Unified Mail Hub Purple-Indigo Dark Gradient) */}
        <div className="px-6 py-5 bg-gradient-to-br from-purple-900 via-indigo-950 to-slate-950 text-white relative overflow-hidden shrink-0 border-b border-indigo-500/20">
          <div className="absolute -top-12 -right-12 w-64 h-64 bg-purple-500/20 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 text-white flex items-center justify-center shadow-lg shadow-purple-500/30 shrink-0">
                <Globe className="w-5 h-5" />
              </div>

              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/30 text-purple-200 text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Business Email DNS
                  </span>
                  {loading && !dnsData ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-indigo-200">
                      Checking DNS...
                    </span>
                  ) : dnsData?.isConfigured ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> DNS Verified &amp; Connected
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                      {hasAdminRecords ? `${pendingCount} Pending Verification` : 'Waiting for Admin DNS'}
                    </span>
                  )}
                </div>

                <h3 className="font-mono font-extrabold text-lg sm:text-xl tracking-tight text-white truncate">
                  {selectedDomain || 'yourdomain.com'}
                </h3>
                <p className="text-[11px] text-indigo-200/80">
                  Add these DNS records at your domain registrar to connect email delivery cleanly.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {hasAdminRecords && (
                <button
                  type="button"
                  onClick={handleCopyAllRecords}
                  disabled={loading && !dnsData}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-violet-500 hover:from-indigo-400 hover:to-violet-400 text-white text-xs font-extrabold transition shadow-lg shadow-purple-600/30 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                >
                  {copiedAll ? <Check className="w-4 h-4 text-emerald-200" /> : <Copy className="w-4 h-4" />}
                  <span>
                    {copiedAll
                      ? `Copied All ${effectiveRecords.length}`
                      : 'Copy All Records'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-indigo-100 hover:text-white transition"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* BODY */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {/* Request / Network Error (non-verification API failure) */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed font-medium">{error}</div>
            </div>
          )}

          {successMessage && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-300 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <div className="leading-relaxed font-bold">{successMessage}</div>
            </div>
          )}

          {/* Source & Progress Strip */}
          {dnsData?.dnsSource === 'HOSTINGER_LIVE' ? (
            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0c121e] border border-indigo-200/80 dark:border-indigo-500/25 flex flex-wrap items-center justify-between gap-2 shadow-xs">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <span className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5" />
                </span>
                Live Mail DNS Fetched Automatically (MX, SPF, DKIM, DMARC)
              </span>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                  {activeCount}/{effectiveRecords.length} Active
                </span>
                {pendingCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                    {pendingCount} Remaining
                  </span>
                )}
              </div>
            </div>
          ) : dnsData?.adminProvidedDns ? (
            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0c121e] border border-emerald-200/80 dark:border-emerald-500/30 text-xs space-y-1 shadow-xs">
              <div className="flex items-center justify-between gap-2 font-bold text-emerald-800 dark:text-emerald-200">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  Official DNS Configuration Provided by Administrator
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {new Date(dnsData.adminProvidedDns.updatedAt).toLocaleString()}
                </span>
              </div>
              {dnsData.adminProvidedDns.adminNote && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed pl-5.5">
                  <strong>Admin Note:</strong> {dnsData.adminProvidedDns.adminNote}
                </p>
              )}
            </div>
          ) : null}

          {loading && !dnsData ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 text-center space-y-2.5 shadow-xs">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Fetching live DNS records for {selectedDomain}...
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* STEP 1 */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-start gap-3.5">
                  <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-sm">
                    1
                  </div>
                  <div className="space-y-0.5">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Open DNS management
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Log in to your registrar and open DNS settings for <strong className="text-indigo-600 dark:text-indigo-400 font-mono">{selectedDomain}</strong>.
                    </p>
                  </div>
                </div>

                <select
                  value={selectedRegistrar}
                  onChange={(e) => setSelectedRegistrar(e.target.value)}
                  className="w-full sm:w-52 bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-indigo-500 shadow-xs shrink-0"
                >
                  {REGISTRAR_OPTIONS.map((reg) => (
                    <option key={reg} value={reg}>
                      Registrar: {reg}
                    </option>
                  ))}
                </select>
              </div>

              {/* STEP 2 */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 space-y-3.5 shadow-xs">
                <div className="flex items-start gap-3.5">
                  <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-sm">
                    2
                  </div>
                  <div className="space-y-0.5 flex-1">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {hasAdminRecords
                        ? `Add these ${effectiveRecords.length} DNS record${effectiveRecords.length === 1 ? '' : 's'} to your DNS settings`
                        : 'Waiting for Administrator DNS Records'}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {hasAdminRecords
                        ? `Copy each record below into your registrar's DNS zone for ${selectedDomain}:`
                        : `No DNS records have been published for ${selectedDomain} yet.`}
                    </p>
                  </div>
                </div>

                {hasAdminRecords ? (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-slate-50/40 dark:bg-[#070b14] shadow-inner">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100/70 dark:bg-[#090d16]">
                            <th className="py-2.5 px-3.5 whitespace-nowrap">Type</th>
                            <th className="py-2.5 px-3.5 whitespace-nowrap">Host / Name</th>
                            <th className="py-2.5 px-3.5">Value / Points To</th>
                            <th className="py-2.5 px-3 text-center whitespace-nowrap">Priority</th>
                            <th className="py-2.5 px-3 text-center whitespace-nowrap">TTL</th>
                            <th className="py-2.5 px-3.5 text-center whitespace-nowrap">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono text-[11px] bg-white dark:bg-[#0c121e]">
                          {effectiveRecords.map((rec, idx) => (
                            <tr key={idx} className="hover:bg-indigo-50/35 dark:hover:bg-indigo-500/5 transition">
                              <td className="py-3 px-3.5 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-md font-extrabold text-[10px] ${
                                    rec.type === 'MX'
                                      ? 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300'
                                      : rec.type === 'TXT'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                      : rec.type === 'NS'
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                      : 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                                  }`}
                                >
                                  {rec.type}
                                </span>
                              </td>

                              <td className="py-3 px-3.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <span>{rec.name}</span>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(rec.name, `admin-name-${idx}`)}
                                    className="text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                                    title="Copy Host"
                                  >
                                    {copiedKey === `admin-name-${idx}` ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </td>

                              <td className="py-3 px-3.5 min-w-[260px]">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800 dark:text-slate-200 break-all">
                                    {rec.value}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(rec.value, `admin-val-${idx}`)}
                                    className={`px-2.5 py-1 rounded-lg border text-[10px] font-sans font-bold inline-flex items-center gap-1 transition shrink-0 ${
                                      copiedKey === `admin-val-${idx}`
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-indigo-300 hover:bg-indigo-50/70 dark:hover:bg-indigo-500/15 text-slate-700 dark:text-slate-300'
                                    }`}
                                    title="Copy Value"
                                  >
                                    {copiedKey === `admin-val-${idx}` ? (
                                      <>
                                        <Check className="w-3 h-3" />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </td>

                              <td className="py-3 px-3 text-center text-slate-700 dark:text-slate-300 font-bold whitespace-nowrap">
                                {rec.priority !== null && rec.priority !== undefined ? rec.priority : '-'}
                              </td>

                              <td className="py-3 px-3 text-center text-slate-500 whitespace-nowrap">
                                {rec.ttl}
                              </td>

                              <td className="py-3 px-3.5 text-center whitespace-nowrap">
                                {rec.status === 'ACTIVE' ? (
                                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-sans font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                                    Active
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-sans font-extrabold bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                                    Pending
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl border border-dashed border-amber-300 dark:border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                    Once <strong className="font-mono">{selectedDomain}</strong> is added to the mail server or DNS instructions are sent by your administrator, they will appear right here automatically.
                  </div>
                )}
              </div>

              {/* STEP 3 */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-start gap-3.5">
                  <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-sm">
                    3
                  </div>
                  <div className="space-y-0.5 flex-1">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Wait 5–15 minutes &amp; verify
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      After saving these records at your registrar, changes usually take <strong>5–15 minutes</strong> to propagate globally.
                    </p>
                    {cooldownSeconds > 0 && (
                      <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 pt-0.5 tabular-nums">
                        <Clock className="w-3 h-3" />
                        <span>Next live status check available in {cooldownSeconds}s</span>
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleVerifyNameservers}
                  disabled={verifyingNs || cooldownSeconds > 0 || !selectedDomain || !hasAdminRecords}
                  className={`px-5 py-2.5 rounded-xl text-xs font-extrabold transition flex items-center gap-2 shrink-0 ${
                    cooldownSeconds > 0 || !hasAdminRecords
                      ? 'border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 cursor-not-allowed opacity-85'
                      : 'bg-gradient-to-r from-indigo-600 via-purple-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-md shadow-indigo-600/25 active:scale-95'
                  }`}
                >
                  {verifyingNs ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Checking DNS...</span>
                    </>
                  ) : cooldownSeconds > 0 ? (
                    <>
                      <Clock className="w-3.5 h-3.5" />
                      <span className="font-mono tabular-nums">Check status ({cooldownSeconds}s)</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Check Status</span>
                    </>
                  )}
                </button>
              </div>

              {/* Single clean verification status feedback (never duplicates top error) */}
              {nsVerifyResult && (
                <div
                  className={`p-3.5 rounded-2xl text-xs border flex items-start gap-2.5 ${
                    nsVerifyResult.verified
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                      : 'bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200 border-amber-200 dark:border-amber-500/30'
                  }`}
                >
                  {nsVerifyResult.verified ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5 leading-relaxed">
                    <p className="font-extrabold">
                      {nsVerifyResult.verified
                        ? `All DNS records verified on ${selectedDomain}!`
                        : `${pendingCount > 0 ? pendingCount : 'Some'} DNS record${pendingCount === 1 ? ' is' : 's are'} still pending propagation on ${selectedDomain}`}
                    </p>
                    {!nsVerifyResult.verified && (
                      <p className="text-[11px] opacity-90">
                        Each missing record is marked <strong>Pending</strong> in the table above. Make sure you added them in your registrar and try again when the countdown finishes.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16] flex items-center justify-between shrink-0">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            DNS updates usually take 5–30 minutes to propagate across global resolvers.
          </p>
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
