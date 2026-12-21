// Cached Burmese (Myanmar) Text-to-Speech API Proxy for Vercel
// Supports both short words and long sentences (splits cleanly if > 160 chars)

const MYANMAR_REGEX = /[\u1000-\u109F]/;

function splitBurmeseText(text, maxLen = 160) {
  if (text.length <= maxLen) return [text];
  const parts = text
    .split(/(?<=[။၊.,!?])\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks = [];
  let cur = "";
  for (const p of parts) {
    if ((cur + " " + p).trim().length <= maxLen) {
      cur = (cur + " " + p).trim();
    } else {
      if (cur) chunks.push(cur);
      if (p.length <= maxLen) {
        cur = p;
      } else {
        for (let i = 0; i < p.length; i += maxLen) {
          chunks.push(p.slice(i, i + maxLen));
        }
        cur = "";
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

async function fetchChunkAudio(chunk) {
  const endpoints = [
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=my&q=${encodeURIComponent(chunk)}`,
    `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=my&q=${encodeURIComponent(chunk)}`,
  ];
  for (const url of endpoints) {
    try {
      const upstream = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          Referer: "https://translate.google.com/",
        },
      });
      if (!upstream.ok) continue;
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 100) return buf;
    } catch {
      // fallback
    }
  }
  return null;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const rawText = typeof req.query.text === "string" ? req.query.text.trim() : "";
  if (!rawText || rawText.length > 350 || !MYANMAR_REGEX.test(rawText)) {
    return res.status(400).json({ error: "Invalid Burmese text" });
  }

  const chunks = splitBurmeseText(rawText, 160);
  const buffers = [];
  for (const ch of chunks) {
    const b = await fetchChunkAudio(ch);
    if (!b) {
      return res.status(502).json({ error: "TTS service temporarily unavailable" });
    }
    buffers.push(b);
  }

  const combined = Buffer.concat(buffers);
  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Content-Length", String(combined.length));
  res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=2592000, immutable");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(200).send(combined);
};
