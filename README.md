# unified-mail-box

> Enterprise Multi-Tenant Domain Email, Storage Allocation & Webmail Platform

**Unified Mail Box** is a multi-tenant email hosting and management solution designed to provide custom domain business emails, per-mailbox storage quota allocations, administrative DNS provisioning, and a standalone Webmail client.

---

## 🌟 Core Architecture & Portals

### 1. 📬 Dedicated Webmail Portal (`/webmail/login` & `/webmail`)
* Standalone, distraction-free Webmail workspace for individual mailbox users and employees.
* Direct authentication using mailbox email address (e.g. `info@yourdomain.com`) and mailbox password.
* Full Inbox, Sent, Drafts, Archive, and Trash folder organization.
* Rich message viewer (HTML & Plaintext formats).
* **`+ Compose Email`** modal supporting direct outbound email transmission.
* Live per-mailbox storage capacity and usage gauge.

### 2. 🏢 Client Management Portal (`/login` & `/dashboard`)
* Designed for account owners and organizations managing domain emails.
* **Storage Allocation Hub:** View total account storage capacity, assigned storage across mailboxes, actual data consumed, and available free capacity with live visualization.
* **`+ Create New Mail` Request Modal:** Submit new mailbox setup requests with chosen passwords and customized storage (1 GB default).
* **Per-Mailbox Storage Sliders:** Dynamically adjust storage quotas per email within account limits.
* Direct **"Open Webmail"** button to jump into webmail for any active mailbox.

### 3. 🛡️ Super Admin Console (`/admin/login` & `/admin`)
* Centralized administration for approval, DNS routing, and infrastructure management.
* **Pending Request Queue:** Review client mailbox creation requests with secure password decryption viewer.
* **DNS Records Helper:** Instant MX (`mail.domain.com`), SPF (`v=spf1 ...`), and DKIM configuration presets for Hostinger, Spaceship, and cPanel.
* **Total Account Storage Allotment:** Modify client storage ceilings (e.g., 10 GB, 50 GB, 100 GB).

---

## 🛠️ Tech Stack

* **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Lucide Icons
* **Backend:** Node.js, Express.js, TypeScript, Prisma ORM, MariaDB / MySQL
* **Security & Crypto:** AES-256-GCM Vault for at-rest credentials encryption, bcryptjs, JWT authentication, RBAC authorization
* **Protocols:** IMAP (TLS 993) & SMTP (SSL 465) multi-provider synchronization

---

## 🚀 Getting Started

### 1. Prerequisites
* Node.js v18+ or v20+
* pnpm (`npm install -g pnpm`)
* MariaDB or MySQL database

### 2. Setup & Installation
```bash
# Clone the repository
git clone https://github.com/TechSolutionor98/unified-mail-box.git
cd unified-mail-box

# Install root dependencies
pnpm install

# Setup backend environment
cp .env.example backend/.env

# Create/update the MySQL schema (review changes before using an existing database)
pnpm --dir backend run db:push
pnpm --dir backend run db:generate

# Start both frontend and backend
pnpm --dir backend run dev
pnpm --dir frontend run dev
```

Use the frontend origin for OAuth redirect URLs, as shown in `.env.example`, so the callback receives the browser's state cookie. Register the same URLs with Google/Microsoft.

### Verification

```bash
# Isolated backend unit tests; no live database or mail delivery
pnpm --dir backend test

# Frontend type checking and production browser checks (requires Chrome)
pnpm --dir frontend typecheck
pnpm --dir frontend test:browser

# Optional database integration tests: set TEST_DATABASE_URL to a separate
# disposable MySQL database with the current schema before running this
pnpm --dir backend test:integration
```

The integration suite modifies its database and has known outdated assertions; see `CODE_REVIEW.md`. Browser checks use fixture API responses and build into `.next-test`. See the review for remaining implementation gaps and live-service checks that have not been performed.

### 3. Application URLs
* **Website / Home:** `http://localhost:3000`
* **Client Portal:** `http://localhost:3000/login`
* **Webmail Portal:** `http://localhost:3000/webmail/login`
* **Admin Console:** `http://localhost:3000/admin/login`

---

## 📄 License
MIT License. Built by TechSolutionor.
