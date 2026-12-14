// Sound Effects + Native Burmese TTS Playback (Normal 1.0x & Slow 0.75x) + Continuous Story Reading
(function (global) {
  const SOUND_KEY = "mm_speak_sfx_v1";
  let audioCtx = null;
  let sfxEnabled = true;

  const speechAudio = typeof Audio !== "undefined" ? new Audio() : null;
  if (speechAudio) speechAudio.preload = "auto";
  const ttsBlobCache = new Map();
  let seqToken = 0;

  try {
    const saved = localStorage.getItem(SOUND_KEY);
    if (saved !== null) sfxEnabled = saved === "true";
  } catch {}

  function getCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playTone(freq, dur, type = "triangle", peak = 0.16, delay = 0) {
    if (!sfxEnabled) return;
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  function canUseApi() {
    try {
      return window.location.protocol === "http:" || window.location.protocol === "https:";
    } catch {
      return false;
    }
  }

  function speakBrowserFallback(text, rate = 1.0) {
    return new Promise((resolve) => {
      try {
        if (!("speechSynthesis" in window)) return resolve(false);
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "my-MM";
        u.rate = rate;
        u.onend = () => resolve(true);
        u.onerror = () => resolve(false);
        window.speechSynthesis.speak(u);
      } catch {
        resolve(false);
      }
    });
  }

  async function playBurmeseOnce(text, rate = 1.0) {
    const clean = String(text || "").trim();
    if (!clean) return false;

    if (speechAudio && canUseApi()) {
      try {
        let blobUrl = ttsBlobCache.get(clean);
        if (!blobUrl) {
          const res = await fetch(`/api/tts?text=${encodeURIComponent(clean)}`);
          if (res.ok) {
            const blob = await res.blob();
            if (blob.size > 100) {
              blobUrl = URL.createObjectURL(blob);
              ttsBlobCache.set(clean, blobUrl);
            }
          }
        }
        if (blobUrl) {
          return await new Promise((resolve) => {
            speechAudio.pause();
            speechAudio.currentTime = 0;
            speechAudio.src = blobUrl;
            speechAudio.playbackRate = rate;
            const done = (ok) => {
              speechAudio.onended = null;
              speechAudio.onerror = null;
              resolve(ok);
            };
            speechAudio.onended = () => done(true);
            speechAudio.onerror = () => done(false);
            const p = speechAudio.play();
            if (p && typeof p.catch === "function") p.catch(() => done(false));
          });
        }
      } catch {}
    }

    return await speakBrowserFallback(clean, rate);
  }

  function stopSpeech() {
    seqToken++;
    if (speechAudio) {
      try {
        speechAudio.pause();
        speechAudio.currentTime = 0;
      } catch {}
    }
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch {}
  }

  global.SoundFX = {
    isEnabled: () => sfxEnabled,
    toggle() {
      sfxEnabled = !sfxEnabled;
      try { localStorage.setItem(SOUND_KEY, String(sfxEnabled)); } catch {}
      if (sfxEnabled) this.pop();
      return sfxEnabled;
    },
    pop() {
      playTone(540, 0.08, "sine", 0.12, 0);
      playTone(720, 0.07, "sine", 0.1, 0.04);
    },
    tick() {
      playTone(880, 0.045, "sine", 0.06, 0);
    },
    reveal() {
      playTone(660, 0.07, "triangle", 0.1, 0);
      playTone(880, 0.1, "triangle", 0.1, 0.06);
    },
    micStart() {
      playTone(520, 0.09, "sine", 0.14, 0);
      playTone(780, 0.12, "sine", 0.15, 0.07);
    },
    correct() {
      playTone(523.25, 0.11, "triangle", 0.18, 0);
      playTone(659.25, 0.11, "triangle", 0.18, 0.08);
      playTone(783.99, 0.2, "triangle", 0.2, 0.16);
    },
    tryAgain() {
      playTone(360, 0.14, "sine", 0.13, 0);
      playTone(300, 0.2, "sine", 0.13, 0.12);
    },
    fanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      const times = [0, 0.1, 0.2, 0.32, 0.48, 0.6];
      const durs = [0.1, 0.1, 0.12, 0.16, 0.12, 0.38];
      notes.forEach((n, i) => playTone(n, durs[i], "triangle", 0.2, times[i]));
    },
    speakBurmese(text, rate = 1.0) {
      stopSpeech();
      return playBurmeseOnce(text, rate);
    },
    stopSpeech,
    async speakSequence(list, rate, onStep, onDone) {
      stopSpeech();
      const myToken = ++seqToken;
      for (let i = 0; i < list.length; i++) {
        if (myToken !== seqToken) return;
        if (typeof onStep === "function") onStep(i);
        await playBurmeseOnce(list[i], rate || 1.0);
        if (myToken !== seqToken) return;
        await new Promise((r) => setTimeout(r, 700));
      }
      if (myToken === seqToken && typeof onDone === "function") onDone();
    },
  };
})(window);
