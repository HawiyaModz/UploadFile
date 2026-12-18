export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const token = process.env.GITHUB_TOKEN;
  const owner = req.query.owner || process.env.GITHUB_OWNER || "HawiyaModz";
  const repo = req.query.repo || process.env.GITHUB_REPO || "UploadFile-Any";
  const branch = req.query.branch || process.env.GITHUB_BRANCH || "main";

  if (!token) {
    return res.status(500).json({ error: "GITHUB_TOKEN belum diset di Vercel Environment Variables" });
  }

  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/manifest.json?ref=${encodeURIComponent(branch)}`;

  try {
    const r = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "PustakaFile-Vercel"
      }
    });

    if (r.status === 404) {
      return res.status(200).json({ exists: false, files: [], sha: null });
    }

    const data = await r.json();
    if (!r.ok) {
      return res.status(r.status).json({
        error: data.message || "Gagal membaca manifest.json",
        status: r.status,
        url
      });
    }

    const decoded = JSON.parse(Buffer.from(data.content || "", "base64").toString("utf8"));
    return res.status(200).json({
      exists: true,
      files: Array.isArray(decoded.files) ? decoded.files : [],
      sha: data.sha
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
}
