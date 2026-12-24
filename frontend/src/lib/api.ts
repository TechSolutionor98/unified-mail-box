import axios from 'axios';
import { adminPortalOrigin, isCrossOrigin } from './portal-origins';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Attach Authorization Bearer token to requests
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// Handle 401 Unauthorized
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && typeof window !== 'undefined') {
      const pathname = window.location.pathname;
      const publicAuth = ['/login', '/register', '/admin/login', '/webmail/login', '/impersonate'].some((route) => pathname === route || pathname.startsWith(`${route}/`));
      // Password confirmation failures must remain visible in the current form.
      const passwordConfirmation = ['/auth/reauth', '/auth/change-email', '/auth/change-password'].includes(error.config?.url) || error.response.data?.reauthRequired;
      if (!publicAuth && !passwordConfirmation) {
        // Expired admin panel (impersonation) session: restore the backed
        // up admin session instead of dumping the admin at login.
        const backupToken = localStorage.getItem('admin_token_backup');
        const backupUser = localStorage.getItem('admin_user_backup');
        if (backupToken && !pathname.startsWith('/admin')) {
          localStorage.removeItem('admin_token_backup');
          localStorage.removeItem('admin_user_backup');
          localStorage.setItem('token', backupToken);
          if (backupUser) localStorage.setItem('user', backupUser);
          window.location.href = '/admin?tab=businesses';
          return Promise.reject(error);
        }
        // Expired impersonation on the client-portal origin: the admin
        // session is on the admin origin, so go back there instead of
        // dumping the admin at the client login.
        let wasImpersonating = false;
        try {
          wasImpersonating = Boolean(JSON.parse(localStorage.getItem('user') || '{}')?.impersonatedBy);
        } catch {
          wasImpersonating = false;
        }
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('admin_token_backup');
        localStorage.removeItem('admin_user_backup');
        localStorage.removeItem('portal_token_backup');
        localStorage.removeItem('portal_user_backup');
        const adminOrigin = adminPortalOrigin();
        window.location.href = wasImpersonating && isCrossOrigin(adminOrigin)
          ? `${adminOrigin}/admin?tab=businesses`
          : pathname.startsWith('/webmail') ? '/webmail/login'
          : pathname.startsWith('/admin') ? '/admin/login' : '/login';
      }
    }
    return Promise.reject(error);
  }
);
