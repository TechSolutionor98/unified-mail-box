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
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Info
} from 'lucide-react';
import { api } from '@/lib/api';

interface DomainDnsModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDomain?: string;
  domainsList?: string[];
}

interface StandardDnsRecord {
  type: 'MX' | 'TXT' | 'CNAME' | 'A';
  name: string;
  value: string;
  priority: number | null;
  ttl: number;
  required: boolean;
  label: string;
  description: string;
}

const STANDARD_HOSTINGER_RECORDS: StandardDnsRecord[] = [
  {
    type: 'MX',
    name: '@',
    value: 'mx1.hostinger.com',
    priority: 5,
    ttl: 3600,
    required: true,
    label: 'Primary MX',
    description: 'Required: Routes incoming emails to Hostinger'
  },
  {
    type: 'MX',
    name: '@',
    value: 'mx2.hostinger.com',
    priority: 10,
    ttl: 3600,
    required: true,
    label: 'Secondary MX',
    description: 'Required: Backup mail exchange routing'
  },
  {
    type: 'TXT',
    name: '@',
    value: 'v=spf1 include:_spf.mail.hostinger.com ~all',
    priority: null,
    ttl: 3600,
    required: true,
    label: 'SPF Record',
    description: 'Required: Authorizes Hostinger to send emails without bouncing'
  },
  {
    type: 'CNAME',
    name: 'hostingermail-a._domainkey',
    value: 'hostingermail-a.dkim.mail.hostinger.com.',
    priority: null,
    ttl: 3600,
    required: false,
    label: 'DKIM Deliverability',
    description: 'Select Type CNAME (no spaces). Optional for initial testing'
  },
  {
    type: 'TXT',
    name: '_dmarc',
    value: 'v=DMARC1; p=none;',
    priority: null,
    ttl: 3600,
    required: false,
    label: 'DMARC Policy',
    description: 'Anti-phishing security policy (Optional)'
  }
];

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
  const [copiedAll, setCopiedAll] = useState(false);
  const [verifyingNs, setVerifyingNs] = useState(false);
  const [nsVerifyResult, setNsVerifyResult] = useState<any>(null);

  // Add DNS Record Form State
  const [showAddRecord, setShowAddRecord] = useState(false);
  const [recordType, setRecordType] = useState<'MX' | 'TXT' | 'CNAME' | 'A'>('MX');
  const [recordName, setRecordName] = useState('@');
  const [recordValue, setRecordValue] = useState('');
  const [recordPriority, setRecordPriority] = useState<number>(10);
  const [recordTtl, setRecordTtl] = useState<number>(3600);
  const [addingRecord, setAddingRecord] = useState(false);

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

  const handleCopyAllRecords = () => {
    const text = [
      `=== HOSTINGER EMAIL DNS CONFIGURATION FOR ${selectedDomain.toUpperCase()} ===`,
      `Add these records in your domain registrar's DNS Management (GoDaddy, Namecheap, Cloudflare, etc.):`,
      '',
      '1. Primary MX Record (Required)',
      'Type: MX',
      'Name/Host: @',
      'Points To/Value: mx1.hostinger.com',
      'Priority: 5',
      'TTL: 3600',
      '',
      '2. Secondary MX Record (Required)',
      'Type: MX',
      'Name/Host: @',
      'Points To/Value: mx2.hostinger.com',
      'Priority: 10',
      'TTL: 3600',
      '',
      '3. SPF Record (Required)',
      'Type: TXT',
      'Name/Host: @',
      'Points To/Value: v=spf1 include:_spf.mail.hostinger.com ~all',
      'TTL: 3600',
      '',
      '4. DKIM Record (Recommended - Choose Type: CNAME)',
      'Type: CNAME',
      'Name/Host: hostingermail-a._domainkey',
      'Points To/Value: hostingermail-a.dkim.mail.hostinger.com.',
      'TTL: 3600',
      '',
      '5. DMARC Record (Recommended)',
      'Type: TXT',
      'Name/Host: _dmarc',
      'Points To/Value: v=DMARC1; p=none;',
      'TTL: 3600'
    ].join('\n');

    navigator.clipboard.writeText(text);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2500);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSyncHostinger = async () => {
    if (!selectedDomain) return;
    setSyncing(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await api.post('/hostinger/sync-dns', { domain: selectedDomain.trim() });
      if (res.data?.success) {
        setSuccessMessage(`Hostinger Mail DNS successfully synchronized for ${selectedDomain}!`);
        await fetchDomainDns(selectedDomain);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to sync DNS records to Hostinger.');
    } finally {
      setSyncing(false);
      setTimeout(() => setSuccessMessage(null), 5000);
    }
  };

  const handleVerifyNameservers = async () => {
    if (!selectedDomain) return;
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
          setSuccessMessage(result.message || `Domain ${selectedDomain} verified & connected to Hostinger!`);
          await fetchDomainDns(selectedDomain);
        } else if (result?.verified) {
          setSuccessMessage(result.message || `Hostinger nameservers detected on ${selectedDomain}!`);
        } else {
          setError(result.message || `Domain ${selectedDomain} nameservers do not point to Hostinger yet.`);
        }
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.response?.data?.message || 'Nameserver check failed.');
    } finally {
      setVerifyingNs(false);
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
                  Hostinger Mail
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
          {/* Top Control Bar: Domain Selector + Big Copy All Button */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div>
                <label className="block text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-1">
                  Selected Domain
                </label>
                {domainsList.length > 1 ? (
                  <select
                    value={selectedDomain}
                    onChange={(e) => setSelectedDomain(e.target.value)}
                    className="bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-purple-600 shadow-sm font-mono cursor-pointer"
                  >
                    {domainsList.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="font-mono text-sm font-extrabold text-purple-600 dark:text-purple-400">
                    {selectedDomain || 'yourdomain.com'}
                  </span>
                )}
              </div>

              {dnsData?.isExternalDomain ? (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300 border border-amber-200 dark:border-amber-500/25">
                  External Domain (Registrar DNS)
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25">
                  Hostinger Cloud Connected
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              {/* Big 1-Click Copy All Records Button */}
              <button
                type="button"
                onClick={handleCopyAllRecords}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-md shadow-purple-600/25 flex items-center gap-2 active:scale-95"
              >
                {copiedAll ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                <span>{copiedAll ? 'All 5 Records Copied!' : '📋 Copy All Records (1-Click)'}</span>
              </button>

              <button
                type="button"
                onClick={handleSyncHostinger}
                disabled={syncing || !selectedDomain}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                title="If this domain is on Hostinger, push DNS zone automatically"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'Syncing...' : 'Auto-Sync'}</span>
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

          {/* ========================================================================= */}
          {/* METHOD 1: POINT NAMESERVERS (RECOMMENDED - 1-CLICK AUTOMATED SETUP)       */}
          {/* ========================================================================= */}
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-purple-500/10 via-indigo-500/5 to-transparent border-2 border-purple-200 dark:border-purple-500/30 space-y-3.5 shadow-sm">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-purple-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Point Nameservers (1-Click Auto Setup)</span>
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                      ★ Recommended
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Replace existing nameservers at your domain registrar (GoDaddy, Namecheap, etc.) with these two:
                  </p>
                </div>
              </div>

              {/* Verify Nameservers Button */}
              <button
                type="button"
                onClick={handleVerifyNameservers}
                disabled={verifyingNs || !selectedDomain}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-md shadow-purple-600/25 flex items-center justify-center gap-2 disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${verifyingNs ? 'animate-spin' : ''}`} />
                <span>{verifyingNs ? 'Checking DNS...' : '⚡ Verify & Auto-Activate'}</span>
              </button>
            </div>

            {/* Nameservers Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-xs">
              {(dnsData?.nameservers || ['ns1.dns-parking.com', 'ns2.dns-parking.com']).map((ns: string, idx: number) => (
                <div
                  key={ns}
                  className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-[10px] font-bold flex items-center justify-center">
                      NS{idx + 1}
                    </span>
                    <span className="text-slate-800 dark:text-slate-200 font-bold">{ns}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(ns, `ns-${idx}`)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-purple-600 transition"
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

            {/* Live Nameservers Feedback */}
            {nsVerifyResult && (
              <div className={`p-3 rounded-xl text-xs font-medium border ${
                nsVerifyResult.verified
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
              }`}>
                <div className="flex items-center gap-2 font-bold mb-1">
                  {nsVerifyResult.verified ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertCircle className="w-4 h-4 text-amber-600" />}
                  <span>{nsVerifyResult.verified ? 'Nameservers Pointing to Hostinger!' : 'Current Nameservers Detected:'}</span>
                </div>
                <div className="font-mono text-[11px] pl-6 space-y-0.5">
                  {nsVerifyResult.currentNameservers && nsVerifyResult.currentNameservers.length > 0 ? (
                    nsVerifyResult.currentNameservers.map((ns: string) => <div key={ns}>• {ns}</div>)
                  ) : (
                    <div>• None (Domain not yet pointed or propagation pending)</div>
                  )}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed pl-6">{nsVerifyResult.message}</p>
              </div>
            )}
          </div>

          {/* Section Divider */}
          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
            <span className="flex-shrink mx-4 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
              OR Method 2: Manual DNS Records (MX &amp; SPF)
            </span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
          </div>

          {/* Critical Registrar Troubleshooting Callout */}
          <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/25 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-extrabold text-amber-900 dark:text-amber-200">
              <Info className="w-4 h-4 text-amber-600 shrink-0" />
              <span>How to add manual records in GoDaddy, Namecheap, Cloudflare, etc.:</span>
            </div>
            <ul className="space-y-1 text-[11px] text-amber-800 dark:text-amber-300 list-disc list-inside leading-relaxed pl-1">
              <li>
                <strong>Fast Setup:</strong> Adding the <strong>3 Required records (MX 1, MX 2, SPF)</strong> below is 100% sufficient to start sending &amp; receiving emails!
              </li>
              <li>
                <strong>Important for DKIM:</strong> If your registrar shows an error on <code className="font-mono bg-white dark:bg-slate-900 px-1 py-0.5 rounded text-amber-900 dark:text-amber-200">hostingermail-a._domainkey</code>: Ensure you choose <strong>Type: CNAME</strong> in the dropdown (NOT A, NOT MX), and ensure there is <strong>NO SPACE</strong> in the host.
              </li>
              <li>
                <strong>Host/Name:</strong> In registrars that auto-append your domain (like Namecheap), only type <code className="font-mono bg-white dark:bg-slate-900 px-1 py-0.5 rounded">@</code> for MX/SPF, and <code className="font-mono bg-white dark:bg-slate-900 px-1 py-0.5 rounded">hostingermail-a._domainkey</code> for DKIM.
              </li>
            </ul>
          </div>

          {/* ========================================================================= */}
          {/* THE UNIFIED HOSTINGER HPANEL-IDENTICAL TABLE                              */}
          {/* ========================================================================= */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <Layers className="w-4 h-4 text-purple-600" />
                DNS Records Table ({STANDARD_HOSTINGER_RECORDS.length} Records)
              </h4>
              <span className="text-[11px] text-slate-500">
                Click any cell or button to copy
              </span>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-[#0c121e] shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-[#090d16] border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Name / Host</th>
                      <th className="py-3 px-4">Points To / Value</th>
                      <th className="py-3 px-3 text-center">Priority</th>
                      <th className="py-3 px-3 text-center">TTL</th>
                      <th className="py-3 px-3 text-center">Requirement</th>
                      <th className="py-3 px-4 text-right">Copy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono text-[11px]">
                    {STANDARD_HOSTINGER_RECORDS.map((rec, idx) => (
                      <tr
                        key={idx}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition group"
                      >
                        {/* Type */}
                        <td className="py-3 px-4">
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

                        {/* Name / Host */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {rec.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(rec.name, `name-${idx}`)}
                              className="text-slate-400 hover:text-purple-600 p-1 rounded opacity-0 group-hover:opacity-100 transition"
                              title="Copy Host"
                            >
                              {copiedKey === `name-${idx}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                        </td>

                        {/* Value / Points To */}
                        <td className="py-3 px-4 max-w-xs break-all">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {rec.value}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(rec.value, `val-${idx}`)}
                              className="text-slate-400 hover:text-purple-600 p-1 rounded shrink-0 opacity-0 group-hover:opacity-100 transition"
                              title="Copy Value"
                            >
                              {copiedKey === `val-${idx}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                        </td>

                        {/* Priority */}
                        <td className="py-3 px-3 text-center text-slate-700 dark:text-slate-300 font-bold">
                          {rec.priority !== null ? rec.priority : '-'}
                        </td>

                        {/* TTL */}
                        <td className="py-3 px-3 text-center text-slate-500">
                          {rec.ttl}
                        </td>

                        {/* Requirement Badge */}
                        <td className="py-3 px-3 text-center">
                          {rec.required ? (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25">
                              Required
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                              Recommended
                            </span>
                          )}
                        </td>

                        {/* Copy Action */}
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => copyToClipboard(rec.value, `row-${idx}`)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 transition"
                          >
                            {copiedKey === `row-${idx}` ? (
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
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] flex items-center justify-between shrink-0">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Hostinger mail servers take 5-30 minutes to detect updated MX records globally.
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
