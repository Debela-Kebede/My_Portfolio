(function () {
  const API_OVERRIDE_KEY = "rcms_api_url_override";

  const state = {
    apiBaseUrl: getInitialApiUrl(),
    user: null,
    sites: [],
    activeSlug: null,
    activeSite: null,
    config: null,
    treeFiles: [],
    activeFile: null
  };

  function getInitialApiUrl() {
    const override = localStorage.getItem(API_OVERRIDE_KEY);
    const configured = window.REMOTE_ADMIN_CONFIG?.API_BASE_URL || "http://127.0.0.1:8787";
    return (override || configured).replace(/\/+$/, "");
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message, type = "info") {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.className = `toast ${type}`;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add("hidden"), 4200);
  }

  async function api(path, options = {}) {
    const headers = {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    };
    
    // Add GitHub token if available (for token-based auth)
    if (state.githubToken) {
      headers['X-GitHub-Token'] = state.githubToken;
    }
    
    const res = await fetch(`${state.apiBaseUrl}${path}`, {
      ...options,
      credentials: "include",
      headers
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { error: text };
    }
    if (!res.ok) {
      throw new Error(data?.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function bindTabs() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(btn.dataset.tab).classList.add("active");
      });
    });
  }

  async function bootstrap() {
    const apiUrlInput = document.getElementById("apiUrlInput");
    apiUrlInput.value = state.apiBaseUrl;

    document.getElementById("saveApiUrlBtn").addEventListener("click", () => {
      const nextUrl = apiUrlInput.value.trim().replace(/\/+$/, "");
      if (!nextUrl) return;
      localStorage.setItem(API_OVERRIDE_KEY, nextUrl);
      state.apiBaseUrl = nextUrl;
      showToast("Worker API URL updated", "success");
    });

    document.getElementById("githubLoginBtn").addEventListener("click", () => {
      const origin = encodeURIComponent(window.location.origin);
      window.location.href = `${state.apiBaseUrl}/api/auth/login?redirect_origin=${origin}`;
    });

    document.getElementById("logoutBtn").addEventListener("click", async () => {
      try {
        await api("/api/auth/logout", { method: "POST" });
      } catch {
        // ignore logout error
      }
      state.user = null;
      document.getElementById("appView").classList.add("hidden");
      document.getElementById("loginView").classList.remove("hidden");
    });

    bindTabs();
    bindTopbarActions();
    bindContentEditorActions();
    bindFileManagerActions();
    bindBackupActions();
    bindSettingsActions();

    // Check for token-based authentication first
    const token = sessionStorage.getItem('github_token');
    const userJson = sessionStorage.getItem('github_user');
    
    if (token && userJson) {
      try {
        // Token-based login: use stored user data
        state.user = JSON.parse(userJson);
        state.githubToken = token;
        renderAuthenticatedShell();
        await loadSites();
        return;
      } catch (err) {
        console.error('Token auth failed:', err);
        sessionStorage.removeItem('github_token');
        sessionStorage.removeItem('github_user');
      }
    }

    // Fall back to OAuth-based authentication
    try {
      const auth = await api("/api/auth/me");
      state.user = auth.user;
      renderAuthenticatedShell();
      await loadSites();
    } catch {
      document.getElementById("loginView").classList.remove("hidden");
      document.getElementById("appView").classList.add("hidden");
    }
  }

  function renderAuthenticatedShell() {
    document.getElementById("loginView").classList.add("hidden");
    document.getElementById("appView").classList.remove("hidden");
    document.getElementById("userLogin").textContent = state.user.login;
    const avatar = document.getElementById("userAvatar");
    // Handle both OAuth format (avatarUrl) and GitHub API format (avatar_url)
    avatar.src = state.user.avatarUrl || state.user.avatar_url || "";
    avatar.alt = state.user.login;
  }

  async function loadSites(preferredSlug = null) {
    const data = await api("/api/admin/sites");
    state.sites = data.sites || [];
    const selector = document.getElementById("siteSelector");
    selector.innerHTML = state.sites
      .map((s) => `<option value="${escapeHtml(s.slug)}">${escapeHtml(s.name)} (${escapeHtml(s.slug)})</option>`)
      .join("");

    const slug = preferredSlug || state.activeSlug || state.sites[0]?.slug;
    if (slug) {
      selector.value = slug;
      await selectSite(slug);
    }
  }

  async function selectSite(slug) {
    state.activeSlug = slug;
    const data = await api(`/api/admin/sites/${encodeURIComponent(slug)}/config`);
    state.activeSite = data.site;
    state.config = structuredClone(data.draftConfig || {});
    state.activeFile = null;

    document.getElementById("liveVersionBadge").textContent = `v${state.activeSite.publishedVersion}`;
    const liveLink = document.getElementById("openPublicSiteLink");
    if (state.activeSite.publicUrl) {
      liveLink.href = state.activeSite.publicUrl;
      liveLink.classList.remove("hidden");
    } else {
      liveLink.classList.add("hidden");
    }

    populateContentForm();
    populateSettingsForm();
    await Promise.allSettled([loadSnapshots(), loadAuditLogs(), loadRepoTree(), loadCommits()]);
  }

  function bindTopbarActions() {
    document.getElementById("siteSelector").addEventListener("change", (e) => {
      selectSite(e.target.value);
    });

    document.getElementById("saveDraftBtn").addEventListener("click", async () => {
      try {
        collectFormIntoConfig();
        await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/draft`, {
          method: "PUT",
          body: JSON.stringify({ config: state.config })
        });
        showToast("Draft saved to Cloudflare D1", "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    document.getElementById("publishLiveBtn").addEventListener("click", async () => {
      try {
        collectFormIntoConfig();
        const label = window.prompt("Release note / snapshot label:", "Live update from Admin Console");
        if (label === null) return;
        const res = await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/publish`, {
          method: "POST",
          body: JSON.stringify({ config: state.config, label })
        });
        document.getElementById("liveVersionBadge").textContent = `v${res.version}`;
        showToast(`Published live v${res.version} immediately!`, "success");
        await Promise.all([loadSnapshots(), loadAuditLogs()]);
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    const modal = document.getElementById("addSiteModal");
    document.getElementById("openAddSiteBtn").addEventListener("click", () => {
      document.getElementById("newSiteOwner").value = state.user?.login || "";
      modal.classList.remove("hidden");
    });
    document.getElementById("closeAddSiteBtn").addEventListener("click", () => {
      modal.classList.add("hidden");
    });

    document.getElementById("addSiteForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await api("/api/admin/sites", {
          method: "POST",
          body: JSON.stringify({
            slug: document.getElementById("newSiteSlug").value.trim(),
            name: document.getElementById("newSiteName").value.trim(),
            publicUrl: document.getElementById("newSitePublicUrl").value.trim(),
            repoOwner: document.getElementById("newSiteOwner").value.trim(),
            repoName: document.getElementById("newSiteRepo").value.trim(),
            defaultBranch: document.getElementById("newSiteBranch").value.trim()
          })
        });
        modal.classList.add("hidden");
        e.target.reset();
        showToast(`Created site '${res.site.slug}'`, "success");
        await loadSites(res.site.slug);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  function ensureConfigDefaults() {
    const c = state.config || {};
    c.site = c.site || {};
    c.profile = c.profile || {};
    c.hero = c.hero || {};
    c.hero.stats = Array.isArray(c.hero.stats) ? c.hero.stats : [];
    c.theme = c.theme || {};
    c.projects = c.projects || { overrideStatic: false, items: [] };
    c.projects.items = Array.isArray(c.projects.items) ? c.projects.items : [];
    c.certificates = c.certificates || { overrideStatic: false, items: [] };
    c.certificates.items = Array.isArray(c.certificates.items) ? c.certificates.items : [];
    state.config = c;
    return c;
  }

  function populateContentForm() {
    const c = ensureConfigDefaults();
    document.getElementById("cfgMaintenanceMode").checked = Boolean(c.site.maintenanceMode);
    document.getElementById("cfgMaintenanceTitle").value = c.site.maintenanceTitle || "";
    document.getElementById("cfgMaintenanceMessage").value = c.site.maintenanceMessage || "";
    document.getElementById("cfgBannerEnabled").checked = Boolean(c.site.bannerEnabled);
    document.getElementById("cfgBannerText").value = c.site.bannerText || "";
    document.getElementById("cfgBannerLinkText").value = c.site.bannerLinkText || "";
    document.getElementById("cfgBannerLinkUrl").value = c.site.bannerLinkUrl || "";

    document.getElementById("cfgProfileName").value = c.profile.name || "";
    document.getElementById("cfgProfileTitle").value = c.profile.title || "";
    document.getElementById("cfgProfilePhoto").value = c.profile.photoUrl || "";
    document.getElementById("cfgHeroPhoto").value = c.profile.heroPhotoUrl || "";
    document.getElementById("cfgEmail").value = c.profile.email || "";
    document.getElementById("cfgCvUrl").value = c.profile.cvUrl || "";
    document.getElementById("cfgGithubUrl").value = c.profile.githubUrl || "";
    document.getElementById("cfgLinkedinUrl").value = c.profile.linkedinUrl || "";
    document.getElementById("cfgTelegramUrl").value = c.profile.telegramUrl || "";

    document.getElementById("cfgHeroGreeting").value = c.hero.greeting || "";
    document.getElementById("cfgHeroName").value = c.hero.name || "";
    document.getElementById("cfgHeroTitle").value = c.hero.title || "";
    document.getElementById("cfgHeroDescription").value = c.hero.description || "";

    document.getElementById("cfgBgPrimary").value = c.theme.bgPrimary || "#0d1117";
    document.getElementById("cfgBgSecondary").value = c.theme.bgSecondary || "#161b22";
    document.getElementById("cfgTextPrimary").value = c.theme.textPrimary || "#e6edf3";
    document.getElementById("cfgAccentBlue").value = c.theme.accentBlue || "#58a6ff";
    document.getElementById("cfgAccentPurple").value = c.theme.accentPurple || "#bc8cff";
    document.getElementById("cfgAccentGreen").value = c.theme.accentGreen || "#56d364";
    document.getElementById("cfgCustomCss").value = c.theme.customCss || "";

    document.getElementById("cfgProjectsOverride").checked = Boolean(c.projects.overrideStatic);
    document.getElementById("cfgCertsOverride").checked = Boolean(c.certificates.overrideStatic);

    renderStatsEditor();
    renderProjectsEditor();
    renderCertsEditor();
    document.getElementById("rawConfigJson").value = JSON.stringify(c, null, 2);
  }

  function collectFormIntoConfig() {
    const c = ensureConfigDefaults();
    c.site.maintenanceMode = document.getElementById("cfgMaintenanceMode").checked;
    c.site.maintenanceTitle = document.getElementById("cfgMaintenanceTitle").value;
    c.site.maintenanceMessage = document.getElementById("cfgMaintenanceMessage").value;
    c.site.bannerEnabled = document.getElementById("cfgBannerEnabled").checked;
    c.site.bannerText = document.getElementById("cfgBannerText").value;
    c.site.bannerLinkText = document.getElementById("cfgBannerLinkText").value;
    c.site.bannerLinkUrl = document.getElementById("cfgBannerLinkUrl").value;

    c.profile.name = document.getElementById("cfgProfileName").value;
    c.profile.title = document.getElementById("cfgProfileTitle").value;
    c.profile.photoUrl = document.getElementById("cfgProfilePhoto").value;
    c.profile.heroPhotoUrl = document.getElementById("cfgHeroPhoto").value;
    c.profile.email = document.getElementById("cfgEmail").value;
    c.profile.cvUrl = document.getElementById("cfgCvUrl").value;
    c.profile.githubUrl = document.getElementById("cfgGithubUrl").value;
    c.profile.linkedinUrl = document.getElementById("cfgLinkedinUrl").value;
    c.profile.telegramUrl = document.getElementById("cfgTelegramUrl").value;

    c.hero.greeting = document.getElementById("cfgHeroGreeting").value;
    c.hero.name = document.getElementById("cfgHeroName").value;
    c.hero.title = document.getElementById("cfgHeroTitle").value;
    c.hero.description = document.getElementById("cfgHeroDescription").value;

    c.theme.bgPrimary = document.getElementById("cfgBgPrimary").value;
    c.theme.bgSecondary = document.getElementById("cfgBgSecondary").value;
    c.theme.textPrimary = document.getElementById("cfgTextPrimary").value;
    c.theme.accentBlue = document.getElementById("cfgAccentBlue").value;
    c.theme.accentPurple = document.getElementById("cfgAccentPurple").value;
    c.theme.accentGreen = document.getElementById("cfgAccentGreen").value;
    c.theme.customCss = document.getElementById("cfgCustomCss").value;

    c.projects.overrideStatic = document.getElementById("cfgProjectsOverride").checked;
    c.certificates.overrideStatic = document.getElementById("cfgCertsOverride").checked;

    c.hero.stats = Array.from(document.querySelectorAll("#statsList .repeat-item")).map((row) => ({
      icon: row.querySelector("[data-f='icon']").value.trim() || "fas fa-code",
      number: row.querySelector("[data-f='number']").value.trim(),
      label: row.querySelector("[data-f='label']").value.trim()
    }));

    c.projects.items = Array.from(document.querySelectorAll("#projectsList .repeat-item")).map((row) => ({
      id: row.dataset.id || `proj-${Date.now()}`,
      title: row.querySelector("[data-f='title']").value.trim(),
      type: row.querySelector("[data-f='type']").value.trim(),
      date: row.querySelector("[data-f='date']").value.trim(),
      icon: row.querySelector("[data-f='icon']").value.trim() || "fas fa-folder",
      imageUrl: row.querySelector("[data-f='imageUrl']").value.trim(),
      liveUrl: row.querySelector("[data-f='liveUrl']").value.trim(),
      repoUrl: row.querySelector("[data-f='repoUrl']").value.trim(),
      description: row.querySelector("[data-f='description']").value.trim(),
      techStack: row.querySelector("[data-f='techStack']").value.split(",").map((s) => s.trim()).filter(Boolean),
      features: row.querySelector("[data-f='features']").value.split(",").map((s) => s.trim()).filter(Boolean)
    }));

    c.certificates.items = Array.from(document.querySelectorAll("#certsList .repeat-item")).map((row) => ({
      id: row.dataset.id || `cert-${Date.now()}`,
      title: row.querySelector("[data-f='title']").value.trim(),
      issuer: row.querySelector("[data-f='issuer']").value.trim(),
      date: row.querySelector("[data-f='date']").value.trim(),
      icon: row.querySelector("[data-f='icon']").value.trim() || "fas fa-certificate",
      verifyUrl: row.querySelector("[data-f='verifyUrl']").value.trim(),
      tags: row.querySelector("[data-f='tags']").value.split(",").map((s) => s.trim()).filter(Boolean)
    }));

    document.getElementById("rawConfigJson").value = JSON.stringify(c, null, 2);
    return c;
  }

  function renderStatsEditor() {
    const container = document.getElementById("statsList");
    container.innerHTML = state.config.hero.stats
      .map((s, idx) => `
        <div class="repeat-item">
          <div class="form-grid-3">
            <input data-f="icon" type="text" value="${escapeHtml(s.icon)}" placeholder="fas fa-code">
            <input data-f="number" type="text" value="${escapeHtml(s.number)}" placeholder="6+">
            <div class="inline-input">
              <input data-f="label" type="text" value="${escapeHtml(s.label)}" placeholder="Projects">
              <button class="btn btn-danger btn-sm" type="button" data-del-stat="${idx}"><i class="fas fa-trash"></i></button>
            </div>
          </div>
        </div>
      `)
      .join("");
    container.querySelectorAll("[data-del-stat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        collectFormIntoConfig();
        state.config.hero.stats.splice(Number(btn.dataset.delStat), 1);
        renderStatsEditor();
      });
    });
  }

  function renderProjectsEditor() {
    const container = document.getElementById("projectsList");
    container.innerHTML = state.config.projects.items
      .map((p, idx) => `
        <div class="repeat-item" data-id="${escapeHtml(p.id || idx)}">
          <div class="repeat-item-header">
            <strong>${escapeHtml(p.title || "Untitled Project")}</strong>
            <button class="btn btn-danger btn-sm" type="button" data-del-proj="${idx}"><i class="fas fa-trash"></i> Remove</button>
          </div>
          <div class="form-grid-3">
            <input data-f="title" type="text" value="${escapeHtml(p.title)}" placeholder="Project title">
            <input data-f="type" type="text" value="${escapeHtml(p.type)}" placeholder="Featured / Commercial">
            <input data-f="date" type="text" value="${escapeHtml(p.date)}" placeholder="2026">
          </div>
          <div class="form-grid-3">
            <input data-f="imageUrl" type="text" value="${escapeHtml(p.imageUrl)}" placeholder="Image URL">
            <input data-f="liveUrl" type="text" value="${escapeHtml(p.liveUrl)}" placeholder="Live Demo URL">
            <input data-f="repoUrl" type="text" value="${escapeHtml(p.repoUrl)}" placeholder="GitHub Repo URL">
          </div>
          <input data-f="icon" type="text" value="${escapeHtml(p.icon)}" placeholder="Font Awesome icon class (e.g. fas fa-folder)">
          <textarea data-f="description" rows="2" placeholder="Project description">${escapeHtml(p.description)}</textarea>
          <div class="form-grid-2">
            <input data-f="techStack" type="text" value="${escapeHtml((p.techStack || []).join(", "))}" placeholder="Tech stack (comma-separated)">
            <input data-f="features" type="text" value="${escapeHtml((p.features || []).join(", "))}" placeholder="Features (comma-separated)">
          </div>
        </div>
      `)
      .join("");
    container.querySelectorAll("[data-del-proj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        collectFormIntoConfig();
        state.config.projects.items.splice(Number(btn.dataset.delProj), 1);
        renderProjectsEditor();
      });
    });
  }

  function renderCertsEditor() {
    const container = document.getElementById("certsList");
    container.innerHTML = state.config.certificates.items
      .map((cert, idx) => `
        <div class="repeat-item" data-id="${escapeHtml(cert.id || idx)}">
          <div class="repeat-item-header">
            <strong>${escapeHtml(cert.title || "Untitled Certificate")}</strong>
            <button class="btn btn-danger btn-sm" type="button" data-del-cert="${idx}"><i class="fas fa-trash"></i> Remove</button>
          </div>
          <div class="form-grid-3">
            <input data-f="title" type="text" value="${escapeHtml(cert.title)}" placeholder="Certificate title">
            <input data-f="issuer" type="text" value="${escapeHtml(cert.issuer)}" placeholder="Issuer">
            <input data-f="date" type="text" value="${escapeHtml(cert.date)}" placeholder="Issued: 2025">
          </div>
          <div class="form-grid-3">
            <input data-f="icon" type="text" value="${escapeHtml(cert.icon)}" placeholder="fab fa-aws">
            <input data-f="verifyUrl" type="text" value="${escapeHtml(cert.verifyUrl)}" placeholder="Verification URL">
            <input data-f="tags" type="text" value="${escapeHtml((cert.tags || []).join(", "))}" placeholder="Tags (comma-separated)">
          </div>
        </div>
      `)
      .join("");
    container.querySelectorAll("[data-del-cert]").forEach((btn) => {
      btn.addEventListener("click", () => {
        collectFormIntoConfig();
        state.config.certificates.items.splice(Number(btn.dataset.delCert), 1);
        renderCertsEditor();
      });
    });
  }

  function bindContentEditorActions() {
    document.getElementById("addStatBtn").addEventListener("click", () => {
      collectFormIntoConfig();
      state.config.hero.stats.push({ icon: "fas fa-star", number: "10+", label: "Metric" });
      renderStatsEditor();
    });

    document.getElementById("addProjectBtn").addEventListener("click", () => {
      collectFormIntoConfig();
      state.config.projects.items.push({
        id: `project-${Date.now()}`,
        title: "New Project",
        type: "Featured",
        date: String(new Date().getFullYear()),
        icon: "fas fa-rocket",
        imageUrl: "",
        liveUrl: "",
        repoUrl: "",
        description: "",
        techStack: [],
        features: []
      });
      renderProjectsEditor();
    });

    document.getElementById("addCertBtn").addEventListener("click", () => {
      collectFormIntoConfig();
      state.config.certificates.items.push({
        id: `cert-${Date.now()}`,
        title: "New Certificate",
        issuer: "",
        date: "",
        icon: "fas fa-certificate",
        verifyUrl: "",
        tags: []
      });
      renderCertsEditor();
    });

    document.getElementById("applyRawJsonBtn").addEventListener("click", () => {
      try {
        state.config = JSON.parse(document.getElementById("rawConfigJson").value);
        populateContentForm();
        showToast("Applied raw JSON to form", "success");
      } catch (err) {
        showToast(`Invalid JSON: ${err.message}`, "error");
      }
    });
  }

  // --- Source Code & File Manager ---
  async function loadRepoTree() {
    const listEl = document.getElementById("fileTreeList");
    listEl.innerHTML = `<p class="muted">Loading repository tree...</p>`;
    try {
      const data = await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/files`);
      state.treeFiles = data.files || [];
      renderRepoTree();
    } catch (err) {
      listEl.innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
    }
  }

  function renderRepoTree() {
    const filter = document.getElementById("fileFilterInput").value.trim().toLowerCase();
    const listEl = document.getElementById("fileTreeList");
    const files = state.treeFiles.filter((f) => !filter || f.path.toLowerCase().includes(filter));
    if (!files.length) {
      listEl.innerHTML = `<p class="muted">No matching files.</p>`;
      return;
    }
    listEl.innerHTML = files
      .map((f) => `
        <button class="file-item ${state.activeFile?.path === f.path ? "active" : ""}" data-path="${escapeHtml(f.path)}">
          <span>${escapeHtml(f.path)}</span>
          <span class="file-size">${Math.max(1, Math.round(f.size / 1024))}KB</span>
        </button>
      `)
      .join("");
    listEl.querySelectorAll(".file-item").forEach((btn) => {
      btn.addEventListener("click", () => openRepoFile(btn.dataset.path));
    });
  }

  async function openRepoFile(path) {
    try {
      const file = await api(
        `/api/admin/sites/${encodeURIComponent(state.activeSlug)}/file?path=${encodeURIComponent(path)}`
      );
      state.activeFile = file;
      renderRepoTree();
      document.getElementById("activeFilePath").textContent = file.path;
      document.getElementById("activeFileMeta").textContent = ` (${file.size} bytes • sha ${file.sha.slice(0, 7)})`;
      document.getElementById("commitMessageInput").value = `Update ${file.path} via Remote Admin`;
      document.getElementById("deleteFileBtn").disabled = false;

      const editor = document.getElementById("codeEditorArea");
      const binaryBox = document.getElementById("binaryPreviewBox");
      if (file.isText) {
        editor.classList.remove("hidden");
        binaryBox.classList.add("hidden");
        editor.value = file.content || "";
        document.getElementById("commitFileBtn").disabled = false;
      } else {
        editor.classList.add("hidden");
        binaryBox.classList.remove("hidden");
        document.getElementById("commitFileBtn").disabled = true;
      }
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function bindFileManagerActions() {
    document.getElementById("refreshTreeBtn").addEventListener("click", loadRepoTree);
    document.getElementById("fileFilterInput").addEventListener("input", renderRepoTree);

    const editor = document.getElementById("codeEditorArea");
    editor.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const start = editor.selectionStart;
        const end = editor.selectionEnd;
        editor.value = editor.value.substring(0, start) + "  " + editor.value.substring(end);
        editor.selectionStart = editor.selectionEnd = start + 2;
      }
    });

    document.getElementById("commitFileBtn").addEventListener("click", async () => {
      if (!state.activeFile) return;
      try {
        const message = document.getElementById("commitMessageInput").value.trim() || `Update ${state.activeFile.path}`;
        const res = await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/file`, {
          method: "PUT",
          body: JSON.stringify({
            path: state.activeFile.path,
            content: editor.value,
            sha: state.activeFile.sha || undefined,
            message
          })
        });
        state.activeFile.sha = res.sha;
        showToast(`Committed ${state.activeFile.path} (${res.commitSha?.slice(0, 7)}) — deploy triggered!`, "success");
        await Promise.all([loadRepoTree(), loadCommits(), loadAuditLogs()]);
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    document.getElementById("deleteFileBtn").addEventListener("click", async () => {
      if (!state.activeFile || !state.activeFile.sha) return;
      if (!window.confirm(`Permanently delete '${state.activeFile.path}' from GitHub?`)) return;
      try {
        await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/file`, {
          method: "DELETE",
          body: JSON.stringify({
            path: state.activeFile.path,
            sha: state.activeFile.sha,
            message: `Delete ${state.activeFile.path} via Remote Admin`
          })
        });
        showToast(`Deleted ${state.activeFile.path}`, "success");
        state.activeFile = null;
        document.getElementById("activeFilePath").textContent = "Select a file from the repository tree";
        document.getElementById("activeFileMeta").textContent = "";
        editor.value = "";
        document.getElementById("commitFileBtn").disabled = true;
        document.getElementById("deleteFileBtn").disabled = true;
        await Promise.all([loadRepoTree(), loadCommits(), loadAuditLogs()]);
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    document.getElementById("newFileBtn").addEventListener("click", () => {
      const path = window.prompt("New file path (e.g. pages/notes.html or data/custom.json):");
      if (!path) return;
      state.activeFile = { path: path.trim(), sha: null, isText: true, size: 0 };
      document.getElementById("activeFilePath").textContent = state.activeFile.path;
      document.getElementById("activeFileMeta").textContent = " (new unsaved file)";
      document.getElementById("commitMessageInput").value = `Create ${state.activeFile.path} via Remote Admin`;
      document.getElementById("binaryPreviewBox").classList.add("hidden");
      editor.classList.remove("hidden");
      editor.value = "";
      document.getElementById("commitFileBtn").disabled = false;
      document.getElementById("deleteFileBtn").disabled = true;
    });

    document.getElementById("uploadAssetInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const targetPath = window.prompt("Repository path to upload this asset to:", `images/${file.name}`);
      if (!targetPath) {
        e.target.value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64 = String(reader.result).split(",")[1];
          const existing = state.treeFiles.find((f) => f.path === targetPath.trim());
          let existingSha;
          if (existing) {
            const current = await api(
              `/api/admin/sites/${encodeURIComponent(state.activeSlug)}/file?path=${encodeURIComponent(targetPath.trim())}`
            );
            existingSha = current.sha;
          }
          await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/file`, {
            method: "PUT",
            body: JSON.stringify({
              path: targetPath.trim(),
              contentBase64: base64,
              sha: existingSha,
              message: `Upload asset ${targetPath.trim()} via Remote Admin`
            })
          });
          showToast(`Uploaded ${targetPath.trim()}`, "success");
          await Promise.all([loadRepoTree(), loadCommits(), loadAuditLogs()]);
        } catch (err) {
          showToast(err.message, "error");
        } finally {
          e.target.value = "";
        }
      };
      reader.readAsDataURL(file);
    });
  }

  // --- Backups & Deployments ---
  async function loadSnapshots() {
    const el = document.getElementById("snapshotsList");
    const data = await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/snapshots`);
    const snapshots = data.snapshots || [];
    if (!snapshots.length) {
      el.innerHTML = `<p class="muted">No snapshots yet.</p>`;
      return;
    }
    el.innerHTML = snapshots
      .map((s) => `
        <div class="history-row">
          <div class="history-meta">
            <span class="history-title">v${escapeHtml(s.version)} — ${escapeHtml(s.label)}</span>
            <span class="history-sub">${escapeHtml(s.created_at)} • by ${escapeHtml(s.created_by)}</span>
          </div>
          <button class="btn btn-secondary btn-sm" type="button" data-restore-id="${s.id}">
            <i class="fas fa-rotate-left"></i> Restore
          </button>
        </div>
      `)
      .join("");
    el.querySelectorAll("[data-restore-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("Restore this snapshot and publish it live immediately?")) return;
        try {
          const res = await api(
            `/api/admin/sites/${encodeURIComponent(state.activeSlug)}/restore/${btn.dataset.restoreId}`,
            { method: "POST" }
          );
          state.config = res.config;
          document.getElementById("liveVersionBadge").textContent = `v${res.version}`;
          populateContentForm();
          showToast(`Restored snapshot as live v${res.version}`, "success");
          await Promise.all([loadSnapshots(), loadAuditLogs()]);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }

  async function loadCommits() {
    const el = document.getElementById("commitsList");
    try {
      const data = await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/commits`);
      const commits = data.commits || [];
      el.innerHTML = commits
        .map((c) => `
          <div class="history-row">
            <div class="history-meta">
              <span class="history-title"><code>${escapeHtml(c.shortSha)}</code> ${escapeHtml(c.message)}</span>
              <span class="history-sub">${escapeHtml(c.author)} • ${escapeHtml(c.date)}</span>
            </div>
            <div class="inline-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-rollback-commit="${escapeHtml(c.sha)}">
                Restore File
              </button>
              <a class="btn btn-ghost btn-sm" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">
                <i class="fab fa-github"></i>
              </a>
            </div>
          </div>
        `)
        .join("");
      el.querySelectorAll("[data-rollback-commit]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const sha = btn.dataset.rollbackCommit;
          const filePath = window.prompt("Enter the file path to restore from commit " + sha.slice(0, 7) + ":", state.activeFile?.path || "index.html");
          if (!filePath) return;
          try {
            await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/rollback-file`, {
              method: "POST",
              body: JSON.stringify({ path: filePath.trim(), commitSha: sha })
            });
            showToast(`Restored ${filePath.trim()} from ${sha.slice(0, 7)}`, "success");
            await Promise.all([loadRepoTree(), loadCommits(), loadAuditLogs()]);
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    } catch (err) {
      el.innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
    }
  }

  function bindBackupActions() {
    document.getElementById("createSnapshotBtn").addEventListener("click", async () => {
      const label = window.prompt("Snapshot label:", "Manual backup");
      if (label === null) return;
      try {
        await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/snapshots`, {
          method: "POST",
          body: JSON.stringify({ label })
        });
        showToast("Backup snapshot created", "success");
        await Promise.all([loadSnapshots(), loadAuditLogs()]);
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    document.getElementById("exportBackupBtn").addEventListener("click", () => {
      collectFormIntoConfig();
      const payload = {
        exportedAt: new Date().toISOString(),
        site: state.activeSite,
        config: state.config
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${state.activeSlug}-backup-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById("importBackupInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          state.config = parsed.config || parsed;
          populateContentForm();
          showToast("Imported backup into draft editor. Click Save Draft or Publish Live.", "success");
        } catch (err) {
          showToast(`Invalid backup JSON: ${err.message}`, "error");
        } finally {
          e.target.value = "";
        }
      };
      reader.readAsText(file);
    });

    document.getElementById("refreshCommitsBtn").addEventListener("click", loadCommits);
    document.getElementById("triggerDeployBtn").addEventListener("click", async () => {
      try {
        const res = await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/deploy`, {
          method: "POST"
        });
        showToast(`Deployment triggered via ${res.method}`, "success");
        await loadAuditLogs();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  // --- Settings & Audit ---
  function populateSettingsForm() {
    const s = state.activeSite;
    document.getElementById("setSiteName").value = s.name || "";
    document.getElementById("setPublicUrl").value = s.publicUrl || "";
    document.getElementById("setRepoOwner").value = s.repoOwner || "";
    document.getElementById("setRepoName").value = s.repoName || "";
    document.getElementById("setDefaultBranch").value = s.defaultBranch || "main";
    document.getElementById("setDeployHookUrl").value = "";
    document.getElementById("setDeployHookUrl").placeholder = s.hasDeployHook
      ? "Configured (enter a new URL only to replace)"
      : "https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/...";
  }

  async function loadAuditLogs() {
    const el = document.getElementById("auditLogsList");
    const data = await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}/audit`);
    const logs = data.logs || [];
    if (!logs.length) {
      el.innerHTML = `<p class="muted">No activity recorded yet.</p>`;
      return;
    }
    el.innerHTML = logs
      .map((l) => `
        <div class="history-row">
          <div class="history-meta">
            <span class="history-title"><code>${escapeHtml(l.action)}</code> ${escapeHtml(l.summary)}</span>
            <span class="history-sub">${escapeHtml(l.created_at)} • ${escapeHtml(l.actor)}</span>
          </div>
        </div>
      `)
      .join("");
  }

  function bindSettingsActions() {
    document.getElementById("refreshAuditBtn").addEventListener("click", loadAuditLogs);
    document.getElementById("siteSettingsForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const payload = {
          name: document.getElementById("setSiteName").value.trim(),
          publicUrl: document.getElementById("setPublicUrl").value.trim(),
          repoOwner: document.getElementById("setRepoOwner").value.trim(),
          repoName: document.getElementById("setRepoName").value.trim(),
          defaultBranch: document.getElementById("setDefaultBranch").value.trim()
        };
        const hook = document.getElementById("setDeployHookUrl").value.trim();
        if (hook) payload.deployHookUrl = hook;

        await api(`/api/admin/sites/${encodeURIComponent(state.activeSlug)}`, {
          method: "PATCH",
          body: JSON.stringify(payload)
        });
        showToast("Site settings saved", "success");
        await loadSites(state.activeSlug);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})();
