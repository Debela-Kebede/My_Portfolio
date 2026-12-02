import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { decryptText, encryptText, signValue, verifySignedValue } from "../src/crypto.js";
import { base64ToUtf8, utf8ToBase64 } from "../src/github.js";

/**
 * Lightweight in-memory D1 mock covering the SQL statements used by the Worker.
 */
function createMockD1() {
  const state = {
    sites: [],
    site_snapshots: [],
    sessions: [],
    oauth_states: [],
    audit_logs: [],
    nextSiteId: 1,
    nextSnapId: 1,
    nextAuditId: 1
  };

  function runStatement(sql, params) {
    const normalized = sql.replace(/\s+/g, " ").trim();

    if (normalized.startsWith("SELECT COUNT(*) AS count FROM sites")) {
      return { first: { count: state.sites.length } };
    }

    if (normalized.startsWith("SELECT * FROM sites WHERE slug = ?")) {
      const site = state.sites.find((s) => s.slug === params[0]) || null;
      return { first: site };
    }

    if (normalized.startsWith("SELECT id FROM sites WHERE slug = ?")) {
      const site = state.sites.find((s) => s.slug === params[0]);
      return { first: site ? { id: site.id } : null };
    }

    if (normalized.startsWith("SELECT * FROM sites ORDER BY id ASC")) {
      return { all: { results: [...state.sites] } };
    }

    if (normalized.startsWith("INSERT INTO sites")) {
      const id = state.nextSiteId++;
      state.sites.push({
        id,
        slug: params[0],
        name: params[1],
        public_url: params[2],
        repo_owner: params[3],
        repo_name: params[4],
        default_branch: params[5],
        deploy_hook_url: params[6],
        draft_config_json: params[7],
        published_config_json: params[8],
        published_version: 1,
        created_at: params[9],
        updated_at: params[10]
      });
      return { run: { meta: { last_row_id: id } } };
    }

    if (normalized.startsWith("UPDATE sites SET draft_config_json = ?, updated_at = ? WHERE id = ?")) {
      const site = state.sites.find((s) => s.id === params[2]);
      if (site) {
        site.draft_config_json = params[0];
        site.updated_at = params[1];
      }
      return { run: { meta: { changes: site ? 1 : 0 } } };
    }

    if (
      normalized.startsWith(
        "UPDATE sites SET draft_config_json = ?, published_config_json = ?, published_version = ?, updated_at = ? WHERE id = ?"
      )
    ) {
      const site = state.sites.find((s) => s.id === params[4]);
      if (site) {
        site.draft_config_json = params[0];
        site.published_config_json = params[1];
        site.published_version = params[2];
        site.updated_at = params[3];
      }
      return { run: { meta: { changes: site ? 1 : 0 } } };
    }

    if (normalized.startsWith("INSERT INTO site_snapshots")) {
      const id = state.nextSnapId++;
      state.site_snapshots.push({
        id,
        site_id: params[0],
        version: params[1],
        label: params[2],
        config_json: params[3],
        created_by: params[4],
        created_at: params[5]
      });
      return { run: { meta: { last_row_id: id } } };
    }

    if (normalized.startsWith("SELECT id, version, label, created_by, created_at FROM site_snapshots WHERE site_id = ?")) {
      const results = state.site_snapshots
        .filter((s) => s.site_id === params[0])
        .sort((a, b) => b.id - a.id);
      return { all: { results } };
    }

    if (normalized.startsWith("SELECT * FROM site_snapshots WHERE id = ? AND site_id = ?")) {
      const snap = state.site_snapshots.find((s) => s.id === params[0] && s.site_id === params[1]) || null;
      return { first: snap };
    }

    if (normalized.startsWith("INSERT INTO sessions")) {
      state.sessions.push({
        id: params[0],
        github_login: params[1],
        github_name: params[2],
        avatar_url: params[3],
        encrypted_github_token: params[4],
        expires_at: params[5],
        created_at: params[6]
      });
      return { run: { meta: { changes: 1 } } };
    }

    if (normalized.startsWith("SELECT * FROM sessions WHERE id = ?")) {
      return { first: state.sessions.find((s) => s.id === params[0]) || null };
    }

    if (normalized.startsWith("DELETE FROM sessions WHERE id = ?")) {
      state.sessions = state.sessions.filter((s) => s.id !== params[0]);
      return { run: { meta: { changes: 1 } } };
    }

    if (normalized.startsWith("INSERT INTO audit_logs")) {
      const id = state.nextAuditId++;
      state.audit_logs.push({
        id,
        site_id: params[0],
        actor: params[1],
        action: params[2],
        summary: params[3],
        created_at: params[4]
      });
      return { run: { meta: { last_row_id: id } } };
    }

    if (normalized.startsWith("SELECT id, actor, action, summary, created_at FROM audit_logs")) {
      const results = state.audit_logs
        .filter((l) => l.site_id === params[0])
        .sort((a, b) => b.id - a.id);
      return { all: { results } };
    }

    throw new Error(`Unhandled mock SQL: ${normalized}`);
  }

  return {
    state,
    prepare(sql) {
      let bound = [];
      return {
        bind(...args) {
          bound = args;
          return this;
        },
        async first() {
          return runStatement(sql, bound).first ?? null;
        },
        async all() {
          return runStatement(sql, bound).all ?? { results: [] };
        },
        async run() {
          return runStatement(sql, bound).run ?? { meta: {} };
        }
      };
    }
  };
}

function createTestEnv(db) {
  return {
    DB: db,
    ALLOWED_GITHUB_USERNAME: "Debela-Kebede",
    ADMIN_ORIGIN: "https://admin.example.pages.dev",
    PUBLIC_ORIGINS: "*",
    DEFAULT_SITE_SLUG: "portfolio",
    SESSION_SECRET: "super-secret-test-key-with-at-least-32-chars",
    GITHUB_CLIENT_ID: "test-client-id",
    GITHUB_CLIENT_SECRET: "test-client-secret"
  };
}

async function createSessionCookie(db, env, login = "Debela-Kebede") {
  const sessionId = "sess-12345";
  const encryptedToken = await encryptText("gho_fake_token", env.SESSION_SECRET);
  db.state.sessions.push({
    id: sessionId,
    github_login: login,
    github_name: "Debela Kebede",
    avatar_url: "https://example.com/avatar.png",
    encrypted_github_token: encryptedToken,
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    created_at: new Date().toISOString()
  });
  const signed = await signValue(sessionId, env.SESSION_SECRET);
  return `rcms_session=${encodeURIComponent(signed)}`;
}

test("crypto helpers encrypt/decrypt and sign/verify cleanly", async () => {
  const secret = "test-secret-0123456789abcdef0123456789";
  const encrypted = await encryptText("gho_secret_token_value", secret);
  assert.notEqual(encrypted, "gho_secret_token_value");
  assert.equal(await decryptText(encrypted, secret), "gho_secret_token_value");

  const signed = await signValue("session-abc", secret);
  assert.equal(await verifySignedValue(signed, secret), "session-abc");
  assert.equal(await verifySignedValue(`${signed}tampered`, secret), null);

  const sample = "Hello Debela 🚀 — Ethiopia";
  assert.equal(base64ToUtf8(utf8ToBase64(sample)), sample);
});

test("public health and auto-seeded portfolio config work without auth", async () => {
  const db = createMockD1();
  const env = createTestEnv(db);

  const healthRes = await worker.fetch(new Request("https://api.example.workers.dev/api/public/health"), env);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);

  const pubRes = await worker.fetch(new Request("https://api.example.workers.dev/api/public/sites/portfolio"), env);
  assert.equal(pubRes.status, 200);
  const pubData = await pubRes.json();
  assert.equal(pubData.site.slug, "portfolio");
  assert.equal(pubData.site.version, 1);
  assert.equal(pubData.config.profile.name, "Debela Kebede");
});

test("admin routes block unauthenticated, wrong GitHub user, and invalid Origin CSRF", async () => {
  const db = createMockD1();
  const env = createTestEnv(db);

  const unauthRes = await worker.fetch(new Request("https://api.example.workers.dev/api/admin/sites"), env);
  assert.equal(unauthRes.status, 401);

  const wrongUserCookie = await createSessionCookie(db, env, "intruder-user");
  const wrongUserRes = await worker.fetch(
    new Request("https://api.example.workers.dev/api/admin/sites", {
      headers: { Cookie: wrongUserCookie }
    }),
    env
  );
  assert.equal(wrongUserRes.status, 401);

  const validCookie = await createSessionCookie(db, env, "Debela-Kebede");
  const badOriginRes = await worker.fetch(
    new Request("https://api.example.workers.dev/api/admin/sites/portfolio/publish", {
      method: "POST",
      headers: {
        Cookie: validCookie,
        Origin: "https://evil.example.com",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ config: {} })
    }),
    env
  );
  assert.equal(badOriginRes.status, 403);
});

test("draft, live publish, snapshot restore, and multi-site creation work end-to-end", async () => {
  const db = createMockD1();
  const env = createTestEnv(db);
  const cookie = await createSessionCookie(db, env, "Debela-Kebede");

  // 1. Verify /api/auth/me
  const meRes = await worker.fetch(
    new Request("https://api.example.workers.dev/api/auth/me", {
      headers: { Cookie: cookie }
    }),
    env
  );
  assert.equal(meRes.status, 200);
  const me = await meRes.json();
  assert.equal(me.user.login, "Debela-Kebede");

  // 2. Fetch config (auto-seeds portfolio v1)
  const cfgRes = await worker.fetch(
    new Request("https://api.example.workers.dev/api/admin/sites/portfolio/config", {
      headers: { Cookie: cookie }
    }),
    env
  );
  assert.equal(cfgRes.status, 200);
  const cfgData = await cfgRes.json();
  assert.equal(cfgData.site.publishedVersion, 1);

  // 3. Save draft and verify public site still shows v1
  const draftConfig = structuredClone(cfgData.draftConfig);
  draftConfig.hero.greeting = "Draft Greeting";
  const draftRes = await worker.fetch(
    new Request("https://api.example.workers.dev/api/admin/sites/portfolio/draft", {
      method: "PUT",
      headers: {
        Cookie: cookie,
        Origin: env.ADMIN_ORIGIN,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ config: draftConfig })
    }),
    env
  );
  assert.equal(draftRes.status, 200);

  const publicBeforePublish = await (
    await worker.fetch(new Request("https://api.example.workers.dev/api/public/sites/portfolio"), env)
  ).json();
  assert.equal(publicBeforePublish.config.hero.greeting, "Hello, I'm");

  // 4. Publish live and verify public site updates immediately
  draftConfig.hero.greeting = "Welcome to My Live Updated Portfolio!";
  const pubRes = await worker.fetch(
    new Request("https://api.example.workers.dev/api/admin/sites/portfolio/publish", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: env.ADMIN_ORIGIN,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ config: draftConfig, label: "Hero update" })
    }),
    env
  );
  assert.equal(pubRes.status, 200);
  const pubBody = await pubRes.json();
  assert.equal(pubBody.version, 2);

  const publicAfterPublish = await (
    await worker.fetch(new Request("https://api.example.workers.dev/api/public/sites/portfolio"), env)
  ).json();
  assert.equal(publicAfterPublish.site.version, 2);
  assert.equal(publicAfterPublish.config.hero.greeting, "Welcome to My Live Updated Portfolio!");

  // 5. Restore snapshot #1 (baseline) and verify public site reverts immediately
  const restoreRes = await worker.fetch(
    new Request("https://api.example.workers.dev/api/admin/sites/portfolio/restore/1", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: env.ADMIN_ORIGIN
      }
    }),
    env
  );
  assert.equal(restoreRes.status, 200);
  const restored = await restoreRes.json();
  assert.equal(restored.version, 3);

  const publicAfterRestore = await (
    await worker.fetch(new Request("https://api.example.workers.dev/api/public/sites/portfolio"), env)
  ).json();
  assert.equal(publicAfterRestore.config.hero.greeting, "Hello, I'm");

  // 6. Add a second website to confirm multi-site support
  const addSiteRes = await worker.fetch(
    new Request("https://api.example.workers.dev/api/admin/sites", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: env.ADMIN_ORIGIN,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        slug: "dev-blog",
        name: "Debela Dev Blog",
        publicUrl: "https://debela-blog.pages.dev",
        repoOwner: "Debela-Kebede",
        repoName: "dev-blog",
        defaultBranch: "main"
      })
    }),
    env
  );
  assert.equal(addSiteRes.status, 201);
  const listRes = await (
    await worker.fetch(
      new Request("https://api.example.workers.dev/api/admin/sites", {
        headers: { Cookie: cookie }
      }),
      env
    )
  ).json();
  assert.equal(listRes.sites.length, 2);
});
