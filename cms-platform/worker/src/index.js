import { createDefaultSiteConfig } from "./default-config.js";
import {
  decryptText,
  encryptText,
  parseCookies,
  randomToken,
  serializeCookie,
  sha256Base64Url,
  signValue,
  verifySignedValue
} from "./crypto.js";
import {
  deleteFileContent,
  exchangeOAuthCode,
  fetchGitHubUser,
  getCommitDetails,
  getFileContent,
  getRepoTree,
  listCommits,
  putFileContent,
  triggerWorkflowDispatch
} from "./github.js";

const SESSION_COOKIE_NAME = "rcms_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutes

function nowIso(offsetSeconds = 0) {
  return new Date(Date.now() + offsetSeconds * 1000).toISOString();
}

function parseCsvList(value) {
  return String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function getAllowedAdminOrigins(env) {
  const configured = parseCsvList(env.ADMIN_ORIGIN);
  return configured.length > 0 ? configured : ["http://localhost:8788"];
}

function isOriginAllowed(origin, allowedList) {
  if (!origin) return false;
  if (allowedList.includes("*")) return true;
  return allowedList.includes(origin);
}

function buildCorsHeaders(request, env, isPublic) {
  const origin = request.headers.get("Origin");
  const headers = {
    "Vary": "Origin"
  };

  if (isPublic) {
    const allowedPublic = parseCsvList(env.PUBLIC_ORIGINS || "*");
    if (allowedPublic.includes("*")) {
      headers["Access-Control-Allow-Origin"] = "*";
    } else if (origin && isOriginAllowed(origin, allowedPublic)) {
      headers["Access-Control-Allow-Origin"] = origin;
    }
    headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    return headers;
  }

  const allowedAdmin = getAllowedAdminOrigins(env);
  if (origin && isOriginAllowed(origin, allowedAdmin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
  headers["Access-Control-Allow-Headers"] = "Content-Type, X-GitHub-Token";
  return headers;
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders
    }
  });
}

function errorResponse(message, status = 400, extraHeaders = {}) {
  return jsonResponse({ error: message }, status, extraHeaders);
}

function validateSlug(slug) {
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(String(slug || ""));
}

function sanitizeRepoPath(path) {
  const clean = String(path || "").trim().replace(/^\/+/, "");
  if (!clean || clean.includes("..") || clean.includes("\\")) {
    return null;
  }
  return clean;
}

function parseJsonSafe(raw, fallback = null) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function ensureDefaultSiteSeeded(env) {
  const countRow = await env.DB.prepare("SELECT COUNT(*) AS count FROM sites").first();
  if (countRow && Number(countRow.count) > 0) return;

  const slug = env.DEFAULT_SITE_SLUG || "portfolio";
  const owner = env.ALLOWED_GITHUB_USERNAME || "Debela-Kebede";
  const defaultConfig = createDefaultSiteConfig("Debela Kebede");
  const jsonText = JSON.stringify(defaultConfig);
  const now = nowIso();

  const insert = await env.DB.prepare(
    `INSERT INTO sites (
      slug, name, public_url, repo_owner, repo_name, default_branch,
      deploy_hook_url, draft_config_json, published_config_json,
      published_version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  )
    .bind(
      slug,
      "Debela Kebede Portfolio",
      "",
      owner,
      "My-Portfolio",
      "main",
      "",
      jsonText,
      jsonText,
      now,
      now
    )
    .run();

  const siteId = insert.meta?.last_row_id;
  if (siteId) {
    await insertSnapshot(env, {
      siteId,
      version: 1,
      label: "Initial portfolio baseline",
      configJson: jsonText,
      createdBy: "system",
      createdAt: now
    });
  }
}

async function insertSnapshot(env, { siteId, version, label, configJson, createdBy, createdAt = nowIso() }) {
  return env.DB.prepare(
    `INSERT INTO site_snapshots (site_id, version, label, config_json, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(siteId, version, label, configJson, createdBy, createdAt)
    .run();
}

async function getSiteBySlug(env, slug) {
  await ensureDefaultSiteSeeded(env);
  return env.DB.prepare("SELECT * FROM sites WHERE slug = ?").bind(slug).first();
}

async function recordAudit(env, { siteId = null, actor, action, summary }) {
  await env.DB.prepare(
    `INSERT INTO audit_logs (site_id, actor, action, summary, created_at)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(siteId, actor, action, summary, nowIso())
    .run();
}

function getCookieSettings(requestUrl) {
  const isHttps = requestUrl.protocol === "https:";
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? "None" : "Lax",
    path: "/"
  };
}

async function getAuthenticatedSession(request, env) {
  // Check for token-based authentication first (X-GitHub-Token header)
  const headerToken = request.headers.get("X-GitHub-Token");
  if (headerToken) {
    try {
      // Verify token with GitHub API
      const user = await fetchGitHubUser(headerToken);
      
      // Check if user is authorized
      const allowedUser = String(env.ALLOWED_GITHUB_USERNAME || "").trim().toLowerCase();
      if (allowedUser && user.login.toLowerCase() !== allowedUser) {
        return null;
      }
      
      // Return session-like object for token-based auth
      return {
        id: `token-${Date.now()}`,
        githubLogin: user.login,
        githubName: user.name || user.login,
        avatarUrl: user.avatar_url,
        expiresAt: null,
        githubToken: headerToken
      };
    } catch (err) {
      console.error('Token auth failed:', err);
      return null;
    }
  }

  // Fall back to OAuth session-based authentication
  if (!env.SESSION_SECRET) {
    throw new Error("Worker SESSION_SECRET is not configured");
  }
  const cookies = parseCookies(request.headers.get("Cookie"));
  const signedSessionId = cookies[SESSION_COOKIE_NAME];
  if (!signedSessionId) return null;

  const sessionId = await verifySignedValue(signedSessionId, env.SESSION_SECRET);
  if (!sessionId) return null;

  const session = await env.DB.prepare("SELECT * FROM sessions WHERE id = ?").bind(sessionId).first();
  if (!session) return null;

  if (Date.parse(session.expires_at) <= Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
    return null;
  }

  const allowedUser = String(env.ALLOWED_GITHUB_USERNAME || "").trim().toLowerCase();
  if (allowedUser && session.github_login.toLowerCase() !== allowedUser) {
    return null;
  }

  const githubToken = await decryptText(session.encrypted_github_token, env.SESSION_SECRET);
  return {
    id: session.id,
    githubLogin: session.github_login,
    githubName: session.github_name,
    avatarUrl: session.avatar_url,
    expiresAt: session.expires_at,
    githubToken
  };
}

function serializeSiteSummary(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    publicUrl: row.public_url,
    repoOwner: row.repo_owner,
    repoName: row.repo_name,
    defaultBranch: row.default_branch,
    hasDeployHook: Boolean(row.deploy_hook_url),
    publishedVersion: row.published_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function ensureAdminCsrfOrigin(request, env) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  return isOriginAllowed(origin, getAllowedAdminOrigins(env));
}

async function handlePublicRoutes(request, env, pathname, corsHeaders) {
  if (pathname === "/api/public/health") {
    return jsonResponse({ ok: true, service: "remote-website-cms-api", timestamp: nowIso() }, 200, corsHeaders);
  }

  const match = pathname.match(/^\/api\/public\/sites\/([a-z0-9-]+)$/);
  if (match && request.method === "GET") {
    const slug = match[1];
    const site = await getSiteBySlug(env, slug);
    if (!site) {
      return errorResponse("Site not found", 404, corsHeaders);
    }
    const config = parseJsonSafe(site.published_config_json, {});
    return jsonResponse(
      {
        site: {
          slug: site.slug,
          name: site.name,
          version: site.published_version,
          updatedAt: site.updated_at
        },
        config
      },
      200,
      {
        ...corsHeaders,
        "Cache-Control": "no-store, max-age=0"
      }
    );
  }

  return errorResponse("Not found", 404, corsHeaders);
}

async function handleAuthRoutes(request, url, env, pathname, corsHeaders) {
  const cookieOpts = getCookieSettings(url);

  if (pathname === "/api/auth/login" && request.method === "GET") {
    if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.SESSION_SECRET) {
      return errorResponse("OAuth secrets are not configured on the Worker", 500, corsHeaders);
    }

    const allowedOrigins = getAllowedAdminOrigins(env);
    const requestedRedirect = url.searchParams.get("redirect_origin") || allowedOrigins[0];
    if (!isOriginAllowed(requestedRedirect, allowedOrigins)) {
      return errorResponse("Redirect origin is not allowed", 403, corsHeaders);
    }

    const state = randomToken(24);
    const codeVerifier = randomToken(32);
    const codeChallenge = await sha256Base64Url(codeVerifier);

    await env.DB.prepare(
      `INSERT INTO oauth_states (state, code_verifier, redirect_origin, expires_at)
       VALUES (?, ?, ?, ?)`
    )
      .bind(state, codeVerifier, requestedRedirect, nowIso(OAUTH_STATE_TTL_SECONDS))
      .run();

    const callbackUrl = `${url.origin}/api/auth/callback`;
    const ghAuthUrl = new URL("https://github.com/login/oauth/authorize");
    ghAuthUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
    ghAuthUrl.searchParams.set("redirect_uri", callbackUrl);
    ghAuthUrl.searchParams.set("scope", "repo read:user");
    ghAuthUrl.searchParams.set("state", state);
    ghAuthUrl.searchParams.set("code_challenge", codeChallenge);
    ghAuthUrl.searchParams.set("code_challenge_method", "S256");

    return Response.redirect(ghAuthUrl.toString(), 302);
  }

  if (pathname === "/api/auth/callback" && request.method === "GET") {
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const oauthErr = url.searchParams.get("error");

    if (oauthErr) {
      return errorResponse(`GitHub OAuth error: ${oauthErr}`, 401, corsHeaders);
    }
    if (!code || !state) {
      return errorResponse("Missing code or state", 400, corsHeaders);
    }

    const stateRow = await env.DB.prepare("SELECT * FROM oauth_states WHERE state = ?").bind(state).first();
    await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();

    if (!stateRow || Date.parse(stateRow.expires_at) <= Date.now()) {
      return errorResponse("OAuth state expired or invalid", 400, corsHeaders);
    }

    const callbackUrl = `${url.origin}/api/auth/callback`;
    const token = await exchangeOAuthCode({
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      code,
      redirectUri: callbackUrl,
      codeVerifier: stateRow.code_verifier
    });

    const ghUser = await fetchGitHubUser(token);
    const allowedUser = String(env.ALLOWED_GITHUB_USERNAME || "").trim().toLowerCase();
    if (!allowedUser || ghUser.login.toLowerCase() !== allowedUser) {
      return errorResponse(
        `Access denied for GitHub user '${ghUser.login}'. Only '${env.ALLOWED_GITHUB_USERNAME}' is authorized.`,
        403,
        corsHeaders
      );
    }

    const sessionId = randomToken(32);
    const encryptedToken = await encryptText(token, env.SESSION_SECRET);
    const now = nowIso();
    const expiresAt = nowIso(SESSION_TTL_SECONDS);

    await env.DB.prepare(
      `INSERT INTO sessions (id, github_login, github_name, avatar_url, encrypted_github_token, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        sessionId,
        ghUser.login,
        ghUser.name || ghUser.login,
        ghUser.avatar_url || "",
        encryptedToken,
        expiresAt,
        now
      )
      .run();

    await recordAudit(env, {
      actor: ghUser.login,
      action: "auth.login",
      summary: "Signed in via GitHub OAuth"
    });

    const signedCookieVal = await signValue(sessionId, env.SESSION_SECRET);
    const cookieHeader = serializeCookie(SESSION_COOKIE_NAME, signedCookieVal, {
      ...cookieOpts,
      maxAge: SESSION_TTL_SECONDS
    });

    return new Response(null, {
      status: 302,
      headers: {
        Location: stateRow.redirect_origin,
        "Set-Cookie": cookieHeader
      }
    });
  }

  if (pathname === "/api/auth/me" && request.method === "GET") {
    const session = await getAuthenticatedSession(request, env);
    if (!session) {
      return errorResponse("Not authenticated", 401, corsHeaders);
    }
    return jsonResponse(
      {
        authenticated: true,
        user: {
          login: session.githubLogin,
          name: session.githubName,
          avatarUrl: session.avatarUrl,
          expiresAt: session.expiresAt
        }
      },
      200,
      corsHeaders
    );
  }

  if (pathname === "/api/auth/logout" && request.method === "POST") {
    if (!ensureAdminCsrfOrigin(request, env)) {
      return errorResponse("Invalid origin", 403, corsHeaders);
    }
    const session = await getAuthenticatedSession(request, env);
    if (session) {
      await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(session.id).run();
    }
    const clearedCookie = serializeCookie(SESSION_COOKIE_NAME, "", {
      ...cookieOpts,
      maxAge: 0
    });
    return jsonResponse({ ok: true }, 200, {
      ...corsHeaders,
      "Set-Cookie": clearedCookie
    });
  }

  return errorResponse("Not found", 404, corsHeaders);
}

async function requireSiteRepo(site, corsHeaders) {
  if (!site.repo_owner || !site.repo_name) {
    return errorResponse("GitHub repository owner/name is not configured for this site", 400, corsHeaders);
  }
  return null;
}

async function handleAdminRoutes(request, url, env, pathname, corsHeaders) {
  if (!ensureAdminCsrfOrigin(request, env)) {
    return errorResponse("Invalid request origin", 403, corsHeaders);
  }

  const session = await getAuthenticatedSession(request, env);
  if (!session) {
    return errorResponse("Authentication required", 401, corsHeaders);
  }

  // List all sites
  if (pathname === "/api/admin/sites" && request.method === "GET") {
    await ensureDefaultSiteSeeded(env);
    const rows = await env.DB.prepare("SELECT * FROM sites ORDER BY id ASC").all();
    return jsonResponse(
      { sites: (rows.results || []).map(serializeSiteSummary) },
      200,
      corsHeaders
    );
  }

  // Create a new managed site
  if (pathname === "/api/admin/sites" && request.method === "POST") {
    const body = await readJsonBody(request);
    if (!body || !validateSlug(body.slug) || !String(body.name || "").trim()) {
      return errorResponse("Valid slug (lowercase alphanumeric/hyphens) and name are required", 400, corsHeaders);
    }
    if (body.deployHookUrl && !String(body.deployHookUrl).startsWith("https://")) {
      return errorResponse("Deploy hook URL must use https://", 400, corsHeaders);
    }

    const existing = await env.DB.prepare("SELECT id FROM sites WHERE slug = ?").bind(body.slug).first();
    if (existing) {
      return errorResponse(`Site '${body.slug}' already exists`, 409, corsHeaders);
    }

    const starterConfig = createDefaultSiteConfig(body.name.trim());
    const jsonText = JSON.stringify(starterConfig);
    const now = nowIso();

    const insert = await env.DB.prepare(
      `INSERT INTO sites (
        slug, name, public_url, repo_owner, repo_name, default_branch,
        deploy_hook_url, draft_config_json, published_config_json,
        published_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
      .bind(
        body.slug,
        body.name.trim(),
        String(body.publicUrl || "").trim(),
        String(body.repoOwner || session.githubLogin).trim(),
        String(body.repoName || "").trim(),
        String(body.defaultBranch || "main").trim(),
        String(body.deployHookUrl || "").trim(),
        jsonText,
        jsonText,
        now,
        now
      )
      .run();

    const siteId = insert.meta?.last_row_id;
    await insertSnapshot(env, {
      siteId,
      version: 1,
      label: "Initial site creation",
      configJson: jsonText,
      createdBy: session.githubLogin,
      createdAt: now
    });

    await recordAudit(env, {
      siteId,
      actor: session.githubLogin,
      action: "site.create",
      summary: `Created site '${body.slug}'`
    });

    const created = await getSiteBySlug(env, body.slug);
    return jsonResponse({ site: serializeSiteSummary(created) }, 201, corsHeaders);
  }

  // Site-specific routes: /api/admin/sites/:slug/...
  const siteMatch = pathname.match(/^\/api\/admin\/sites\/([a-z0-9-]+)(?:\/(.*))?$/);
  if (!siteMatch) {
    return errorResponse("Not found", 404, corsHeaders);
  }

  const slug = siteMatch[1];
  const subPath = siteMatch[2] || "";
  const site = await getSiteBySlug(env, slug);
  if (!site) {
    return errorResponse("Site not found", 404, corsHeaders);
  }

  // Update site metadata
  if (subPath === "" && request.method === "PATCH") {
    const body = await readJsonBody(request);
    if (!body) return errorResponse("Invalid JSON body", 400, corsHeaders);

    const deployHookUrl = body.deployHookUrl !== undefined ? String(body.deployHookUrl).trim() : site.deploy_hook_url;
    if (deployHookUrl && !deployHookUrl.startsWith("https://")) {
      return errorResponse("Deploy hook URL must use https://", 400, corsHeaders);
    }

    const name = body.name !== undefined ? String(body.name).trim() || site.name : site.name;
    const publicUrl = body.publicUrl !== undefined ? String(body.publicUrl).trim() : site.public_url;
    const repoOwner = body.repoOwner !== undefined ? String(body.repoOwner).trim() : site.repo_owner;
    const repoName = body.repoName !== undefined ? String(body.repoName).trim() : site.repo_name;
    const defaultBranch = body.defaultBranch !== undefined ? String(body.defaultBranch).trim() || "main" : site.default_branch;

    await env.DB.prepare(
      `UPDATE sites
       SET name = ?, public_url = ?, repo_owner = ?, repo_name = ?, default_branch = ?, deploy_hook_url = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(name, publicUrl, repoOwner, repoName, defaultBranch, deployHookUrl, nowIso(), site.id)
      .run();

    await recordAudit(env, {
      siteId: site.id,
      actor: session.githubLogin,
      action: "site.update",
      summary: `Updated settings for '${slug}'`
    });

    const updated = await getSiteBySlug(env, slug);
    return jsonResponse({ site: serializeSiteSummary(updated) }, 200, corsHeaders);
  }

  // Get draft & published config
  if (subPath === "config" && request.method === "GET") {
    return jsonResponse(
      {
        site: serializeSiteSummary(site),
        draftConfig: parseJsonSafe(site.draft_config_json, {}),
        publishedConfig: parseJsonSafe(site.published_config_json, {})
      },
      200,
      corsHeaders
    );
  }

  // Save draft config
  if (subPath === "draft" && request.method === "PUT") {
    const body = await readJsonBody(request);
    if (!body || typeof body.config !== "object" || body.config === null) {
      return errorResponse("Body must include a 'config' object", 400, corsHeaders);
    }
    const now = nowIso();
    await env.DB.prepare("UPDATE sites SET draft_config_json = ?, updated_at = ? WHERE id = ?")
      .bind(JSON.stringify(body.config), now, site.id)
      .run();

    await recordAudit(env, {
      siteId: site.id,
      actor: session.githubLogin,
      action: "draft.save",
      summary: `Saved draft config for '${slug}'`
    });

    return jsonResponse({ ok: true, updatedAt: now }, 200, corsHeaders);
  }

  // Publish live config (and optionally accept updated config directly)
  if (subPath === "publish" && request.method === "POST") {
    const body = await readJsonBody(request);
    const configToPublish =
      body && typeof body.config === "object" && body.config !== null
        ? body.config
        : parseJsonSafe(site.draft_config_json, {});

    const jsonText = JSON.stringify(configToPublish);
    const nextVersion = Number(site.published_version) + 1;
    const now = nowIso();
    const label = String(body?.label || `Published v${nextVersion}`).trim();

    await env.DB.prepare(
      `UPDATE sites
       SET draft_config_json = ?, published_config_json = ?, published_version = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(jsonText, jsonText, nextVersion, now, site.id)
      .run();

    await insertSnapshot(env, {
      siteId: site.id,
      version: nextVersion,
      label,
      configJson: jsonText,
      createdBy: session.githubLogin,
      createdAt: now
    });

    await recordAudit(env, {
      siteId: site.id,
      actor: session.githubLogin,
      action: "config.publish",
      summary: `Published live v${nextVersion} (${label})`
    });

    return jsonResponse(
      { ok: true, version: nextVersion, updatedAt: now, config: configToPublish },
      200,
      corsHeaders
    );
  }

  // List snapshots
  if (subPath === "snapshots" && request.method === "GET") {
    const rows = await env.DB.prepare(
      `SELECT id, version, label, created_by, created_at
       FROM site_snapshots WHERE site_id = ? ORDER BY id DESC LIMIT 50`
    )
      .bind(site.id)
      .all();
    return jsonResponse({ snapshots: rows.results || [] }, 200, corsHeaders);
  }

  // Create manual snapshot
  if (subPath === "snapshots" && request.method === "POST") {
    const body = await readJsonBody(request);
    const label = String(body?.label || "Manual backup snapshot").trim();
    const now = nowIso();
    const configText = body?.source === "draft" ? site.draft_config_json : site.published_config_json;

    const inserted = await insertSnapshot(env, {
      siteId: site.id,
      version: site.published_version,
      label,
      configJson: configText,
      createdBy: session.githubLogin,
      createdAt: now
    });

    await recordAudit(env, {
      siteId: site.id,
      actor: session.githubLogin,
      action: "snapshot.create",
      summary: `Created backup snapshot '${label}'`
    });

    return jsonResponse({ ok: true, id: inserted.meta?.last_row_id }, 201, corsHeaders);
  }

  // Restore snapshot (and publish immediately)
  const restoreMatch = subPath.match(/^restore\/(\d+)$/);
  if (restoreMatch && request.method === "POST") {
    const snapshotId = Number(restoreMatch[1]);
    const snap = await env.DB.prepare(
      "SELECT * FROM site_snapshots WHERE id = ? AND site_id = ?"
    )
      .bind(snapshotId, site.id)
      .first();

    if (!snap) {
      return errorResponse("Snapshot not found", 404, corsHeaders);
    }

    const nextVersion = Number(site.published_version) + 1;
    const now = nowIso();
    await env.DB.prepare(
      `UPDATE sites
       SET draft_config_json = ?, published_config_json = ?, published_version = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(snap.config_json, snap.config_json, nextVersion, now, site.id)
      .run();

    await insertSnapshot(env, {
      siteId: site.id,
      version: nextVersion,
      label: `Restored from snapshot #${snap.id} (${snap.label})`,
      configJson: snap.config_json,
      createdBy: session.githubLogin,
      createdAt: now
    });

    await recordAudit(env, {
      siteId: site.id,
      actor: session.githubLogin,
      action: "snapshot.restore",
      summary: `Restored snapshot #${snap.id} as live v${nextVersion}`
    });

    return jsonResponse(
      {
        ok: true,
        version: nextVersion,
        config: parseJsonSafe(snap.config_json, {})
      },
      200,
      corsHeaders
    );
  }

  // Audit logs
  if (subPath === "audit" && request.method === "GET") {
    const rows = await env.DB.prepare(
      "SELECT id, actor, action, summary, created_at FROM audit_logs WHERE site_id = ? ORDER BY id DESC LIMIT 50"
    )
      .bind(site.id)
      .all();
    return jsonResponse({ logs: rows.results || [] }, 200, corsHeaders);
  }

  // --- GitHub Repository Source Code & Asset Routes ---
  if (subPath === "files" && request.method === "GET") {
    const repoErr = await requireSiteRepo(site, corsHeaders);
    if (repoErr) return repoErr;

    const tree = await getRepoTree({
      token: session.githubToken,
      owner: site.repo_owner,
      repo: site.repo_name,
      branch: site.default_branch
    });
    return jsonResponse(tree, 200, corsHeaders);
  }

  if (subPath === "file" && request.method === "GET") {
    const repoErr = await requireSiteRepo(site, corsHeaders);
    if (repoErr) return repoErr;

    const cleanPath = sanitizeRepoPath(url.searchParams.get("path"));
    if (!cleanPath) return errorResponse("Invalid file path", 400, corsHeaders);

    const ref = url.searchParams.get("ref") || site.default_branch;
    const file = await getFileContent({
      token: session.githubToken,
      owner: site.repo_owner,
      repo: site.repo_name,
      path: cleanPath,
      ref
    });
    return jsonResponse(file, 200, corsHeaders);
  }

  if (subPath === "file" && request.method === "PUT") {
    const repoErr = await requireSiteRepo(site, corsHeaders);
    if (repoErr) return repoErr;

    const body = await readJsonBody(request);
    const cleanPath = sanitizeRepoPath(body?.path);
    if (!cleanPath) return errorResponse("Invalid file path", 400, corsHeaders);
    if (body.content === undefined && body.contentBase64 === undefined) {
      return errorResponse("File content or contentBase64 is required", 400, corsHeaders);
    }

    const result = await putFileContent({
      token: session.githubToken,
      owner: site.repo_owner,
      repo: site.repo_name,
      branch: site.default_branch,
      path: cleanPath,
      content: body.content,
      contentBase64: body.contentBase64,
      sha: body.sha || undefined,
      message: body.message || `Remote CMS: update ${cleanPath}`
    });

    await recordAudit(env, {
      siteId: site.id,
      actor: session.githubLogin,
      action: "file.write",
      summary: `${body.sha ? "Updated" : "Created"} '${cleanPath}' (${result.commit?.sha?.slice(0, 7) || ""})`
    });

    return jsonResponse(
      {
        ok: true,
        path: cleanPath,
        sha: result.content?.sha,
        commitSha: result.commit?.sha,
        commitUrl: result.commit?.html_url
      },
      200,
      corsHeaders
    );
  }

  if (subPath === "file" && request.method === "DELETE") {
    const repoErr = await requireSiteRepo(site, corsHeaders);
    if (repoErr) return repoErr;

    const body = await readJsonBody(request);
    const cleanPath = sanitizeRepoPath(body?.path);
    if (!cleanPath || !body?.sha) {
      return errorResponse("Valid path and sha are required to delete a file", 400, corsHeaders);
    }

    const result = await deleteFileContent({
      token: session.githubToken,
      owner: site.repo_owner,
      repo: site.repo_name,
      branch: site.default_branch,
      path: cleanPath,
      sha: body.sha,
      message: body.message || `Remote CMS: delete ${cleanPath}`
    });

    await recordAudit(env, {
      siteId: site.id,
      actor: session.githubLogin,
      action: "file.delete",
      summary: `Deleted '${cleanPath}'`
    });

    return jsonResponse({ ok: true, commitSha: result.commit?.sha }, 200, corsHeaders);
  }

  if (subPath === "commits" && request.method === "GET") {
    const repoErr = await requireSiteRepo(site, corsHeaders);
    if (repoErr) return repoErr;

    const commits = await listCommits({
      token: session.githubToken,
      owner: site.repo_owner,
      repo: site.repo_name,
      branch: site.default_branch
    });
    return jsonResponse({ commits }, 200, corsHeaders);
  }

  if (subPath === "commit" && request.method === "GET") {
    const repoErr = await requireSiteRepo(site, corsHeaders);
    if (repoErr) return repoErr;

    const sha = url.searchParams.get("sha");
    if (!sha) return errorResponse("Missing commit sha", 400, corsHeaders);

    const details = await getCommitDetails({
      token: session.githubToken,
      owner: site.repo_owner,
      repo: site.repo_name,
      sha
    });
    return jsonResponse({ commit: details }, 200, corsHeaders);
  }

  if (subPath === "rollback-file" && request.method === "POST") {
    const repoErr = await requireSiteRepo(site, corsHeaders);
    if (repoErr) return repoErr;

    const body = await readJsonBody(request);
    const cleanPath = sanitizeRepoPath(body?.path);
    const targetSha = String(body?.commitSha || "").trim();
    if (!cleanPath || !targetSha) {
      return errorResponse("path and commitSha are required", 400, corsHeaders);
    }

    const oldFile = await getFileContent({
      token: session.githubToken,
      owner: site.repo_owner,
      repo: site.repo_name,
      path: cleanPath,
      ref: targetSha
    });

    let currentSha;
    try {
      const currentFile = await getFileContent({
        token: session.githubToken,
        owner: site.repo_owner,
        repo: site.repo_name,
        path: cleanPath,
        ref: site.default_branch
      });
      currentSha = currentFile.sha;
    } catch (err) {
      if (err.status !== 404) throw err;
    }

    const result = await putFileContent({
      token: session.githubToken,
      owner: site.repo_owner,
      repo: site.repo_name,
      branch: site.default_branch,
      path: cleanPath,
      contentBase64: oldFile.contentBase64,
      sha: currentSha,
      message: `Remote CMS: restore ${cleanPath} from ${targetSha.slice(0, 7)}`
    });

    await recordAudit(env, {
      siteId: site.id,
      actor: session.githubLogin,
      action: "file.rollback",
      summary: `Restored '${cleanPath}' from commit ${targetSha.slice(0, 7)}`
    });

    return jsonResponse({ ok: true, commitSha: result.commit?.sha }, 200, corsHeaders);
  }

  if (subPath === "deploy" && request.method === "POST") {
    if (site.deploy_hook_url) {
      const hookRes = await fetch(site.deploy_hook_url, { method: "POST" });
      if (!hookRes.ok) {
        return errorResponse(`Cloudflare deploy hook returned ${hookRes.status}`, 502, corsHeaders);
      }
      await recordAudit(env, {
        siteId: site.id,
        actor: session.githubLogin,
        action: "deploy.trigger",
        summary: "Triggered Cloudflare Pages deploy hook"
      });
      return jsonResponse({ ok: true, method: "cloudflare-deploy-hook" }, 200, corsHeaders);
    }

    const repoErr = await requireSiteRepo(site, corsHeaders);
    if (repoErr) return repoErr;

    await triggerWorkflowDispatch({
      token: session.githubToken,
      owner: site.repo_owner,
      repo: site.repo_name,
      workflowFile: "pages.yml",
      ref: site.default_branch
    });

    await recordAudit(env, {
      siteId: site.id,
      actor: session.githubLogin,
      action: "deploy.trigger",
      summary: "Triggered GitHub Pages workflow_dispatch"
    });
    return jsonResponse({ ok: true, method: "github-workflow-dispatch" }, 200, corsHeaders);
  }

  return errorResponse("Not found", 404, corsHeaders);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const isPublic = pathname.startsWith("/api/public/");
    const corsHeaders = buildCorsHeaders(request, env, isPublic);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {
      if (isPublic) {
        return await handlePublicRoutes(request, env, pathname, corsHeaders);
      }
      if (pathname.startsWith("/api/auth/")) {
        return await handleAuthRoutes(request, url, env, pathname, corsHeaders);
      }
      if (pathname.startsWith("/api/admin/")) {
        return await handleAdminRoutes(request, url, env, pathname, corsHeaders);
      }
      return errorResponse("Not found", 404, corsHeaders);
    } catch (err) {
      const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
      return errorResponse(err?.message || "Internal server error", status, corsHeaders);
    }
  }
};
