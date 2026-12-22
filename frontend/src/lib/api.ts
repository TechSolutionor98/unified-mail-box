import axios from 'axios';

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
      const publicAuth = ['/login', '/register', '/admin/login', '/webmail/login'].some((route) => pathname === route || pathname.startsWith(`${route}/`));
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
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('admin_token_backup');
        localStorage.removeItem('admin_user_backup');
        window.location.href = pathname.startsWith('/webmail') ? '/webmail/login'
          : pathname.startsWith('/admin') ? '/admin/login' : '/login';
      }
    }
    return Promise.reject(error);
  }
);
