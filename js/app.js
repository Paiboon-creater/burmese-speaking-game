// ฝึกพูดพม่า! (Burmese Speaking Coach) — Main App
(function () {
  const STORAGE_KEY = "mm_speak_player_v1";
  const AVATARS = ["🚀", "👨‍🚀", "👩‍🚀", "🛸", "👽", "🤖", "🪐", "🌟"];

  const state = {
    view: "welcome", // "welcome" | "home" | "practice" | "complete" | "flashcard-play"
    activeSection: "lessons", // "lessons" | "flashcards"
    homeTab: "story", // "story" (อ่านบทความเต็มๆ ก่อน) | "sentences" | "vocab"
    showFullArticleThai: false,
    player: null,
    lessonIndex: 10, // เปิดมาเจอ บทที่ 11 ล่าสุดทันที (สลับไปบทที่ 1–11 ได้ตลอด)
    sentenceIndex: 0,
    showPron: true,
    showThai: true,
    mascotMood: "happy",
    listening: false,
    interimText: "",
    lastResult: null, // { transcript, score, passed, passScore, errorMsg }
    showSelfRec: false,
    recordingSelf: false,
    recordedUrl: null,
    selfRecError: "",
    speakingStoryIdx: -1,
    speakingWordIdx: -1,
    expandedWordRowId: null,
    showPracticeWords: false,
    welcomeAvatar: "🚀",
    linkCopied: false,
    // Chunk-by-chunk self-voice studio & WAV merger
    myVoiceChunks: {},
    myVoiceMode: "short", // "short" (ประโยคย่อยสั้นๆ พูดง่าย) | "full" (ย่อหน้าเต็ม)
    recordingChunkIdx: -1,
    recordingChunkSec: 0,
    playingMyVoiceIdx: -1,
    playingSingleIdx: -1,
    mergeGapSec: 0.45,
    mergedUrl: null,
    mergedDurSec: 0,
    mergedCount: 0,
    mergingNow: false,
    myVoiceErr: "",
  };

  let chunkRecTimer = null;
  let chunkRecStartTs = 0;

  function getLessonFullList(lesson) {
    return Array.isArray(lesson.fullSentences) && lesson.fullSentences.length > 0
      ? lesson.fullSentences
      : lesson.sentences;
  }

  function getVoiceList(lesson) {
    return state.myVoiceMode === "short" ? lesson.sentences : getLessonFullList(lesson);
  }

  function getVoiceLessonKey(lesson) {
    return state.myVoiceMode === "short" ? `${lesson.id}_short` : lesson.id;
  }

  function getRecordedChunksForLesson(lesson) {
    const list = getVoiceList(lesson);
    const vKey = getVoiceLessonKey(lesson);
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const k = window.VoiceMerger ? window.VoiceMerger.chunkKey(vKey, i) : `${vKey}__${i}`;
      if (state.myVoiceChunks[k]) out.push({ idx: i, row: state.myVoiceChunks[k] });
    }
    return out;
  }

  function getAppUrl() {
    try {
      if (window.location.protocol === "http:" || window.location.protocol === "https:") {
        return window.location.href;
      }
    } catch {}
    return "https://burmese-speaking-game.vercel.app";
  }

  function isInAppBrowser() {
    const ua = navigator.userAgent || "";
    return /Line\/|FBAN|FBAV|FB_IAB|Messenger|Instagram|MicroMessenger|WeChat|Zalo|TikTok|BytedanceWebview|;\s*wv\)|MiuiBrowser/i.test(ua);
  }

  function isAndroidDevice() {
    return /Android/i.test(navigator.userAgent || "");
  }

  function getChromeIntentUrl() {
    try {
      const u = new URL(getAppUrl());
      return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(":", "")};package=com.android.chrome;end`;
    } catch {
      return "intent://burmese-speaking-game.vercel.app/#Intent;scheme=https;package=com.android.chrome;end";
    }
  }

  let copyResetTimer = null;
  function copyAppLink() {
    const url = getAppUrl();
    const markCopied = () => {
      state.linkCopied = true;
      if (window.SoundFX) window.SoundFX.correct();
      render();
      if (copyResetTimer) clearTimeout(copyResetTimer);
      copyResetTimer = setTimeout(() => {
        state.linkCopied = false;
        render();
      }, 4000);
    };

    const fallbackCopy = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, url.length);
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) {
          markCopied();
          return;
        }
      } catch {}
      try {
        window.prompt("ก๊อปปี้ลิงก์นี้แล้วนำไปเปิดใน Google Chrome ครับ:", url);
      } catch {}
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(url).then(markCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  function renderChromeHelperBanner(compact) {
    const copied = state.linkCopied;
    const url = getAppUrl();
    return `
      <div style="background:#fff1f2; border:2.5px solid #e11d48; border-radius:16px; padding:${compact ? "10px 12px" : "12px 14px"}; margin-bottom:12px; color:#0f172a; box-shadow:0 4px 0 #be123c; text-align:left;">
        <div style="font-size:13px; font-weight:900; color:#9f1239; margin-bottom:4px;">
          🎤 เปิดผ่านแอปแชท (LINE / Messenger) จะใช้ไมโครโฟนไม่ได้
        </div>
        <div style="font-size:12.5px; font-weight:700; color:#334155; margin-bottom:8px; line-height:1.45;">
          กดปุ่มด้านล่างเพื่อก๊อปปี้ลิงก์ แล้วนำไปวางเปิดในแอป <strong>Google Chrome</strong> จะพูดออกเสียงด้วยไมค์ได้ทันทีครับ
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <button type="button" class="btn btn-sm ${copied ? "btn-mint" : "btn-yellow"}" data-action="copy-chrome-link" style="flex:1; min-width:190px;">
            ${copied ? "✅ ก๊อปปี้ลิงก์แล้ว! ไปวางใน Chrome ได้เลย" : "📋 ก๊อปปี้ลิงก์เพื่อเปิดใน Chrome"}
          </button>
          ${
            isAndroidDevice()
              ? `<a href="${escapeHtml(getChromeIntentUrl())}" class="btn btn-sm btn-sky" style="text-decoration:none;">
                   🌐 เปิดใน Chrome ทันที
                 </a>`
              : ""
          }
        </div>
        <div style="margin-top:6px; font-size:11px; font-weight:700; color:#475569; word-break:break-all;">
          ลิงก์: ${escapeHtml(url)}
        </div>
      </div>
    `;
  }

  function getLessons() {
    return Array.isArray(window.SPEAKING_LESSONS) ? window.SPEAKING_LESSONS : [];
  }

  function getLesson() {
    return getLessons()[state.lessonIndex] || getLessons()[0];
  }

  function loadPlayer() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return {
            name: parsed.name || "",
            avatar: parsed.avatar || "🚀",
            hasNamed: Boolean(parsed.hasNamed),
            unlockedByLesson: parsed.unlockedByLesson || {},
            bestScores: parsed.bestScores || {},
            passedIds: Array.isArray(parsed.passedIds) ? parsed.passedIds : [],
          };
        }
      }
    } catch {}
    return {
      name: "",
      avatar: "🚀",
      hasNamed: false,
      unlockedByLesson: {},
      bestScores: {},
      passedIds: [],
    };
  }

  function savePlayer(pl) {
    state.player = pl;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pl));
    } catch {}
  }

  function getUnlockedCount(lesson) {
    const val = Number((state.player.unlockedByLesson || {})[lesson.id] || 1);
    return Math.min(lesson.sentences.length, Math.max(1, val));
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function openSentencePractice(idx) {
    const lesson = getLesson();
    if (!lesson || idx < 0 || idx >= lesson.sentences.length) return;
    window.SoundFX.stopSpeech();
    window.BurmeseSpeech.stopListening();
    state.speakingStoryIdx = -1;
    state.speakingWordIdx = -1;
    state.showPracticeWords = false;
    state.sentenceIndex = idx;
    state.mascotMood = "happy";
    state.listening = false;
    state.interimText = "";
    state.lastResult = null;
    state.recordedUrl = null;
    state.selfRecError = "";
    state.showSelfRec = !window.BurmeseSpeech.isSupported;
    state.view = "practice";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function markSentencePassed(lesson, sentenceIdx, score) {
    const sentence = lesson.sentences[sentenceIdx];
    const p = { ...state.player };
    const passedSet = new Set(p.passedIds || []);
    passedSet.add(sentence.id);
    p.passedIds = Array.from(passedSet);

    const prevBest = Number((p.bestScores || {})[sentence.id] || 0);
    p.bestScores = { ...(p.bestScores || {}), [sentence.id]: Math.max(prevBest, score) };

    const curUnlocked = getUnlockedCount(lesson);
    if (sentenceIdx + 1 >= curUnlocked && sentenceIdx + 1 < lesson.sentences.length) {
      p.unlockedByLesson = {
        ...(p.unlockedByLesson || {}),
        [lesson.id]: sentenceIdx + 2,
      };
    }
    savePlayer(p);
  }

  function evaluateSpoken(transcript, alternatives = []) {
    const lesson = getLesson();
    const sentence = lesson.sentences[state.sentenceIndex];
    const candidates = [transcript, ...(alternatives || [])].filter(Boolean);
    let bestScore = 0;
    let bestText = transcript;

    for (const c of candidates) {
      const sc = window.BurmeseSpeech.scoreBurmesePronunciation(sentence.mm, c);
      if (sc >= bestScore) {
        bestScore = sc;
        bestText = c;
      }
    }

    const passScore = Math.min(35, sentence.passScore || 35);
    const passed = bestScore >= passScore;

    state.listening = false;
    state.interimText = "";
    state.lastResult = {
      transcript: bestText,
      score: bestScore,
      passed,
      passScore,
      errorMsg: "",
    };

    if (passed) {
      state.mascotMood = "party";
      markSentencePassed(lesson, state.sentenceIndex, bestScore);
      window.SoundFX.fanfare();
      setTimeout(() => window.MascotUI.launchConfetti(), 100);
    } else {
      state.mascotMood = "oops";
      window.SoundFX.tryAgain();
    }

    render();
  }

  function handleMicToggle() {
    if (state.listening) {
      window.BurmeseSpeech.stopListening();
      if (window.SoundFX.setMicActive) window.SoundFX.setMicActive(false);
      state.listening = false;
      state.mascotMood = "happy";
      render();
      return;
    }

    window.SoundFX.stopSpeech();
    if (window.SoundFX.setMicActive) window.SoundFX.setMicActive(true);
    window.SoundFX.micStart();
    state.listening = true;
    state.mascotMood = "listen";
    state.interimText = "";
    state.lastResult = null;
    render();

    let gotFinal = false;

    const ok = window.BurmeseSpeech.startListening({
      onInterim: (txt) => {
        state.interimText = txt;
        const el = document.getElementById("liveInterimText");
        if (el) el.textContent = txt;
      },
      onResult: (finalTxt, alts) => {
        gotFinal = true;
        if (window.SoundFX.setMicActive) window.SoundFX.setMicActive(false);
        evaluateSpoken(finalTxt, alts);
      },
      onError: (errCode) => {
        if (window.SoundFX.setMicActive) window.SoundFX.setMicActive(false);
        state.listening = false;
        state.mascotMood = "oops";
        let msg = "ไม่ได้ยินเสียงพูด ลองกดปุ่มไมค์แล้วพูดใกล้ไมค์อีกครั้งนะ";
        if (errCode === "not-allowed" || errCode === "service-not-allowed") {
          msg = "ยังไม่ได้อนุญาตสิทธิ์ไมโครโฟน กรุณากดอนุญาต (Allow) ที่แถบเบราว์เซอร์แล้วลองใหม่";
        } else if (errCode === "unsupported") {
          msg = "เบราว์เซอร์นี้ไม่รองรับตรวจเสียงอัตโนมัติ (แนะนำเปิดผ่าน Chrome หรือ Safari) หรือใช้โหมดอัดเสียงเทียบเองด้านล่างได้เลยครับ";
          state.showSelfRec = true;
        } else if (errCode === "no-speech") {
          msg = "ไม่ได้ยินเสียงพูด ลองกดปุ่มไมค์แล้วพูดให้ดังชัดเจนขึ้นอีกนิดนะครับ";
        }
        state.lastResult = { transcript: "", score: 0, passed: false, passScore: 50, errorMsg: msg };
        render();
      },
      onEnd: (lastText) => {
        if (window.SoundFX.setMicActive) window.SoundFX.setMicActive(false);
        if (!gotFinal) {
          if (lastText && lastText.trim()) {
            evaluateSpoken(lastText.trim(), [lastText.trim()]);
          } else if (state.listening) {
            state.listening = false;
            state.mascotMood = "happy";
            render();
          }
        }
      },
    });

    if (!ok) {
      if (window.SoundFX.setMicActive) window.SoundFX.setMicActive(false);
      state.listening = false;
      state.showSelfRec = true;
      render();
    }
  }

  function renderTopBar() {
    const p = state.player;
    const sfxOn = window.SoundFX.isEnabled();
    const bgmOn = window.SoundFX.isBgmEnabled ? window.SoundFX.isBgmEnabled() : false;
    const bgmInfo = window.SoundFX.getBgmTrackInfo ? window.SoundFX.getBgmTrackInfo() : { index: 1, total: 5, name: "" };
    return `
      <header class="top-bar">
        <button class="brand-btn" data-action="go-home" type="button">
          <div class="brand-badge">🚀</div>
          <div>
            <div class="brand-title">จรวดอวกาศฝึกพูดพม่า!</div>
            <div class="brand-sub">ตะลุยอวกาศฝึกออกเสียงทีละประโยค</div>
          </div>
        </button>

        <div class="top-actions">
          ${
            p.hasNamed
              ? `<button class="btn btn-sm btn-sky" data-action="edit-name" type="button" title="เปลี่ยนชื่อผู้เล่น">
                  ${escapeHtml(p.avatar)} ${escapeHtml(p.name)}
                </button>`
              : ""
          }
          <button class="btn btn-sm ${bgmOn ? "btn-mint" : ""}" data-action="toggle-bgm" type="button" title="${escapeHtml(bgmInfo.name)}">
            ${bgmOn ? `🎵 เพลง ${bgmInfo.index}/${bgmInfo.total}` : "🎵 ปิดเพลง"}
          </button>
          ${bgmOn ? `<button class="btn btn-sm btn-sky" data-action="next-bgm" type="button" title="เปลี่ยนเพลงถัดไป (สุ่ม 5 เพลงไม่ซ้ำ)">⏭️</button>` : ""}
          <button class="btn btn-sm ${state.linkCopied ? "btn-mint" : "btn-lavender"}" data-action="copy-chrome-link" type="button" title="ก๊อปปี้ลิงก์เพื่อนำไปเปิดใน Google Chrome">
            ${state.linkCopied ? "✅ ก๊อปปี้ลิงก์แล้ว!" : "📋 ก๊อปปี้ลิงก์เปิด Chrome"}
          </button>
          <button class="btn btn-sm ${sfxOn ? "btn-yellow" : ""}" data-action="toggle-sfx" type="button">
            ${sfxOn ? "🔊 เสียงเปิด" : "🔇 ปิดเสียง"}
          </button>
        </div>
      </header>
    `;
  }

  function renderWelcome() {
    const p = state.player;
    return `
      <section class="card card-yellow" style="max-width:480px; margin:16px auto; text-align:center;">
        <div style="margin-bottom:6px;">${window.MascotUI.renderMascotSVG("happy")}</div>
        <div class="speech-bubble">มิงกะลาบา กัปตัน! เตรียมขึ้นจรวดฝึกพูดพม่ากันเถอะ 🚀✨</div>
        <h1 style="margin:6px 0 6px; font-size:23px; font-weight:900;">ภารกิจจรวดอวกาศ ฝึกพูดพม่า</h1>
        <p style="margin:0 0 16px; font-size:13.5px; font-weight:700; color:#334155;">
          ฟังเสียงพม่าแท้ ➔ กดไมค์จุดไอพ่นพูดตาม ➔ ออกเสียงผ่านก็พุ่งไปสถานีถัดไปทันที!
        </p>

        <form id="welcomeForm" style="text-align:left;">
          <label for="welcomeNameInput" style="display:block; font-size:13.5px; font-weight:900; margin-bottom:6px;">
            👨‍🚀 พิมพ์ชื่อกัปตัน (ชื่อเล่นของคุณ):
          </label>
          <input
            id="welcomeNameInput"
            class="input-field"
            type="text"
            maxlength="24"
            value="${escapeHtml(p.name)}"
            placeholder="เช่น กัปตันมิน, พี่บอม..."
            autocomplete="off"
            required
          />

          <div style="font-size:13.5px; font-weight:900; margin:14px 0 6px;">🪐 เลือกสัญลักษณ์นักบินอวกาศ:</div>
          <div class="avatar-picker">
            ${AVATARS.map(
              (av) => `
              <button type="button" class="avatar-option ${av === state.welcomeAvatar ? "selected" : ""}" data-action="pick-avatar" data-avatar="${av}">
                ${av}
              </button>
            `
            ).join("")}
          </div>

          <button type="submit" class="btn btn-lg btn-mint" style="width:100%;">
            🚀 ปล่อยจรวดเข้าสู่ภารกิจ!
          </button>
        </form>
      </section>
    `;
  }

  function renderWordBreakdownBox(words, boxId) {
    if (!Array.isArray(words) || words.length === 0) return "";
    return `
      <div class="word-breakdown-box">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
          <span style="font-size:12.5px; font-weight:900; color:#0f172a;">🔍 แยกคำศัพท์ทีละคำ (${words.length} คำ — แตะที่คำหรือปุ่ม 🔊 เพื่อฟังเสียง):</span>
          <button type="button" class="btn btn-sm btn-yellow" data-action="speak-words-seq" data-box="${escapeHtml(boxId)}">
            🔊 ฟังไล่ทีละคำ
          </button>
        </div>
        <div class="word-chips-grid">
          ${words
            .map((w, wIdx) => {
              const ttsText = w.tts || w.mm;
              const isNow = state.speakingWordIdx === wIdx && state.expandedWordRowId === boxId;
              return `
                <button
                  type="button"
                  class="word-chip-card ${isNow ? "speaking-now" : ""}"
                  data-action="speak-text"
                  data-mm="${escapeHtml(ttsText)}"
                  data-rate="0.9"
                  title="กดฟังเสียงคำว่า ${escapeHtml(w.mm)}"
                >
                  <div class="word-chip-top">
                    <span class="myanmar-text word-chip-mm">${escapeHtml(w.mm)}</span>
                    <span class="word-chip-speaker">🔊</span>
                  </div>
                  <div class="word-chip-pron">🗣️ ${escapeHtml(w.pron)}</div>
                  <div class="word-chip-th">${escapeHtml(w.th)}</div>
                </button>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function renderHome() {
    const lesson = getLesson();
    const p = state.player;
    const totalSentences = lesson.sentences.length;
    const passedCount = lesson.sentences.filter((s) => (p.passedIds || []).includes(s.id)).length;
    const unlockedCount = getUnlockedCount(lesson);
    const nextIdx = Math.min(unlockedCount - 1, totalSentences - 1);
    const pct = Math.round((passedCount / totalSentences) * 100);

    let tabHtml = "";

    if (state.homeTab === "sentences") {
      tabHtml = `
        <div>
          ${lesson.sentences
            .map((s, idx) => {
              const isPassed = (p.passedIds || []).includes(s.id);
              const best = Number((p.bestScores || {})[s.id] || 0);
              const cls = isPassed ? "passed" : "current";
              const isWordsOpen = state.expandedWordRowId === s.id;
              return `
                <div class="sentence-card-row ${cls}">
                  <div style="display:flex; align-items:flex-start; gap:10px; flex:1; min-width:210px;">
                    <span class="step-badge">${idx + 1}</span>
                    <div>
                      <div class="myanmar-text" style="font-size:19px; font-weight:800;">${escapeHtml(s.mm)}</div>
                      <div style="font-size:12.5px; font-weight:800; color:#1e40af; margin-top:2px;">🗣️ ${escapeHtml(s.pron)}</div>
                      <div style="font-size:12.5px; font-weight:700; color:#334155; margin-top:2px;">${escapeHtml(s.th)}</div>
                    </div>
                  </div>
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-sky" data-action="speak-text" data-mm="${escapeHtml(s.mm)}" data-rate="1" title="ฟังเสียงพม่า">
                      🔊 ฟัง
                    </button>
                    <button type="button" class="btn btn-sm ${isWordsOpen ? "btn-pink" : "btn-lavender"}" data-action="toggle-row-words" data-id="${escapeHtml(s.id)}" title="แยกดูคำแปลและฟังเสียงทีละคำ">
                      🔍 ${isWordsOpen ? "ซ่อนคำศัพท์" : "แยกคำศัพท์"}
                    </button>
                    <button type="button" class="btn btn-sm ${isPassed ? "btn-mint" : "btn-yellow"}" data-action="open-sentence" data-index="${idx}">
                      ${isPassed ? `⭐ ${best > 0 ? best + "%" : "ผ่านแล้ว"} • ฝึกซ้ำ` : "🎤 ฝึกพูด"}
                    </button>
                  </div>
                  ${isWordsOpen ? `<div style="width:100%; margin-top:6px;">${renderWordBreakdownBox(s.words, s.id)}</div>` : ""}
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    } else if (state.homeTab === "story") {
      const isPlayingStory = state.speakingStoryIdx >= 0;
      const fullList =
        Array.isArray(lesson.fullSentences) && lesson.fullSentences.length > 0
          ? lesson.fullSentences
          : lesson.sentences;
      tabHtml = `
        <div class="card card-sky">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
            <h3 style="margin:0; font-size:18px; font-weight:900;">📖 ฝึกอ่านบทความภาษาพม่าเต็มๆ ด้วยตัวเองก่อน</h3>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm ${isPlayingStory ? "btn-coral" : "btn-mint"}" data-action="${isPlayingStory ? "stop-story" : "play-story-normal"}">
                ${isPlayingStory ? "⏹️ หยุดฟัง" : "🎧 ฟังทั้งเรื่อง (ปกติ)"}
              </button>
              ${
                !isPlayingStory
                  ? `<button type="button" class="btn btn-sm btn-yellow" data-action="play-story-slow">🐢 ฟังช้าๆ</button>`
                  : ""
              }
              <button type="button" class="btn btn-sm ${state.showFullArticleThai ? "btn-pink" : "btn-lavender"}" data-action="toggle-full-article-thai">
                ${state.showFullArticleThai ? "🙈 ซ่อนคำแปลไทย" : "👁️ ดูคำแปลไทย"}
              </button>
            </div>
          </div>

          <div style="background:#ffffff; border:3px solid #0f172a; border-radius:18px; padding:18px 20px; margin-bottom:14px; box-shadow:0 4px 0 #cbd5e1;">
            <div style="font-size:12px; font-weight:800; color:#64748b; margin-bottom:10px;">
              ✨ ลองอ่านข้อความภาษาพม่าด้านล่างด้วยตัวเองก่อน แล้วค่อยกดปุ่มแยกฝึกทีละประโยคครับ
            </div>
            ${fullList
              .map(
                (s, idx) => `
                <p class="myanmar-text" style="margin:0 0 12px; font-size:21px; font-weight:700; line-height:1.95; color:#0f172a; padding:6px 10px; border-radius:10px; ${state.speakingStoryIdx === idx ? "background:#fef08a; border-left:4px solid #ca8a04;" : ""}">
                  ${escapeHtml(s.mm)}
                </p>
              `
              )
              .join("")}
          </div>

          <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:14px;">
            <button type="button" class="btn btn-yellow" style="flex:1; min-width:200px; font-size:15.5px; padding:12px 14px; justify-content:center;" data-action="set-tab" data-tab="sentences">
              🚀 แยกฝึกพูดทีละประโยค (${totalSentences} ช่วง) →
            </button>
            <button type="button" class="btn btn-pink" style="flex:1; min-width:200px; font-size:15.5px; padding:12px 14px; justify-content:center;" data-action="set-tab" data-tab="myvoice">
              🎙️ อัดเสียงตัวเองทีละท่อน &amp; รวมไฟล์ (${getRecordedChunksForLesson(lesson).length}/${getVoiceList(lesson).length})
            </button>
          </div>

          ${
            state.showFullArticleThai
              ? `
                <div style="background:#f8fafc; border:2px solid #94a3b8; border-radius:14px; padding:14px 16px; font-size:14px; font-weight:700; line-height:1.75; color:#0f172a; margin-bottom:14px;">
                  <div style="font-size:12.5px; font-weight:900; color:#1e40af; margin-bottom:6px;">🇹🇭 คำแปลภาษาไทยทั้งเรื่อง:</div>
                  ${escapeHtml(lesson.fullTranslation)}
                </div>
              `
              : ""
          }

          <details style="margin-top:4px;">
            <summary style="cursor:pointer; font-size:13.5px; font-weight:900; color:#1e3a8a; padding:6px 2px;">
              🔊 กดดู/ฟังทีละประโยคเต็มพร้อมคำอ่าน (${fullList.length} ประโยค)
            </summary>
            <div style="margin-top:8px;">
              ${fullList
                .map(
                  (s, idx) => `
                  <div class="sentence-card-row ${state.speakingStoryIdx === idx ? "speaking-now" : ""}" style="margin-bottom:8px;">
                    <div style="flex:1; min-width:200px;">
                      <div class="myanmar-text" style="font-size:18px; font-weight:800;">${idx + 1}. ${escapeHtml(s.mm)}</div>
                      <div style="font-size:12.5px; font-weight:800; color:#1e40af; margin-top:2px;">🗣️ ${escapeHtml(s.pron)}</div>
                      <div style="font-size:12.5px; font-weight:700; color:#334155; margin-top:2px;">${escapeHtml(s.th)}</div>
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                      <button type="button" class="btn btn-sm btn-sky" data-action="speak-text" data-mm="${escapeHtml(s.mm)}" data-rate="1">
                        🔊 ฟังทั้งประโยค
                      </button>
                      <button type="button" class="btn btn-sm btn-yellow" data-action="speak-text" data-mm="${escapeHtml(s.mm)}" data-rate="0.78">
                        🐢 ช้าๆ
                      </button>
                    </div>
                  </div>
                `
                )
                .join("")}
            </div>
          </details>
        </div>
      `;
    } else if (state.homeTab === "myvoice") {
      const voiceList = getVoiceList(lesson);
      const vKey = getVoiceLessonKey(lesson);
      const recorded = getRecordedChunksForLesson(lesson);
      const isPlayingSeq = state.playingMyVoiceIdx >= 0;
      const totalDur = recorded.reduce((s, x) => s + (Number(x.row.durationSec) || 0), 0);

      tabHtml = `
        <div class="card card-sky">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
            <div>
              <h3 style="margin:0; font-size:18px; font-weight:900;">🎙️ สตูดิโออัดเสียงตัวเองทีละท่อน → รวมเป็นไฟล์เดียว</h3>
              <div style="font-size:12.5px; font-weight:700; color:#334155; margin-top:2px;">
                อัดพลาดท่อนไหน กดอัดซ่อมเฉพาะท่อนนั้นได้ทันที • อัดได้ไม่จำกัดท่อน • อัดเสร็จกดรวมเป็นไฟล์เดียว (.wav) ได้เลย!
              </div>
            </div>
            <span style="background:#ffffff; border:2px solid #0f172a; border-radius:999px; padding:4px 12px; font-size:13px; font-weight:900;">
              อัดแล้ว ${recorded.length} / ${voiceList.length} ท่อน (${totalDur.toFixed(1)} วิ)
            </span>
          </div>

          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <button type="button" class="btn btn-sm ${state.myVoiceMode === "short" ? "btn-mint" : ""}" style="flex:1; min-width:170px; justify-content:center;" data-action="set-myvoice-mode" data-mode="short">
              ✂️ อัดทีละประโยคย่อยสั้นๆ (${lesson.sentences.length} ช่วง • แนะนำ)
            </button>
            <button type="button" class="btn btn-sm ${state.myVoiceMode === "full" ? "btn-yellow" : ""}" style="flex:1; min-width:170px; justify-content:center;" data-action="set-myvoice-mode" data-mode="full">
              📖 อัดทีละย่อหน้าเต็ม (${getLessonFullList(lesson).length} ย่อหน้า)
            </button>
          </div>

          ${
            state.myVoiceErr
              ? `<div style="background:#fee2e2; border:2px solid #dc2626; color:#991b1b; padding:10px 12px; border-radius:12px; font-size:13px; font-weight:800; margin-bottom:10px;">
                  ⚠️ ${escapeHtml(state.myVoiceErr)}
                  <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
                    <a href="intent://${escapeHtml(window.location.host + window.location.pathname + window.location.search)}#Intent;scheme=${escapeHtml(window.location.protocol.replace(":", ""))};package=com.android.chrome;end" class="btn btn-sm btn-sky" style="text-decoration:none;">
                      🌐 เปิดใน Chrome ทันที
                    </a>
                    <button type="button" class="btn btn-sm btn-yellow" onclick="navigator.clipboard&&navigator.clipboard.writeText(location.href);alert('ก๊อปปี้ลิงก์แล้ว! นำไปวางใน Chrome / Safari ได้เลยครับ')">
                      📋 ก๊อปปี้ลิงก์
                    </button>
                  </div>
                </div>`
              : `<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; background:#eff6ff; border:1.5px solid #93c5fd; border-radius:12px; padding:8px 12px; margin-bottom:10px; font-size:12.5px; font-weight:700; color:#1e3a8a;">
                  <span>💡 หากเปิดจาก LINE / เฟซบุ๊กแล้วกดอัดไม่ได้ ให้กดเปิดใน Chrome ครับ</span>
                  <a href="intent://${escapeHtml(window.location.host + window.location.pathname + window.location.search)}#Intent;scheme=${escapeHtml(window.location.protocol.replace(":", ""))};package=com.android.chrome;end" class="btn btn-sm btn-sky" style="text-decoration:none;">
                    🌐 เปิดใน Chrome
                  </a>
                </div>`
          }

          <div style="background:#ffffff; border:2.5px solid #0f172a; border-radius:16px; padding:12px 14px; margin-bottom:14px; box-shadow:0 4px 0 #cbd5e1;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
              <span style="font-size:13px; font-weight:800; color:#334155;">⏱️ เว้นจังหวะหายใจระหว่างท่อน:</span>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                ${[0.25, 0.45, 0.8]
                  .map(
                    (g) =>
                      `<button type="button" class="btn btn-sm ${state.mergeGapSec === g ? "btn-yellow" : ""}" data-action="set-merge-gap" data-gap="${g}">${g} วิ</button>`
                  )
                  .join("")}
              </div>
            </div>

            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button
                type="button"
                class="btn ${isPlayingSeq ? "btn-coral" : "btn-sky"}"
                style="flex:1; min-width:170px; justify-content:center;"
                data-action="${isPlayingSeq ? "stop-myvoice-seq" : "play-myvoice-seq"}"
                ${recorded.length === 0 ? "disabled" : ""}
              >
                ${isPlayingSeq ? `⏹️ หยุดเล่น (ท่อนที่ ${state.playingMyVoiceIdx + 1})` : `▶️ ฟังเสียงตัวเองต่อกัน (${recorded.length} ท่อน)`}
              </button>

              <button
                type="button"
                class="btn btn-mint"
                style="flex:1.2; min-width:210px; justify-content:center;"
                data-action="merge-myvoice-wav"
                ${recorded.length === 0 || state.mergingNow ? "disabled" : ""}
              >
                ${state.mergingNow ? "⏳ กำลังรวมไฟล์เสียง..." : `🎧 รวม ${recorded.length} ท่อนเป็นไฟล์เดียว (.wav)`}
              </button>

              ${
                recorded.length > 0
                  ? `<button type="button" class="btn btn-sm btn-coral" data-action="clear-myvoice-lesson" title="ล้างเสียงบทนี้ทั้งหมด">🗑️ ล้างทั้งหมด</button>`
                  : ""
              }
            </div>

            ${
              state.mergedUrl
                ? `
                  <div style="margin-top:12px; background:#f0fdf4; border:2px solid #16a34a; border-radius:14px; padding:12px;">
                    <div style="font-size:13.5px; font-weight:900; color:#166534; margin-bottom:6px;">
                      ✅ รวมไฟล์เสียงเสร็จแล้ว! (${state.mergedCount} ท่อน • ยาว ${state.mergedDurSec} วินาที)
                    </div>
                    <audio controls src="${state.mergedUrl}" style="width:100%; height:40px; margin-bottom:8px;"></audio>
                    <a
                      href="${state.mergedUrl}"
                      download="${escapeHtml(lesson.id)}-my-voice.wav"
                      class="btn btn-yellow"
                      style="width:100%; justify-content:center; text-decoration:none;"
                    >
                      ⬇️ ดาวน์โหลดไฟล์เสียงรวมทั้งบทความ (.wav)
                    </a>
                  </div>
                `
                : ""
            }
          </div>

          ${voiceList
            .map((s, idx) => {
              const k = window.VoiceMerger ? window.VoiceMerger.chunkKey(vKey, idx) : `${vKey}__${idx}`;
              const saved = state.myVoiceChunks[k];
              const isRec = state.recordingChunkIdx === idx;
              const isPlayingThis = state.playingMyVoiceIdx === idx || state.playingSingleIdx === idx;
              return `
                <div class="sentence-card-row ${isPlayingThis ? "speaking-now" : saved ? "passed" : ""}" style="flex-direction:column; align-items:stretch; gap:8px; margin-bottom:10px; ${isRec ? "border-color:#dc2626; background:#fff1f2;" : ""}">
                  <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
                    <div style="display:flex; gap:10px; align-items:flex-start; flex:1; min-width:220px;">
                      <span class="step-badge" style="${saved ? "background:#16a34a; color:#fff;" : ""}">${saved ? "✓" : idx + 1}</span>
                      <div style="flex:1;">
                        <div class="myanmar-text" style="font-size:21px; font-weight:800; line-height:1.7; color:#0f172a;">${escapeHtml(s.mm)}</div>
                        <div style="font-size:13px; font-weight:800; color:#1e40af; margin-top:3px;">🗣️ ${escapeHtml(s.pron)}</div>
                        <div style="font-size:12.5px; font-weight:700; color:#334155; margin-top:2px;">${escapeHtml(s.th)}</div>
                      </div>
                    </div>
                  </div>

                  <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                    <button
                      type="button"
                      class="btn btn-sm ${isRec ? "btn-coral" : saved ? "btn-yellow" : "btn-pink"}"
                      style="min-width:165px; justify-content:center;"
                      data-action="toggle-chunk-rec"
                      data-idx="${idx}"
                    >
                      ${
                        isRec
                          ? `⏹️ หยุดอัด (<span id="chunk-timer-${idx}">${state.recordingChunkSec.toFixed(1)} วิ</span>)`
                          : saved
                          ? "🎙️ อัดซ่อมท่อนนี้ใหม่"
                          : `🎙️ กดอัดท่อนที่ ${idx + 1}`
                      }
                    </button>
                    ${
                      saved
                        ? `<button type="button" class="btn btn-sm ${state.playingSingleIdx === idx ? "btn-coral" : "btn-mint"}" data-action="play-single-chunk" data-idx="${idx}">
                            ${state.playingSingleIdx === idx ? "⏹️ หยุดฟัง" : `▶️ ฟังเสียงที่อัด (${saved.durationSec} วิ)`}
                          </button>`
                        : ""
                    }
                    <button type="button" class="btn btn-sm btn-sky" data-action="speak-text" data-mm="${escapeHtml(s.mm)}" data-rate="1">
                      🔊 ฟัง AI ต้นแบบ
                    </button>
                    <button type="button" class="btn btn-sm btn-lavender" data-action="speak-text" data-mm="${escapeHtml(s.mm)}" data-rate="0.78">
                      🐢 AI ช้าๆ
                    </button>
                    ${
                      saved
                        ? `<button type="button" class="btn btn-sm" style="background:#fee2e2; color:#b91c1c;" data-action="delete-chunk-rec" data-idx="${idx}">🗑️ ลบ</button>`
                        : ""
                    }
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    } else if (state.homeTab === "vocab") {
      tabHtml = `
        <div class="card card-lavender">
          <h3 style="margin:0 0 12px; font-size:17px; font-weight:900;">📚 คำศัพท์น่ารู้เพิ่มเติม (${lesson.keyVocab.length} คำ)</h3>
          ${lesson.keyVocab
            .map(
              (v) => `
              <div class="sentence-card-row" style="margin-bottom:10px;">
                <div style="flex:1; min-width:200px;">
                  <div class="myanmar-text" style="font-size:22px; font-weight:800;">${escapeHtml(v.mm)}</div>
                  <div style="font-size:13px; font-weight:800; color:#1e40af;">🗣️ คำอ่าน: ${escapeHtml(v.pron)}</div>
                  <div style="font-size:13.5px; font-weight:700; color:#0f172a; margin-top:2px;">= ${escapeHtml(v.th)}</div>
                </div>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="btn btn-sm btn-sky" data-action="speak-text" data-mm="${escapeHtml(v.mm)}" data-rate="1">🔊 ปกติ</button>
                  <button type="button" class="btn btn-sm btn-yellow" data-action="speak-text" data-mm="${escapeHtml(v.mm)}" data-rate="0.75">🐢 ช้าๆ</button>
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      `;
    }

    const allLessons = getLessons();
    const isFlashcards = state.activeSection === "flashcards";
    const isDiary = state.activeSection === "diary";
    const diaryCount = window.DiaryStudio ? window.DiaryStudio.getCount() : 0;
    const switcherHtml = `
      <div class="fc-lesson-switcher">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button
            type="button"
            class="btn ${isFlashcards ? "btn-mint" : "btn-pink"}"
            style="flex:1; min-width:210px; justify-content:space-between; border-width:3px;"
            data-action="open-flashcards"
          >
            <span>⚡ บัตรคำอ่านไว 3 วิ (55 คำ)</span>
            <span style="font-size:11.5px; font-weight:900; background:#ffffff; padding:2px 9px; border-radius:999px; border:1.5px solid #0f172a;">
              ${isFlashcards ? "เปิดอยู่" : "พื้นฐาน"}
            </span>
          </button>
          <button
            type="button"
            class="btn ${isDiary ? "btn-mint" : "btn-sky"}"
            style="flex:1; min-width:220px; justify-content:space-between; border-width:3px;"
            data-action="open-diary"
          >
            <span>📓 สมุดเรียงความประจำวัน (ไทย→พม่า)</span>
            <span style="font-size:11.5px; font-weight:900; background:#ffffff; padding:2px 9px; border-radius:999px; border:1.5px solid #0f172a;">
              ${isDiary ? "เปิดอยู่" : `${diaryCount} เรื่อง`}
            </span>
          </button>
        </div>
        ${
          allLessons.length > 0
            ? `
              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
                ${allLessons
                  .map((ls, lsIdx) => {
                    const isAct = !isFlashcards && !isDiary && lsIdx === state.lessonIndex;
                    const lsPassed = ls.sentences.filter((s) => (p.passedIds || []).includes(s.id)).length;
                    return `
                      <button
                        type="button"
                        class="btn ${isAct ? "btn-yellow" : ""}"
                        style="flex:1; min-width:210px; justify-content:space-between;"
                        data-action="select-lesson"
                        data-lesson-index="${lsIdx}"
                      >
                        <span>${ls.icon || "🪐"} ${escapeHtml(ls.title)}</span>
                        <span style="font-size:11.5px; opacity:0.85;">${lsPassed}/${ls.sentences.length}</span>
                      </button>
                    `;
                  })
                  .join("")}
              </div>
            `
            : ""
        }
      </div>
    `;

    if (isFlashcards && window.FlashcardGame) {
      return `
        ${switcherHtml}
        ${window.FlashcardGame.renderSetupSection()}
      `;
    }

    if (isDiary && window.DiaryStudio) {
      return `
        ${switcherHtml}
        ${window.DiaryStudio.renderSection()}
      `;
    }

    return `
      ${switcherHtml}

      <div class="fc-note-banner">
        <div style="flex:1; min-width:200px;">
          <strong>💡 หมายเหตุ:</strong> ถ้ายังอ่านภาษาพม่าไม่คล่อง แนะนำให้ฝึกบทเรียน <strong>"⚡ บัตรคำอ่านไว 3 วิ (55 คำ)"</strong> ให้คล่องก่อน แล้วค่อยมาฝึกอ่านประโยคบทที่ 1–5 ครับ
        </div>
        <button type="button" class="btn btn-sm btn-mint" data-action="open-flashcards" style="flex-shrink:0;">
          ⚡ ไปฝึกบัตรคำก่อนเลย
        </button>
      </div>

      <section class="card card-yellow">
        <div style="display:flex; align-items:center; gap:16px; flex-wrap:wrap;">
          <div style="flex-shrink:0; margin:0 auto;">${window.MascotUI.renderMascotSVG("happy")}</div>
          <div style="flex:1; min-width:220px;">
            <div class="speech-bubble">มิงกะลาบา กัปตัน${escapeHtml(p.name)}! พร้อมจุดไอพ่นฝึกพูดหรือยัง 🚀</div>
            <h1 style="margin:4px 0 4px; font-size:21px; font-weight:900;">🪐 ${escapeHtml(lesson.title)}</h1>
            <p style="margin:0 0 10px; font-size:13px; font-weight:700; color:#334155;">${escapeHtml(lesson.subtitle)}</p>

            <div class="rocket-progress-wrap">
              <div class="progress-track">
                <div class="progress-fill" style="width:${Math.max(8, pct)}%;">
                  <span class="progress-rocket-icon">🚀</span>
                </div>
              </div>
              <span class="progress-planet-end">🪐</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
              <span style="font-size:13px; font-weight:900;">ผ่านแล้ว ${passedCount} / ${totalSentences} ช่วง (${pct}%)</span>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" class="btn btn-mint" data-action="open-sentence" data-index="${nextIdx}">
                  🎤 ฝึกพูดช่วงที่ ${nextIdx + 1} เลย!
                </button>
                <button
                  type="button"
                  class="btn ${state.speakingStoryIdx >= 0 ? "btn-coral" : "btn-lavender"}"
                  data-action="${state.speakingStoryIdx >= 0 ? "stop-story" : "play-story-normal"}"
                >
                  ${state.speakingStoryIdx >= 0 ? "⏹️ หยุดฟังทั้งเรื่อง" : "🎧 ฟังทั้งเรื่องต่อเนื่อง"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div class="nav-tabs">
        <button type="button" class="nav-tab ${state.homeTab === "story" ? "active" : ""}" data-action="set-tab" data-tab="story">
          📖 1. อ่านบทความเต็มๆ
        </button>
        <button type="button" class="nav-tab ${state.homeTab === "sentences" ? "active" : ""}" data-action="set-tab" data-tab="sentences">
          🎤 2. ฝึกทีละประโยค (${totalSentences})
        </button>
        <button type="button" class="nav-tab ${state.homeTab === "myvoice" ? "active" : ""}" data-action="set-tab" data-tab="myvoice">
          🎙️ 3. อัดเสียงรวมคลิป (${getRecordedChunksForLesson(lesson).length}/${getVoiceList(lesson).length})
        </button>
        <button type="button" class="nav-tab ${state.homeTab === "vocab" ? "active" : ""}" data-action="set-tab" data-tab="vocab">
          📚 4. คำศัพท์ (${lesson.keyVocab.length})
        </button>
      </div>

      ${tabHtml}
    `;
  }

  function renderPractice() {
    const lesson = getLesson();
    const s = lesson.sentences[state.sentenceIndex];
    const fullSentenceObj =
      Array.isArray(lesson.fullSentences) && typeof s.fullIndex === "number"
        ? lesson.fullSentences[s.fullIndex]
        : null;
    const hasLongerFullSentence = Boolean(fullSentenceObj && fullSentenceObj.mm !== s.mm);
    const total = lesson.sentences.length;
    const isAlreadyPassed = (state.player.passedIds || []).includes(s.id);
    const unlockedCount = getUnlockedCount(lesson);
    const canGoNext = isAlreadyPassed || (state.lastResult && state.lastResult.passed) || state.sentenceIndex + 1 < unlockedCount;
    const isLast = state.sentenceIndex + 1 >= total;
    const pct = Math.round(((state.sentenceIndex + 1) / total) * 100);

    let resultHtml = "";
    if (state.listening) {
      resultHtml = `
        <div class="speech-result info">
          <div style="font-size:14px; font-weight:900;">👂 กำลังฟังเสียงภาษาพม่าของคุณ... พูดให้ชัดได้เลยครับ!</div>
          <div class="wave-bars">
            <span class="wave-bar"></span><span class="wave-bar"></span><span class="wave-bar"></span><span class="wave-bar"></span><span class="wave-bar"></span>
          </div>
          <div id="liveInterimText" class="myanmar-text" style="font-size:19px; font-weight:800; margin-top:6px; color:#1e40af;">
            ${escapeHtml(state.interimText || "...")}
          </div>
        </div>
      `;
    } else if (state.lastResult) {
      const r = state.lastResult;
      if (r.errorMsg) {
        resultHtml = `
          <div class="speech-result retry">
            <div style="font-size:14px; font-weight:900; margin-bottom:8px;">⚠️ ${escapeHtml(r.errorMsg)}</div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center;">
              <button type="button" class="btn btn-sm ${state.linkCopied ? "btn-mint" : "btn-yellow"}" data-action="copy-chrome-link">
                ${state.linkCopied ? "✅ ก๊อปปี้ลิงก์แล้ว! ไปวางใน Chrome ได้เลย" : "📋 ก๊อปปี้ลิงก์เพื่อเปิดใน Chrome"}
              </button>
              ${
                isAndroidDevice()
                  ? `<a href="${escapeHtml(getChromeIntentUrl())}" class="btn btn-sm btn-sky" style="text-decoration:none;">
                       🌐 เปิดใน Chrome ทันที
                     </a>`
                  : ""
              }
            </div>
          </div>
        `;
      } else {
        const barColor = r.passed ? "#4ade80" : r.score >= 35 ? "#facc15" : "#fb7185";
        resultHtml = `
          <div class="speech-result ${r.passed ? "pass" : "retry"}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <div style="font-size:16px; font-weight:900;">
                ${r.passed ? "🎉 เยี่ยมมาก! ออกเสียงผ่านแล้ว!" : "💪 ใกล้เคียงแล้ว! ลองฟังช้าๆ แล้วพูดใหม่อีกครั้งนะ"}
              </div>
              <span style="font-size:16px; font-weight:900; padding:3px 10px; border-radius:999px; background:#ffffff; border:2px solid #1e293b;">
                ${r.score}% (เกณฑ์ ${r.passScore}%)
              </span>
            </div>
            <div class="score-meter-track">
              <div class="score-meter-fill" style="width:${r.score}%; background:${barColor};"></div>
            </div>
            <div style="font-size:12.5px; font-weight:800; color:#334155;">สิ่งที่ระบบได้ยินจากไมค์:</div>
            <div class="myanmar-text" style="font-size:18px; font-weight:800; color:#0f172a; margin-top:2px;">
              "${escapeHtml(r.transcript)}"
            </div>
          </div>
        `;
      }
    }

    return `
      <div class="card">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
          <button type="button" class="btn btn-sm btn-coral" data-action="go-home">🏠 ยกเลิก / กลับหน้า HOME</button>
          <span style="font-size:13px; font-weight:900; padding:5px 12px; border-radius:999px; background:#fde047; border:2px solid #1e293b;">
            ประโยคที่ ${state.sentenceIndex + 1} / ${total}
          </span>
        </div>

        <div class="rocket-progress-wrap">
          <div class="progress-track">
            <div class="progress-fill" style="width:${Math.max(8, pct)}%;">
              <span class="progress-rocket-icon">🚀</span>
            </div>
          </div>
          <span class="progress-planet-end">🪐</span>
        </div>

        <!-- Sentence Display Stage -->
        <div class="sentence-stage">
          <div class="sentence-stage-header">
            <div class="stage-mascot-wrap">
              ${window.MascotUI.renderMascotSVG(state.mascotMood)}
            </div>
            <div class="stage-header-controls">
              <div style="font-size:12.5px; font-weight:900; color:#475569;">ฝึกออกเสียงประโยคนี้:</div>
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:5px;">
                <button type="button" class="btn btn-sm ${state.showPron ? "btn-sky" : ""}" data-action="toggle-pron">
                  🗣️ คำอ่าน: ${state.showPron ? "แสดง" : "ซ่อน"}
                </button>
                <button type="button" class="btn btn-sm ${state.showThai ? "btn-yellow" : ""}" data-action="toggle-thai">
                  🇹🇭 คำแปล: ${state.showThai ? "แสดง" : "ซ่อน"}
                </button>
              </div>
            </div>
          </div>

          <div class="mm-sentence-big myanmar-text">${escapeHtml(s.mm)}</div>

          ${
            state.showPron
              ? `<div class="pron-box">🗣️ คำอ่าน: ${escapeHtml(s.pron)}</div>`
              : ""
          }
          ${
            state.showThai
              ? `<div class="th-box">🇹🇭 คำแปล: ${escapeHtml(s.th)}</div>`
              : ""
          }

          <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap; margin-top:14px;">
            <button type="button" class="btn btn-sky" data-action="speak-text" data-mm="${escapeHtml(s.mm)}" data-rate="1">
              🔊 ฟังช่วงนี้ (ปกติ)
            </button>
            <button type="button" class="btn btn-yellow" data-action="speak-text" data-mm="${escapeHtml(s.mm)}" data-rate="0.75">
              🐢 ฟังช้าๆ (ชัดๆ)
            </button>
            <button type="button" class="btn ${state.showPracticeWords ? "btn-pink" : "btn-lavender"}" data-action="toggle-practice-words">
              🔍 ${state.showPracticeWords ? "ซ่อนแยกคำศัพท์" : "แยกคำศัพท์ทีละคำ"}
            </button>
            ${
              hasLongerFullSentence
                ? `<button type="button" class="btn btn-mint" data-action="speak-text" data-mm="${escapeHtml(fullSentenceObj.mm)}" data-rate="1" title="ฟังเสียงประโยคเต็มทั้งหมด">
                    🎧 ฟังทั้งประโยคเต็ม
                  </button>`
                : ""
            }
          </div>

          ${
            state.showPracticeWords
              ? `<div style="margin-top:12px; text-align:left;">${renderWordBreakdownBox(s.words, s.id)}</div>`
              : ""
          }

          ${
            hasLongerFullSentence
              ? `
                <div style="margin-top:12px; padding:10px 12px; border-radius:14px; background:#f5f3ff; border:2px solid #1e293b; text-align:left;">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                    <span style="font-size:11.5px; font-weight:900; color:#334155;">🎧 ประโยคเต็มของช่วงนี้ (สำหรับฝึกฟังต่อเนื่อง):</span>
                    <button type="button" class="btn btn-sm btn-yellow" data-action="speak-text" data-mm="${escapeHtml(fullSentenceObj.mm)}" data-rate="0.78">
                      🐢 ฟังเต็มแบบช้าๆ
                    </button>
                  </div>
                  <div class="myanmar-text" style="font-size:15.5px; font-weight:800; color:#0f172a; margin-top:4px;">
                    ${escapeHtml(fullSentenceObj.mm)}
                  </div>
                </div>
              `
              : ""
          }
        </div>

        <!-- Microphone Speaking Check Zone -->
        <div class="mic-zone">
          ${isInAppBrowser() ? renderChromeHelperBanner(true) : ""}
          <button
            type="button"
            class="mic-btn-big ${state.listening ? "listening" : ""}"
            data-action="toggle-mic"
          >
            ${state.listening ? "⏹️ กำลังฟัง... แตะเพื่อหยุดและตรวจ" : "🎤 แตะเพื่อพูดออกเสียงพม่า"}
          </button>

          <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap; margin-top:10px;">
            <button type="button" class="btn btn-sm ${state.linkCopied ? "btn-mint" : "btn-yellow"}" data-action="copy-chrome-link">
              ${state.linkCopied ? "✅ ก๊อปปี้ลิงก์แล้ว! ไปวางใน Chrome ได้เลย" : "📋 ก๊อปปี้ลิงก์เพื่อเปิดใน Chrome"}
            </button>
            ${
              isAndroidDevice()
                ? `<a href="${escapeHtml(getChromeIntentUrl())}" class="btn btn-sm btn-sky" style="text-decoration:none;">
                     🌐 เปิดใน Chrome ทันที
                   </a>`
                : ""
            }
          </div>

          <div style="font-size:12px; font-weight:700; color:#475569; margin-top:8px;">
            ${
              window.BurmeseSpeech.isSupported
                ? "แนะนำ: กดฟังเสียงก่อน 1 รอบ แล้วกดปุ่มไมค์พูดตามได้เลยครับ (ใช้ได้ดีที่สุดบน Chrome / Safari)"
                : "เบราว์เซอร์นี้ไม่รองรับตรวจเสียงอัตโนมัติ ใช้โหมดอัดเสียงเทียบเองด้านล่างได้เลยครับ"
            }
          </div>

          ${resultHtml}

          <!-- Action Next / Retry Row -->
          <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; margin-top:14px;">
            ${
              state.sentenceIndex > 0
                ? `<button type="button" class="btn" data-action="open-sentence" data-index="${state.sentenceIndex - 1}">← ประโยคก่อนหน้า</button>`
                : ""
            }
            ${
              canGoNext
                ? isLast
                  ? `<button type="button" class="btn btn-lg btn-mint" data-action="finish-lesson">🏆 ฉลองฝึกครบทั้ง ${total} ประโยค!</button>`
                  : `<button type="button" class="btn btn-lg btn-mint" data-action="open-sentence" data-index="${state.sentenceIndex + 1}">🚀 ไปประโยคที่ ${state.sentenceIndex + 2} เลย!</button>`
                : ""
            }
          </div>

          <!-- Optional Self-Recording Fallback for unsupported mobile in-app browsers -->
          <div style="margin-top:14px; padding-top:10px; border-top:2px dashed #cbd5e1;">
            <button type="button" class="btn btn-sm btn-lavender" data-action="toggle-self-rec-panel">
              🎙️ ${state.showSelfRec ? "ซ่อนโหมดอัดเสียงเทียบเอง" : "ไมค์ตรวจไม่ขึ้น? ใช้โหมดอัดเสียงเทียบเอง"}
            </button>

            ${
              state.showSelfRec
                ? `
                  <div style="margin-top:10px; padding:12px; border-radius:14px; background:#f5f3ff; border:2px solid #1e293b; text-align:center;">
                    <div style="font-size:12.5px; font-weight:800; margin-bottom:8px;">
                      โหมดสำรอง: อัดเสียงพูดของตัวเองแล้วกดฟังเทียบกับเสียงต้นฉบับได้เลยครับ
                    </div>
                    <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
                      <button type="button" class="btn btn-sm ${state.recordingSelf ? "btn-coral" : "btn-pink"}" data-action="toggle-self-record">
                        ${state.recordingSelf ? "⏹️ หยุดอัดเสียง" : "⏺️ อัดเสียงตัวเอง"}
                      </button>
                      ${
                        state.recordedUrl
                          ? `<button type="button" class="btn btn-sm btn-sky" data-action="play-self-record">▶️ ฟังเสียงที่อัดไว้</button>
                             <button type="button" class="btn btn-sm btn-mint" data-action="pass-by-self">✅ พูดตามได้แล้ว ผ่านข้อนี้</button>`
                          : ""
                      }
                    </div>
                    ${
                      state.selfRecError
                        ? `<div style="font-size:12px; font-weight:800; color:#be123c; margin-top:6px;">${escapeHtml(state.selfRecError)}</div>`
                        : ""
                    }
                  </div>
                `
                : ""
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderComplete() {
    const lesson = getLesson();
    const p = state.player;
    return `
      <section class="card card-mint" style="text-align:center; padding:24px 18px;">
        <div>${window.MascotUI.renderMascotSVG("party")}</div>
        <h2 style="margin:8px 0 6px; font-size:24px; font-weight:900;">🚀 ภารกิจสำเร็จ กัปตัน${escapeHtml(p.name)}!</h2>
        <p style="margin:0 0 16px; font-size:15px; font-weight:800; color:#1e293b;">
          นำจรวดฝึกออกเสียงครบทั้ง ${lesson.sentences.length} ช่วงใน "${escapeHtml(lesson.title)}" ถึงดาวเป้าหมายแล้ว 🪐✨
        </p>
        <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap;">
          <button type="button" class="btn btn-lg btn-yellow" data-action="open-sentence" data-index="0">🔄 บินฝึกพูดใหม่ตั้งแต่ช่วง 1</button>
          <button type="button" class="btn btn-lg btn-sky" data-action="go-home">📖 ดูบทแปลและคำศัพท์</button>
        </div>
      </section>
    `;
  }

  function render() {
    const root = document.getElementById("app");
    if (!root) return;

    if (state.view === "flashcard-play" && window.FlashcardGame && window.FlashcardGame.isPlaying()) {
      root.className = "app-wrapper fc-fullscreen-wrapper";
      root.innerHTML = window.FlashcardGame.renderFullScreenPlay();
      return;
    }

    root.className = "app-wrapper";
    let body = "";
    if (state.view === "welcome") body = renderWelcome();
    else if (state.view === "practice") body = renderPractice();
    else if (state.view === "complete") body = renderComplete();
    else body = renderHome();

    const inAppTopBanner =
      isInAppBrowser() && (state.view === "welcome" || state.view === "home")
        ? renderChromeHelperBanner(false)
        : "";

    root.innerHTML = renderTopBar() + inAppTopBanner + body;
  }

  // Submit Welcome Name Form
  document.addEventListener("submit", (e) => {
    if (e.target && e.target.id === "welcomeForm") {
      e.preventDefault();
      const inp = document.getElementById("welcomeNameInput");
      const name = inp ? inp.value.trim() : "";
      if (!name) return;
      savePlayer({
        ...state.player,
        name,
        avatar: state.welcomeAvatar,
        hasNamed: true,
      });
      window.SoundFX.correct();
      state.view = "home";
      render();
    }
  });

  // Global Delegated Clicks
  document.addEventListener("click", (e) => {
    const diaryBtn = e.target.closest("[data-diary]");
    if (diaryBtn && window.DiaryStudio) {
      window.DiaryStudio.handleAction(diaryBtn);
      return;
    }

    const fcBtn = e.target.closest("[data-fc]");
    if (fcBtn && window.FlashcardGame) {
      window.FlashcardGame.handleAction(
        fcBtn,
        () => {
          state.activeSection = "flashcards";
          state.view = "home";
          render();
        },
        () => {
          window.SoundFX.stopSpeech();
          window.BurmeseSpeech.stopListening();
          state.view = "flashcard-play";
        }
      );
      return;
    }

    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.getAttribute("data-action");

    if (action === "go-home") {
      if (window.FlashcardGame) window.FlashcardGame.stop();
      window.SoundFX.stopSpeech();
      window.BurmeseSpeech.stopListening();
      state.listening = false;
      state.speakingStoryIdx = -1;
      window.SoundFX.pop();
      state.view = state.player.hasNamed ? "home" : "welcome";
      render();
    } else if (action === "open-diary") {
      if (window.FlashcardGame) window.FlashcardGame.stop();
      window.SoundFX.stopSpeech();
      window.BurmeseSpeech.stopListening();
      if (window.VoiceMerger) {
        window.VoiceMerger.stopSequential();
        window.VoiceMerger.stopSingleChunk();
      }
      state.speakingStoryIdx = -1;
      state.activeSection = "diary";
      state.view = "home";
      window.SoundFX.pop();
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (action === "open-flashcards") {
      if (window.FlashcardGame) window.FlashcardGame.stop();
      window.SoundFX.stopSpeech();
      window.BurmeseSpeech.stopListening();
      state.speakingStoryIdx = -1;
      state.activeSection = "flashcards";
      state.view = "home";
      window.SoundFX.pop();
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (action === "edit-name") {
      if (window.FlashcardGame) window.FlashcardGame.stop();
      window.SoundFX.stopSpeech();
      window.BurmeseSpeech.stopListening();
      state.welcomeAvatar = state.player.avatar || "🐘";
      state.view = "welcome";
      render();
    } else if (action === "toggle-sfx") {
      window.SoundFX.toggle();
      render();
    } else if (action === "toggle-bgm") {
      if (window.SoundFX.toggleBgm) window.SoundFX.toggleBgm();
      render();
    } else if (action === "next-bgm") {
      if (window.SoundFX.nextBgmTrack) window.SoundFX.nextBgmTrack();
      render();
    } else if (action === "copy-chrome-link") {
      copyAppLink();
    } else if (action === "pick-avatar") {
      state.welcomeAvatar = btn.getAttribute("data-avatar") || "🐘";
      document.querySelectorAll(".avatar-option").forEach((el) => el.classList.remove("selected"));
      btn.classList.add("selected");
      window.SoundFX.pop();
    } else if (action === "set-tab") {
      window.SoundFX.stopSpeech();
      state.speakingStoryIdx = -1;
      state.homeTab = btn.getAttribute("data-tab") || "sentences";
      window.SoundFX.pop();
      render();
    } else if (action === "select-lesson") {
      if (window.FlashcardGame) window.FlashcardGame.stop();
      const idx = Number(btn.getAttribute("data-lesson-index") || 0);
      window.SoundFX.stopSpeech();
      window.BurmeseSpeech.stopListening();
      state.speakingStoryIdx = -1;
      state.speakingWordIdx = -1;
      state.expandedWordRowId = null;
      state.activeSection = "lessons";
      state.lessonIndex = idx;
      state.sentenceIndex = 0;
      state.homeTab = "story";
      state.showFullArticleThai = false;
      state.mergedUrl = null;
      state.playingMyVoiceIdx = -1;
      if (window.VoiceMerger) window.VoiceMerger.stopSequential();
      window.SoundFX.pop();
      render();
    } else if (action === "toggle-full-article-thai") {
      state.showFullArticleThai = !state.showFullArticleThai;
      window.SoundFX.pop();
      render();
    } else if (action === "set-myvoice-mode") {
      const m = btn.getAttribute("data-mode") === "full" ? "full" : "short";
      if (state.myVoiceMode !== m) {
        state.myVoiceMode = m;
        state.mergedUrl = null;
        state.playingMyVoiceIdx = -1;
        state.playingSingleIdx = -1;
        if (window.VoiceMerger) {
          window.VoiceMerger.stopSequential();
          window.VoiceMerger.stopSingleChunk();
        }
        window.SoundFX.pop();
        render();
      }
    } else if (action === "play-single-chunk") {
      const idx = Number(btn.getAttribute("data-idx") || 0);
      const lesson = getLesson();
      const vKey = getVoiceLessonKey(lesson);
      const saved = state.myVoiceChunks[window.VoiceMerger.chunkKey(vKey, idx)];
      if (!saved) return;
      if (state.playingSingleIdx === idx) {
        window.VoiceMerger.stopSingleChunk();
        state.playingSingleIdx = -1;
        render();
        return;
      }
      window.SoundFX.stopSpeech();
      state.playingMyVoiceIdx = -1;
      state.playingSingleIdx = idx;
      render();
      window.VoiceMerger.playSingleChunk(saved.dataUrl, () => {
        state.playingSingleIdx = -1;
        render();
      });
    } else if (action === "set-merge-gap") {
      state.mergeGapSec = Number(btn.getAttribute("data-gap") || 0.45);
      state.mergedUrl = null;
      window.SoundFX.pop();
      render();
    } else if (action === "toggle-chunk-rec") {
      const idx = Number(btn.getAttribute("data-idx") || 0);
      const lesson = getLesson();
      const vKey = getVoiceLessonKey(lesson);
      state.myVoiceErr = "";
      if (state.recordingChunkIdx === idx) {
        clearInterval(chunkRecTimer);
        window.VoiceMerger.stopRecording();
        return;
      }
      if (state.recordingChunkIdx >= 0) {
        clearInterval(chunkRecTimer);
        window.VoiceMerger.stopRecording();
      }
      window.SoundFX.stopSpeech();
      window.VoiceMerger.stopSequential();
      window.VoiceMerger.stopSingleChunk();
      state.playingMyVoiceIdx = -1;
      state.playingSingleIdx = -1;

      window.VoiceMerger.startRecording({
        onDone: async (blob, durSec) => {
          clearInterval(chunkRecTimer);
          state.recordingChunkIdx = -1;
          state.recordingChunkSec = 0;
          try {
            const row = await window.VoiceMerger.saveChunk(vKey, idx, blob, durSec);
            state.myVoiceChunks[row.key] = row;
            state.mergedUrl = null;
            window.SoundFX.correct();
          } catch (err) {
            state.myVoiceErr = "บันทึกเสียงไม่สำเร็จ (พื้นที่เบราว์เซอร์อาจเต็ม ลองลบเสียงบทเก่าออกก่อนครับ): " + (err?.message || "");
          }
          render();
        },
        onError: (msg) => {
          clearInterval(chunkRecTimer);
          state.recordingChunkIdx = -1;
          state.recordingChunkSec = 0;
          state.myVoiceErr = msg;
          render();
        },
      }).then((started) => {
        if (started) {
          state.recordingChunkIdx = idx;
          state.recordingChunkSec = 0;
          chunkRecStartTs = Date.now();
          render();
          clearInterval(chunkRecTimer);
          chunkRecTimer = setInterval(() => {
            state.recordingChunkSec = Number(((Date.now() - chunkRecStartTs) / 1000).toFixed(1));
            const el = document.getElementById(`chunk-timer-${idx}`);
            if (el) el.textContent = `${state.recordingChunkSec.toFixed(1)} วิ`;
          }, 120);
        }
      });
    } else if (action === "delete-chunk-rec") {
      const idx = Number(btn.getAttribute("data-idx") || 0);
      const lesson = getLesson();
      const vKey = getVoiceLessonKey(lesson);
      window.VoiceMerger.deleteChunk(vKey, idx).then(() => {
        delete state.myVoiceChunks[window.VoiceMerger.chunkKey(vKey, idx)];
        state.mergedUrl = null;
        if (state.playingSingleIdx === idx) {
          window.VoiceMerger.stopSingleChunk();
          state.playingSingleIdx = -1;
        }
        render();
      });
    } else if (action === "clear-myvoice-lesson") {
      const lesson = getLesson();
      if (!confirm("ต้องการลบเสียงที่อัดไว้ทั้งหมดของโหมดนี้ในบทนี้ใช่ไหมครับ?")) return;
      const list = getVoiceList(lesson);
      const vKey = getVoiceLessonKey(lesson);
      window.VoiceMerger.stopSequential();
      window.VoiceMerger.stopSingleChunk();
      window.VoiceMerger.clearLessonChunks(vKey, list.length).then(() => {
        for (let i = 0; i < list.length; i++) {
          delete state.myVoiceChunks[window.VoiceMerger.chunkKey(vKey, i)];
        }
        state.mergedUrl = null;
        state.playingMyVoiceIdx = -1;
        state.playingSingleIdx = -1;
        render();
      });
    } else if (action === "play-myvoice-seq") {
      const lesson = getLesson();
      const recorded = getRecordedChunksForLesson(lesson);
      if (recorded.length === 0) return;
      window.SoundFX.stopSpeech();
      window.VoiceMerger.playSequential(
        recorded,
        Math.round(state.mergeGapSec * 1000),
        (idx) => {
          state.playingMyVoiceIdx = idx;
          render();
        },
        () => {
          state.playingMyVoiceIdx = -1;
          render();
        }
      );
    } else if (action === "stop-myvoice-seq") {
      window.VoiceMerger.stopSequential();
      state.playingMyVoiceIdx = -1;
      render();
    } else if (action === "merge-myvoice-wav") {
      const lesson = getLesson();
      const recorded = getRecordedChunksForLesson(lesson);
      if (recorded.length === 0) return;
      state.mergingNow = true;
      state.myVoiceErr = "";
      render();
      window.VoiceMerger.mergeChunksToWav(
        recorded.map((x) => x.row),
        state.mergeGapSec
      )
        .then((res) => {
          if (state.mergedUrl) {
            try { URL.revokeObjectURL(state.mergedUrl); } catch {}
          }
          state.mergedUrl = res.url;
          state.mergedDurSec = res.durationSec;
          state.mergedCount = recorded.length;
          state.mergingNow = false;
          window.SoundFX.fanfare();
          render();
        })
        .catch((err) => {
          state.mergingNow = false;
          state.myVoiceErr = "รวมไฟล์เสียงไม่สำเร็จ: " + (err && err.message ? err.message : "ลองอัดใหม่อีกครั้ง");
          render();
        });
    } else if (action === "open-sentence") {
      const idx = Number(btn.getAttribute("data-index") || 0);
      openSentencePractice(idx);
    } else if (action === "speak-text") {
      const mm = btn.getAttribute("data-mm") || "";
      const rate = Number(btn.getAttribute("data-rate") || 1);
      window.BurmeseSpeech.stopListening();
      state.listening = false;
      state.speakingStoryIdx = -1;
      window.SoundFX.speakBurmese(mm, rate);
    } else if (action === "play-story-normal" || action === "play-story-slow") {
      const rate = action === "play-story-slow" ? 0.78 : 1.0;
      const lesson = getLesson();
      const fullList =
        Array.isArray(lesson.fullSentences) && lesson.fullSentences.length > 0
          ? lesson.fullSentences
          : lesson.sentences;
      const texts = fullList.map((s) => s.mm);
      window.SoundFX.speakSequence(
        texts,
        rate,
        (idx) => {
          state.speakingStoryIdx = idx;
          render();
        },
        () => {
          state.speakingStoryIdx = -1;
          render();
        }
      );
    } else if (action === "stop-story") {
      window.SoundFX.stopSpeech();
      state.speakingStoryIdx = -1;
      render();
    } else if (action === "toggle-pron") {
      state.showPron = !state.showPron;
      window.SoundFX.pop();
      render();
    } else if (action === "toggle-thai") {
      state.showThai = !state.showThai;
      window.SoundFX.pop();
      render();
    } else if (action === "toggle-row-words") {
      const id = btn.getAttribute("data-id");
      state.expandedWordRowId = state.expandedWordRowId === id ? null : id;
      state.speakingWordIdx = -1;
      window.SoundFX.pop();
      render();
    } else if (action === "toggle-practice-words") {
      state.showPracticeWords = !state.showPracticeWords;
      const lesson = getLesson();
      const s = lesson.sentences[state.sentenceIndex];
      state.expandedWordRowId = state.showPracticeWords && s ? s.id : null;
      state.speakingWordIdx = -1;
      window.SoundFX.pop();
      render();
    } else if (action === "speak-words-seq") {
      const boxId = btn.getAttribute("data-box");
      const lesson = getLesson();
      const target = lesson.sentences.find((s) => s.id === boxId);
      if (!target || !Array.isArray(target.words)) return;
      state.expandedWordRowId = boxId;
      const list = target.words.map((w) => w.tts || w.mm);
      window.SoundFX.speakSequence(
        list,
        0.9,
        (idx) => {
          state.speakingWordIdx = idx;
          render();
        },
        () => {
          state.speakingWordIdx = -1;
          render();
        }
      );
    } else if (action === "toggle-mic") {
      handleMicToggle();
    } else if (action === "toggle-self-rec-panel") {
      state.showSelfRec = !state.showSelfRec;
      window.SoundFX.pop();
      render();
    } else if (action === "toggle-self-record") {
      state.selfRecError = "";
      window.SoundFX.stopSpeech();
      window.BurmeseSpeech.toggleSelfRecord({
        onStateChange: (rec) => {
          state.recordingSelf = rec;
          state.mascotMood = rec ? "listen" : "happy";
          render();
        },
        onRecorded: (url) => {
          state.recordedUrl = url;
          window.SoundFX.pop();
          render();
        },
        onError: (msg) => {
          state.selfRecError = msg;
          render();
        },
      });
    } else if (action === "play-self-record") {
      if (state.recordedUrl) {
        const a = new Audio(state.recordedUrl);
        a.play().catch(() => {});
      }
    } else if (action === "pass-by-self") {
      const lesson = getLesson();
      markSentencePassed(lesson, state.sentenceIndex, 100);
      state.lastResult = {
        transcript: "(ผ่านจากการฝึกอัดเสียงเทียบเอง)",
        score: 100,
        passed: true,
        passScore: 50,
        errorMsg: "",
      };
      state.mascotMood = "party";
      window.SoundFX.fanfare();
      setTimeout(() => window.MascotUI.launchConfetti(), 100);
      render();
    } else if (action === "finish-lesson") {
      window.SoundFX.stopSpeech();
      window.BurmeseSpeech.stopListening();
      state.view = "complete";
      window.SoundFX.fanfare();
      setTimeout(() => window.MascotUI.launchConfetti(), 100);
      render();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (state.view === "flashcard-play" && window.FlashcardGame) {
      window.FlashcardGame.handleKeydown(e);
    }
  });

  window.addEventListener("DOMContentLoaded", () => {
    state.player = loadPlayer();
    state.welcomeAvatar = state.player.avatar || "🚀";
    state.view = state.player.hasNamed ? "home" : "welcome";
    if (window.FlashcardGame) {
      window.FlashcardGame.init(render);
    }
    if (window.DiaryStudio) {
      window.DiaryStudio.init(render);
    }
    if (window.VoiceMerger) {
      window.VoiceMerger.loadAllChunks().then((map) => {
        state.myVoiceChunks = map || {};
        render();
      });
    }
    render();
  });
})();
