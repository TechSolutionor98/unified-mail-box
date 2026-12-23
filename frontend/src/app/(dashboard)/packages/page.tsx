'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { formatStorage } from '@/components/StorageInput';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import {
  Package as PackageIcon,
  HardDrive,
  Globe,
  Users,
  Mail,
  CheckCircle2,
  Clock,
  RefreshCw,
  Sparkles,
  Send,
  Lock,
  CalendarDays,
  AlertCircle,
  Inbox
} from 'lucide-react';

interface PublicPackage {
  id: string;
  name: string;
  description: string | null;
  storageGB: number;
  storageBytes: number;
  price: number;
  currency: string;
  priceInterval: string;
  intervalCount: number;
  trialDays: number;
  maxDomains: number;
  maxSubUsers: number;
  mailboxesPerDomain: number;
  modules: Record<string, boolean> | null;
  isPopular: boolean;
  oneTimeOnly: boolean;
  customSubscriptionLink: boolean;
  isCurrent?: boolean;
  requested?: boolean;
  alreadyUsed?: boolean;
}

interface CurrentPackage {
  package: PublicPackage;
  startedAt: string;
  expiresAt: string | null;
  status: 'ACTIVE' | 'EXPIRED';
}

const MODULE_LABELS: Record<string, string> = {
  dnsManager: 'DNS Manager',
  subUsers: 'Sub-Users',
  forwarders: 'Forwarders & Autoresponder',
  communicator: 'Communicator'
};

const intervalLabel = (pkg: PublicPackage) => {
  const unit = pkg.intervalCount === 1 ? pkg.priceInterval.replace(/s$/, '') : pkg.priceInterval;
  return pkg.intervalCount === 1 ? `per ${unit}` : `per ${pkg.intervalCount} ${unit}`;
};

const limitLabel = (value: number, singular: string, plural: string) =>
  value === 0 ? `Unlimited ${plural}` : `${value} ${value === 1 ? singular : plural}`;

export default function PackagesPage() {
  const { user } = useAuth();
  const [packages, setPackages] = useState<PublicPackage[]>([]);
  const [current, setCurrent] = useState<CurrentPackage | null>(null);
  const [canRequest, setCanRequest] = useState(false);
  const [isSubUser, setIsSubUser] = useState(false);
  const [offlinePayment, setOfflinePayment] = useState<{ enabled: boolean; details: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 6000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get('/packages');
      const data = res.data?.data || {};
      setPackages(Array.isArray(data.packages) ? data.packages : []);
      setCurrent(data.currentPackage || null);
      setCanRequest(Boolean(data.canRequest));
      setIsSubUser(Boolean(data.isSubUser));
      setOfflinePayment(data.offlinePayment || null);
    } catch (err: any) {
      setLoadError(err?.response?.data?.error || 'Could not load packages. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const requestPackage = async (pkg: PublicPackage) => {
    if (requestingId) return;
    setRequestingId(pkg.id);
    try {
      const res = await api.post(`/packages/${pkg.id}/request`);
      showToast(true, res.data?.message || `Request for "${pkg.name}" sent.`);
      setPackages((prev) => prev.map((p) => (p.id === pkg.id ? { ...p, requested: true } : p)));
    } catch (err: any) {
      showToast(false, err?.response?.data?.error || 'Could not send your request. Please try again.');
    } finally {
      setRequestingId(null);
    }
  };

  const mailboxSession = Boolean(user?.mailboxId);

  return (
    <DashboardShell>
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] animate-pop max-w-[92vw] px-4 py-2.5 rounded-xl text-xs font-extrabold shadow-2xl border ${
            toast.ok
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.text}
        </div>
      )}

      <div className="space-y-5">
        <div className="animate-rise flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 shrink-0">
              <PackageIcon className="w-5 h-5" />
            </span>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
                Packages
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Storage plans for your business. Request a package and our team will activate it
                for you.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="press inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {mailboxSession ? (
          <section className="animate-rise rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm p-6 text-center">
            <Lock className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
            <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
              Portal sign-in required
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Packages are managed from the business portal account, not a mailbox login.
            </p>
          </section>
        ) : loading ? (
          <section className="animate-rise rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm p-10 text-center">
            <RefreshCw className="w-6 h-6 mx-auto animate-spin text-indigo-500" />
            <p className="mt-3 text-xs font-bold text-slate-500 dark:text-slate-400">
              Loading packages…
            </p>
          </section>
        ) : loadError ? (
          <section className="animate-rise rounded-3xl bg-white dark:bg-[#0c121e] border border-rose-200 dark:border-rose-500/30 shadow-sm p-6 text-center">
            <AlertCircle className="w-8 h-8 mx-auto text-rose-500" />
            <p className="mt-3 text-sm font-extrabold text-slate-900 dark:text-white">{loadError}</p>
            <button
              type="button"
              onClick={load}
              className="press mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-extrabold shadow-md shadow-indigo-600/25"
            >
              Try again
            </button>
          </section>
        ) : (
          <>
            {current && (
              <section className="animate-rise rounded-3xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/[0.07] shadow-sm p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/25 shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        {current.status === 'EXPIRED' ? 'Expired package' : 'Current package'}
                      </p>
                      <h2 className="text-base font-extrabold text-slate-900 dark:text-white leading-tight">
                        {current.package.name}
                        <span className="ml-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                          {formatStorage(current.package.storageBytes)} storage
                        </span>
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="w-3.5 h-3.5" />
                          Started {new Date(current.startedAt).toLocaleDateString()}
                        </span>
                        {current.expiresAt && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {current.status === 'EXPIRED' ? 'Expired' : 'Expires'}{' '}
                            {new Date(current.expiresAt).toLocaleDateString()}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-[11px] font-extrabold ${
                      current.status === 'EXPIRED'
                        ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {current.status}
                  </span>
                </div>
              </section>
            )}

            {isSubUser && (
              <p className="animate-rise rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/[0.07] px-4 py-3 text-xs font-bold text-amber-800 dark:text-amber-200">
                You are viewing your business packages. Only the business owner can request a
                package change.
              </p>
            )}

            {packages.length === 0 ? (
              <section className="animate-rise rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] shadow-sm p-10 text-center">
                <Inbox className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
                <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
                  No packages available yet
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                  Our team has not published any packages for your business yet. Please check back
                  later or contact support.
                </p>
              </section>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {packages.map((pkg, index) => {
                  const modules = Object.entries(MODULE_LABELS).filter(
                    ([key]) => !pkg.modules || pkg.modules[key] !== false
                  );
                  const requesting = requestingId === pkg.id;
                  return (
                    <article
                      key={pkg.id}
                      style={{ animationDelay: `${index * 60}ms` }}
                      className={`animate-rise card-hover relative flex flex-col rounded-3xl bg-white dark:bg-[#0c121e] shadow-sm p-5 sm:p-6 ${
                        pkg.isPopular
                          ? 'border-2 border-indigo-500 dark:border-indigo-400 shadow-indigo-600/10'
                          : pkg.isCurrent
                            ? 'border-2 border-emerald-400 dark:border-emerald-500/60'
                            : 'border border-slate-200/90 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {pkg.isPopular && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-[10px] font-extrabold uppercase tracking-wide shadow-md shadow-indigo-600/25">
                            <Sparkles className="w-3 h-3" /> Popular
                          </span>
                        )}
                        {pkg.isCurrent && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold uppercase tracking-wide">
                            <CheckCircle2 className="w-3 h-3" /> Current Package
                          </span>
                        )}
                        {pkg.oneTimeOnly && (
                          <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-extrabold uppercase tracking-wide">
                            One-time only
                          </span>
                        )}
                        {pkg.customSubscriptionLink && (
                          <span className="px-2.5 py-1 rounded-full bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[10px] font-extrabold uppercase tracking-wide">
                            Custom subscription
                          </span>
                        )}
                      </div>

                      <h2 className="mt-3 text-lg font-extrabold text-slate-900 dark:text-white leading-tight">
                        {pkg.name}
                      </h2>
                      {pkg.description && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          {pkg.description}
                        </p>
                      )}

                      <div className="mt-4 flex items-end gap-2">
                        {pkg.price > 0 ? (
                          <>
                            <span className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                              {pkg.currency} {Number(pkg.price).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                            </span>
                            <span className="pb-1 text-xs font-bold text-slate-400">
                              {intervalLabel(pkg)}
                            </span>
                          </>
                        ) : (
                          <span className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                            Free
                          </span>
                        )}
                      </div>
                      {pkg.trialDays > 0 && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-extrabold text-indigo-600 dark:text-indigo-400">
                          <Clock className="w-3.5 h-3.5" /> {pkg.trialDays}-day trial included
                        </p>
                      )}

                      <ul className="mt-5 space-y-2.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                        <li className="flex items-center gap-2.5">
                          <HardDrive className="w-4 h-4 text-indigo-500 shrink-0" />
                          {formatStorage(pkg.storageBytes)} business storage
                        </li>
                        <li className="flex items-center gap-2.5">
                          <Globe className="w-4 h-4 text-indigo-500 shrink-0" />
                          {limitLabel(pkg.maxDomains, 'domain', 'domains')}
                        </li>
                        <li className="flex items-center gap-2.5">
                          <Users className="w-4 h-4 text-indigo-500 shrink-0" />
                          {limitLabel(pkg.maxSubUsers, 'sub-user', 'sub-users')}
                        </li>
                        <li className="flex items-center gap-2.5">
                          <Mail className="w-4 h-4 text-indigo-500 shrink-0" />
                          {pkg.mailboxesPerDomain === 0
                            ? 'Unlimited mailboxes per domain'
                            : `${pkg.mailboxesPerDomain} mailboxes per domain`}
                        </li>
                      </ul>

                      {modules.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {modules.map(([key, label]) => (
                            <span
                              key={key}
                              className="px-2 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold"
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-auto pt-6">
                        {pkg.isCurrent ? (
                          <button
                            type="button"
                            disabled
                            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold cursor-default"
                          >
                            <CheckCircle2 className="w-4 h-4" /> Current Package
                            {current?.expiresAt
                              ? ` · expires ${new Date(current.expiresAt).toLocaleDateString()}`
                              : ''}
                          </button>
                        ) : pkg.requested ? (
                          <button
                            type="button"
                            disabled
                            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-extrabold cursor-default"
                          >
                            <Clock className="w-4 h-4" /> Requested — our team will contact you
                          </button>
                        ) : pkg.alreadyUsed ? (
                          <>
                            <button
                              type="button"
                              disabled
                              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 text-xs font-extrabold cursor-not-allowed"
                            >
                              <Lock className="w-4 h-4" /> Already taken
                            </button>
                            <p className="mt-2 text-center text-[11px] text-slate-400">
                              One-time only package — your business has already used it.
                            </p>
                          </>
                        ) : canRequest ? (
                          <button
                            type="button"
                            onClick={() => requestPackage(pkg)}
                            disabled={requesting}
                            className="press w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold shadow-md shadow-indigo-600/25 transition disabled:opacity-50 disabled:shadow-none"
                          >
                            {requesting ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <Send className="w-4 h-4" />
                            )}
                            {requesting ? 'Sending request…' : 'Request this package'}
                          </button>
                        ) : (
                          <p className="text-center text-[11px] font-bold text-slate-400">
                            {isSubUser
                              ? 'Ask your business owner to request this package.'
                              : 'Contact our team to activate this package.'}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {offlinePayment?.enabled && (
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/25 bg-emerald-50 dark:bg-emerald-500/10 p-4 text-left">
                <p className="text-xs font-extrabold text-emerald-800 dark:text-emerald-200">Offline payment details</p>
                <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300 whitespace-pre-line">{offlinePayment.details}</p>
              </div>
            )}
            <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
              Prices are collected manually by our team — requesting a package does not charge you
              online.
            </p>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
