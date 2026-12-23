'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, User, Building2, Phone, MapPin, Globe, Package as PackageIcon } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { AuthShell } from '@/components/auth/AuthShell';
import { PublicPackageInfo, packagePriceLabel } from '@/components/PackageCard';
import { TextField, PasswordField, FormAlert, SubmitButton } from '@/components/ui/FormControls';

export default function RegisterPage() {
  const router = useRouter();
  const { login } = useAuth();

  // Registration is business registration: the account created here is
  // the business; name is the contact person who signs in.
  const [businessName, setBusinessName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [businessCity, setBusinessCity] = useState('');
  const [businessCountry, setBusinessCountry] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Package chosen on the landing page (?package=<id>): shown as a banner
  // and auto-requested right after registration so the admin gets the
  // request without the new business having to ask again.
  const [selectedPackage, setSelectedPackage] = useState<PublicPackageInfo | null>(null);

  useEffect(() => {
    const packageId = new URLSearchParams(window.location.search).get('package');
    if (!packageId) return;
    let cancelled = false;
    api
      .get('/packages/public')
      .then((res) => {
        if (cancelled) return;
        const found = (res.data?.data?.packages || []).find(
          (pkg: PublicPackageInfo) => pkg.id === packageId
        );
        if (found) setSelectedPackage(found);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (businessName.trim().length < 2) {
      setError('Please enter your business name.');
      return;
    }
    setLoading(true);

    try {
      const res = await api.post('/auth/register', {
        businessName: businessName.trim(),
        name: name.trim(),
        email: email.trim(),
        password,
        ownerPhone: ownerPhone.trim() || undefined,
        businessPhone: businessPhone.trim() || undefined,
        businessCity: businessCity.trim() || undefined,
        businessCountry: businessCountry.trim() || undefined
      });

      if (res.data?.success) {
        const { token, user } = res.data.data;
        login(token, user);
        if (selectedPackage) {
          // Best-effort: registration already succeeded, so a failed
          // package request must not block entering the dashboard —
          // the business can request again from the Packages page.
          try {
            await api.post(`/packages/${selectedPackage.id}/request`);
            router.push('/packages');
            return;
          } catch {
            // fall through to dashboard
          }
        }
        router.push('/dashboard');
      }
    } catch (err: any) {
      const details = err.response?.data?.details;
      if (details && Array.isArray(details)) {
        setError(details.map((d: any) => d.message).join('. '));
      } else {
        setError(err.response?.data?.error || 'Registration failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      variant="client"
      icon={Building2}
      eyebrow="Business registration"
      title="Register your business"
      subtitle="Create your business account and set up business email on your domain in a few minutes."
      footer={
        <p className="text-slate-500 dark:text-slate-400">
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormAlert message={error} />
        {selectedPackage && (
          <div className="flex items-start gap-3 rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/[0.08] px-4 py-3">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0">
              <PackageIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                You&apos;re registering for the {selectedPackage.name} package
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {packagePriceLabel(selectedPackage)}
                {selectedPackage.trialDays > 0
                  ? ` · ${selectedPackage.trialDays}-day trial included`
                  : ''}
                {' '}— we&apos;ll send the request to our team right after you register.
              </p>
            </div>
          </div>
        )}
        <TextField
          label="Business name"
          icon={Building2}
          type="text"
          required
          autoComplete="organization"
          autoFocus
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder="Acme Trading LLC"
        />
        <TextField
          label="Contact person name"
          icon={User}
          type="text"
          required
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Jane Doe"
        />
        <TextField
          label="Email"
          icon={Mail}
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
          hint="This is the login email for your business account."
        />
        <PasswordField
          label="Password"
          icon={Lock}
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Owner number (optional)"
            icon={Phone}
            type="tel"
            autoComplete="tel"
            value={ownerPhone}
            onChange={(e) => setOwnerPhone(e.target.value)}
            placeholder="+971 50 000 0000"
          />
          <TextField
            label="Business numbers (optional)"
            icon={Phone}
            type="tel"
            autoComplete="tel"
            value={businessPhone}
            onChange={(e) => setBusinessPhone(e.target.value)}
            placeholder="0300 0000000, 0300 0000002"
            hint="More than one? Separate with commas."
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="City (optional)"
            icon={MapPin}
            type="text"
            autoComplete="address-level2"
            value={businessCity}
            onChange={(e) => setBusinessCity(e.target.value)}
            placeholder="Dubai"
          />
          <TextField
            label="Country (optional)"
            icon={Globe}
            type="text"
            autoComplete="country-name"
            value={businessCountry}
            onChange={(e) => setBusinessCountry(e.target.value)}
            placeholder="United Arab Emirates"
          />
        </div>
        <div className="pt-1">
          <SubmitButton loading={loading} loadingText="Registering business…">
            Register business
          </SubmitButton>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 text-center">Every mailbox includes 1 GB of storage.</p>
      </form>
    </AuthShell>
  );
}
