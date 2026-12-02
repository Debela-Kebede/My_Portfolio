# GitHub OAuth Setup Script for Local Development
# Run this script to configure your OAuth secrets

Write-Host "🔐 GitHub OAuth Configuration Setup" -ForegroundColor Cyan
Write-Host "====================================`n" -ForegroundColor Cyan

# Check if .dev.vars already exists
if (Test-Path ".dev.vars") {
    Write-Host "⚠️  .dev.vars file already exists!" -ForegroundColor Yellow
    $overwrite = Read-Host "Do you want to overwrite it? (y/N)"
    if ($overwrite -ne "y" -and $overwrite -ne "Y") {
        Write-Host "Exiting without changes." -ForegroundColor Gray
        exit
    }
}

Write-Host "`n📋 Step 1: Create GitHub OAuth App" -ForegroundColor Green
Write-Host "--------------------------------------"
Write-Host "1. Go to: https://github.com/settings/developers"
Write-Host "2. Click 'New OAuth App'"
Write-Host "3. Fill in:"
Write-Host "   - Application name: My Portfolio CMS"
Write-Host "   - Homepage URL: http://localhost:8788"
Write-Host "   - Callback URL: http://127.0.0.1:8787/api/auth/callback"
Write-Host "4. Click 'Register application'"
Write-Host "5. Copy the Client ID and generate a Client Secret`n"

$openBrowser = Read-Host "Open GitHub OAuth settings in browser? (Y/n)"
if ($openBrowser -ne "n" -and $openBrowser -ne "N") {
    Start-Process "https://github.com/settings/developers"
}

Write-Host "`n📝 Step 2: Enter Your OAuth Credentials" -ForegroundColor Green
Write-Host "--------------------------------------"

$clientId = Read-Host "Enter your GitHub Client ID"
$clientSecret = Read-Host "Enter your GitHub Client Secret" -AsSecureString
$clientSecretPlain = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($clientSecret)
)

Write-Host "`n🔑 Step 3: Generate Session Secret" -ForegroundColor Green
Write-Host "--------------------------------------"
Write-Host "Generating a secure random session secret..."

# Generate a random 64-character hex string
$sessionSecret = -join ((0..63) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })

Write-Host "✅ Session secret generated!`n"

# Create .dev.vars file
$devVarsContent = @"
# Local Development Secrets
# DO NOT COMMIT THIS FILE - it's in .gitignore

GITHUB_CLIENT_ID=$clientId
GITHUB_CLIENT_SECRET=$clientSecretPlain
SESSION_SECRET=$sessionSecret
"@

$devVarsContent | Out-File -FilePath ".dev.vars" -Encoding UTF8 -NoNewline

Write-Host "✅ Configuration Complete!" -ForegroundColor Green
Write-Host "====================================`n" -ForegroundColor Green
Write-Host "Your OAuth secrets have been saved to .dev.vars" -ForegroundColor Cyan
Write-Host "This file is gitignored and won't be committed.`n" -ForegroundColor Gray

Write-Host "🚀 Next Steps:" -ForegroundColor Yellow
Write-Host "1. Restart your worker: npm run dev"
Write-Host "2. Open: http://localhost:8788"
Write-Host "3. Click 'Sign in with GitHub'`n"

Write-Host "💡 For production deployment, use:" -ForegroundColor Yellow
Write-Host "   npx wrangler secret put GITHUB_CLIENT_ID"
Write-Host "   npx wrangler secret put GITHUB_CLIENT_SECRET"
Write-Host "   npx wrangler secret put SESSION_SECRET`n"
