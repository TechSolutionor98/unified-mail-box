'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Package as PackageIcon } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import Reveal from '@/components/Reveal';
import { PackageCard, PublicPackageInfo } from '@/components/PackageCard';

/**
 * Public pricing section on the landing page: packages the admin
 * published for everyone (GET /api/packages/public, no login needed).
 * The whole section stays hidden while loading fails or when the admin
 * has not published any public package yet — a landing page should
 * never show a broken/empty pricing block to visitors.
 */
export default function LandingPackages() {
  const { user } = useAuth();
  const [packages, setPackages] = useState<PublicPackageInfo[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/packages/public')
      .then((res) => {
        if (!cancelled) setPackages(res.data?.data?.packages || []);
      })
      .catch(() => {
        if (!cancelled) setPackages([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Loading skeleton (brief) so the section does not pop in late.
  if (packages === null) {
    return (
      <section id="packages" className="mt-20 w-full max-w-5xl scroll-mt-24">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-72 rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white/60 dark:bg-[#0c121e]/60 animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  if (packages.length === 0) return null;

  return (
    <section id="packages" className="mt-20 w-full max-w-5xl scroll-mt-24">
      <Reveal>
        <div className="text-center">
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-xs font-bold shadow-sm">
            <PackageIcon className="w-3.5 h-3.5" />
            Packages
          </span>
          <h2 className="mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">
            Business email packages
          </h2>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed font-medium">
            Pick a package, register your business, and our team will activate it for you.
            Storage is shared across your whole business — every mailbox and sub-user.
          </p>
        </div>
      </Reveal>

      <div className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {packages.map((pkg, index) => (
          <PackageCard
            key={pkg.id}
            pkg={pkg}
            index={index}
            cta={
              user ? (
                <Link
                  href="/packages"
                  className="press w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold shadow-md shadow-indigo-600/25 transition"
                >
                  View in dashboard <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <Link
                  href={`/register?package=${encodeURIComponent(pkg.id)}`}
                  className="press w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold shadow-md shadow-indigo-600/25 transition"
                >
                  Register your business <ArrowRight className="w-4 h-4" />
                </Link>
              )
            }
          />
        ))}
      </div>

      <p className="mt-6 text-center text-[11px] text-slate-400 dark:text-slate-500">
        Prices are collected manually by our team — registering does not charge you online.
        {!user && (
          <>
            {' '}
            Already registered?{' '}
            <Link href="/login" className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
              Sign in
            </Link>{' '}
            to request a package.
          </>
        )}
      </p>
    </section>
  );
}
