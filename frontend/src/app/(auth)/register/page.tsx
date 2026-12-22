'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, User, Building2, Phone, MapPin, Globe } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { AuthShell } from '@/components/auth/AuthShell';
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
  const [businessPhone, setBusinessPhone] = useState('');
  const [businessCity, setBusinessCity] = useState('');
  const [businessCountry, setBusinessCountry] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        businessPhone: businessPhone.trim() || undefined,
        businessCity: businessCity.trim() || undefined,
        businessCountry: businessCountry.trim() || undefined
      });

      if (res.data?.success) {
        const { token, user } = res.data.data;
        login(token, user);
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
            label="Business phone (optional)"
            icon={Phone}
            type="tel"
            autoComplete="tel"
            value={businessPhone}
            onChange={(e) => setBusinessPhone(e.target.value)}
            placeholder="+971 50 000 0000"
          />
          <TextField
            label="City (optional)"
            icon={MapPin}
            type="text"
            autoComplete="address-level2"
            value={businessCity}
            onChange={(e) => setBusinessCity(e.target.value)}
            placeholder="Dubai"
          />
        </div>
        <TextField
          label="Country (optional)"
          icon={Globe}
          type="text"
          autoComplete="country-name"
          value={businessCountry}
          onChange={(e) => setBusinessCountry(e.target.value)}
          placeholder="United Arab Emirates"
        />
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
