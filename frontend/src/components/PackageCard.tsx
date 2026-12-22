'use client';

import React from 'react';
import { formatStorage } from '@/components/StorageInput';
import {
  HardDrive,
  Globe,
  Users,
  Mail,
  Clock,
  Sparkles
} from 'lucide-react';

export interface PublicPackageInfo {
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
}

export const PACKAGE_MODULE_LABELS: Record<string, string> = {
  dnsManager: 'DNS Manager',
  subUsers: 'Sub-Users',
  forwarders: 'Forwarders & Autoresponder',
  communicator: 'Communicator'
};

export const packageIntervalLabel = (pkg: PublicPackageInfo) => {
  const unit = pkg.intervalCount === 1 ? pkg.priceInterval.replace(/s$/, '') : pkg.priceInterval;
  return pkg.intervalCount === 1 ? `per ${unit}` : `per ${pkg.intervalCount} ${unit}`;
};

export const packagePriceLabel = (pkg: PublicPackageInfo) =>
  pkg.price > 0
    ? `${pkg.currency} ${Number(pkg.price).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${packageIntervalLabel(pkg)}`
    : 'Free';

const limitLabel = (value: number, singular: string, plural: string) =>
  value === 0 ? `Unlimited ${plural}` : `${value} ${value === 1 ? singular : plural}`;

/**
 * Presentational pricing card shared by the public landing section.
 * The dashboard Packages page keeps its own card (current/requested
 * states); this one takes a CTA node from the caller.
 */
export function PackageCard({
  pkg,
  index = 0,
  cta
}: {
  pkg: PublicPackageInfo;
  index?: number;
  cta: React.ReactNode;
}) {
  const modules = Object.entries(PACKAGE_MODULE_LABELS).filter(
    ([key]) => !pkg.modules || pkg.modules[key] !== false
  );

  return (
    <article
      style={{ animationDelay: `${index * 60}ms` }}
      className={`animate-rise card-hover relative flex flex-col rounded-3xl bg-white dark:bg-[#0c121e] shadow-sm p-5 sm:p-6 text-left ${
        pkg.isPopular
          ? 'border-2 border-indigo-500 dark:border-indigo-400 shadow-indigo-600/10'
          : 'border border-slate-200/90 dark:border-slate-800'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {pkg.isPopular && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-[10px] font-extrabold uppercase tracking-wide shadow-md shadow-indigo-600/25">
            <Sparkles className="w-3 h-3" /> Popular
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

      <h3 className="mt-3 text-lg font-extrabold text-slate-900 dark:text-white leading-tight">
        {pkg.name}
      </h3>
      {pkg.description && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {pkg.description}
        </p>
      )}

      <div className="mt-4 flex items-end gap-2">
        {pkg.price > 0 ? (
          <>
            <span className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {pkg.currency}{' '}
              {Number(pkg.price).toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </span>
            <span className="pb-1 text-xs font-bold text-slate-400">
              {packageIntervalLabel(pkg)}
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

      <div className="mt-auto pt-6">{cta}</div>
    </article>
  );
}
