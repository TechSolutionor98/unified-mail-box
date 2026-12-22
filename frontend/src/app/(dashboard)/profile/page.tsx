'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import {
  UserRound,
  Mail,
  KeyRound,
  ShieldCheck,
  CalendarDays,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Send,
  Lock,
  Building2
} from 'lucide-react';

const cardClass =
  'animate-rise rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03] p-5 sm:p-6';
const inputClass =
  'w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition disabled:opacity-60';
const labelClass =
  'block text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5';
const primaryBtn =
  'press inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold shadow-md shadow-indigo-600/25 transition disabled:opacity-50 disabled:shadow-none';
const ghostBtn =
  'press inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50';

function SectionHeader({
  Icon,
  title,
  subtitle
}: {
  Icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="flex items-start gap-3 mb-5">
      <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 shrink-0">
        <Icon className="w-5 h-5" />
      </span>
      <div className="min-w-0">
        <h2 className="text-base font-extrabold text-slate-900 dark:text-white leading-tight">{title}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{subtitle}</p>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { user, refreshProfile } = useAuth();
  const impersonating = Boolean(user?.impersonatedBy);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 6000);
  };
  const errText = (err: any, fallback: string) => err?.response?.data?.error || fallback;

  // --- Name ---
  const [name, setName] = useState('');
  const [savingName, setSavingName] = useState(false);
  useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

  const saveName = async () => {
    if (savingName || name.trim().length < 2) return;
    setSavingName(true);
    try {
      await api.patch('/auth/profile', { name: name.trim() });
      await refreshProfile();
      showToast(true, 'Profile updated.');
    } catch (err: any) {
      showToast(false, errText(err, 'Could not update your profile.'));
    } finally {
      setSavingName(false);
    }
  };

  // --- Business details (top-level business account) ---
  const [business, setBusiness] = useState({
    businessName: '',
    ownerPhone: '',
    businessPhone: '',
    businessAddress: '',
    businessCity: '',
    businessCountry: '',
    businessWebsite: ''
  });
  const [savingBusiness, setSavingBusiness] = useState(false);
  useEffect(() => {
    if (!user) return;
    setBusiness({
      businessName: user.businessName || '',
      ownerPhone: user.ownerPhone || '',
      businessPhone: user.businessPhone || '',
      businessAddress: user.businessAddress || '',
      businessCity: user.businessCity || '',
      businessCountry: user.businessCountry || '',
      businessWebsite: user.businessWebsite || ''
    });
  }, [user?.businessName, user?.ownerPhone, user?.businessPhone, user?.businessAddress, user?.businessCity, user?.businessCountry, user?.businessWebsite]);

  const saveBusiness = async () => {
    if (savingBusiness) return;
    if (business.businessName.trim().length < 2) {
      showToast(false, 'Please enter your business name.');
      return;
    }
    setSavingBusiness(true);
    try {
      await api.patch('/auth/profile', {
        businessName: business.businessName.trim(),
        ownerPhone: business.ownerPhone.trim(),
        businessPhone: business.businessPhone.trim(),
        businessAddress: business.businessAddress.trim(),
        businessCity: business.businessCity.trim(),
        businessCountry: business.businessCountry.trim(),
        businessWebsite: business.businessWebsite.trim()
      });
      await refreshProfile();
      showToast(true, 'Business details updated.');
    } catch (err: any) {
      showToast(false, errText(err, 'Could not update business details.'));
    } finally {
      setSavingBusiness(false);
    }
  };

  // --- Change email (dual OTP) ---
  const [emailStep, setEmailStep] = useState<1 | 2>(1);
  const [currentEmail, setCurrentEmail] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [currentOtp, setCurrentOtp] = useState('');
  const [newOtp, setNewOtp] = useState('');
  const [sendingOtps, setSendingOtps] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown > 0]);

  const sendOtps = async () => {
    if (sendingOtps || cooldown > 0) return;
    if (!currentEmail.trim() || !newEmail.trim()) {
      showToast(false, 'Enter your full current email and the new email.');
      return;
    }
    setSendingOtps(true);
    try {
      const res = await api.post('/auth/change-email/request', {
        currentEmail: currentEmail.trim(),
        newEmail: newEmail.trim()
      });
      setEmailStep(2);
      setCurrentOtp('');
      setNewOtp('');
      setCooldown(res.data?.data?.resendCooldownSeconds || 60);
      showToast(true, 'Codes sent to both email addresses. Enter both codes to confirm.');
    } catch (err: any) {
      showToast(false, errText(err, 'Could not send the codes.'));
    } finally {
      setSendingOtps(false);
    }
  };

  const verifyOtps = async () => {
    if (verifying) return;
    if (!/^\d{6}$/.test(currentOtp.trim()) || !/^\d{6}$/.test(newOtp.trim())) {
      showToast(false, 'Enter both 6-digit codes.');
      return;
    }
    setVerifying(true);
    try {
      await api.post('/auth/change-email/verify', {
        currentOtp: currentOtp.trim(),
        newOtp: newOtp.trim()
      });
      await refreshProfile();
      setEmailStep(1);
      setCurrentEmail('');
      setNewEmail('');
      setCurrentOtp('');
      setNewOtp('');
      setCooldown(0);
      showToast(true, 'Login email updated. Use the new email next time you sign in.');
    } catch (err: any) {
      showToast(false, errText(err, 'Could not verify the codes.'));
    } finally {
      setVerifying(false);
    }
  };

  // --- Change password ---
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const changePassword = async () => {
    if (changingPassword) return;
    if (!currentPassword || newPassword.length < 8) {
      showToast(false, 'Enter your current password and a new password of at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast(false, 'New password and confirmation do not match.');
      return;
    }
    setChangingPassword(true);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast(true, 'Password changed.');
    } catch (err: any) {
      showToast(false, errText(err, 'Could not change the password.'));
    } finally {
      setChangingPassword(false);
    }
  };

  const initials = (user?.name || user?.email || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
    : null;
  const isMailboxSession = Boolean(user?.mailboxId);

  return (
    <DashboardShell>
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] animate-pop max-w-[92vw] px-4 py-2.5 rounded-xl text-xs font-extrabold shadow-2xl border flex items-center gap-2 ${
            toast.ok
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          {toast.text}
        </div>
      )}

      <div className="animate-rise">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">My Profile</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Update your business details, name, login email and password.
        </p>
      </div>

      {isMailboxSession ? (
        <div className={cardClass}>
          <SectionHeader
            Icon={Lock}
            title="Portal sign-in required"
            subtitle="You are signed in with a mailbox password, which only opens that mailbox. To change your profile, login email or password, sign in to the account portal with your account email and password."
          />
          <Link href="/login" className={primaryBtn}>
            Go to portal login
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2 items-start">
          {/* Profile card */}
          <section className={cardClass}>
            <SectionHeader Icon={UserRound} title="Profile" subtitle="Your account details." />
            <div className="flex items-center gap-4 mb-5">
              <span className="w-16 h-16 rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white text-xl font-extrabold flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
                {initials}
              </span>
              <div className="min-w-0">
                <p className="text-base font-extrabold text-slate-900 dark:text-white truncate">{user?.name || 'My Account'}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
                  <Mail className="w-3.5 h-3.5 shrink-0" /> {user?.email}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/30">
                    <ShieldCheck className="w-3 h-3" /> {(user?.role || 'USER').replace('_', ' ')}
                  </span>
                  {user?.businessName && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30">
                      <Building2 className="w-3 h-3" /> {user.businessName}
                    </span>
                  )}
                  {memberSince && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                      <CalendarDays className="w-3 h-3" /> Member since {memberSince}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="space-y-4">
              <div>
                <label className={labelClass} htmlFor="profile-name">Full name</label>
                <input
                  id="profile-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="profile-email">Login email</label>
                <input
                  id="profile-email"
                  type="email"
                  value={user?.email || ''}
                  disabled
                  className={inputClass}
                />
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">
                  To change this, use the Change Login Email card — codes are sent to both addresses.
                </p>
              </div>
              <button
                type="button"
                onClick={saveName}
                disabled={savingName || name.trim().length < 2 || name.trim() === (user?.name || '')}
                className={primaryBtn}
              >
                {savingName ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                {savingName ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </section>

          {/* Business details card — top-level business account only */}
          {!user?.parentId && user?.role === 'USER' && (
            <section className={cardClass}>
              <SectionHeader
                Icon={Building2}
                title="Business Details"
                subtitle="Your business information as shown to the admin team. Keep it up to date."
              />
              <div className="space-y-4">
                <div>
                  <label className={labelClass} htmlFor="business-name">Business name</label>
                  <input
                    id="business-name"
                    type="text"
                    value={business.businessName}
                    onChange={(e) => setBusiness((p) => ({ ...p, businessName: e.target.value }))}
                    placeholder="Acme Trading LLC"
                    autoComplete="organization"
                    className={inputClass}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass} htmlFor="owner-phone">Owner number</label>
                    <input
                      id="owner-phone"
                      type="tel"
                      value={business.ownerPhone}
                      onChange={(e) => setBusiness((p) => ({ ...p, ownerPhone: e.target.value }))}
                      placeholder="+971 50 000 0000"
                      autoComplete="tel"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="business-phone">Business contact numbers</label>
                    <input
                      id="business-phone"
                      type="tel"
                      value={business.businessPhone}
                      onChange={(e) => setBusiness((p) => ({ ...p, businessPhone: e.target.value }))}
                      placeholder="0300 0000000, 0300 0000002"
                      autoComplete="tel"
                      className={inputClass}
                    />
                    <p className="text-[11px] text-slate-400 mt-1">More than one? Separate with commas.</p>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass} htmlFor="business-website">Website</label>
                    <input
                      id="business-website"
                      type="text"
                      value={business.businessWebsite}
                      onChange={(e) => setBusiness((p) => ({ ...p, businessWebsite: e.target.value }))}
                      placeholder="www.example.com"
                      autoComplete="url"
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass} htmlFor="business-address">Business address</label>
                  <input
                    id="business-address"
                    type="text"
                    value={business.businessAddress}
                    onChange={(e) => setBusiness((p) => ({ ...p, businessAddress: e.target.value }))}
                    placeholder="Street, building, area"
                    autoComplete="street-address"
                    className={inputClass}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass} htmlFor="business-city">City</label>
                    <input
                      id="business-city"
                      type="text"
                      value={business.businessCity}
                      onChange={(e) => setBusiness((p) => ({ ...p, businessCity: e.target.value }))}
                      placeholder="Dubai"
                      autoComplete="address-level2"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="business-country">Country</label>
                    <input
                      id="business-country"
                      type="text"
                      value={business.businessCountry}
                      onChange={(e) => setBusiness((p) => ({ ...p, businessCountry: e.target.value }))}
                      placeholder="United Arab Emirates"
                      autoComplete="country-name"
                      className={inputClass}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={saveBusiness}
                  disabled={savingBusiness || business.businessName.trim().length < 2}
                  className={primaryBtn}
                >
                  {savingBusiness ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Building2 className="w-3.5 h-3.5" />}
                  {savingBusiness ? 'Saving…' : 'Save Business Details'}
                </button>
              </div>
            </section>
          )}

          {/* Change email card */}
          <section className={cardClass}>
            <SectionHeader
              Icon={Mail}
              title="Change Login Email"
              subtitle="For your security, a code is sent to your current email and a different code to the new email. The email changes only when both codes are correct. Your mailboxes and domains stay the same."
            />
            {impersonating && (
              <p className="mb-4 text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl px-3 py-2">
                You are inside this business panel as admin — login email and password cannot be changed here.
                The owner can change them, or reset the password from All Businesses.
              </p>
            )}

            {emailStep === 1 ? (
              <div className="space-y-4">
                <div>
                  <label className={labelClass} htmlFor="current-email">Your full current login email</label>
                  <input
                    id="current-email"
                    type="email"
                    value={currentEmail}
                    onChange={(e) => setCurrentEmail(e.target.value)}
                    placeholder="Type your current login email in full"
                    autoComplete="email"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="new-email">New login email</label>
                  <input
                    id="new-email"
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    onKeyDown={(e) => { if (e.key === 'Enter') sendOtps(); }}
                    className={inputClass}
                  />
                </div>
                <button
                  type="button"
                  onClick={sendOtps}
                  disabled={impersonating || sendingOtps || cooldown > 0 || !currentEmail.trim() || !newEmail.trim()}
                  className={primaryBtn}
                >
                  {sendingOtps ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  {sendingOtps ? 'Sending codes…' : cooldown > 0 ? `Wait ${cooldown}s` : 'Send Codes to Both Emails'}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/30 px-4 py-3 text-xs text-indigo-800 dark:text-indigo-200 leading-relaxed">
                  Codes sent to <strong>{currentEmail.trim()}</strong> and <strong>{newEmail.trim()}</strong>.
                  They expire in 10 minutes. Check spam/junk if you do not see them.
                </div>
                <div>
                  <label className={labelClass} htmlFor="current-otp">Code sent to your current email</label>
                  <input
                    id="current-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={currentOtp}
                    onChange={(e) => setCurrentOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit code"
                    className={`${inputClass} text-center text-lg font-extrabold tracking-[0.4em]`}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="new-otp">Code sent to your new email</label>
                  <input
                    id="new-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={newOtp}
                    onChange={(e) => setNewOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit code"
                    onKeyDown={(e) => { if (e.key === 'Enter') verifyOtps(); }}
                    className={`${inputClass} text-center text-lg font-extrabold tracking-[0.4em]`}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={verifyOtps}
                    disabled={verifying || currentOtp.length !== 6 || newOtp.length !== 6}
                    className={primaryBtn}
                  >
                    {verifying ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                    {verifying ? 'Verifying…' : 'Verify Both & Update Email'}
                  </button>
                  <button
                    type="button"
                    onClick={sendOtps}
                    disabled={sendingOtps || cooldown > 0}
                    className={ghostBtn}
                  >
                    {cooldown > 0 ? `Resend codes (${cooldown}s)` : 'Resend codes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEmailStep(1); setCurrentOtp(''); setNewOtp(''); }}
                    className={ghostBtn}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Edit emails
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Change password card */}
          <section className={`${cardClass} lg:col-span-2`}>
            <SectionHeader
              Icon={KeyRound}
              title="Change Password"
              subtitle="Use at least 8 characters. You will stay signed in on this device."
            />
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className={labelClass} htmlFor="current-password">Current password</label>
                <input
                  id="current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  autoComplete="current-password"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="new-password">New password</label>
                <input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="confirm-password">Confirm new password</label>
                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat new password"
                  autoComplete="new-password"
                  onKeyDown={(e) => { if (e.key === 'Enter') changePassword(); }}
                  className={inputClass}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={changePassword}
              disabled={impersonating || changingPassword || !currentPassword || newPassword.length < 8 || !confirmPassword}
              className={`${primaryBtn} mt-5`}
            >
              {changingPassword ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
              {changingPassword ? 'Changing…' : 'Change Password'}
            </button>
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
