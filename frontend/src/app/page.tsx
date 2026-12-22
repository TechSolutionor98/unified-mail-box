'use client';

import React from 'react';
import Link from 'next/link';
import {
  Mail,
  Shield,
  Zap,
  Inbox,
  Lock,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Layers,
  Server,
  KeyRound,
  Sun,
  Moon,
  HardDrive,
  Database,
  Sliders,
  Clock,
  ArrowUpRight,
  Check,
  Plus,
  Search,
  CheckCircle
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import ThreeHero from '@/components/ThreeHero';
import Reveal from '@/components/Reveal';
import LandingPackages from '@/components/LandingPackages';

export default function HomePage() {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 dark:bg-[#070a13] text-slate-900 dark:text-slate-100 ambient-mesh relative overflow-hidden transition-colors duration-200">
      {/* Top Floating Glow Halo */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[350px] bg-gradient-to-b from-indigo-500/15 via-purple-500/5 to-transparent rounded-full blur-3xl pointer-events-none" />

      {/* Three.js animated hero background: floating envelopes, rings, particles */}
      <ThreeHero />

      {/* Navigation Header */}
      <header className="border-b border-slate-200 dark:border-white/[0.06] bg-white/80 dark:bg-[#070a13]/80 backdrop-blur-xl sticky top-0 z-50 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-slate-900 dark:text-white block leading-none">
                Unified Mail
              </span>
              <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold tracking-wide">
                Enterprise Hub
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="#packages"
              className="px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-bold transition hidden md:inline"
            >
              Packages
            </a>
            {/* Theme Toggle Button */}
            <button
              onClick={toggleTheme}
              title={`Switch to ${theme === 'light' ? 'Dark Mode' : 'Light Mode'}`}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
            >
              {theme === 'light' ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden sm:inline text-[11px]">Dark</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline text-[11px]">Light</span>
                </>
              )}
            </button>

            {user ? (
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
                  Signed in as <strong className="text-slate-800 dark:text-slate-200">{user.email}</strong>
                </span>
                <Link
                  href="/dashboard"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-md shadow-indigo-600/20"
                >
                  Mailbox Dashboard
                </Link>
                {(user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') && (
                  <a
                    href="/admin"
                    className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/30 rounded-xl text-xs font-bold transition"
                  >
                    Admin Console
                  </a>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 sm:gap-3">
                {/* Plain <a>: webmail is on the mail subdomain, so a Next Link RSC fetch would fail. */}
                <a
                  href="/webmail/login"
                  className="px-3 py-1.5 text-xs text-blue-600 dark:text-blue-400 font-bold transition flex items-center gap-1.5 border border-blue-200 dark:border-blue-500/30 rounded-xl bg-blue-50/50 dark:bg-blue-950/30 hover:bg-blue-100"
                >
                  <Inbox className="w-3.5 h-3.5" />
                  <span>Webmail</span>
                </a>
                <Link
                  href="/login"
                  className="px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-bold transition"
                >
                  Client Portal
                </Link>
                {/* Plain <a>: admin login is on the admin subdomain, so a Next Link RSC fetch would fail. */}
                <a
                  href="/admin/login"
                  className="px-3 py-1.5 text-xs text-amber-600 dark:text-amber-400/90 hover:text-amber-500 font-bold transition flex items-center gap-1 hidden sm:flex"
                >
                  <Shield className="w-3.5 h-3.5" /> Admin
                </a>
                <Link
                  href="/register"
                  className="px-4 py-2 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-lg shadow-indigo-600/25"
                >
                  Get Started <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-7xl mx-auto px-6 pt-16 pb-24 flex flex-col items-center justify-center text-center relative z-10">
        {/* Pill Tag */}
        <div className="animate-hero-rise inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-xs font-bold mb-6 shadow-sm" style={{ animationDelay: '0.05s' }}>
          <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Enterprise Domain Email &amp; Storage Allotment Portal</span>
        </div>

        {/* Hero Title */}
        <h1 className="animate-hero-rise text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight max-w-4xl text-slate-950 dark:text-white leading-[1.1]" style={{ animationDelay: '0.15s' }}>
          One unified portal for all your{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 dark:from-indigo-400 dark:via-sky-300 dark:to-indigo-300">
            domain emails &amp; storage
          </span>
        </h1>

        <p className="animate-hero-rise mt-6 text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed font-medium" style={{ animationDelay: '0.25s' }}>
          Request custom business emails with 1 GB default storage, allocate quotas across your mailboxes,
          let administrators configure DNS routing automatically, and access webmail anytime without server connection errors.
        </p>

        {/* CTA Cluster */}
        <div className="animate-hero-rise mt-9 flex flex-wrap items-center justify-center gap-3.5" style={{ animationDelay: '0.35s' }}>
          <Link
            href="/register"
            className="px-7 py-3 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white rounded-xl text-sm font-bold transition flex items-center gap-2 shadow-xl shadow-indigo-600/30 active:scale-95"
          >
            Create Client Account <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/login"
            className="px-7 py-3 bg-white dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700/80 rounded-xl text-sm font-bold transition shadow-sm"
          >
            Sign In to Dashboard
          </Link>
          {/* Plain <a>: webmail is on the mail subdomain, so a Next Link RSC fetch would fail. */}
          <a
            href="/webmail/login"
            className="px-6 py-3 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 rounded-xl text-sm font-bold transition flex items-center gap-2 shadow-sm"
          >
            <Inbox className="w-4 h-4 text-blue-500" />
            <span>Open Webmail Login</span>
          </a>
        </div>

        {/* LIVE UI MOCKUP PREVIEW CARD (REDESIGNED FOR MAILBOX & STORAGE DASHBOARD) */}
        <Reveal className="mt-10 w-full max-w-5xl" delay={100}>
          <div className="rounded-3xl p-1 bg-gradient-to-b from-indigo-500/30 via-slate-300/40 dark:via-slate-800/40 to-slate-200 dark:to-slate-900/60 shadow-2xl">
          <div className="rounded-[22px] bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-white/[0.08] overflow-hidden text-left flex flex-col shadow-inner">
            {/* Mock Window Top Bar */}
            <div className="h-11 bg-slate-100 dark:bg-[#090d16] px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-red-500/80" />
                <span className="w-3 h-3 rounded-full bg-amber-500/80" />
                <span className="w-3 h-3 rounded-full bg-emerald-500/80" />
                <div className="ml-3 hidden sm:flex items-center gap-1.5 bg-white dark:bg-[#060911] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-800/80 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                  <Lock className="w-3 h-3 text-emerald-500" />
                  <span>app.unifiedmail.io/dashboard</span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>3 Mailboxes Active &bull; 3.0 GB Allocated</span>
              </div>
            </div>

            {/* Mock Dashboard Body */}
            <div className="p-5 sm:p-7 space-y-5 bg-slate-50/60 dark:bg-[#070b14]/60">
              {/* Mock Dashboard Header Banner */}
              <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-indigo-900 via-indigo-950 to-slate-950 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border border-indigo-500/20 shadow-md">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-indigo-500/30 text-indigo-300 text-[10px] font-bold uppercase tracking-wider">
                      Client Portal
                    </span>
                    <span className="text-[11px] text-indigo-200/80 font-mono">salman@techsolution.com</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold tracking-tight">
                    Mailbox &amp; Storage Allotment Dashboard
                  </h3>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="px-3 py-1.5 rounded-xl bg-white/10 backdrop-blur border border-white/10 text-xs font-bold text-indigo-200 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-indigo-300" />
                    <span>3.0 / 10.0 GB</span>
                  </div>
                  <div className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-indigo-500/30">
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create New Mail</span>
                  </div>
                </div>
              </div>

              {/* Mock 4 Storage Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Capacity</span>
                  <span className="text-lg font-extrabold text-slate-900 dark:text-white font-mono">10.0 GB</span>
                </div>
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Assigned Storage</span>
                  <span className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">3.0 GB</span>
                </div>
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Actual Data Used</span>
                  <span className="text-lg font-extrabold text-sky-600 dark:text-sky-400 font-mono">210 MB</span>
                </div>
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Free to Allocate</span>
                  <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 font-mono">7.0 GB</span>
                </div>
              </div>

              {/* Mock Storage Progress Bar */}
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-slate-600 dark:text-slate-300">Account Quota Allocation:</span>
                  <span className="text-indigo-600 dark:text-indigo-400 font-bold font-mono">30% Allocated &bull; 70% Free</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div style={{ width: '30%' }} className="h-full bg-gradient-to-r from-indigo-500 to-violet-600" />
                </div>
              </div>

              {/* Mock Email Account Cards List */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Provisioned Domain Mailboxes (3)
                </div>

                {/* Mailbox 1 */}
                <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-600/20 text-indigo-600 dark:text-indigo-400 font-bold text-xs flex items-center justify-center shrink-0 border border-indigo-200 dark:border-indigo-500/30">
                      C
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white font-mono">
                          ceo@techsolution.com
                        </span>
                        <span className="px-2 py-0.2 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30 text-[9px] font-extrabold uppercase">
                          ✓ Active &amp; Live
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Salman Waris (Executive) &bull; 142 messages</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                    <div className="text-right">
                      <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">1.0 GB</span>
                      <span className="text-[10px] text-slate-400 block font-mono">142 MB used</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        Adjust Quota
                      </div>
                      <div className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm">
                        <span>Webmail</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Mailbox 2 */}
                <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-600/20 text-sky-600 dark:text-sky-400 font-bold text-xs flex items-center justify-center shrink-0 border border-sky-200 dark:border-sky-500/30">
                      S
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white font-mono">
                          support@techsolution.com
                        </span>
                        <span className="px-2 py-0.2 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30 text-[9px] font-extrabold uppercase">
                          ✓ Active &amp; Live
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Helpdesk &bull; 89 messages</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                    <div className="text-right">
                      <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">1.0 GB</span>
                      <span className="text-[10px] text-slate-400 block font-mono">68 MB used</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        Adjust Quota
                      </div>
                      <div className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm">
                        <span>Webmail</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Mailbox 3 (Pending Setup) */}
                <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-[#0c121e] border border-amber-300 dark:border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-600/20 text-amber-600 dark:text-amber-400 font-bold text-xs flex items-center justify-center shrink-0 border border-amber-200 dark:border-amber-500/30">
                      B
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white font-mono">
                          billing@globalbrand.com
                        </span>
                        <span className="px-2 py-0.2 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 text-[9px] font-extrabold uppercase">
                          ⏳ Pending Admin DNS Setup
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">Admin verifying MX &amp; SPF records</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                    <div className="text-right">
                      <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">1.0 GB</span>
                      <span className="text-[10px] text-slate-400 block font-mono">Queued</span>
                    </div>
                    <div className="px-3 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-[11px] font-bold">
                      Check Status
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Mock Preview Footer */}
            <div className="h-9 bg-slate-100 dark:bg-[#090d16] px-4 flex items-center justify-between border-t border-slate-200 dark:border-white/[0.06] text-[10px] text-slate-500 dark:text-slate-400 font-mono">
              <span>🔒 AES-256-GCM Vault Active</span>
              <span className="hidden sm:inline">Zero Server Timeout Errors &bull; Asynchronous DNS Routing Gateway</span>
            </div>
          </div>
          </div>
        </Reveal>

        {/* Feature Cards Grid */}
        <div className="mt-20 grid grid-cols-1 md:grid-cols-3 gap-5 text-left w-full max-w-5xl">
          <Reveal delay={0} className="h-full">
          <div className="p-6 h-full rounded-2xl bg-white dark:bg-[#0e1524]/80 border border-slate-200 dark:border-slate-800 hover:border-indigo-500/40 transition duration-200 shadow-sm group">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
              <HardDrive className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Storage Quota Allotment</h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Every email mailbox receives 1 GB default storage upon creation. Administrators can allot up to 100 GB per client account, and users can reallocate quotas per mailbox anytime.
            </p>
          </div>
          </Reveal>

          <Reveal delay={100} className="h-full">
          <div className="p-6 h-full rounded-2xl bg-white dark:bg-[#0e1524]/80 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/40 transition duration-200 shadow-sm group">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
              <Server className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Admin DNS &amp; Server Provisioning</h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              No technical setup errors for users. Simply submit your email request and mailbox password. Administrators configure MX, SPF, and DKIM routing directly in the Super Admin Console.
            </p>
          </div>
          </Reveal>

          <Reveal delay={200} className="h-full">
          <div className="p-6 h-full rounded-2xl bg-white dark:bg-[#0e1524]/80 border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 transition duration-200 shadow-sm group">
            <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
              <Shield className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">AES-256 Vault &amp; Security</h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Every password and credential is cryptographically encrypted at rest with AES-256-GCM. Isolated administrative portal (`/admin/login`) with role-based access control and live audit tracking.
            </p>
          </div>
          </Reveal>
        </div>

        {/* Public packages (visible without login) */}
        <LandingPackages />
      </main>

      {/* Footer */}
      <Reveal>
      <footer className="border-t border-slate-200 dark:border-white/[0.06] py-6 text-center text-xs text-slate-500 relative z-10">
        Unified Mail Enterprise Hub &copy; 2026. High-Craft Architecture.
      </footer>
      </Reveal>
    </div>
  );
}
