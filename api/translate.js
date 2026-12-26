// Thai -> Burmese Essay Sentence Translator API for Vercel
// Splits Thai essay into clean sentences and translates each to Burmese + pronunciation

function splitLongThaiClause(text, maxChars = 28) {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  let tokens = null;
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    try {
      const seg = new Intl.Segmenter("th", { granularity: "word" });
      tokens = [...seg.segment(clean)].map((s) => s.segment);
    } catch {}
  }
  if (!tokens) tokens = clean.split(/(\s+)/);

  const out = [];
  let buf = "";
  for (const tok of tokens) {
    if (buf && (buf + tok).trim().length > maxChars && buf.trim().length >= 10) {
      out.push(buf.trim());
      buf = tok.trimStart();
    } else {
      buf += tok;
    }
  }
  if (buf.trim()) {
    if (out.length > 0 && buf.trim().length <= 5 && out[out.length - 1].length <= maxChars + 6) {
      out[out.length - 1] = (out[out.length - 1] + buf).trim();
    } else {
      out.push(buf.trim());
    }
  }
  return out;
}

function splitThaiEssay(rawText) {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const sentences = [];
  for (const line of lines) {
    const clauses = line
      .split(/(?<=[.!?ฯ])\s*|\s+|[,，;；]+/)
      .map((c) => c.trim())
      .filter(Boolean);

    let carry = "";
    for (const c of clauses) {
      const candidate = carry ? `${carry} ${c}` : c;
      if (candidate.length <= 12) {
        carry = candidate;
        continue;
      }
      if (carry && candidate.length <= 28) {
        sentences.push(candidate);
        carry = "";
      } else {
        if (carry) {
          sentences.push(...splitLongThaiClause(carry, 28));
          carry = "";
        }
        sentences.push(...splitLongThaiClause(c, 28));
      }
    }
    if (carry) {
      if (sentences.length > 0 && sentences[sentences.length - 1].length + carry.length <= 32) {
        sentences[sentences.length - 1] += " " + carry;
      } else {
        sentences.push(carry);
      }
    }
  }
  return sentences.slice(0, 40);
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
