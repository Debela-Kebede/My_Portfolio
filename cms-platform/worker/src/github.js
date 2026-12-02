const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function utf8ToBase64(text) {
  const bytes = encoder.encode(text);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUtf8(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return decoder.decode(bytes);
}

function encodeRepoPath(path) {
  return String(path || "")
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

async function githubFetch(url, token, options = {}) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Cloudflare-Remote-Website-CMS",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(options.headers || {})
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, {
    ...options,
    headers
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    const err = new Error(data?.message || `GitHub API error (${res.status})`);
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return data;
}

export async function exchangeOAuthCode({ clientId, clientSecret, code, redirectUri, codeVerifier }) {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "Cloudflare-Remote-Website-CMS"
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier
    })
  });
  const data = await res.json();
  if (!res.ok || data.error || !data.access_token) {
    throw new Error(data.error_description || data.error || "Failed to exchange OAuth code");
  }
  return data.access_token;
}

export async function fetchGitHubUser(token) {
  return githubFetch("https://api.github.com/user", token);
}

export async function getRepoTree({ token, owner, repo, branch }) {
  const refData = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeURIComponent(branch)}`,
    token
  );
  const commitSha = refData.object.sha;
  const commitData = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits/${commitSha}`,
    token
  );
  const treeData = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${commitData.tree.sha}?recursive=1`,
    token
  );
  return {
    branch,
    commitSha,
    truncated: Boolean(treeData.truncated),
    files: (treeData.tree || [])
      .filter((item) => item.type === "blob")
      .map((item) => ({
        path: item.path,
        size: item.size || 0,
        sha: item.sha
      }))
      .sort((a, b) => a.path.localeCompare(b.path))
  };
}

export async function getFileContent({ token, owner, repo, path, ref }) {
  const encodedPath = encodeRepoPath(path);
  const query = ref ? `?ref=${encodeURIComponent(ref)}` : "";
  const data = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}${query}`,
    token
  );
  if (Array.isArray(data)) {
    const err = new Error("Path refers to a directory, not a file");
    err.status = 400;
    throw err;
  }
  const isText = isLikelyTextFile(path);
  const base64Content = (data.content || "").replace(/\s+/g, "");
  return {
    path: data.path,
    sha: data.sha,
    size: data.size,
    encoding: data.encoding,
    isText,
    contentBase64: base64Content,
    content: isText ? base64ToUtf8(base64Content) : null
  };
}

export async function putFileContent({ token, owner, repo, branch, path, content, contentBase64, sha, message }) {
  const encodedPath = encodeRepoPath(path);
  const body = {
    message: message || `Remote CMS: update ${path}`,
    content: contentBase64 || utf8ToBase64(content ?? ""),
    branch
  };
  if (sha) body.sha = sha;
  return githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
    token,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );
}

export async function deleteFileContent({ token, owner, repo, branch, path, sha, message }) {
  const encodedPath = encodeRepoPath(path);
  return githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
    token,
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: message || `Remote CMS: delete ${path}`,
        sha,
        branch
      })
    }
  );
}

export async function listCommits({ token, owner, repo, branch, perPage = 20 }) {
  const commits = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=${perPage}`,
    token
  );
  return commits.map((c) => ({
    sha: c.sha,
    shortSha: c.sha.slice(0, 7),
    message: c.commit?.message || "",
    author: c.commit?.author?.name || c.author?.login || "Unknown",
    date: c.commit?.author?.date || "",
    url: c.html_url
  }));
}

export async function getCommitDetails({ token, owner, repo, sha }) {
  const c = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(sha)}`,
    token
  );
  return {
    sha: c.sha,
    message: c.commit?.message || "",
    author: c.commit?.author?.name || c.author?.login || "Unknown",
    date: c.commit?.author?.date || "",
    files: (c.files || []).map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions
    }))
  };
}

export async function triggerWorkflowDispatch({ token, owner, repo, workflowFile = "pages.yml", ref = "main" }) {
  return githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`,
    token,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ref })
    }
  );
}

export function isLikelyTextFile(path) {
  const lower = String(path || "").toLowerCase();
  const textExts = [
    ".html", ".htm", ".css", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
    ".json", ".md", ".txt", ".yml", ".yaml", ".xml", ".svg", ".toml",
    ".sql", ".env", ".gitignore", ".csv", ".sh", ".ps1"
  ];
  const base = lower.split("/").pop() || "";
  if (base === "license" || base === "dockerfile" || base === ".gitignore") return true;
  return textExts.some((ext) => lower.endsWith(ext));
}
