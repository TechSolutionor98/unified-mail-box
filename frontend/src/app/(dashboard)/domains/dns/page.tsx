'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { api } from '@/lib/api';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  Globe
} from 'lucide-react';

interface DnsRecord {
  name: string;
  type: string;
  ttl: number | null;
  content: string;
}

const RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SRV', 'CAA', 'ALIAS'];
const inputClass =
  'w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:border-indigo-500 transition';
const labelClass = 'block text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mb-1.5';

/**
 * DNS manager for one domain — records are read/written at Hostinger via
 * its DNS API. Works only when the domain's DNS zone is at Hostinger;
 * otherwise Hostinger's error is shown as-is.
 */
export default function DnsManagerPage() {
  const [domain, setDomain] = useState('');
  const [records, setRecords] = useState<DnsRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({ name: '@', type: 'TXT', content: '', ttl: '3600' });
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [editContent, setEditContent] = useState('');

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 8000);
  };

  useEffect(() => {
    const param = (new URLSearchParams(window.location.search).get('domain') || '').toLowerCase();
    setDomain(param);
    if (!param) {
      setLoading(false);
      setLoadError('No domain selected. Go back to Domains and click Manage DNS on a domain.');
      return;
    }
    (async () => {
      try {
        const res = await api.get('/accounts/dns-records', { params: { domain: param } });
        setRecords(Array.isArray(res.data?.data?.records) ? res.data.data.records : []);
      } catch (err: any) {
        setLoadError(err.response?.data?.error || err.message || 'Failed to load DNS records');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const applyResult = (res: any, message: string) => {
    setRecords(Array.isArray(res.data?.data?.records) ? res.data.data.records : []);
    showFeedback('success', message);
  };

  const handleAdd = async () => {
    if (!form.content.trim()) {
      showFeedback('error', 'Record value likho pehle.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post('/accounts/dns-records', {
        domain,
        name: form.name.trim() || '@',
        type: form.type,
        content: form.content.trim(),
        ttl: parseInt(form.ttl, 10) || undefined
      });
      applyResult(res, 'DNS record add ho gaya. Changes ko internet par phailne mein kuch time lag sakta hai.');
      setForm({ ...form, content: '' });
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Record add nahi hua');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (record: DnsRecord) => {
    if (!editContent.trim() || editContent.trim() === record.content) {
      setEditing(null);
      return;
    }
    setBusy(true);
    try {
      const res = await api.patch('/accounts/dns-records', {
        domain,
        name: record.name,
        type: record.type,
        content: record.content,
        newContent: editContent.trim()
      });
      applyResult(res, 'DNS record update ho gaya.');
      setEditing(null);
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Record update nahi hua');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (record: DnsRecord) => {
    if (!window.confirm(`Delete this ${record.type} record?\n${record.name} → ${record.content}`)) return;
    setBusy(true);
    try {
      const res = await api.delete('/accounts/dns-records', {
        data: { domain, name: record.name, type: record.type, content: record.content }
      });
      applyResult(res, 'DNS record delete ho gaya.');
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Record delete nahi hua');
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardShell>
      <div className="max-w-5xl mx-auto animate-fade-in">
        <div className="flex items-center gap-4 mb-3">
          <Link href="/inbox" className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Emails
          </Link>
          <Link href="/domains" className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-500 dark:text-slate-400 hover:underline">
            <Globe className="w-3.5 h-3.5" /> Domains
          </Link>
        </div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          DNS Records
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2">
          <Globe className="w-4 h-4 text-indigo-500" />
          <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{domain || '—'}</span>
          <span>— records Hostinger se live aate hain, yahin se add / edit / delete karo.</span>
        </p>

        {feedback && (
          <div
            role="alert"
            className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-2rem)] max-w-lg shadow-2xl animate-pop flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold ${
              feedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950 border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : loadError ? (
          <div className="mt-6 rounded-3xl bg-white dark:bg-[#0c121e] border border-rose-200 dark:border-rose-500/30 p-6 animate-rise">
            <p className="flex items-start gap-2.5 text-sm font-semibold text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{loadError}</span>
            </p>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              DNS manager sirf un domains par chalta hai jin ki DNS Hostinger ke paas ho (domain
              Hostinger par registered ho ya nameservers Hostinger ki taraf hon). Agar is domain ki
              DNS kahin aur hai to records wahi dalne honge jahan domain registered hai.
            </p>
          </div>
        ) : (
          <>
            {/* Add record */}
            <div className="mt-6 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm p-5 animate-rise">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                Add DNS Record
              </p>
              <div className="mt-4 grid grid-cols-2 lg:grid-cols-[1fr_140px_2fr_110px_auto] gap-3 items-end">
                <div>
                  <label className={labelClass}>Name</label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="@ ya www"
                    className={inputClass}
                  />
                </div>
                <div className="relative">
                  <label className={labelClass}>Type</label>
                  <button
                    type="button"
                    onClick={() => setTypeMenuOpen((v) => !v)}
                    aria-expanded={typeMenuOpen}
                    className="w-full flex items-center justify-between px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-extrabold text-slate-800 dark:text-slate-100 hover:border-indigo-300 transition"
                  >
                    {form.type}
                    <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${typeMenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {typeMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setTypeMenuOpen(false)} />
                      <div className="animate-pop absolute left-0 top-full mt-2 z-50 w-full rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl p-1.5 max-h-64 overflow-y-auto">
                        {RECORD_TYPES.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => {
                              setForm({ ...form, type: t });
                              setTypeMenuOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-left text-xs font-extrabold transition ${
                              t === form.type
                                ? 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <div className="col-span-2 lg:col-span-1">
                  <label className={labelClass}>Value</label>
                  <input
                    value={form.content}
                    onChange={(e) => setForm({ ...form, content: e.target.value })}
                    placeholder={form.type === 'MX' ? '10 mail.example.com' : 'Record ki value'}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>TTL</label>
                  <input
                    type="number"
                    min={60}
                    value={form.ttl}
                    onChange={(e) => setForm({ ...form, ttl: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={busy}
                  className="press inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-extrabold px-5 py-2.5 rounded-xl shadow-lg shadow-indigo-600/25 transition"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Add
                </button>
              </div>
            </div>

            {/* Records table */}
            <div className="mt-5 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden animate-rise">
              <div className="overflow-x-auto">
                <table className="w-full text-left min-w-[640px]">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                      <th className="px-5 py-3">Name</th>
                      <th className="px-3 py-3">Type</th>
                      <th className="px-3 py-3">TTL</th>
                      <th className="px-3 py-3">Value</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-sm font-semibold text-slate-400">
                          Is domain ke koi DNS records nahi mile.
                        </td>
                      </tr>
                    ) : (
                      records.map((record, i) => (
                        <tr
                          key={`${record.name}-${record.type}-${record.content}-${i}`}
                          className="border-b border-slate-50 dark:border-slate-800/60 last:border-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition"
                        >
                          <td className="px-5 py-3 text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100">
                            {record.name}
                          </td>
                          <td className="px-3 py-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-500/25">
                              {record.type}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {record.ttl ?? '—'}
                          </td>
                          <td className="px-3 py-3 text-xs font-mono text-slate-600 dark:text-slate-300 break-all max-w-[320px]">
                            {editing === i ? (
                              <input
                                value={editContent}
                                onChange={(e) => setEditContent(e.target.value)}
                                autoFocus
                                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-500/40 rounded-lg text-xs font-mono focus:outline-none"
                              />
                            ) : (
                              record.content
                            )}
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              {editing === i ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEdit(record)}
                                    disabled={busy}
                                    title="Save"
                                    className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 transition disabled:opacity-50"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditing(null)}
                                    title="Cancel"
                                    className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 transition"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditing(i);
                                      setEditContent(record.content);
                                    }}
                                    title="Edit value"
                                    className="p-2 rounded-lg bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(record)}
                                    disabled={busy}
                                    title="Delete record"
                                    className="p-2 rounded-lg bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition disabled:opacity-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-slate-400 leading-relaxed">
              MX record ki value priority ke sath likho, maslan <span className="font-mono font-bold">10 mail.{domain}</span>.
              DNS changes ko internet par phailne mein kuch minutes se kuch ghante lag sakte hain.
            </p>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
