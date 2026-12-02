# Free Remote Website Management System (Cloudflare + GitHub)

This folder implements your **100% free** centralized Remote Website Management System using:
- **Cloudflare Workers + Cloudflare D1** (`cms-platform/worker/`) — Secure backend API, GitHub OAuth login, AES-256-GCM encrypted token storage, live config publishing, snapshot backups, and GitHub source-code proxy.
- **Separate Admin Control Center** (`cms-platform/admin/`) — Standalone static web app deployed to its own private Cloudflare Pages URL.
- **Portfolio Live-Loader** (`cms-config.js` + `remote-cms.js` in the root) — Hydrates your public portfolio with instant live updates from Cloudflare D1, while falling back cleanly to static HTML.

Everything runs on **$0/month free tiers** with **no credit card required**.

---

## Architecture Overview

1. **Public Site** (`https://your-portfolio.pages.dev` or GitHub Pages)
   - Serves the root portfolio files (`index.html`, `about.html`, `main.html`, `projects.html`, `certificates.html`, `contact.html`).
   - On page load, `remote-cms.js` fetches `GET /api/public/sites/portfolio` and applies live profile, hero, theme colors, custom CSS, announcement banner, maintenance mode, projects, and certificates.
2. **Private Admin URL** (`https://your-portfolio-admin.pages.dev`)
   - Deployed separately from `cms-platform/admin/`.
   - Protected by **GitHub OAuth + PKCE** in the Cloudflare Worker, strictly locked to `ALLOWED_GITHUB_USERNAME`.
   - Lets you **Publish Live** immediately to D1 or **Edit/Upload/Delete/Commit** any file in GitHub (which triggers automatic redeploy), plus create/restore snapshots and trigger deployments.

---

## Step-by-Step Free Setup & Deployment

### 1. Push Your Portfolio Repository to GitHub
1. Create a GitHub repository (for example, `Debela-Kebede/My-Portfolio`).
2. Push this project to `main`:
   ```powershell
   git add .
   git commit -m "Add Cloudflare Remote Website Management System"
   git branch -M main
   git remote add origin https://github.com/Debela-Kebede/My-Portfolio.git
   git push -u origin main
   ```

### 2. Deploy the Cloudflare Worker + D1 Database
1. Sign up for a free Cloudflare account at `https://dash.cloudflare.com`.
2. Install Wrangler inside `cms-platform/worker/`:
   ```powershell
   cd "cms-platform/worker"
   npm install
   npx wrangler login
   ```
3. Create the free D1 database:
   ```powershell
   npx wrangler d1 create remote_cms_db
   ```
   Copy the printed `database_id` into `cms-platform/worker/wrangler.toml`.
4. Initialize the database tables:
   ```powershell
   npm run db:init:remote
   ```
5. Deploy the Worker once to get your permanent `*.workers.dev` URL:
   ```powershell
   npm run deploy
   ```
   Example Worker URL: `https://remote-website-cms-api.<your-subdomain>.workers.dev`

### 3. Create the Free GitHub OAuth App
1. Go to **GitHub → Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Fill in:
   - **Application name:** `Remote Website Control Center`
   - **Homepage URL:** `https://your-portfolio-admin.pages.dev` (your separate Admin Cloudflare Pages URL)
   - **Authorization callback URL:** `https://remote-website-cms-api.<your-subdomain>.workers.dev/api/auth/callback`
3. Copy the **Client ID** and generate a **Client Secret**.
4. Save them as encrypted Cloudflare Worker secrets (never committed to Git):
   ```powershell
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   npx wrangler secret put SESSION_SECRET
   ```
   *(For `SESSION_SECRET`, paste any random 40+ character string.)*

### 4. Deploy the Separate Admin URL (`cms-platform/admin/`)
1. Update `cms-platform/admin/config.js` with your deployed Worker URL:
   ```js
   window.REMOTE_ADMIN_CONFIG = {
     API_BASE_URL: "https://remote-website-cms-api.<your-subdomain>.workers.dev"
   };
   ```
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git** (or upload `cms-platform/admin/` directly via Wrangler):
   - **Project name:** `my-portfolio-admin` (gives you `https://my-portfolio-admin.pages.dev`)
   - **Build command:** *(leave empty)*
   - **Build output directory:** `cms-platform/admin`
3. Update `ADMIN_ORIGIN` in `cms-platform/worker/wrangler.toml` to match your exact Admin Pages URL (e.g., `https://my-portfolio-admin.pages.dev`) and redeploy the Worker:
   ```powershell
   npx wrangler deploy
   ```

### 5. Deploy the Public Portfolio & Connect Live-Loader
1. Set your Worker URL in `cms-config.js` at the root of the repo:
   ```js
   window.PORTFOLIO_CMS_CONFIG = {
     API_BASE_URL: "https://remote-website-cms-api.<your-subdomain>.workers.dev",
     SITE_SLUG: "portfolio"
   };
   ```
2. Host the root directory on **Cloudflare Pages** (free, unlimited bandwidth) with:
   - **Build command:** *(leave empty)*
   - **Build output directory:** `/`
   *(Or keep using GitHub Pages via `.github/workflows/pages.yml`.)*
3. *(Optional)* In Cloudflare Pages → your public site → **Settings → Builds & deployments → Deploy hooks**, create a deploy hook URL and paste it inside **Admin Console → Site Settings & Audit** so the **Trigger Deploy** button works with one click.

---

## Local Testing
Run the automated Worker test suite (no Cloudflare login needed):
```powershell
cd "cms-platform/worker"
npm test
```
