// Thai -> Burmese Essay Sentence Translator API for Vercel
// Splits Thai essay into clean sentences and translates each to Burmese + pronunciation

function splitThaiEssay(rawText) {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const sentences = [];
  for (const line of lines) {
    // If a single line is long and has Thai sentence-spacing (2+ spaces) or punctuation, split nicely
    if (line.length > 55) {
      const parts = line
        .split(/(?<=[.!?])\s+|\s{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const p of parts) {
        if (p.length > 85) {
          // Gently split very long clauses by single space near the middle
          const words = p.split(/\s+/);
          let buf = "";
          for (const w of words) {
            if (buf && (buf + " " + w).length > 65) {
              sentences.push(buf.trim());
              buf = w;
            } else {
              buf = buf ? buf + " " + w : w;
            }
          }
          if (buf.trim()) sentences.push(buf.trim());
        } else {
          sentences.push(p);
        }
      }
    } else {
      sentences.push(line);
    }
  }
  return sentences.slice(0, 30); // max 30 sentences per essay
}

async function translateViaGoogle(thText) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=th&tl=my&dt=t&dt=rm&q=${encodeURIComponent(thText)}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      Referer: "https://translate.google.com/",
    },
  });
  if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
  const data = await res.json();
  const blocks = Array.isArray(data?.[0]) ? data[0] : [];

  let mm = "";
  let pron = "";
  for (const b of blocks) {
    if (Array.isArray(b)) {
      if (typeof b[0] === "string") mm += b[0];
      if (b[0] === null && typeof b[2] === "string") pron = b[2];
    }
  }
  if (!mm.trim()) throw new Error("Empty Google result");
  return { th: thText, mm: mm.trim(), pron: pron.trim() };
}

async function translateViaMyMemory(thText) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(thText)}&langpair=th|my`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
  const data = await res.json();
  const mm = String(data?.responseData?.translatedText || "").trim();
  if (!mm || mm.toUpperCase().includes("MYMEMORY WARNING")) {
    throw new Error("MyMemory unavailable");
  }
  return { th: thText, mm, pron: "" };
}

async function translateOne(thText) {
  // Try MyMemory first on Vercel serverless (Google often 429s shared cloud IPs), then fallback to Google
  try {
    return await translateViaMyMemory(thText);
  } catch {
    return await translateViaGoogle(thText);
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(204).end();

  let rawText = "";
  if (req.method === "POST") {
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      rawText = typeof body.text === "string" ? body.text.trim() : "";
    } catch {
      return res.status(400).json({ error: "Invalid JSON body" });
    }
  } else if (req.method === "GET") {
    rawText = typeof req.query.text === "string" ? req.query.text.trim() : "";
  } else {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  if (!rawText) {
    return res.status(400).json({ error: "กรุณาพิมพ์ข้อความภาษาไทยก่อนครับ" });
  }
  if (rawText.length > 3000) {
    return res.status(400).json({ error: "ข้อความยาวเกินไป (สูงสุด 3,000 ตัวอักษรต่อเรียงความ)" });
  }

  const parts = splitThaiEssay(rawText);
  if (parts.length === 0) {
    return res.status(400).json({ error: "ไม่พบประโยคสำหรับแปล" });
  }

  try {
    const results = [];
    for (const part of parts) {
      const item = await translateOne(part);
      if (item.mm) results.push(item);
    }
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ sentences: results });
  } catch (err) {
    return res.status(502).json({
      error: "ระบบแปลภาษาขัดข้องชั่วคราว กรุณาลองกดแปลใหม่อีกครั้งครับ",
      detail: err?.message || "",
    });
  }
};
