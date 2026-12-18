export const config = {
  api: {
    bodyParser: {
      sizeLimit: "25mb"
    }
  }
};

async function getFileSha(url, token) {
  const r = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "PustakaFile-Vercel"
    }
  });
  if (r.status === 404) return null;
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(`GET ${r.status}: ${err.message || "Gagal cek SHA"}`);
  }
  const json = await r.json();
  return json.sha || null;
}

async function putFile(url, token, body) {
  const r = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "PustakaFile-Vercel"
    },
    body: JSON.stringify(body)
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(`PUT ${r.status}: ${json.message || "Gagal upload ke GitHub"}`);
  }
  return json;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return res.status(500).json({ error: "GITHUB_TOKEN belum diset di Vercel Environment Variables" });
  }

  try {
    const {
      owner = process.env.GITHUB_OWNER || "HawiyaModz",
      repo = process.env.GITHUB_REPO || "UploadFile-Any",
      branch = process.env.GITHUB_BRANCH || "main",
      path,
      base64Content,
      message,
      entry,
      mode = "create" // "create" | "update"
    } = req.body || {};

    if (!path || !base64Content || !entry) {
      return res.status(400).json({ error: "Payload tidak lengkap (path, base64Content, entry wajib ada)" });
    }

    const baseContentsUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents`;
    const fileUrl = `${baseContentsUrl}/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`;
    const existingSha = await getFileSha(fileUrl, token);

    if (mode === "create" && existingSha) {
      return res.status(409).json({ error: "File dengan path tersebut sudah ada. Gunakan mode Update (Tautan Tetap)." });
    }

    const putFileUrl = `${baseContentsUrl}/${path.split("/").map(encodeURIComponent).join("/")}`;
    const fileCommit = await putFile(putFileUrl, token, {
      message: message || (mode === "update" ? `update ${path}` : `upload ${path}`),
      content: base64Content,
      branch,
      ...(existingSha ? { sha: existingSha } : {})
    });

    // Baca & perbarui manifest.json di repo yang sama
    const manifestUrl = `${baseContentsUrl}/manifest.json?ref=${encodeURIComponent(branch)}`;
    let manifestSha = null;
    let files = [];

    const mRes = await fetch(manifestUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "PustakaFile-Vercel"
      }
    });

    if (mRes.ok) {
      const mJson = await mRes.json();
      manifestSha = mJson.sha;
      const parsed = JSON.parse(Buffer.from(mJson.content || "", "base64").toString("utf8"));
      files = Array.isArray(parsed.files) ? parsed.files : [];
    }

    const idx = files.findIndex((f) => f.id === entry.id || f.path === entry.path);
    if (idx >= 0) {
      files[idx] = { ...files[idx], ...entry, updatedAt: new Date().toISOString() };
    } else {
      files.unshift({ ...entry, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    }

    const manifestPayload = Buffer.from(
      JSON.stringify({ updatedAt: new Date().toISOString(), files }, null, 2),
      "utf8"
    ).toString("base64");

    await putFile(`${baseContentsUrl}/manifest.json`, token, {
      message: `chore: update manifest.json (${entry.name || path})`,
      content: manifestPayload,
      branch,
      ...(manifestSha ? { sha: manifestSha } : {})
    });

    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${path}`;
    return res.status(200).json({
      ok: true,
      rawUrl,
      commitSha: fileCommit.commit?.sha || null,
      files
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Gagal memproses upload" });
  }
}
