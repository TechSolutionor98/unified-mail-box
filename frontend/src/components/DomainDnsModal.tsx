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
        if (result?.verified && result?.onboarded) {
          setSuccessMessage(result.message || `Domain ${selectedDomain} verified!`);
          await fetchDomainDns(selectedDomain);
        } else if (result?.verified) {
          setSuccessMessage(result.message || `DNS records detected on ${selectedDomain}!`);
        } else {
          setError(result.message || `DNS records not detected yet on ${selectedDomain}.`);
        }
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

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in-50 duration-150">
      <div className="w-full max-w-4xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header (Hostinger hPanel Style) */}
        <div className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-purple-600/25">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  DNS Configuration Table
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 dark:bg-purple-600/20 dark:text-purple-300 text-[10px] font-extrabold">
                  Business Email DNS
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All records needed to connect your domain in one unified table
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

        {/* Content Body - Single Page All Records */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Top Bar: Locked to Exact Domain + Status + Copy All */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3 w-full sm:w-auto flex-wrap">
              <div>
                <label className="block text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-0.5">
                  Domain
                </label>
                <span className="font-mono text-sm font-extrabold text-purple-600 dark:text-purple-400">
                  {selectedDomain || 'yourdomain.com'}
                </span>
              </div>

              {loading && !dnsData ? (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  Checking DNS...
                </span>
              ) : dnsData?.isConfigured ? (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25">
                  DNS Verified &amp; Connected
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300 border border-amber-200 dark:border-amber-500/25">
                  {hasAdminRecords ? 'Pending DNS Verification' : 'Waiting for Admin DNS'}
                </span>
              )}
            </div>

            {hasAdminRecords && (
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={handleCopyAllRecords}
                  disabled={loading && !dnsData}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-md shadow-purple-600/25 flex items-center gap-2 active:scale-95 disabled:opacity-50"
                >
                  {copiedAll ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                  <span>
                    {copiedAll
                      ? `All ${effectiveRecords.length} Record${effectiveRecords.length === 1 ? '' : 's'} Copied!`
                      : 'Copy All Records (1-Click)'}
                  </span>
                </button>
              </div>
            )}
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

          {dnsData?.dnsSource === 'HOSTINGER_LIVE' ? (
            <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 text-indigo-900 dark:text-indigo-200 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold">
                <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                Live Mail DNS Records Fetched Automatically from Mail Server (MX, SPF, DKIM, DMARC)
              </span>
              {typeof dnsData?.pendingCount === 'number' && dnsData.pendingCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 text-[10px] font-extrabold">
                  {dnsData.pendingCount} of {effectiveRecords.length} Remaining
                </span>
              )}
            </div>
          ) : dnsData?.adminProvidedDns ? (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2 font-bold">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  Official DNS Configuration Provided by Administrator
                </span>
                <span className="text-[10px] font-mono opacity-80">
                  {new Date(dnsData.adminProvidedDns.updatedAt).toLocaleString()}
                </span>
              </div>
              {dnsData.adminProvidedDns.adminNote && (
                <p className="text-[11px] leading-relaxed pl-5.5">
                  <strong>Admin Note:</strong> {dnsData.adminProvidedDns.adminNote}
                </p>
              )}
            </div>
          ) : null}

          {/* ========================================================================= */}
          {/* STEP 1: VERIFY DOMAIN DNS                                                 */}
          {/* ========================================================================= */}
          {loading && !dnsData ? (
            <div className="p-8 rounded-2xl bg-[#f8fafc] dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <RefreshCw className="w-5 h-5 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Loading DNS records for {selectedDomain}...
              </p>
            </div>
          ) : (
          <>
          <div className="space-y-3.5">
            {/* CARD 1: Open DNS management */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#f8fafc] dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
              <div className="flex items-start gap-3.5">
                <div className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                  1
                </div>
                <div className="space-y-1 flex-1">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Open DNS management
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Log in to your domain provider and open the DNS management for <strong className="text-slate-800 dark:text-slate-200 font-mono">{selectedDomain}</strong>.
                  </p>
                </div>
              </div>

              <div className="pl-10">
                <select
                  value={selectedRegistrar}
                  onChange={(e) => setSelectedRegistrar(e.target.value)}
                  className="w-full sm:w-60 bg-white dark:bg-[#0c121e] border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-purple-600 shadow-xs"
                >
                  {REGISTRAR_OPTIONS.map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* CARD 2: Add DNS records provided by Admin (or default TXT verification record) */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#f8fafc] dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-3.5 shadow-xs">
              <div className="flex items-start gap-3.5">
                <div className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                  2
                </div>
                <div className="space-y-1 flex-1">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {hasAdminRecords
                      ? `Add these DNS record${effectiveRecords.length === 1 ? '' : 's'} to your DNS settings`
                      : 'Waiting for Administrator DNS Records'}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {hasAdminRecords
                      ? `Head to the DNS record management area at your domain provider and add all records provided for ${selectedDomain} below:`
                      : `No DNS records have been sent by your administrator for ${selectedDomain} yet.`}
                  </p>
                </div>
              </div>

              {hasAdminRecords ? (
                <div className="pl-0 sm:pl-10">
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-[#0c121e] shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-900/50">
                            <th className="py-2.5 px-3">Type</th>
                            <th className="py-2.5 px-3">Host / Name</th>
                            <th className="py-2.5 px-3">Value / Points To</th>
                            <th className="py-2.5 px-3 text-center">Priority</th>
                            <th className="py-2.5 px-3 text-center">TTL</th>
                            <th className="py-2.5 px-3 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono text-[11px]">
                          {effectiveRecords.map((rec, idx) => (
                            <tr key={idx} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition group">
                              <td className="py-3 px-3">
                                <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                                  rec.type === 'MX'
                                    ? 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300'
                                    : rec.type === 'TXT'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                    : 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                                }`}>
                                  {rec.type}
                                </span>
                              </td>
                              <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                                <div className="inline-flex items-center gap-1.5">
                                  <span>{rec.name}</span>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(rec.name, `admin-name-${idx}`)}
                                    className="text-slate-400 hover:text-purple-600 p-1 rounded border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition"
                                    title="Copy Host"
                                  >
                                    {copiedKey === `admin-name-${idx}` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                              </td>
                              <td className="py-3 px-3 max-w-md break-all font-semibold text-slate-800 dark:text-slate-200">
                                <div className="inline-flex items-center gap-2 flex-wrap">
                                  <span>{rec.value}</span>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(rec.value, `admin-val-${idx}`)}
                                    className="px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 transition shrink-0"
                                    title="Copy Value"
                                  >
                                    {copiedKey === `admin-val-${idx}` ? (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-500" />
                                        <span className="text-emerald-600">Copied</span>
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
                              <td className="py-3 px-3 text-center text-slate-700 dark:text-slate-300 font-bold">
                                {rec.priority !== null && rec.priority !== undefined ? rec.priority : '-'}
                              </td>
                              <td className="py-3 px-3 text-center text-slate-500">
                                {rec.ttl}
                              </td>
                              <td className="py-3 px-3 text-center">
                                {rec.status === 'ACTIVE' ? (
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25">
                                    Active
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300 border border-amber-200 dark:border-amber-500/25">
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
                </div>
              ) : (
                <div className="pl-0 sm:pl-10">
                  <div className="p-4 rounded-xl border border-dashed border-amber-300 dark:border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                    Once the administrator configures <strong className="font-mono">{selectedDomain}</strong> and sends your DNS records, they will appear right here and you will also get an email &amp; website notification.
                  </div>
                </div>
              )}
            </div>

            {/* CARD 3: Wait 5-15 minutes */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#f8fafc] dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-start gap-3.5">
                <div className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                  3
                </div>
                <div className="space-y-0.5 flex-1">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Wait 5–15 minutes
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    After adding the record, the changes usually take <strong>5–15 minutes</strong> to sync. Rarely, it can take up to 24 hours.
                  </p>
                  {cooldownSeconds > 0 && (
                    <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 pt-0.5">
                      <Clock className="w-3 h-3" />
                      <span>Next status check available in {cooldownSeconds}s</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Check status button with 60s countdown */}
              <button
                type="button"
                onClick={handleVerifyNameservers}
                disabled={verifyingNs || cooldownSeconds > 0 || !selectedDomain || !hasAdminRecords}
                className="px-5 py-2.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-white text-xs font-bold transition shadow-xs flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed shrink-0"
              >
                {verifyingNs ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Checking...</span>
                  </>
                ) : cooldownSeconds > 0 ? (
                  <>
                    <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span className="font-mono tabular-nums">Check status ({cooldownSeconds}s)</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Check status</span>
                  </>
                )}
              </button>
            </div>

            {/* Feedback alert if check status was pressed */}
            {nsVerifyResult && (
              <div className={`p-3 rounded-xl text-xs font-semibold border ${
                nsVerifyResult.verified
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
              }`}>
                <div className="flex items-center gap-2">
                  {nsVerifyResult.verified ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />}
                  <span>{nsVerifyResult.message}</span>
                </div>
              </div>
            )}
          </div>
          </>
          )}

        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] flex items-center justify-between shrink-0">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Mail servers take 5-30 minutes to detect updated DNS records globally.
          </p>
          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
