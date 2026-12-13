// Burmese Speech Recognition (my-MM) + Smart Similarity Scorer + Self-Recording Fallback
(function (global) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  let recognition = null;
  let isListening = false;

  // Voice self-recorder fallback state
  let mediaRecorder = null;
  let recordedChunks = [];
  let recordedAudioUrl = null;
  let isRecordingSelf = false;

  function normalizeBurmese(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/စထရောင်း|စတြောင်း|စထရောင်/g, "strong")
      .replace(/[၊။.,!?'"“”‘’()\-/\s]+/g, "")
      .trim();
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    let curr = new Array(n + 1);
    for (let i = 1; i <= m; i++) {
      curr[0] = i;
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      }
      [prev, curr] = [curr, prev];
    }
    return prev[n];
  }

  function bigramDice(a, b) {
    if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
    const mapA = new Map();
    for (let i = 0; i < a.length - 1; i++) {
      const bg = a.slice(i, i + 2);
      mapA.set(bg, (mapA.get(bg) || 0) + 1);
    }
    let inter = 0;
    for (let i = 0; i < b.length - 1; i++) {
      const bg = b.slice(i, i + 2);
      const c = mapA.get(bg) || 0;
      if (c > 0) {
        inter++;
        mapA.set(bg, c - 1);
      }
    }
    return (2 * inter) / (a.length - 1 + (b.length - 1));
  }

  function scoreBurmesePronunciation(expectedMm, spokenText) {
    const exp = normalizeBurmese(expectedMm);
    const spk = normalizeBurmese(spokenText);
    if (!exp || !spk) return 0;
    if (exp === spk) return 100;

    const maxLen = Math.max(exp.length, spk.length);
    const levSim = Math.max(0, 1 - levenshtein(exp, spk) / maxLen);
    const diceSim = bigramDice(exp, spk);

    // Weighted blend (forgiving of minor vowel/tone ASR variance in Burmese)
    const combined = levSim * 0.45 + diceSim * 0.55;
    return Math.min(100, Math.round(combined * 100));
  }

  function startListening({ onInterim, onResult, onError, onEnd }) {
    if (!SpeechRec) {
      if (onError) onError("unsupported");
      return false;
    }
    stopListening();

    try {
      recognition = new SpeechRec();
      recognition.lang = "my-MM";
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;
      recognition.continuous = false;

      let bestFinalText = "";
      let gotAnyResult = false;

      recognition.onstart = () => {
        isListening = true;
      };

      recognition.onresult = (event) => {
        let interim = "";
        let finalCombined = "";
        const alternatives = [];

        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            finalCombined += res[0].transcript;
            for (let k = 0; k < res.length; k++) {
              alternatives.push(res[k].transcript);
            }
          } else {
            interim += res[0].transcript;
          }
        }

        const currentText = (finalCombined || interim).trim();
        if (currentText) {
          gotAnyResult = true;
          bestFinalText = currentText;
          if (onInterim) onInterim(currentText);
        }

        if (finalCombined.trim()) {
          if (onResult) onResult(finalCombined.trim(), alternatives);
        }
      };

      recognition.onerror = (event) => {
        isListening = false;
        if (onError) onError(event.error || "unknown");
      };

      recognition.onend = () => {
        isListening = false;
        if (gotAnyResult && bestFinalText && onEnd) {
          onEnd(bestFinalText);
        } else if (onEnd) {
          onEnd("");
        }
      };

      recognition.start();
      return true;
    } catch {
      isListening = false;
      if (onError) onError("start-failed");
      return false;
    }
  }

  function stopListening() {
    if (recognition) {
      try {
        recognition.stop();
      } catch {}
    }
    isListening = false;
  }

  async function toggleSelfRecord({ onStateChange, onRecorded, onError }) {
    if (isRecordingSelf && mediaRecorder) {
      try {
        mediaRecorder.stop();
      } catch {}
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (onError) onError("เบราว์เซอร์นี้ไม่อนุญาตใช้ไมโครโฟน กรุณาเปิดผ่าน Chrome หรือ Safari");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunks = [];
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordedChunks.push(e.data);
      };
      mediaRecorder.onstop = () => {
        isRecordingSelf = false;
        stream.getTracks().forEach((t) => t.stop());
        if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
        const blob = new Blob(recordedChunks, { type: "audio/webm" });
        recordedAudioUrl = URL.createObjectURL(blob);
        if (onStateChange) onStateChange(false);
        if (onRecorded) onRecorded(recordedAudioUrl);
      };
      mediaRecorder.start();
      isRecordingSelf = true;
      if (onStateChange) onStateChange(true);
    } catch {
      isRecordingSelf = false;
      if (onStateChange) onStateChange(false);
      if (onError) onError("ไม่สามารถเปิดไมโครโฟนได้ กรุณากดอนุญาตสิทธิ์ไมโครโฟน");
    }
  }

  global.BurmeseSpeech = {
    isSupported: Boolean(SpeechRec),
    isListening: () => isListening,
    isRecordingSelf: () => isRecordingSelf,
    getRecordedUrl: () => recordedAudioUrl,
    scoreBurmesePronunciation,
    startListening,
    stopListening,
    toggleSelfRecord,
  };
})(window);
