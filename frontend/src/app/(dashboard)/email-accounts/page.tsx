'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

// Email Accounts uses the exact same UI as the Emails route (/inbox).
// This route only forwards there, keeping the selected domain.
export default function EmailAccountsPage() {
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const domain = params.get('domain');
    router.replace(domain ? `/inbox?domain=${encodeURIComponent(domain)}` : '/inbox');
  }, [router]);

  return (
    <div className="min-h-[50vh] flex items-center justify-center text-slate-400">
      <Loader2 className="w-6 h-6 animate-spin" />
    </div>
  );
}
