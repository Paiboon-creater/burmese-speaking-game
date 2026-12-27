// Daily Burmese Essay Notebook (สมุดเรียงความประจำวัน: พิมพ์ไทย -> แปลพม่าฝึกพูด & อัดเสียงรวมคลิป)
(function () {
  const STORAGE_KEY = "mm_daily_essays_v1";

  const SAMPLE_ESSAY = {
    title: "วันทำงานที่สดใสของฉัน",
    text: `วันนี้ฉันตื่นแต่เช้า อากาศสดชื่นมาก
ฉันดื่มกาแฟร้อนก่อนออกไปทำงาน
ที่โรงงานทุกคนช่วยกันทำงานอย่างขยันขันแข็ง
ตอนพักเที่ยงฉันกินข้าวกับเพื่อนร่วมงานอย่างมีความสุข
ตอนเย็นฉันฝึกพูดภาษาพม่าวันละนิดเพื่อให้เก่งขึ้นทุกวัน`,
  };

  let rerenderCb = null;
  let recTimer = null;
  let recStartTs = 0;

  const dState = {
    essays: [],
    activeId: null, // null = creating new essay or viewing active saved essay
    draftDate: new Date().toISOString().slice(0, 10),
    draftTitle: "",
    draftText: "",
    translating: false,
    errorMsg: "",
    // Speaking check state
    listeningIdx: -1,
    interimText: "",
    results: {}, // { [idx]: { score, passed, transcript, errorMsg } }
    // Story / Audio playback state
    speakingIdx: -1,
    // Voice recording state
    recordingIdx: -1,
    recordingSec: 0,
    playingSingleIdx: -1,
    playingSeqIdx: -1,
    mergingNow: false,
    mergedUrl: null,
    mergedDurSec: 0,
    mergedCount: 0,
    myChunks: {},
  };

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toThaiPron(mm, fallback) {
    if (window.BurmeseThaiPron) return window.BurmeseThaiPron.ensureThaiPron(mm, fallback);
    return fallback || "";
  }

  function loadEssays() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      dState.essays = raw ? JSON.parse(raw) : [];
      // Auto-upgrade any old English romanization to Thai phonetic reading
      let changed = false;
      dState.essays.forEach((e) => {
        (e.sentences || []).forEach((s) => {
          const tp = toThaiPron(s.mm, s.pron);
          if (tp && tp !== s.pron) { s.pron = tp; changed = true; }
          (s.words || []).forEach((w) => {
            const wp = toThaiPron(w.mm, w.pron);
            if (wp && wp !== w.pron) { w.pron = wp; changed = true; }
          });
        });
      });
      if (changed) saveEssays();
    } catch {
      dState.essays = [];
    }
  }

  function saveEssays() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(dState.essays));
    } catch {}
  }

  function getActiveEssay() {
    return dState.essays.find((e) => e.id === dState.activeId) || null;
  }

  function getRecordedForEssay(essay) {
    if (!essay || !window.VoiceMerger) return [];
    const out = [];
    for (let i = 0; i < essay.sentences.length; i++) {
      const k = window.VoiceMerger.chunkKey(essay.id, i);
      if (dState.myChunks[k]) out.push({ idx: i, row: dState.myChunks[k] });
    }
    return out;
  }

  function triggerRender() {
    if (typeof rerenderCb === "function") rerenderCb();
  }

  function stopAllAudio() {
    if (window.SoundFX) window.SoundFX.stopSpeech();
    if (window.BurmeseSpeech) window.BurmeseSpeech.stopListening();
    if (window.VoiceMerger) {
      window.VoiceMerger.stopSequential();
      window.VoiceMerger.stopSingleChunk();
    }
    dState.listeningIdx = -1;
    dState.speakingIdx = -1;
    dState.playingSingleIdx = -1;
    dState.playingSeqIdx = -1;
  }

  function splitLongThaiClause(text, maxChars = 28) {
    const clean = text.trim();
    if (!clean) return [];
    if (clean.length <= maxChars) return [clean];

    // Use native Thai word segmenter so we NEVER cut inside a Thai word!
    let tokens = null;
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      try {
        const seg = new Intl.Segmenter("th", { granularity: "word" });
        tokens = [...seg.segment(clean)].map((s) => s.segment);
      } catch {}
    }
    if (!tokens) {
      tokens = clean.split(/(\s+)/);
    }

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
      // Avoid tiny 1-4 char orphan tail by merging into previous chunk if reasonable
      if (out.length > 0 && buf.trim().length <= 5 && out[out.length - 1].length <= maxChars + 6) {
        out[out.length - 1] = (out[out.length - 1] + buf).trim();
      } else {
        out.push(buf.trim());
      }
    }
    return out;
  }

  function splitThaiEssayClient(rawText) {
    const lines = rawText
      .replace(/\r\n/g, "\n")
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const sentences = [];
    for (const line of lines) {
      // In Thai, spaces & punctuation naturally separate short clauses
      const clauses = line
        .split(/(?<=[.!?ฯ])\s*|\s+|[,，;；]+/)
        .map((c) => c.trim())
        .filter(Boolean);

      // Merge very short fragments (<= 8 chars) with neighbor, split long ones (> 28 chars)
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

  const THAI_STOP_WORDS = new Set([
    "ที่", "และ", "ก็", "จะ", "ได้", "ใน", "ของ", "ให้", "กับ", "ไป", "มา", "ว่า",
    "เป็น", "มี", "ไม่", "ๆ", "นะ", "ครับ", "ค่ะ", "คะ", "เลย", "กัน", "อยู่", "แล้ว", "จึง", "เพื่อ", "อย่าง"
  ]);

  function extractThaiWordsFromSentence(thText) {
    const clean = String(thText || "").trim();
    if (!clean) return [];
    let rawTokens = [];
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      try {
        const seg = new Intl.Segmenter("th", { granularity: "word" });
        rawTokens = [...seg.segment(clean)]
          .filter((x) => x.isWordLike)
          .map((x) => x.segment.trim());
      } catch {}
    }
    if (rawTokens.length === 0) {
      rawTokens = clean.split(/\s+/).filter(Boolean);
    }
    const seen = new Set();
    const out = [];
    for (const w of rawTokens) {
      if (w.length < 2) continue;
      if (THAI_STOP_WORDS.has(w)) continue;
      if (/^[0-9.,!?:;"'()\-]+$/.test(w)) continue;
      if (!seen.has(w)) {
        seen.add(w);
        out.push(w);
      }
    }
    return out;
  }

  async function translateSingleText(thText) {
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=th&tl=my&dt=t&q=${encodeURIComponent(thText)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("gfail");
      const data = await res.json();
      const blocks = Array.isArray(data?.[0]) ? data[0] : [];
      let mm = "";
      for (const b of blocks) {
        if (Array.isArray(b) && typeof b[0] === "string") mm += b[0];
      }
      mm = mm.trim();
      if (mm) return { th: thText, mm, pron: toThaiPron(mm, "") };
    } catch {}
    // Fallback to server API
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: thText }),
    });
    const data = await res.json();
    const first = Array.isArray(data.sentences) ? data.sentences[0] : null;
    if (first && first.mm) {
      return { th: thText, mm: first.mm.trim(), pron: toThaiPron(first.mm, "") };
    }
    return null;
  }

  async function enrichSentencesWithWords(sentences) {
    // Collect unique Thai words across all sentences in this essay
    const uniqueWords = [];
    const seen = new Set();
    const perSentenceTokens = sentences.map((s) => {
      const toks = extractThaiWordsFromSentence(s.th);
      toks.forEach((t) => {
        if (!seen.has(t)) {
          seen.add(t);
          uniqueWords.push(t);
        }
      });
      return toks;
    });

    // Translate unique words in fast batches of 6
    const wordMap = new Map();
    const capped = uniqueWords.slice(0, 60);
    for (let i = 0; i < capped.length; i += 6) {
      const batch = capped.slice(i, i + 6);
      const results = await Promise.all(batch.map((w) => translateSingleText(w).catch(() => null)));
      results.forEach((r) => {
        if (r && r.mm && /[\u1000-\u109F]/.test(r.mm)) {
          wordMap.set(r.th, r);
        }
      });
    }

    return sentences.map((s, idx) => ({
      th: s.th,
      mm: s.mm,
      pron: toThaiPron(s.mm, s.pron),
      words: perSentenceTokens[idx].map((t) => wordMap.get(t)).filter(Boolean),
    }));
  }

  async function translateDirectlyInBrowser(rawText) {
    const parts = splitThaiEssayClient(rawText);
    const out = [];
    for (const part of parts) {
      const item = await translateSingleText(part);
      if (item && item.mm) out.push(item);
    }
    if (out.length === 0) throw new Error("Empty translation");
    return out;
  }

  async function translateAndCreate() {
    const titleEl = document.getElementById("diaryTitleInput");
    const dateEl = document.getElementById("diaryDateInput");
    const textEl = document.getElementById("diaryTextInput");
    if (titleEl) dState.draftTitle = titleEl.value.trim();
    if (dateEl) dState.draftDate = dateEl.value.trim() || new Date().toISOString().slice(0, 10);
    if (textEl) dState.draftText = textEl.value.trim();

    if (!dState.draftText) {
      dState.errorMsg = "กรุณาพิมพ์ข้อความภาษาไทยที่อยากฝึกพูดก่อนครับ";
      triggerRender();
      return;
    }

    stopAllAudio();
    dState.translating = true;
    dState.errorMsg = "";
    triggerRender();

    try {
      let sentences = await translateDirectlyInBrowser(dState.draftText);
      // Extract word-by-word vocabulary + Thai phonetic readings!
      sentences = await enrichSentencesWithWords(sentences);

      const newEssay = {
        id: "diary_" + Date.now(),
        date: dState.draftDate,
        title: dState.draftTitle || `เรียงความวันที่ ${dState.draftDate}`,
        rawThai: dState.draftText,
        sentences,
        createdAt: new Date().toISOString(),
      };

      dState.essays.unshift(newEssay);
      saveEssays();
      dState.activeId = newEssay.id;
      dState.draftTitle = "";
      dState.draftText = "";
      dState.results = {};
      dState.mergedUrl = null;
      dState.translating = false;
      if (window.SoundFX) window.SoundFX.correct();
      triggerRender();
    } catch (err) {
      dState.translating = false;
      dState.errorMsg = err?.message || "แปลไม่สำเร็จ กรุณาลองใหม่อีกครั้งครับ";
      triggerRender();
    }
  }

  async function ensureAllEssaysHaveWords() {
    let updated = false;
    for (const e of dState.essays) {
      const missingWords = (e.sentences || []).some((s) => !Array.isArray(s.words) || s.words.length === 0);
      if (missingWords) {
        e.sentences = await enrichSentencesWithWords(e.sentences || []);
        updated = true;
      }
    }
    if (updated) saveEssays();
  }

  function encodeEssaysPayload() {
    const compact = dState.essays.slice(0, 20).map((e) => {
      const wordSeen = new Set();
      const wordList = [];
      (e.sentences || []).forEach((s) => {
        (s.words || []).forEach((w) => {
          const k = (w.mm || "").trim();
          if (k && !wordSeen.has(k)) {
            wordSeen.add(k);
            wordList.push([w.th || "", w.mm || "", toThaiPron(w.mm, w.pron)]);
          }
        });
      });
      return {
        id: e.id,
        d: e.date || "",
        t: e.title || "",
        w: wordList,
        s: (e.sentences || []).map((s) => [s.th || "", s.mm || "", toThaiPron(s.mm, s.pron)]),
      };
    });
    const json = JSON.stringify({ v: 2, e: compact });
    const bytes = new TextEncoder().encode(json);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  async function sendEssaysToVocabGame(targetPage) {
    if (!dState.essays || dState.essays.length === 0) {
      dState.errorMsg = "ยังไม่มีเรียงความที่บันทึกไว้ครับ กรุณาพิมพ์แล้วกดแปลอย่างน้อย 1 เรื่องก่อน";
      triggerRender();
      return;
    }
    dState.translating = true;
    dState.errorMsg = "";
    triggerRender();
    try {
      await ensureAllEssaysHaveWords();
    } catch {}
    dState.translating = false;
    triggerRender();

    const payload = encodeEssaysPayload();
    const base =
      targetPage === "reels"
        ? "https://burmesevocab-game.vercel.app/reels.html"
        : "https://burmesevocab-game.vercel.app/";
    window.open(`${base}#import_diary=${payload}`, "_blank");
  }

  function renderSection() {
    const active = getActiveEssay();

    // 1) Editor Card (always easy to create a new daily essay)
    const editorHtml = `
      <section class="card card-yellow">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
          <div>
            <h2 style="margin:0; font-size:19px; font-weight:900;">📓 สมุดเรียงความประจำวัน (ไทย → พม่า)</h2>
            <div style="font-size:12.5px; font-weight:700; color:#334155; margin-top:2px;">
              พิมพ์เรื่องราวภาษาไทยของคุณทีละบรรทัด แล้วกดแปลเป็นภาษาพม่าเพื่อฝึกฟัง ฝึกพูดตรวจไมค์ และอัดเสียงรวมไฟล์ได้เลย!
            </div>
          </div>
          <button type="button" class="btn btn-sm btn-lavender" data-diary="fill-sample">
            ✨ ใส่ตัวอย่างเรียงความ
          </button>
        </div>

        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
          <input
            id="diaryDateInput"
            type="date"
            value="${esc(dState.draftDate)}"
            style="border:2.5px solid #0f172a; border-radius:12px; padding:8px 10px; font-family:inherit; font-size:13.5px; font-weight:700; background:#ffffff;"
          />
          <input
            id="diaryTitleInput"
            type="text"
            value="${esc(dState.draftTitle)}"
            placeholder="ตั้งหัวข้อเรียงความ เช่น วันทำงานที่สดใส..."
            style="flex:1; min-width:190px; border:2.5px solid #0f172a; border-radius:12px; padding:8px 12px; font-family:inherit; font-size:14px; font-weight:700; background:#ffffff;"
          />
        </div>

        <textarea
          id="diaryTextInput"
          rows="5"
          placeholder="พิมพ์เรียงความภาษาไทยที่นี่... (แนะนำให้ขึ้นบรรทัดใหม่ทีละประโยค จะแยกฝึกพูดง่ายมากครับ)"
          style="width:100%; border:2.5px solid #0f172a; border-radius:14px; padding:11px 13px; font-family:inherit; font-size:14.5px; font-weight:600; line-height:1.65; background:#ffffff; resize:vertical;"
        >${esc(dState.draftText)}</textarea>

        ${
          dState.errorMsg
            ? `<div style="margin-top:8px; background:#fee2e2; border:2px solid #dc2626; color:#991b1b; padding:9px 12px; border-radius:12px; font-size:13px; font-weight:800;">
                ⚠️ ${esc(dState.errorMsg)}
              </div>`
            : ""
        }

        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
          <button
            type="button"
            class="btn btn-mint"
            style="flex:1; min-width:220px; justify-content:center; font-size:15.5px; padding:12px;"
            data-diary="translate"
            ${dState.translating ? "disabled" : ""}
          >
            ${dState.translating ? "⏳ กำลังแปลเป็นภาษาพม่าทีละประโยค..." : "✨ แปลเป็นภาษาพม่า & สร้างบทฝึกพูด"}
          </button>
        </div>
      </section>
    `;

    // 2) Active Essay Practice Area
    let activeHtml = "";
    if (active) {
      const recorded = getRecordedForEssay(active);
      const isPlayingStory = dState.speakingIdx >= 0;
      const isPlayingSeq = dState.playingSeqIdx >= 0;

      activeHtml = `
        <section class="card card-sky">
          <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
            <div>
              <span style="font-size:11.5px; font-weight:900; background:#fde047; border:2px solid #0f172a; border-radius:999px; padding:2px 10px;">
                📅 ${esc(active.date)}
              </span>
              <h3 style="margin:6px 0 2px; font-size:19px; font-weight:900; color:#0f172a;">
                📖 ${esc(active.title)} (${active.sentences.length} ประโยค)
              </h3>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm ${isPlayingStory ? "btn-coral" : "btn-mint"}" data-diary="${isPlayingStory ? "stop-all" : "play-essay-normal"}">
                ${isPlayingStory ? "⏹️ หยุดฟัง" : "🎧 ฟัง AI ทั้งเรื่อง"}
              </button>
              ${
                !isPlayingStory
                  ? `<button type="button" class="btn btn-sm btn-yellow" data-diary="play-essay-slow">🐢 ฟังช้าๆ</button>`
                  : ""
              }
            </div>
          </div>

          <!-- Voice Merge Toolbar for this Essay -->
          <div style="background:#ffffff; border:2.5px solid #0f172a; border-radius:14px; padding:10px 12px; margin-bottom:12px;">
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
              <button
                type="button"
                class="btn btn-sm ${isPlayingSeq ? "btn-coral" : "btn-sky"}"
                data-diary="${isPlayingSeq ? "stop-all" : "play-voice-seq"}"
                ${recorded.length === 0 ? "disabled" : ""}
              >
                ${isPlayingSeq ? "⏹️ หยุดเล่น" : `▶️ ฟังเสียงตัวเองต่อกัน (${recorded.length}/${active.sentences.length})`}
              </button>
              <button
                type="button"
                class="btn btn-sm btn-mint"
                data-diary="merge-wav"
                ${recorded.length === 0 || dState.mergingNow ? "disabled" : ""}
              >
                ${dState.mergingNow ? "⏳ กำลังรวมไฟล์..." : `🎧 รวม ${recorded.length} ประโยคเป็นไฟล์เดียว (.wav)`}
              </button>
            </div>
            ${
              dState.mergedUrl
                ? `
                  <div style="margin-top:10px; background:#f0fdf4; border:2px solid #16a34a; border-radius:12px; padding:10px;">
                    <div style="font-size:12.5px; font-weight:900; color:#166534; margin-bottom:6px;">
                      ✅ รวมไฟล์เรียงความเสร็จแล้ว! (${dState.mergedCount} ประโยค • ${dState.mergedDurSec} วิ)
                    </div>
                    <audio controls src="${dState.mergedUrl}" style="width:100%; height:38px; margin-bottom:6px;"></audio>
                    <a href="${dState.mergedUrl}" download="${esc(active.date)}-burmese-essay.wav" class="btn btn-sm btn-yellow" style="width:100%; justify-content:center; text-decoration:none;">
                      ⬇️ ดาวน์โหลดไฟล์เสียงเรียงความ (.wav)
                    </a>
                  </div>
                `
                : ""
            }
          </div>

          <!-- Sentence Cards -->
          ${active.sentences
            .map((s, idx) => {
              const k = window.VoiceMerger ? window.VoiceMerger.chunkKey(active.id, idx) : `${active.id}__${idx}`;
              const savedRec = dState.myChunks[k];
              const isRec = dState.recordingIdx === idx;
              const isListen = dState.listeningIdx === idx;
              const isPlay = dState.speakingIdx === idx || dState.playingSeqIdx === idx || dState.playingSingleIdx === idx;
              const res = dState.results[idx];
              const passed = res && res.passed;

              return `
                <div class="sentence-card-row ${isPlay ? "speaking-now" : passed || savedRec ? "passed" : ""}" style="flex-direction:column; align-items:stretch; gap:8px; margin-bottom:10px; ${isRec || isListen ? "border-color:#dc2626; background:#fff1f2;" : ""}">
                  <div style="display:flex; gap:10px; align-items:flex-start;">
                    <span class="step-badge" style="${passed ? "background:#16a34a; color:#fff;" : ""}">${passed ? "✓" : idx + 1}</span>
                    <div style="flex:1; min-width:0;">
                      <div style="font-size:13px; font-weight:800; color:#475569;">🇹🇭 ${esc(s.th)}</div>
                      <div class="myanmar-text" style="font-size:21px; font-weight:800; line-height:1.7; color:#0f172a; margin-top:3px;">${esc(s.mm)}</div>
                      ${
                        toThaiPron(s.mm, s.pron)
                          ? `<div style="font-size:14px; font-weight:800; color:#1e40af; margin-top:2px;">🗣️ คำอ่าน: ${esc(toThaiPron(s.mm, s.pron))}</div>`
                          : ""
                      }
                      ${
                        Array.isArray(s.words) && s.words.length > 0
                          ? `<div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">
                              ${s.words
                                .map(
                                  (w) => `
                                  <button type="button" data-action="speak-text" data-mm="${esc(w.mm)}" data-rate="0.9"
                                    style="display:inline-flex; flex-direction:column; align-items:flex-start; gap:1px; background:#f8fafc; border:1.5px solid #94a3b8; border-radius:10px; padding:5px 9px; cursor:pointer; font-family:inherit; text-align:left;">
                                    <span class="myanmar-text" style="font-size:15px; font-weight:800; color:#0f172a;">🔊 ${esc(w.mm)}</span>
                                    <span style="font-size:11.5px; font-weight:800; color:#1e40af;">${esc(toThaiPron(w.mm, w.pron))}</span>
                                    <span style="font-size:11.5px; font-weight:700; color:#334155;">= ${esc(w.th)}</span>
                                  </button>
                                `
                                )
                                .join("")}
                            </div>`
                          : ""
                      }
                    </div>
                  </div>

                  <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                    <button type="button" class="btn btn-sm btn-sky" data-action="speak-text" data-mm="${esc(s.mm)}" data-rate="1">
                      🔊 ฟัง
                    </button>
                    <button type="button" class="btn btn-sm btn-lavender" data-action="speak-text" data-mm="${esc(s.mm)}" data-rate="0.75">
                      🐢 ช้าๆ
                    </button>
                    <button type="button" class="btn btn-sm ${isListen ? "btn-coral" : "btn-yellow"}" data-diary="check-speak" data-idx="${idx}">
                      ${isListen ? "⏹️ กำลังฟัง... แตะหยุด" : "🎤 ฝึกพูดตรวจไมค์"}
                    </button>
                    <button type="button" class="btn btn-sm ${isRec ? "btn-coral" : savedRec ? "btn-mint" : "btn-pink"}" data-diary="toggle-rec" data-idx="${idx}">
                      ${
                        isRec
                          ? `⏹️ หยุดอัด (<span id="diary-rec-timer-${idx}">${dState.recordingSec.toFixed(1)} วิ</span>)`
                          : savedRec
                          ? "🎙️ อัดซ่อม"
                          : "🎙️ อัดเสียง"
                      }
                    </button>
                    ${
                      savedRec
                        ? `<button type="button" class="btn btn-sm ${dState.playingSingleIdx === idx ? "btn-coral" : "btn-mint"}" data-diary="play-rec" data-idx="${idx}">
                            ${dState.playingSingleIdx === idx ? "⏹️ หยุด" : `▶️ ฟังที่อัด (${savedRec.durationSec} วิ)`}
                          </button>`
                        : ""
                    }
                  </div>

                  ${
                    isListen
                      ? `<div style="background:#eff6ff; border:2px solid #2563eb; border-radius:10px; padding:8px 10px; font-size:13px; font-weight:800; color:#1e3a8a;">
                          👂 กำลังฟังเสียงพม่าของคุณ... <span class="myanmar-text">${esc(dState.interimText || "...")}</span>
                        </div>`
                      : res
                      ? res.errorMsg
                        ? `<div style="background:#fee2e2; border:1.5px solid #dc2626; border-radius:10px; padding:7px 10px; font-size:12.5px; font-weight:800; color:#991b1b;">⚠️ ${esc(res.errorMsg)}</div>`
                        : `<div style="background:${res.passed ? "#f0fdf4" : "#fffbeb"}; border:1.5px solid ${res.passed ? "#16a34a" : "#f59e0b"}; border-radius:10px; padding:7px 10px; font-size:12.5px; font-weight:800; color:#0f172a;">
                            ${res.passed ? "🎉 เยี่ยมมาก! ผ่านแล้ว" : "💪 ลองอีกครั้งนะ"} (${res.score}%) • ได้ยิน: "<span class="myanmar-text">${esc(res.transcript)}</span>"
                          </div>`
                      : ""
                  }
                </div>
              `;
            })
            .join("")}
        </section>
      `;
    }

    // 3) Saved Daily Essays Archive
    const totalDiarySentences = dState.essays.reduce((sum, e) => sum + (e.sentences ? e.sentences.length : 0), 0);
    const archiveHtml = `
      <section class="card card-lavender">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
          <h3 style="margin:0; font-size:16.5px; font-weight:900;">📚 สมุดเรียงความที่บันทึกไว้ (${dState.essays.length} เรื่อง • ${totalDiarySentences} ประโยค)</h3>
        </div>
        ${
          dState.essays.length > 0
            ? `
              <div style="background:#ffffff; border:2.5px solid #0f172a; border-radius:14px; padding:10px 12px; margin-bottom:12px;">
                <div style="font-size:12.5px; font-weight:800; color:#1e3a8a; margin-bottom:8px;">
                  🎮 นำเรียงความทั้งหมด (${dState.essays.length} เรื่อง / ${totalDiarySentences} ประโยค) ไปเล่นทายคำศัพท์:
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="btn btn-sm btn-mint" style="flex:1; min-width:190px; justify-content:center;" data-diary="send-vocab-game">
                    🐘 ส่งไปเกมส์ทายคำศัพท์หลัก
                  </button>
                  <button type="button" class="btn btn-sm btn-yellow" style="flex:1; min-width:190px; justify-content:center;" data-diary="send-reels-game">
                    🎬 ส่งไปโหมด Reels 9:16
                  </button>
                </div>
              </div>
            `
            : ""
        }
        ${
          dState.essays.length === 0
            ? `<div style="font-size:13px; font-weight:700; color:#475569; padding:8px 2px;">
                ยังไม่มีเรียงความที่บันทึกไว้ครับ ลองพิมพ์ข้อความภาษาไทยด้านบนแล้วกด <strong>✨ แปลเป็นภาษาพม่า</strong> ได้เลย!
              </div>`
            : dState.essays
                .map(
                  (e) => `
                  <div class="sentence-card-row ${e.id === dState.activeId ? "speaking-now" : ""}" style="margin-bottom:8px;">
                    <div style="flex:1; min-width:180px;">
                      <div style="font-size:14.5px; font-weight:900; color:#0f172a;">📅 ${esc(e.date)} — ${esc(e.title)}</div>
                      <div style="font-size:12px; font-weight:700; color:#475569; margin-top:2px;">
                        ${e.sentences.length} ประโยค • "${esc(e.rawThai.slice(0, 60))}${e.rawThai.length > 60 ? "..." : ""}"
                      </div>
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                      <button type="button" class="btn btn-sm ${e.id === dState.activeId ? "btn-mint" : "btn-yellow"}" data-diary="open-essay" data-id="${esc(e.id)}">
                        ${e.id === dState.activeId ? "📖 กำลังเปิดอยู่" : "📖 เปิดฝึกพูด"}
                      </button>
                      <button type="button" class="btn btn-sm" style="background:#fee2e2; color:#b91c1c;" data-diary="delete-essay" data-id="${esc(e.id)}">
                        🗑️ ลบ
                      </button>
                    </div>
                  </div>
                `
                )
                .join("")
        }
      </section>
    `;

    return editorHtml + activeHtml + archiveHtml;
  }

  function handleAction(btn) {
    const act = btn.getAttribute("data-diary");
    const active = getActiveEssay();

    // Preserve unsaved draft inputs before re-render
    const titleEl = document.getElementById("diaryTitleInput");
    const dateEl = document.getElementById("diaryDateInput");
    const textEl = document.getElementById("diaryTextInput");
    if (titleEl) dState.draftTitle = titleEl.value;
    if (dateEl) dState.draftDate = dateEl.value;
    if (textEl) dState.draftText = textEl.value;

    if (act === "fill-sample") {
      dState.draftTitle = SAMPLE_ESSAY.title;
      dState.draftText = SAMPLE_ESSAY.text;
      dState.errorMsg = "";
      if (window.SoundFX) window.SoundFX.pop();
      triggerRender();
    } else if (act === "translate") {
      translateAndCreate();
    } else if (act === "send-vocab-game") {
      if (window.SoundFX) window.SoundFX.correct();
      sendEssaysToVocabGame("main");
    } else if (act === "send-reels-game") {
      if (window.SoundFX) window.SoundFX.correct();
      sendEssaysToVocabGame("reels");
    } else if (act === "open-essay") {
      stopAllAudio();
      dState.activeId = btn.getAttribute("data-id");
      dState.results = {};
      dState.mergedUrl = null;
      if (window.SoundFX) window.SoundFX.pop();
      triggerRender();
    } else if (act === "delete-essay") {
      const id = btn.getAttribute("data-id");
      if (!confirm("ต้องการลบเรียงความนี้ใช่ไหมครับ?")) return;
      dState.essays = dState.essays.filter((e) => e.id !== id);
      saveEssays();
      if (dState.activeId === id) {
        dState.activeId = dState.essays[0]?.id || null;
        dState.mergedUrl = null;
      }
      triggerRender();
    } else if (act === "stop-all") {
      stopAllAudio();
      triggerRender();
    } else if ((act === "play-essay-normal" || act === "play-essay-slow") && active) {
      stopAllAudio();
      const rate = act === "play-essay-slow" ? 0.78 : 1.0;
      const texts = active.sentences.map((s) => s.mm);
      window.SoundFX.speakSequence(
        texts,
        rate,
        (idx) => {
          dState.speakingIdx = idx;
          triggerRender();
        },
        () => {
          dState.speakingIdx = -1;
          triggerRender();
        }
      );
    } else if (act === "check-speak" && active) {
      const idx = Number(btn.getAttribute("data-idx") || 0);
      if (dState.listeningIdx === idx) {
        window.BurmeseSpeech.stopListening();
        dState.listeningIdx = -1;
        triggerRender();
        return;
      }
      stopAllAudio();
      const target = active.sentences[idx];
      if (!target) return;
      dState.listeningIdx = idx;
      dState.interimText = "";
      delete dState.results[idx];
      triggerRender();

      window.BurmeseSpeech.startListening({
        onStart: () => {
          dState.listeningIdx = idx;
          triggerRender();
        },
        onInterim: (txt) => {
          dState.interimText = txt;
          triggerRender();
        },
        onResult: (transcript) => {
          dState.listeningIdx = -1;
          const score = window.BurmeseSpeech.scorePronunciation(target.mm, transcript);
          const passed = score >= 35;
          dState.results[idx] = { score, passed, transcript, errorMsg: "" };
          if (window.SoundFX) passed ? window.SoundFX.correct() : window.SoundFX.pop();
          triggerRender();
        },
        onError: (msg) => {
          dState.listeningIdx = -1;
          dState.results[idx] = { score: 0, passed: false, transcript: "", errorMsg: msg };
          triggerRender();
        },
        onEnd: () => {
          if (dState.listeningIdx === idx) {
            dState.listeningIdx = -1;
            triggerRender();
          }
        },
      });
    } else if (act === "toggle-rec" && active) {
      const idx = Number(btn.getAttribute("data-idx") || 0);
      dState.errorMsg = "";
      if (dState.recordingIdx === idx) {
        clearInterval(recTimer);
        window.VoiceMerger.stopRecording();
        return;
      }
      if (dState.recordingIdx >= 0) {
        clearInterval(recTimer);
        window.VoiceMerger.stopRecording();
      }
      stopAllAudio();
      window.VoiceMerger.startRecording({
        onDone: async (blob, durSec) => {
          clearInterval(recTimer);
          dState.recordingIdx = -1;
          dState.recordingSec = 0;
          try {
            const row = await window.VoiceMerger.saveChunk(active.id, idx, blob, durSec);
            dState.myChunks[row.key] = row;
            dState.mergedUrl = null;
            if (window.SoundFX) window.SoundFX.correct();
          } catch (err) {
            dState.errorMsg = "บันทึกเสียงไม่สำเร็จ: " + (err?.message || "");
          }
          triggerRender();
        },
        onError: (msg) => {
          clearInterval(recTimer);
          dState.recordingIdx = -1;
          dState.recordingSec = 0;
          dState.errorMsg = msg;
          triggerRender();
        },
      }).then((started) => {
        if (started) {
          dState.recordingIdx = idx;
          dState.recordingSec = 0;
          recStartTs = Date.now();
          triggerRender();
          clearInterval(recTimer);
          recTimer = setInterval(() => {
            dState.recordingSec = Number(((Date.now() - recStartTs) / 1000).toFixed(1));
            const el = document.getElementById(`diary-rec-timer-${idx}`);
            if (el) el.textContent = `${dState.recordingSec.toFixed(1)} วิ`;
          }, 120);
        }
      });
    } else if (act === "play-rec" && active) {
      const idx = Number(btn.getAttribute("data-idx") || 0);
      const saved = dState.myChunks[window.VoiceMerger.chunkKey(active.id, idx)];
      if (!saved) return;
      if (dState.playingSingleIdx === idx) {
        window.VoiceMerger.stopSingleChunk();
        dState.playingSingleIdx = -1;
        triggerRender();
        return;
      }
      stopAllAudio();
      dState.playingSingleIdx = idx;
      triggerRender();
      window.VoiceMerger.playSingleChunk(saved.dataUrl, () => {
        dState.playingSingleIdx = -1;
        triggerRender();
      });
    } else if (act === "play-voice-seq" && active) {
      const recList = getRecordedForEssay(active);
      if (recList.length === 0) return;
      stopAllAudio();
      window.VoiceMerger.playSequential(
        recList,
        450,
        (idx) => {
          dState.playingSeqIdx = idx;
          triggerRender();
        },
        () => {
          dState.playingSeqIdx = -1;
          triggerRender();
        }
      );
    } else if (act === "merge-wav" && active) {
      const recList = getRecordedForEssay(active);
      if (recList.length === 0) return;
      dState.mergingNow = true;
      dState.errorMsg = "";
      triggerRender();
      window.VoiceMerger.mergeChunksToWav(
        recList.map((x) => x.row),
        0.45
      )
        .then((res) => {
          if (dState.mergedUrl) {
            try { URL.revokeObjectURL(dState.mergedUrl); } catch {}
          }
          dState.mergedUrl = res.url;
          dState.mergedDurSec = res.durationSec;
          dState.mergedCount = recList.length;
          dState.mergingNow = false;
          if (window.SoundFX) window.SoundFX.fanfare();
          triggerRender();
        })
        .catch((err) => {
          dState.mergingNow = false;
          dState.errorMsg = "รวมไฟล์ไม่สำเร็จ: " + (err?.message || "");
          triggerRender();
        });
    }
  }

  function init(onRender) {
    rerenderCb = onRender;
    loadEssays();
    if (dState.essays.length > 0 && !dState.activeId) {
      dState.activeId = dState.essays[0].id;
    }
    if (window.VoiceMerger) {
      window.VoiceMerger.loadAllChunks().then((map) => {
        dState.myChunks = map || {};
        triggerRender();
      });
    }
  }

  window.DiaryStudio = {
    init,
    renderSection,
    handleAction,
    stop: stopAllAudio,
    getCount: () => dState.essays.length,
  };
})();
