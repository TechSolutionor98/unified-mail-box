# Live deploy — Unified Mail Box (VPS, 3 subdomains)

One Next.js app serves all three hosts; `frontend/src/middleware.ts` routes by hostname.

| Subdomain | Serves |
|---|---|
| `tpanel.techsolutionor.com` | Main panel — landing, sign in / register, dashboard |
| `mail.techsolutionor.com` | Webmail only — mail login + inbox |
| `superadminpanel.techsolutionor.com` | Admin console only |
| `mailbackend.techsolutionor.com` | Backend API direct — Express on :7070 (health checks, API clients; the frontend uses same-origin `/api` and does not need it) |

## 1. DNS — point the subdomains at the VPS

Wherever `techsolutionor.com` DNS is managed (registrar / Hostinger / Cloudflare):

- Delete the old A records for `tpanel`, `mail`, `superadminpanel` (this detaches
  them from the previous website).
- Add new A records, all pointing at the VPS IP:
  - `tpanel` → `<VPS IP>`
  - `mail` → `<VPS IP>`
  - `superadminpanel` → `<VPS IP>`
  - `mailbackend` → `<VPS IP>` (backend API direct)
- DNS takes a few minutes to a few hours to propagate. Check with:
  `nslookup tpanel.techsolutionor.com` (should return the VPS IP).

## 2. VPS — first-time setup (once)

- Ubuntu 22.04/24.04, Node.js 20+, pnpm, PM2, Nginx, Certbot.
- MySQL/MariaDB running + a database + user for the app
  (e.g. database `emailhub`, user `emailhub`).
- Redis optional (backend falls back to an in-memory queue without it).
- Clone the repo and check out `testing`:
  ```
  git clone https://github.com/TechSolutionor98/unified-mail-box.git
  cd unified-mail-box
  git checkout testing
  ```

## 3. .env files — on the VPS only, never committed

```
cp deploy/.env.backend.example backend/.env
cp deploy/.env.frontend.example frontend/.env.production
```

Then edit `backend/.env`: set `DATABASE_URL`, fresh `ENCRYPTION_KEY` /
`JWT_SECRET` (`openssl rand -hex 32`), super admin email/password.
`frontend/.env.production` is ready as-is for a same-VPS backend.

## 4. Deploy / update

```
bash deploy/deploy.sh
```

This pulls `testing`, installs deps, runs Prisma generate + `db push`,
builds backend + frontend, restarts both with PM2, and reloads Nginx.
First deploy only — create the super admin:

```
pnpm --dir backend db:seed
```

## 5. HTTPS (once)

Install Nginx config first (the deploy script reloads Nginx, but the
config file itself is installed once):

```
sudo cp deploy/nginx.conf /etc/nginx/sites-available/unified-mail-box
sudo ln -s /etc/nginx/sites-available/unified-mail-box /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d tpanel.techsolutionor.com -d mail.techsolutionor.com -d superadminpanel.techsolutionor.com -d mailbackend.techsolutionor.com
```
(Adding a subdomain later: `sudo certbot --nginx -d mailbackend.techsolutionor.com` — it installs the cert into the matching server block.)

## 6. Verify

- `https://tpanel.techsolutionor.com` — landing + login/register
- `https://mail.techsolutionor.com` — redirects to mail login
- `https://superadminpanel.techsolutionor.com` — redirects to admin console
- Backend: `curl http://127.0.0.1:7070/health`
- Backend direct: `curl https://mailbackend.techsolutionor.com/health`
- Logs: `pm2 logs unified-mail-backend` / `pm2 logs unified-mail-frontend`
