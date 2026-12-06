# 🚀 Portfolio Deployment Guide

## Overview
This guide will help you deploy your portfolio to get:
1. **Vercel URL**: `https://debela-portfolio.vercel.app` (or similar)
2. **Custom Domain**: `https://debela.is-a.dev` (or your chosen name)

---

## 📋 Prerequisites

- ✅ GitHub account (you have this)
- ✅ Portfolio code ready (done)
- ✅ GitHub repository: `https://github.com/Debela-Kebede/My_Portfolio`

---

## 🎯 STEP 1: Deploy to Vercel

### 1.1 Sign Up for Vercel

1. Go to: **https://vercel.com/signup**
2. Click **"Continue with GitHub"**
3. Log in with your GitHub account
4. Authorize Vercel to access your GitHub

### 1.2 Import Your Repository

1. After login, you'll see Vercel dashboard
2. Click **"Add New..."** → **"Project"**
3. Click **"Import Git Repository"**
4. Find **"My_Portfolio"** in the list
   - If you don't see it, click **"Adjust GitHub App Permissions"**
   - Grant Vercel access to your private repository
5. Click **"Import"** next to "My_Portfolio"

### 1.3 Configure Project

**Project Settings Screen:**

```
Framework Preset: Other (or leave as detected)
Root Directory: ./
Build Command: (leave empty - no build needed)
Output Directory: (leave empty - no build needed)
Install Command: (leave empty - no dependencies)
```

**Environment Variables:**
- Skip this (not needed for static site)

**Click "Deploy"**

### 1.4 Wait for Deployment

- Takes 30-60 seconds
- You'll see a progress screen
- When done, you'll see: **"Congratulations! 🎉"**

### 1.5 Get Your Vercel URL

After deployment:
1. You'll see your live site
2. URL will be something like: `https://my-portfolio-xxx.vercel.app`
3. Click on the URL to test your site
4. **Copy this URL** - you'll need it for Step 2

### 1.6 Customize Project Name (Optional)

1. Go to **Project Settings** → **General**
2. Find **"Project Name"**
3. Change to: `debela-portfolio` (or your preferred name)
4. Your URL becomes: `https://debela-portfolio.vercel.app`
5. Save changes

---

## 🎯 STEP 2: Register is-a.dev Subdomain

### 2.1 Choose Your Subdomain

Pick a name (examples):
- `debela.is-a.dev`
- `debela-kebede.is-a.dev`
- `debelakebede.is-a.dev`

**Rules:**
- Only lowercase letters, numbers, and hyphens
- Must be unique (not taken by others)

### 2.2 Fork is-a.dev Repository

1. Go to: **https://github.com/is-a-dev/register**
2. Click **"Fork"** button (top right)
3. This creates a copy in your GitHub account

### 2.3 Create Your Domain File

**In your forked repository:**

1. Navigate to the `domains` folder
2. Click **"Add file"** → **"Create new file"**
3. Name the file: `debela.json` (or your chosen subdomain name)
4. Paste this content:

```json
{
  "owner": {
    "username": "Debela-Kebede",
    "email": "debsakiya@gmail.com"
  },
  "record": {
    "CNAME": "cname.vercel-dns.com"
  }
}
```

5. Click **"Commit changes"**
6. Add commit message: "Add debela.is-a.dev subdomain"
7. Click **"Commit changes"** again

### 2.4 Create Pull Request

1. Go to your forked repository's main page
2. Click **"Contribute"** → **"Open pull request"**
3. Title: `Add debela.is-a.dev`
4. Description:
```
Requesting subdomain: debela.is-a.dev
Portfolio website for Debela Kebede
Target: Vercel deployment
```
5. Click **"Create pull request"**

### 2.5 Wait for Approval

- is-a.dev maintainers review requests
- Usually approved within **24-48 hours**
- You'll get email notification when approved
- Once merged, your domain becomes active

### 2.6 Add Domain to Vercel

**After is-a.dev approves your PR:**

1. Go to your Vercel dashboard
2. Open your project: `debela-portfolio`
3. Go to **Settings** → **Domains**
4. Click **"Add"**
5. Enter: `debela.is-a.dev` (your chosen subdomain)
6. Click **"Add"**
7. Vercel will automatically configure it

**Wait 5-10 minutes for DNS propagation**

---

## ✅ STEP 3: Verify Everything Works

### Test Your URLs

**Primary URL (Vercel):**
```
https://debela-portfolio.vercel.app
```
- Should load immediately after Step 1

**Custom URL (is-a.dev):**
```
https://debela.is-a.dev
```
- Works after Step 2 is approved (24-48 hours)

### Both URLs show the same site!

---

## 🔄 Future Updates Workflow

After initial deployment, updating is simple:

### In VS Code:

1. **Make changes** to any files (HTML, CSS, JS, images)
2. **Save files**
3. **Commit changes:**
   - Open Source Control panel (Ctrl+Shift+G)
   - Stage changes (+ icon)
   - Write commit message
   - Click ✓ Commit
4. **Push to GitHub:**
   - Click "..." → "Push"
   - Or click sync icon

### Automatic Deployment:

- Vercel detects your push
- Auto-deploys in 30-60 seconds
- Both URLs update automatically:
  - `https://debela-portfolio.vercel.app` ✅
  - `https://debela.is-a.dev` ✅

**You're done!** No manual deployment needed.

---

## 🎯 Quick Reference

### Your URLs (after setup):

| Type | URL | When Available |
|------|-----|----------------|
| Vercel | `https://debela-portfolio.vercel.app` | Immediately |
| Custom | `https://debela.is-a.dev` | After PR approval |

### Important Links:

- **Vercel Dashboard**: https://vercel.com/dashboard
- **Project Settings**: https://vercel.com/[your-project]/settings
- **is-a.dev Register**: https://github.com/is-a-dev/register
- **Your GitHub Repo**: https://github.com/Debela-Kebede/My_Portfolio

---

## 🆘 Troubleshooting

### "I don't see my repository in Vercel"
→ Click "Adjust GitHub App Permissions" and grant access to private repos

### "Vercel deployment failed"
→ Check if all your file paths are correct (case-sensitive)
→ Ensure `index.html` exists in root directory

### "is-a.dev PR was rejected"
→ Check subdomain isn't taken
→ Ensure JSON format is correct
→ Follow their naming rules

### "Custom domain not working"
→ Wait 24-48 hours after PR approval
→ Check DNS propagation: https://dnschecker.org
→ Verify domain added in Vercel settings

### "Changes not showing after push"
→ Wait 1-2 minutes for deployment
→ Hard refresh browser (Ctrl+F5)
→ Check Vercel dashboard for deployment status

---

## 📞 Need Help?

If you encounter issues:
1. Check Vercel deployment logs in dashboard
2. Verify GitHub push was successful
3. Contact me for assistance

---

## 🎉 Success Checklist

After completing both steps:

- ✅ Portfolio deployed to Vercel
- ✅ Vercel URL working: `https://debela-portfolio.vercel.app`
- ✅ is-a.dev subdomain registered
- ✅ Custom URL working: `https://debela.is-a.dev`
- ✅ Auto-deployment configured
- ✅ Can update by pushing to GitHub
- ✅ Both URLs show your portfolio
- ✅ Source code stays private on GitHub

**Your portfolio is now live and professional! 🚀**

Share your link:
- Resume/CV: "Portfolio: https://debela.is-a.dev"
- LinkedIn: Add to website field
- Email signature
- Job applications

---

**Built with 💙 by Debela Kebede Bekele**
