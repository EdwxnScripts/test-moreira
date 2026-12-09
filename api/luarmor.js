// POST /api/luarmor  { script } -> stores script on Pastefy, returns unique id + loadstring
// GET  /api/luarmor?id=xxx     -> proxies raw lua (also used via /api/files/v4/loaders/[id])

const PASTEFY_API_KEY = process.env.PASTEFY_API_KEY || "V8FT0FE52MIx8k74EYbNWxdmnjSxtSRni5TXjiVUwxm7Sq4I2L7g8NYoKcYj";

function makeId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(204).end();

  // GET ?id=xxx — browser sees private page; Roblox/executor gets raw lua
  if (req.method === "GET") {
    // id puede venir por query (?id=) o por path (/files/v4/loaders/ID.lua)
    let id = String(req.query?.id || "").trim();
    if (!id) {
      const path = String(req.url || "");
      const m = path.match(/\/(?:api\/)?(?:luarmor\/)?(?:files\/v4\/loaders\/)?([A-Za-z0-9_-]+)(?:\.lua)?(?:\?|$)/i);
      if (m) id = m[1];
    }
    id = id.replace(/\.lua$/i, "").trim();
    if (!id) return res.status(400).send("-- missing id");

    const ua = String(req.headers["user-agent"] || "");
    const accept = String(req.headers["accept"] || "").toLowerCase();
    // Solo tratar como navegador si es claramente un browser real
    // (Roblox/executors no deben recibir HTML)
    const isBrowser =
      /mozilla|chrome|safari|firefox|edg|opera|opr\//i.test(ua) &&
      (accept.includes("text/html") || accept.includes("application/xhtml") || accept === "" || accept.includes("*/*"));

    // Si pide explícitamente texto/lua o no parece browser → raw
    const wantsRaw =
      accept.includes("text/plain") ||
      accept.includes("application/lua") ||
      accept.includes("text/lua") ||
      /roblox|httpget|wget|curl|python|lua/i.test(ua);

    if (isBrowser && !wantsRaw) {
      const url = "https://api.luarmor.us/files/v4/loaders/" + id + ".lua";
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Loadstring</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{
  min-height:100vh;
  display:flex;
  align-items:center;
  justify-content:center;
  background:#0f1220;
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
  color:#c8cdd8;
  padding:24px;
}
.wrap{text-align:center;max-width:720px;width:100%}
.title{
  font-size:1.15rem;
  font-weight:600;
  color:#e8ecf4;
  margin-bottom:18px;
}
.card{
  position:relative;
  background:#151a2b;
  border:1px solid #252b40;
  border-radius:12px;
  padding:16px 18px 14px;
  text-align:left;
  box-shadow:0 8px 32px rgba(0,0,0,.35);
}
.code{
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:13px;
  line-height:1.55;
  color:#d4d8e3;
  white-space:pre-wrap;
  word-break:break-all;
  padding-right:70px;
  margin:0;
}
.c-str{color:#98c379}
.c-fn{color:#61afef}
.c-cm{color:#7a9f6a}
.c-p{color:#abb2bf}
.copy{
  position:absolute;
  top:12px;
  right:12px;
  background:#2a3148;
  color:#c8cdd8;
  border:none;
  border-radius:999px;
  padding:6px 14px;
  font-size:12px;
  font-weight:600;
  cursor:pointer;
  transition:background .15s;
}
.copy:hover{background:#3a425c}
.scroll{
  margin-top:10px;
  height:6px;
  background:#1c2235;
  border-radius:999px;
  overflow:hidden;
}
.scroll i{
  display:block;
  width:42%;
  height:100%;
  background:#3d4663;
  border-radius:999px;
}
.foot{
  margin-top:16px;
  font-size:12px;
  color:#6b728a;
}
.foot a{color:#6b728a;text-decoration:none}
.foot a:hover{color:#9aa3b8}
</style>
</head>
<body>
<div class="wrap">
  <div class="title">📜 Loadstring</div>
  <div class="card">
    <button class="copy" type="button" onclick="navigator.clipboard.writeText(document.getElementById('code').innerText)">Copy</button>
    <pre class="code" id="code"><span class="c-p">script_key</span> = <span class="c-str">""</span>; <span class="c-cm">-- A key might be required, if not, delete this line.</span>
<span class="c-fn">loadstring</span>(<span class="c-fn">game</span>:<span class="c-fn">HttpGet</span>(<span class="c-str">"${url}"</span>))()</pre>
    <div class="scroll"><i></i></div>
  </div>
  <p class="foot">Contents can not be displayed on browser · <a href="https://luarmor.net" target="_blank" rel="noopener">https://luarmor.net</a></p>
</div>
</body>
</html>`);
    }

    try {
      const r = await fetch("https://pastefy.app/" + encodeURIComponent(id) + "/raw", {
        headers: {
          "User-Agent": "LuarmorUS-Proxy/1.0",
          Accept: "text/plain,*/*",
        },
      });
      if (!r.ok) return res.status(404).send("-- not found");
      let body = await r.text();
      // Evitar devolver HTML por error (si Pastefy redirige a página web)
      if (/^\s*</.test(body) && /<html/i.test(body)) {
        return res.status(502).send("-- invalid content");
      }
      // Quitar BOM si existe
      if (body.charCodeAt(0) === 0xfeff) body = body.slice(1);
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.status(200).send(body);
    } catch {
      return res.status(502).send("-- fetch failed");
    }
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { script } = req.body || {};
    if (!script || typeof script !== "string" || script.trim().length < 1) {
      return res.status(400).json({ error: "Script vacío o inválido" });
    }
    if (script.length > 500000) {
      return res.status(400).json({ error: "Script demasiado grande" });
    }

    // Unique public id (32 hex) for the loadstring URL
    const publicId = makeId();

    // Persist script content on Pastefy; title embeds publicId for reference
    const pasteRes = await fetch("https://pastefy.app/api/v2/paste", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + PASTEFY_API_KEY,
      },
      body: JSON.stringify({
        title: "luarmor-us-" + publicId + ".lua",
        content: script,
        visibility: "UNLISTED",
        encrypted: false,
        type: "PASTE",
      }),
    });

    const pasteText = await pasteRes.text();
    if (!pasteRes.ok) {
      return res.status(502).json({ error: "Storage HTTP " + pasteRes.status });
    }

    const pasteData = JSON.parse(pasteText);
    const paste = pasteData.paste || pasteData;
    if (!paste || !paste.id) {
      return res.status(502).json({ error: "Storage no ID" });
    }

    // We use paste.id as the path id so GET can resolve without a DB
    const id = String(paste.id);

    return res.status(200).json({
      id,
      loadstring: 'loadstring(game:HttpGet("https://api.luarmor.us/files/v4/loaders/' + id + '.lua"))()',
    });
  } catch (err) {
    console.error("Luarmor US error:", err);
    return res.status(500).json({ error: err.message || "upload failed" });
  }
}
