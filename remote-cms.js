(function () {
  const cfg = window.PORTFOLIO_CMS_CONFIG || {};
  const apiBase = String(cfg.API_BASE_URL || "").trim().replace(/\/+$/, "");
  const siteSlug = String(cfg.SITE_SLUG || "portfolio").trim();

  if (!apiBase) return;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    const raw = String(url || "").trim();
    if (!raw) return "";
    if (
      raw.startsWith("https://") ||
      raw.startsWith("http://") ||
      raw.startsWith("mailto:") ||
      raw.startsWith("/") ||
      !raw.includes(":")
    ) {
      return raw;
    }
    return "";
  }

  function applyTheme(theme) {
    if (!theme || typeof theme !== "object") return;
    const root = document.documentElement;
    const map = {
      "--bg-primary": theme.bgPrimary,
      "--bg-secondary": theme.bgSecondary,
      "--bg-tertiary": theme.bgTertiary,
      "--text-primary": theme.textPrimary,
      "--text-secondary": theme.textSecondary,
      "--border-color": theme.borderColor,
      "--accent-blue": theme.accentBlue,
      "--accent-purple": theme.accentPurple,
      "--accent-green": theme.accentGreen,
      "--accent-orange": theme.accentOrange,
      "--accent-pink": theme.accentPink
    };
    Object.entries(map).forEach(([cssVar, val]) => {
      if (val && typeof val === "string") {
        root.style.setProperty(cssVar, val);
      }
    });

    if (theme.customCss) {
      let styleEl = document.getElementById("remote-cms-custom-css");
      if (!styleEl) {
        styleEl = document.createElement("style");
        styleEl.id = "remote-cms-custom-css";
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = String(theme.customCss);
    }
  }

  function applyMaintenance(site) {
    if (!site || !site.maintenanceMode) return;
    const existing = document.getElementById("remote-cms-maintenance");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "remote-cms-maintenance";
    overlay.style.cssText = [
      "position:fixed",
      "inset:0",
      "z-index:99999",
      "background:var(--bg-primary,#0d1117)",
      "color:var(--text-primary,#e6edf3)",
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "padding:24px",
      "text-align:center"
    ].join(";");
    overlay.innerHTML = `
      <div style="max-width:520px;background:var(--bg-secondary,#161b22);border:1px solid var(--border-color,#30363d);border-radius:12px;padding:32px;">
        <i class="fas fa-tools" style="font-size:40px;color:var(--accent-blue,#58a6ff);margin-bottom:16px;"></i>
        <h2 style="margin-bottom:12px;">${escapeHtml(site.maintenanceTitle || "Site Update in Progress")}</h2>
        <p style="color:var(--text-secondary,#8b949e);">${escapeHtml(site.maintenanceMessage || "Please check back shortly.")}</p>
      </div>
    `;
    document.body.appendChild(overlay);
  }

  function applyBanner(site) {
    const existing = document.getElementById("remote-cms-banner");
    if (existing) existing.remove();
    if (!site || !site.bannerEnabled || !site.bannerText) return;

    const main = document.querySelector(".main-content");
    if (!main) return;

    const banner = document.createElement("div");
    banner.id = "remote-cms-banner";
    banner.style.cssText = [
      "margin-bottom:18px",
      "padding:10px 16px",
      "border-radius:8px",
      "background:rgba(88,166,255,0.12)",
      "border:1px solid var(--accent-blue,#58a6ff)",
      "color:var(--text-primary,#e6edf3)",
      "display:flex",
      "align-items:center",
      "justify-content:space-between",
      "gap:12px",
      "flex-wrap:wrap"
    ].join(";");

    const linkHref = safeUrl(site.bannerLinkUrl);
    const linkHtml =
      site.bannerLinkText && linkHref
        ? `<a href="${escapeHtml(linkHref)}" style="color:var(--accent-blue,#58a6ff);font-weight:600;text-decoration:underline;">${escapeHtml(site.bannerLinkText)}</a>`
        : "";

    banner.innerHTML = `<span><i class="fas fa-bullhorn" style="margin-right:8px;color:var(--accent-blue,#58a6ff);"></i>${escapeHtml(site.bannerText)}</span>${linkHtml}`;
    main.prepend(banner);
  }

  function applyProfile(profile) {
    if (!profile || typeof profile !== "object") return;
    const sidebarName = document.querySelector(".sidebar .profile h3");
    if (sidebarName && profile.name) sidebarName.textContent = profile.name;

    const sidebarTitle = document.querySelector(".sidebar .profile-title");
    if (sidebarTitle && profile.title) sidebarTitle.textContent = profile.title;

    const sidebarPhoto = document.querySelector(".sidebar .profile-photo");
    if (sidebarPhoto && safeUrl(profile.photoUrl)) sidebarPhoto.src = safeUrl(profile.photoUrl);

    const heroPhoto = document.querySelector(".hero-profile-photo");
    if (heroPhoto && safeUrl(profile.heroPhotoUrl)) heroPhoto.src = safeUrl(profile.heroPhotoUrl);

    const socialMap = {
      GitHub: profile.githubUrl,
      LinkedIn: profile.linkedinUrl,
      Telegram: profile.telegramUrl,
      Email: profile.email ? `mailto:${profile.email}` : ""
    };
    Object.entries(socialMap).forEach(([label, href]) => {
      const safe = safeUrl(href);
      const anchor = document.querySelector(`.sidebar-footer a[aria-label="${label}"]`);
      if (anchor && safe) anchor.setAttribute("href", safe);
    });
  }

  function applyHero(hero) {
    if (!hero || typeof hero !== "object") return;
    const greeting = document.querySelector(".hero-greeting");
    if (greeting && hero.greeting) greeting.textContent = hero.greeting;

    const name = document.querySelector(".hero-name");
    if (name && hero.name) name.textContent = hero.name;

    const title = document.querySelector(".hero-title");
    if (title && hero.title) title.textContent = hero.title;

    const desc = document.querySelector(".hero-description");
    if (desc && hero.description) desc.textContent = hero.description;

    const statsContainer = document.querySelector(".hero-stats");
    if (statsContainer && Array.isArray(hero.stats) && hero.stats.length > 0) {
      statsContainer.innerHTML = hero.stats
        .map(
          (stat) => `
          <div class="stat-item">
            <i class="${escapeHtml(stat.icon || "fas fa-code")}"></i>
            <span class="stat-number">${escapeHtml(stat.number)}</span>
            <span class="stat-label">${escapeHtml(stat.label)}</span>
          </div>
        `
        )
        .join("");
    }
  }

  function applyProjects(projectsCfg) {
    if (!projectsCfg || !projectsCfg.overrideStatic || !Array.isArray(projectsCfg.items)) return;
    const container = document.querySelector(".projects-showcase");
    if (!container) return;

    container.innerHTML = projectsCfg.items
      .map((p) => {
        const imgUrl = safeUrl(p.imageUrl) || "https://via.placeholder.com/800x500/161b22/58a6ff?text=Project";
        const liveUrl = safeUrl(p.liveUrl);
        const repoUrl = safeUrl(p.repoUrl);
        const techHtml = (p.techStack || [])
          .map((t) => `<span class="tech-badge">${escapeHtml(t)}</span>`)
          .join("");
        const featHtml = (p.features || [])
          .map((f) => `<span><i class="fas fa-check"></i> ${escapeHtml(f)}</span>`)
          .join("");

        return `
          <article class="project-showcase-card">
            <div class="project-showcase-image">
              <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(p.title)}">
              <div class="project-overlay">
                ${liveUrl ? `<a href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener noreferrer" class="btn-icon-large"><i class="fas fa-external-link-alt"></i></a>` : ""}
                ${repoUrl ? `<a href="${escapeHtml(repoUrl)}" target="_blank" rel="noopener noreferrer" class="btn-icon-large"><i class="fab fa-github"></i></a>` : ""}
              </div>
            </div>
            <div class="project-showcase-content">
              <div class="project-meta">
                <span class="project-type"><i class="${escapeHtml(p.icon || "fas fa-folder")}"></i> ${escapeHtml(p.type || "Project")}</span>
                <span class="project-date">${escapeHtml(p.date || "")}</span>
              </div>
              <h3>${escapeHtml(p.title)}</h3>
              <p>${escapeHtml(p.description)}</p>
              ${techHtml ? `<div class="tech-stack">${techHtml}</div>` : ""}
              ${featHtml ? `<div class="project-features">${featHtml}</div>` : ""}
            </div>
          </article>
        `;
      })
      .join("");
  }

  function applyCertificates(certsCfg) {
    if (!certsCfg || !certsCfg.overrideStatic || !Array.isArray(certsCfg.items)) return;
    const grid = document.querySelector(".certificates-container .certificate-grid");
    if (!grid) return;

    grid.innerHTML = certsCfg.items
      .map((c) => {
        const verifyUrl = safeUrl(c.verifyUrl);
        const tagsHtml = (c.tags || [])
          .map((tag) => `<span class="cert-tag">${escapeHtml(tag)}</span>`)
          .join("");
        return `
          <div class="certificate-card">
            <div class="certificate-icon">
              <i class="${escapeHtml(c.icon || "fas fa-certificate")}"></i>
            </div>
            <div class="certificate-info">
              <h4>${escapeHtml(c.title)}</h4>
              <p class="certificate-issuer">${escapeHtml(c.issuer)}</p>
              <p class="certificate-date">${escapeHtml(c.date)}</p>
              ${tagsHtml ? `<div class="certificate-tags">${tagsHtml}</div>` : ""}
            </div>
            ${
              verifyUrl
                ? `<a class="btn-verify" href="${escapeHtml(verifyUrl)}" target="_blank" rel="noopener noreferrer"><i class="fas fa-external-link-alt"></i> Verify</a>`
                : `<button class="btn-verify" type="button"><i class="fas fa-external-link-alt"></i> Verify</button>`
            }
          </div>
        `;
      })
      .join("");
  }

  async function hydrateFromRemoteCms() {
    try {
      const res = await fetch(
        `${apiBase}/api/public/sites/${encodeURIComponent(siteSlug)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const payload = await res.json();
      const config = payload?.config;
      if (!config) return;

      applyTheme(config.theme);
      applyMaintenance(config.site);
      applyBanner(config.site);
      applyProfile(config.profile);
      applyHero(config.hero);
      applyProjects(config.projects);
      applyCertificates(config.certificates);
    } catch {
      // Static HTML fallback remains active if CMS API is offline
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hydrateFromRemoteCms);
  } else {
    hydrateFromRemoteCms();
  }
})();
