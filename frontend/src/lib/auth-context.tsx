'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api';
import { adminPortalOrigin, isCrossOrigin } from './portal-origins';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'USER';
  status: string;
  twoFactorEnabled: boolean;
  maxAccounts: number;
  dailySendLimit: number;
  storageQuotaBytes: string;
  parentId?: string | null;
  accessLevel?: 'READ_ONLY' | 'EDIT' | 'ADMIN' | null;
  isBusiness?: boolean;
  businessName?: string | null;
  ownerPhone?: string | null;
  businessPhone?: string | null;
  businessAddress?: string | null;
  businessCity?: string | null;
  businessCountry?: string | null;
  businessWebsite?: string | null;
  createdAt?: string;
  packageStatus?: 'active' | 'expired' | 'none';
  packageExpiresAt?: string | null;
  packageName?: string | null;
  connectedAccountsCount?: number;
  mailboxId?: string;
  impersonatedBy?: {
    adminId: string;
    adminName?: string;
    adminEmail?: string;
    sessionId: string;
    expiresAt?: string;
  };
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (token: string, user: User) => void;
  logout: () => Promise<void>;
  startImpersonation: (token: string, user: User) => void;
  stopImpersonation: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const savedToken = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');

    if (savedToken && savedUser) {
      setToken(savedToken);
      try {
        setUser(JSON.parse(savedUser));
      } catch {
        // ignore parse error
      }
      refreshProfile();
    } else {
      setLoading(false);
    }
  }, []);

  const refreshProfile = async () => {
    try {
      const res = await api.get('/auth/me');
      if (res.data?.success) {
        setUser(res.data.data);
        localStorage.setItem('user', JSON.stringify(res.data.data));
      }
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  };

  const login = (newToken: string, newUser: User) => {
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('token', newToken);
    localStorage.setItem('user', JSON.stringify(newUser));
  };

  const logout = async () => {
    // Logging out from inside a business panel returns to the admin
    // session instead of signing the admin out completely.
    if (user?.impersonatedBy) {
      await stopImpersonation();
      return;
    }
    const mailboxSession = Boolean(user?.mailboxId) || window.location.pathname.startsWith('/webmail');
    const adminPortal = window.location.pathname.startsWith('/admin');
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore
    } finally {
      setToken(null);
      setUser(null);
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('admin_token_backup');
      localStorage.removeItem('admin_user_backup');
      localStorage.removeItem('webmail_active_account_id');
      localStorage.removeItem('webmail_mailbox_email');
      window.location.href = mailboxSession ? '/webmail/login' : adminPortal ? '/admin/login' : '/login';
    }
  };

  // Admin "Manage" → business panel: back up the admin session, swap in
  // the impersonation token. Back to Admin restores it.
  const startImpersonation = (newToken: string, newUser: User) => {
    const currentToken = localStorage.getItem('token');
    const currentUser = localStorage.getItem('user');
    // Only an admin session is backed up for Back to Admin. On the
    // client-portal origin (cross-domain handoff) the existing session
    // is a normal user, not the admin — the admin session lives on the
    // admin origin and stays untouched there.
    let currentRole = '';
    try {
      currentRole = currentUser ? JSON.parse(currentUser)?.role || '' : '';
    } catch {
      currentRole = '';
    }
    if (currentToken && !user?.impersonatedBy && (currentRole === 'SUPER_ADMIN' || currentRole === 'ADMIN')) {
      localStorage.setItem('admin_token_backup', currentToken);
      if (currentUser) localStorage.setItem('admin_user_backup', currentUser);
    }
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('token', newToken);
    localStorage.setItem('user', JSON.stringify(newUser));
  };

  const stopImpersonation = async () => {
    try {
      await api.post('/auth/impersonation/stop');
    } catch {
      // Session may already be expired/ended — still restore the admin.
    }
    const backupToken = localStorage.getItem('admin_token_backup');
    const backupUser = localStorage.getItem('admin_user_backup');
    const portalBackupToken = localStorage.getItem('portal_token_backup');
    const portalBackupUser = localStorage.getItem('portal_user_backup');
    localStorage.removeItem('admin_token_backup');
    localStorage.removeItem('admin_user_backup');
    localStorage.removeItem('portal_token_backup');
    localStorage.removeItem('portal_user_backup');
    localStorage.removeItem('webmail_active_account_id');
    localStorage.removeItem('webmail_mailbox_email');
    if (backupToken) {
      // Same origin (local): restore the admin session right here.
      localStorage.setItem('token', backupToken);
      if (backupUser) localStorage.setItem('user', backupUser);
      window.location.href = '/admin?tab=businesses';
      return;
    }
    // Cross-domain (live): the admin session is still signed in on the
    // admin origin. Clear the impersonation session here, restore any
    // portal session that was here before, and hop back to Admin.
    if (portalBackupToken) {
      localStorage.setItem('token', portalBackupToken);
      if (portalBackupUser) localStorage.setItem('user', portalBackupUser);
    } else {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    }
    const adminOrigin = adminPortalOrigin();
    window.location.href = isCrossOrigin(adminOrigin)
      ? `${adminOrigin}/admin?tab=businesses`
      : '/admin/login';
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout, refreshProfile, startImpersonation, stopImpersonation }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
