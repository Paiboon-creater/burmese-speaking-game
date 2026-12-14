// ⚡ 3-Second Burmese Phonics Flashcards Module (55 cards)
// Hands-free infinite auto-loop, Thai reading reveal cleanly positioned below Burmese text, no TTS voice.
(function (global) {
  let renderCb = () => {};
  let timerHandle = null;
  let wakeLock = null;

  const fc = {
    subTab: "quiz", // "quiz" (default: 4 choices) | "flashcard" | "board"
    pageFilter: 0, // 0 = all (55), 1, 2, 3
    readSec: 10, // 3..10 seconds (default: 10s)
    revealSec: 2, // 1.5 | 2 | 3
    autoLoop: false, // false = manual "Next Word" button by default
    game: null, // active play session when in flashcard-play view
  };

  function getCards() {
    return Array.isArray(global.FLASHCARDS_55) ? global.FLASHCARDS_55 : [];
  }

  function getPool() {
    const all = getCards();
    if (fc.pageFilter > 0) return all.filter((c) => c.page === fc.pageFilter);
    return all;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  async function requestWakeLock() {
    try {
      if ("wakeLock" in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => {
          wakeLock = null;
        });
      }
    } catch {}
  }

  function releaseWakeLock() {
    try {
      if (wakeLock) {
        wakeLock.release();
        wakeLock = null;
      }
    } catch {}
  }

  function buildChoices(target) {
    const all = getCards();
    const used = new Set([target.pron]);
    const sameGroup = shuffle(all.filter((c) => c.group === target.group && !used.has(c.pron)));
    const picks = [];
    for (const c of sameGroup) {
      if (!used.has(c.pron)) {
        used.add(c.pron);
        picks.push(c.pron);
        if (picks.length === 2) break;
      }
    }
    for (const c of shuffle(all)) {
      if (!used.has(c.pron)) {
        used.add(c.pron);
        picks.push(c.pron);
        if (picks.length === 3) break;
      }
    }
    return shuffle([target.pron, ...picks]).map((pr) => ({
      pron: pr,
      isCorrect: pr === target.pron,
    }));
  }

  function buildDeck(mode, avoidFirstId) {
    const pool = shuffle(getPool());
    if (avoidFirstId && pool.length > 1 && pool[0].id === avoidFirstId) {
      const tmp = pool[0];
      pool[0] = pool[pool.length - 1];
      pool[pool.length - 1] = tmp;
    }
    return pool.map((card) => ({
      card,
      options: mode === "quiz" ? buildChoices(card) : [],
    }));
  }

  function runPhaseTimer() {
    stopTimer();
    const g = fc.game;
    if (!g || g.paused) return;
    if (g.phase === "reveal" && !fc.autoLoop) return;

    const limitMs = g.phaseLimitMs;
    const startRemain = g.timeLeftMs;
    const startedAt = Date.now();

    timerHandle = setInterval(() => {
      const curG = fc.game;
      if (!curG || curG.paused) {
        stopTimer();
        return;
      }
      const remain = Math.max(0, startRemain - (Date.now() - startedAt));
      curG.timeLeftMs = remain;
      const pct = limitMs > 0 ? Math.max(0, Math.min(100, (remain / limitMs) * 100)) : 0;

      if (curG.phase === "read") {
        const secCeil = Math.ceil(remain / 1000);
        if (secCeil >= 1 && secCeil <= 3 && secCeil !== curG.lastTickSec) {
          curG.lastTickSec = secCeil;
          if (global.SoundFX && global.SoundFX.tick) global.SoundFX.tick();
        }
      }

      const numEl = document.getElementById("fcTimerNum");
      const fillEl = document.getElementById("fcTimerFill");
      let cls = "";
      let label = "";
      if (curG.phase === "read") {
        cls = remain <= 1000 ? "danger" : remain <= 2000 ? "warn" : "";
        label = "⏱️ " + (remain / 1000).toFixed(1) + " วิ";
      } else {
        cls = "reveal";
        label = "คำใหม่ " + (remain / 1000).toFixed(1) + " วิ";
      }
      if (numEl) {
        numEl.textContent = label;
        numEl.className = "fc-timer-num " + cls;
      }
      if (fillEl) {
        fillEl.style.width = pct + "%";
        fillEl.className = "fc-timer-fill " + cls;
      }

      if (remain <= 0) {
        stopTimer();
        if (curG.phase === "read") {
          enterRevealPhase(true);
        } else {
          nextCard(true);
        }
      }
    }, 50);
  }

  function enterRevealPhase(fromTimeout) {
    const g = fc.game;
    if (!g || g.phase === "reveal") return;
    stopTimer();
    g.phase = "reveal";
    g.timedOut = !!fromTimeout;
    g.phaseLimitMs = fc.revealSec * 1000;
    g.timeLeftMs = fc.revealSec * 1000;

    if (g.mode === "quiz" && fromTimeout) {
      g.lastCorrect = false;
      g.streak = 0;
      if (global.SoundFX) global.SoundFX.tryAgain();
    } else if (g.mode === "flashcard") {
      if (global.SoundFX && global.SoundFX.reveal) global.SoundFX.reveal();
    }

    if (g.mode === "flashcard") {
      // Update only badge, answer zone, and bottom controls in-place so Burmese text stays 100% still with zero flicker
      const cur = g.deck[g.idx];
      const badgeEl = document.getElementById("fcCardBadge");
      const ansEl = document.getElementById("fcAnswerZone");
      const ctrlEl = document.getElementById("fcControls");
      if (badgeEl && ansEl && ctrlEl) {
        badgeEl.textContent = "หมวด: " + cur.card.group + " • แผ่นที่ " + cur.card.page;
        ansEl.innerHTML = `
          <div class="fc-reveal-box">
            <div class="fc-reveal-hint">📖 คำอ่านภาษาไทย:</div>
            <div class="fc-reveal-pron">${esc(cur.card.pron)}</div>
          </div>
        `;
        ctrlEl.innerHTML = `
          <div class="fc-action-row">
            <button type="button" class="btn fc-btn-main ${g.paused ? "btn-mint" : "btn-lavender"}" data-fc="toggle-pause">
              ${g.paused ? "▶️ เล่นต่อ" : "⏸️ หยุด"}
            </button>
            <button type="button" class="btn fc-btn-main btn-mint" data-fc="next-card">
              ➡️ คำต่อไป
            </button>
          </div>
        `;
        const numEl = document.getElementById("fcTimerNum");
        const fillEl = document.getElementById("fcTimerFill");
        if (numEl) {
          numEl.textContent = fc.autoLoop ? "คำใหม่ " + fc.revealSec.toFixed(1) + " วิ" : "📖 เฉลยแล้ว";
          numEl.className = "fc-timer-num reveal";
        }
        if (fillEl) {
          fillEl.style.width = "100%";
          fillEl.className = "fc-timer-fill reveal";
        }
      } else {
        renderCb();
      }
    } else {
      renderCb();
    }
    if (fc.autoLoop && !g.paused) {
      runPhaseTimer();
    }
  }

  function start(mode) {
    stopTimer();
    const deck = buildDeck(mode || "flashcard", null);
    fc.game = {
      mode: mode || "flashcard",
      deck,
      idx: 0,
      loopNum: 1,
      totalSeen: 1,
      score: 0,
      streak: 0,
      phase: "read",
      paused: false,
      timedOut: false,
      selectedPron: null,
      lastCorrect: null,
      timeLeftMs: fc.readSec * 1000,
      phaseLimitMs: fc.readSec * 1000,
      lastTickSec: fc.readSec,
    };
    requestWakeLock();
    if (global.SoundFX) global.SoundFX.pop();
    renderCb();
    runPhaseTimer();
  }

  function stop() {
    stopTimer();
    releaseWakeLock();
    fc.game = null;
  }

  function nextCard(isAuto) {
    const g = fc.game;
    if (!g) return;
    stopTimer();

    const lastId = g.deck[g.idx] ? g.deck[g.idx].card.id : null;
    if (g.idx + 1 < g.deck.length) {
      g.idx += 1;
    } else {
      g.deck = buildDeck(g.mode, lastId);
      g.idx = 0;
      g.loopNum += 1;
    }

    g.totalSeen += 1;
    g.phase = "read";
    g.timedOut = false;
    g.selectedPron = null;
    g.lastCorrect = null;
    g.phaseLimitMs = fc.readSec * 1000;
    g.timeLeftMs = fc.readSec * 1000;
    g.lastTickSec = fc.readSec;

    if (!isAuto && global.SoundFX) global.SoundFX.pop();
    renderCb();
    if (!g.paused) runPhaseTimer();
  }

  function togglePause() {
    const g = fc.game;
    if (!g) return;
    g.paused = !g.paused;
    if (global.SoundFX) global.SoundFX.pop();
    if (g.paused) stopTimer();
    else runPhaseTimer();
    renderCb();
  }

  function chooseQuizOption(pron) {
    const g = fc.game;
    if (!g || g.phase !== "read") return;
    stopTimer();
    const cur = g.deck[g.idx];
    const ok = pron === cur.card.pron;
    g.selectedPron = pron;
    g.lastCorrect = ok;
    if (ok) {
      g.score += 1;
      g.streak += 1;
      if (global.SoundFX) global.SoundFX.correct();
    } else {
      g.streak = 0;
      if (global.SoundFX) global.SoundFX.tryAgain();
    }
    enterRevealPhase(false);
  }

  function renderSetupSection() {
    const pool = getPool();
    const all = getCards();

    let bodyHtml = "";
    if (fc.subTab === "board") {
      const groups = [];
      const map = new Map();
      for (const c of all) {
        const k = c.page + "::" + c.group;
        if (!map.has(k)) {
          const obj = { page: c.page, group: c.group, color: c.color, border: c.border, cards: [] };
          map.set(k, obj);
          groups.push(obj);
        }
        map.get(k).cards.push(c);
      }
      bodyHtml = `
        <div class="card card-sky">
          <h3 style="margin:0 0 4px; font-size:17px; font-weight:900;">📚 ตารางบัตรคำทั้งหมด 55 คำ</h3>
          <p style="margin:0 0 12px; font-size:12.5px; font-weight:700; color:#334155;">ครบทั้ง 3 แผ่นจากเอกสารครูวรรณ พร้อมคำอ่านภาษาไทย</p>
          <div class="fc-group-grid">
            ${groups
              .map(
                (gr) => `
              <div class="fc-group-box" style="background:${gr.color}; border-color:${gr.border};">
                <div class="fc-group-title">
                  <span>${esc(gr.group)}</span>
                  <span style="opacity:0.75;">แผ่นที่ ${gr.page}</span>
                </div>
                <div class="fc-mini-cards">
                  ${gr.cards
                    .map(
                      (c) => `
                    <div class="fc-mini-card">
                      <span class="myanmar-text fc-mini-mm">${esc(c.mm)}</span>
                      <span class="fc-mini-pr">${esc(c.pron)}</span>
                    </div>
                  `
                    )
                    .join("")}
                </div>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `;
    } else {
      const isFlash = fc.subTab === "flashcard";
      bodyHtml = `
        <div class="card ${isFlash ? "card-yellow" : "card-mint"}">
          <h2 style="margin:0 0 4px; font-size:18px; font-weight:900;">
            ${isFlash ? "⚡ บัตรคำอ่านไว (55 คำ)" : "🎯 ทายคำอ่านภาษาไทย 4 ตัวเลือก (55 คำ)"}
          </h2>
          <p style="margin:0 0 12px; font-size:13px; font-weight:700; color:#334155; line-height:1.5;">
            ${
              isFlash
                ? `สุ่มขึ้นอักษรพม่าให้ฝึกอ่านใน ${fc.readSec} วิ → เฉลยคำอ่านภาษาไทยด้านล่างนิ่งๆ ไม่บังตัวอักษรพม่า`
                : `สุ่มคำพม่าพร้อมตัวเลือกคำอ่านภาษาไทย 4 ข้อ จับเวลา ${fc.readSec} วิก่อนเฉลย ${fc.autoLoop ? "แล้วขึ้นคำใหม่อัตโนมัติ" : "แล้วกดปุ่ม \"คำต่อไป\" เพื่อขึ้นข้อใหม่"}`
            }
          </p>

          <div class="fc-sec-label">📂 เลือกชุดบัตรคำที่จะสุ่มวน:</div>
          <div class="fc-pill-row">
            <button type="button" class="fc-pill ${fc.pageFilter === 0 ? "active" : ""}" data-fc="set-page" data-val="0">รวมทั้งหมด (55)</button>
            <button type="button" class="fc-pill ${fc.pageFilter === 1 ? "active" : ""}" data-fc="set-page" data-val="1">แผ่น 1 (16)</button>
            <button type="button" class="fc-pill ${fc.pageFilter === 2 ? "active" : ""}" data-fc="set-page" data-val="2">แผ่น 2 (21)</button>
            <button type="button" class="fc-pill ${fc.pageFilter === 3 ? "active" : ""}" data-fc="set-page" data-val="3">แผ่น 3 (18)</button>
          </div>

          <div class="fc-sec-label">⏱️ เวลาให้อ่านต่อคำ (ปรับได้ 3 – 10 วินาที):</div>
          <div class="fc-time-picker">
            <button type="button" class="btn btn-sm btn-sky" data-fc="step-read" data-delta="-1" ${fc.readSec <= 3 ? "disabled" : ""}>− 1 วิ</button>
            <div id="fcTimeDisplay" class="fc-time-display">${fc.readSec} วินาที</div>
            <button type="button" class="btn btn-sm btn-sky" data-fc="step-read" data-delta="1" ${fc.readSec >= 10 ? "disabled" : ""}>+ 1 วิ</button>
          </div>
          <input
            type="range"
            class="fc-range"
            min="3"
            max="10"
            step="1"
            value="${fc.readSec}"
            data-fc-range="read"
            aria-label="ปรับเวลาอ่าน 3 ถึง 10 วินาที"
          />
          <div class="fc-pill-row" style="margin-top:6px;">
            ${[3, 4, 5, 6, 7, 8, 9, 10]
              .map(
                (sec) =>
                  `<button type="button" class="fc-pill ${fc.readSec === sec ? "active" : ""}" data-fc="set-read" data-val="${sec}">${sec} วิ</button>`
              )
              .join("")}
          </div>

          <div class="fc-sec-label">🔄 การเปลี่ยนคำถัดไป:</div>
          <div class="fc-pill-row">
            <button type="button" class="fc-pill ${fc.autoLoop ? "active" : ""}" data-fc="set-auto" data-val="1">🔄 ออโต้ต่อเนื่อง (ไม่ต้องกด)</button>
            <button type="button" class="fc-pill ${!fc.autoLoop ? "active" : ""}" data-fc="set-auto" data-val="0">👆 กด "คำต่อไป" เอง</button>
          </div>

          ${
            fc.autoLoop
              ? `
            <div class="fc-sec-label">👀 ค้างเฉลยภาษาไทยก่อนขึ้นคำใหม่:</div>
            <div class="fc-pill-row">
              <button type="button" class="fc-pill ${fc.revealSec === 1.5 ? "active" : ""}" data-fc="set-rev" data-val="1.5">1.5 วิ</button>
              <button type="button" class="fc-pill ${fc.revealSec === 2 ? "active" : ""}" data-fc="set-rev" data-val="2">2 วิ (พอดี)</button>
              <button type="button" class="fc-pill ${fc.revealSec === 3 ? "active" : ""}" data-fc="set-rev" data-val="3">3 วิ</button>
            </div>
          `
              : ""
          }

          <button type="button" class="btn btn-lg ${isFlash ? "btn-mint" : "btn-yellow"}" style="width:100%; margin-top:14px;" data-fc="start" data-mode="${fc.subTab}">
            🚀 เริ่มเล่น (${pool.length} คำ • ${fc.readSec} วิ • ${fc.autoLoop ? "ออโต้ต่อเนื่อง" : "กดคำต่อไปเอง"})
          </button>
        </div>
      `;
    }

    return `
      <div class="fc-note-banner">
        <strong>💡 หมายเหตุ:</strong> หากยังอ่านภาษาพม่าไม่คล่อง แนะนำให้ฝึกบทเรียน <strong>"บัตรคำอ่านไว 3 วิ (55 คำ)"</strong> นี้ให้คล่องก่อน แล้วค่อยไปฝึกอ่านประโยคบทที่ 1–3 ครับ
      </div>
      <div class="nav-tabs" style="margin-bottom:12px;">
        <button type="button" class="nav-tab ${fc.subTab === "quiz" ? "active" : ""}" data-fc="set-subtab" data-tab="quiz">🎯 4 ตัวเลือก</button>
        <button type="button" class="nav-tab ${fc.subTab === "flashcard" ? "active" : ""}" data-fc="set-subtab" data-tab="flashcard">🃏 บัตรคำไว</button>
        <button type="button" class="nav-tab ${fc.subTab === "board" ? "active" : ""}" data-fc="set-subtab" data-tab="board">📚 ตาราง 55 คำ</button>
      </div>
      ${bodyHtml}
    `;
  }

  function renderFullScreenPlay() {
    const g = fc.game;
    if (!g) return "";
    const cur = g.deck[g.idx];
    const deckTotal = g.deck.length;
    const isReveal = g.phase === "reveal";
    const remain = g.timeLeftMs;
    const pct = g.phaseLimitMs > 0 ? Math.max(0, Math.min(100, (remain / g.phaseLimitMs) * 100)) : 0;
    const sfxOn = global.SoundFX ? global.SoundFX.isEnabled() : true;

    let tCls = "";
    let tLabel = "";
    if (g.paused) {
      tCls = "paused";
      tLabel = "⏸️ หยุดชั่วคราว";
    } else if (!isReveal) {
      tCls = remain <= 1000 ? "danger" : remain <= 2000 ? "warn" : "";
      tLabel = "⏱️ " + (remain / 1000).toFixed(1) + " วิ";
    } else if (fc.autoLoop) {
      tCls = "reveal";
      tLabel = "คำใหม่ " + (remain / 1000).toFixed(1) + " วิ";
    } else {
      tCls = "reveal";
      tLabel = "📖 เฉลยแล้ว";
    }

    let controlsHtml = "";
    if (g.mode === "flashcard") {
      controlsHtml = `
        <div class="fc-action-row">
          <button type="button" class="btn fc-btn-main ${g.paused ? "btn-mint" : "btn-lavender"}" data-fc="toggle-pause">
            ${g.paused ? "▶️ เล่นต่อ" : "⏸️ หยุด"}
          </button>
          <button type="button" class="btn fc-btn-main ${isReveal ? "btn-mint" : "btn-yellow"}" data-fc="next-card">
            ➡️ คำต่อไป
          </button>
        </div>
        ${
          !isReveal
            ? `<button type="button" class="btn btn-sm" style="width:100%; background:rgba(255,255,255,0.92);" data-fc="reveal-now">
                 👁️ ดูเฉลยทันที (ไม่ต้องรอหมดเวลา)
               </button>`
            : ""
        }
      `;
    } else {
      controlsHtml = `
        <div class="fc-choices">
          ${cur.options
            .map((opt) => {
              let cls = "";
              if (isReveal) {
                if (opt.isCorrect) cls = "ok";
                else if (opt.pron === g.selectedPron) cls = "bad";
                else cls = "dim";
              }
              return `
                <button type="button" class="fc-choice-btn ${cls}" data-fc="pick-opt" data-pron="${esc(opt.pron)}" ${isReveal ? "disabled" : ""}>
                  ${esc(opt.pron)}
                </button>
              `;
            })
            .join("")}
        </div>
        <div class="fc-action-row">
          <button type="button" class="btn fc-btn-main ${g.paused ? "btn-mint" : "btn-lavender"}" data-fc="toggle-pause">
            ${g.paused ? "▶️ เล่นต่อ" : "⏸️ หยุด"}
          </button>
          <button type="button" class="btn fc-btn-main ${isReveal ? "btn-mint" : "btn-yellow"}" data-fc="next-card">
            ➡️ คำต่อไป
          </button>
        </div>
      `;
    }

    return `
      <div class="fc-play-shell">
        <div class="fc-play-top">
          <button type="button" class="btn btn-sm btn-coral" data-fc="exit-play">🏠 กลับหน้าหลัก</button>
          <span class="fc-top-title">${g.mode === "quiz" ? "🎯 ทายคำอ่าน 4 ตัวเลือก" : "⚡ บัตรคำอ่านไว"}</span>
          <button type="button" class="btn btn-sm ${sfxOn ? "btn-yellow" : ""}" data-action="toggle-sfx" title="เปิด/ปิดเสียงติ๊ก">
            ${sfxOn ? "🔔" : "🔕"}
          </button>
        </div>

        <div class="fc-play-meta">
          <span class="fc-chip" style="background:var(--lavender);">
            🔄 รอบ ${g.loopNum} • ${g.idx + 1}/${deckTotal}
          </span>
          <div style="display:flex; gap:6px;">
            ${
              g.mode === "quiz"
                ? `<span class="fc-chip" style="background:var(--mint-soft);">⭐ ${g.score}</span>`
                : `<span class="fc-chip" style="background:var(--mint-soft);">อ่าน ${g.totalSeen} คำ</span>`
            }
            <button type="button" class="fc-chip" style="cursor:pointer; background:${fc.autoLoop ? "var(--yellow)" : "#f1f5f9"};" data-fc="toggle-auto-inplay">
              ${fc.autoLoop ? "🔄 ออโต้" : "👆 กดเอง"}
            </button>
          </div>
        </div>

        <div class="fc-timer-wrap">
          <div id="fcTimerNum" class="fc-timer-num ${tCls}">${tLabel}</div>
          <div class="fc-timer-track">
            <div id="fcTimerFill" class="fc-timer-fill ${tCls}" style="width:${isReveal && !fc.autoLoop ? 100 : pct}%;"></div>
          </div>
        </div>

        <div class="fc-card ${g.mode === "quiz" ? "compact" : ""}" style="background:${cur.card.color}; border-color:${cur.card.border};">
          <div id="fcCardBadge" class="fc-card-badge">
            ${isReveal ? "หมวด: " + esc(cur.card.group) + " • " : ""}แผ่นที่ ${cur.card.page}
          </div>

          <div class="fc-mm-zone">
            <div class="myanmar-text fc-mm-huge">${esc(cur.card.mm)}</div>
          </div>

          <div id="fcAnswerZone" class="fc-answer-zone">
            ${
              isReveal
                ? `
              <div class="fc-reveal-box">
                <div class="fc-reveal-hint">
                  ${
                    g.mode === "quiz"
                      ? g.timedOut
                        ? "⏰ หมดเวลา! อ่านว่า:"
                        : g.lastCorrect
                          ? "✅ ถูกต้อง! อ่านว่า:"
                          : "❌ ยังไม่ถูก • อ่านว่า:"
                      : "📖 คำอ่านภาษาไทย:"
                  }
                </div>
                <div class="fc-reveal-pron">${esc(cur.card.pron)}</div>
              </div>
            `
                : `
              <div class="fc-wait-box">
                ${
                  g.paused
                    ? "⏸️ หยุดชั่วคราว — กด ▶️ เล่นต่อเมื่อพร้อม"
                    : g.mode === "flashcard"
                      ? "ฝึกอ่านให้ทัน " + fc.readSec + " วิ! (เฉลยภาษาไทยด้านล่าง)"
                      : "เลือกคำอ่านภาษาไทยด้านล่าง"
                }
              </div>
            `
            }
          </div>
        </div>

        <div id="fcControls" class="fc-controls">
          ${controlsHtml}
        </div>
      </div>
    `;
  }

  function handleAction(el, onExitPlay, onStartPlay) {
    const act = el.getAttribute("data-fc");
    if (!act) return false;

    if (act === "set-subtab") {
      fc.subTab = el.getAttribute("data-tab") || "flashcard";
      if (global.SoundFX) global.SoundFX.pop();
      renderCb();
    } else if (act === "set-page") {
      fc.pageFilter = Number(el.getAttribute("data-val") || 0);
      if (global.SoundFX) global.SoundFX.pop();
      renderCb();
    } else if (act === "set-read") {
      fc.readSec = Math.max(3, Math.min(10, Number(el.getAttribute("data-val") || 3)));
      if (global.SoundFX) global.SoundFX.pop();
      renderCb();
    } else if (act === "step-read") {
      const delta = Number(el.getAttribute("data-delta") || 0);
      fc.readSec = Math.max(3, Math.min(10, fc.readSec + delta));
      if (global.SoundFX) global.SoundFX.pop();
      renderCb();
    } else if (act === "set-rev") {
      fc.revealSec = Number(el.getAttribute("data-val") || 2);
      if (global.SoundFX) global.SoundFX.pop();
      renderCb();
    } else if (act === "set-auto") {
      fc.autoLoop = el.getAttribute("data-val") === "1";
      if (global.SoundFX) global.SoundFX.pop();
      renderCb();
    } else if (act === "start") {
      const mode = el.getAttribute("data-mode") || "flashcard";
      if (typeof onStartPlay === "function") onStartPlay();
      start(mode);
    } else if (act === "exit-play") {
      stop();
      if (global.SoundFX) global.SoundFX.pop();
      if (typeof onExitPlay === "function") onExitPlay();
    } else if (act === "toggle-pause") {
      togglePause();
    } else if (act === "reveal-now") {
      enterRevealPhase(false);
    } else if (act === "next-card") {
      nextCard(false);
    } else if (act === "pick-opt") {
      chooseQuizOption(el.getAttribute("data-pron") || "");
    } else if (act === "toggle-auto-inplay") {
      fc.autoLoop = !fc.autoLoop;
      if (global.SoundFX) global.SoundFX.pop();
      if (fc.game && fc.game.phase === "reveal") {
        if (fc.autoLoop && !fc.game.paused) {
          fc.game.phaseLimitMs = fc.revealSec * 1000;
          fc.game.timeLeftMs = fc.revealSec * 1000;
          renderCb();
          runPhaseTimer();
        } else {
          stopTimer();
          renderCb();
        }
      } else {
        renderCb();
      }
    }
    return true;
  }

  function handleKeydown(e) {
    const g = fc.game;
    if (!g) return false;
    if (e.key === "p" || e.key === "P") {
      e.preventDefault();
      togglePause();
      return true;
    }
    if (g.mode === "quiz" && g.phase === "read" && ["1", "2", "3", "4"].includes(e.key)) {
      const opt = g.deck[g.idx].options[Number(e.key) - 1];
      if (opt) chooseQuizOption(opt.pron);
      return true;
    }
    if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
      e.preventDefault();
      if (g.phase === "read" && g.mode === "flashcard") enterRevealPhase(false);
      else nextCard(false);
      return true;
    }
    return false;
  }

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t && t.getAttribute && t.getAttribute("data-fc-range") === "read") {
      fc.readSec = Math.max(3, Math.min(10, Number(t.value || 3)));
      const disp = document.getElementById("fcTimeDisplay");
      if (disp) disp.textContent = fc.readSec + " วินาที";
    }
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t && t.getAttribute && t.getAttribute("data-fc-range") === "read") {
      fc.readSec = Math.max(3, Math.min(10, Number(t.value || 3)));
      renderCb();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && fc.game) {
      requestWakeLock();
    }
  });

  global.FlashcardGame = {
    init(cb) {
      renderCb = typeof cb === "function" ? cb : () => {};
    },
    isPlaying() {
      return Boolean(fc.game);
    },
    stop,
    renderSetupSection,
    renderFullScreenPlay,
    handleAction,
    handleKeydown,
  };
})(window);
