// Voice Chunk Recorder + IndexedDB Persistence + Real Web Audio WAV Merger
// Uses a single shared Audio instance & isolated MediaRecorder streams to prevent
// mobile browser hardware-decoder exhaustion (the "stops working after 3 clips" bug).
(function () {
  const DB_NAME = "mm_speaking_my_voice_v1";
  const STORE = "chunks";

  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "key" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => { dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
    return dbPromise;
  }

  function chunkKey(lessonId, idx) {
    return `${lessonId}__${idx}`;
  }

  async function loadAllChunks() {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => {
          const map = {};
          for (const row of req.result || []) {
            map[row.key] = row;
          }
          resolve(map);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return {};
    }
  }

  async function saveChunk(lessonId, idx, blob, durationSec) {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    const row = {
      key: chunkKey(lessonId, idx),
      lessonId,
      idx,
      mimeType: blob.type || "audio/webm",
      dataUrl,
      durationSec: Number((durationSec || 0).toFixed(1)),
      updatedAt: new Date().toISOString(),
    };
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(row);
      tx.oncomplete = () => resolve(row);
      tx.onerror = () => reject(tx.error);
    });
    return row;
  }

  async function deleteChunk(lessonId, idx) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(chunkKey(lessonId, idx));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearLessonChunks(lessonId, totalCount) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      for (let i = 0; i < totalCount + 30; i++) {
        store.delete(chunkKey(lessonId, i));
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  // ==================== MediaRecorder (Isolated Per-Session Closure) ====================
  let activeRecorder = null;
  let activeStream = null;
  let isStarting = false;

  function pickMime() {
    const list = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
      "audio/ogg",
    ];
    for (const m of list) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) {
        return m;
      }
    }
    return "";
  }

  function createSafeRecorder(mediaStream, mimeType) {
    const attempts = [];
    if (mimeType) {
      // 32kbps is crystal clear for voice and uses 50% less memory/storage
      attempts.push({ mimeType, audioBitsPerSecond: 32000 });
      attempts.push({ mimeType });
    }
    attempts.push(undefined);
    let lastErr = null;
    for (const opts of attempts) {
      try {
        return opts ? new MediaRecorder(mediaStream, opts) : new MediaRecorder(mediaStream);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("MediaRecorder unsupported");
  }

  function explainMicError(err) {
    const name = err?.name || "";
    const msg = err?.message || "";
    if (!window.isSecureContext) {
      return "ต้องเปิดผ่านลิงก์ https:// เท่านั้นจึงจะใช้ไมโครโฟนได้ครับ";
    }
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "เบราว์เซอร์บล็อกไมโครโฟนไว้ — กดรูปแม่กุญแจ/ตั้งค่าข้างช่องเว็บด้านบน → อนุญาตไมโครโฟน (Allow) แล้วลองใหม่ครับ (ถ้าเปิดผ่าน LINE ให้กดเปิดใน Chrome/Safari)";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "ไม่พบไมโครโฟนในเครื่องนี้ (กรุณาเสียบไมค์/หูฟัง หรือเปิดไมค์ในตั้งค่าเครื่องครับ)";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "ไมโครโฟนกำลังถูกใช้งานอยู่ รอสักครู่แล้วกดอัดใหม่อีกครั้งครับ";
    }
    return `เปิดไมโครโฟนไม่สำเร็จ (${name || "Error"}${msg ? ": " + msg : ""})`;
  }

  function releaseStream(s) {
    if (!s) return;
    try {
      s.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
    } catch {}
    if (activeStream === s) activeStream = null;
  }

  async function startRecording({ onDone, onError }) {
    if (isStarting) return false;
    isStarting = true;

    // Release any lingering playback audio first (frees mobile audio focus!)
    stopSequential();
    stopSingleChunk();

    // Ensure any previous recorder/stream is fully stopped before requesting mic
    if (activeRecorder && activeRecorder.state !== "inactive") {
      try { activeRecorder.stop(); } catch {}
      activeRecorder = null;
    }
    if (activeStream) {
      releaseStream(activeStream);
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      isStarting = false;
      onError(
        !window.isSecureContext
          ? "ต้องเปิดผ่าน https:// เท่านั้นจึงจะอัดเสียงได้ครับ"
          : "เบราว์เซอร์นี้ไม่รองรับการอัดเสียง (กรุณาเปิดใน Google Chrome หรือ Safari)"
      );
      return false;
    }

    let myStream = null;
    try {
      myStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      try {
        myStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        isStarting = false;
        onError(explainMicError(err));
        return false;
      }
    }

    try {
      const mimeType = pickMime();
      const myRecorder = createSafeRecorder(myStream, mimeType);
      const localBuf = [];
      const localStartTs = Date.now();
      let finished = false;

      activeStream = myStream;
      activeRecorder = myRecorder;

      myRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) localBuf.push(e.data);
      };
      myRecorder.onerror = (e) => {
        if (finished) return;
        finished = true;
        releaseStream(myStream);
        if (activeRecorder === myRecorder) activeRecorder = null;
        onError(explainMicError(e?.error || new Error("Recorder error")));
      };
      myRecorder.onstop = () => {
        if (finished) return;
        finished = true;
        const finalMime = myRecorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(localBuf, { type: finalMime });
        const durSec = Math.max(0.3, (Date.now() - localStartTs) / 1000);
        releaseStream(myStream);
        if (activeRecorder === myRecorder) activeRecorder = null;
        if (blob.size < 100) {
          onError("ไม่ได้รับเสียงจากไมโครโฟน กรุณาลองกดอัดใหม่อีกครั้งครับ");
          return;
        }
        onDone(blob, durSec);
      };

      try { myRecorder.start(200); } catch { myRecorder.start(); }
      isStarting = false;
      return true;
    } catch (err) {
      isStarting = false;
      releaseStream(myStream);
      onError(explainMicError(err));
      return false;
    }
  }

  function stopRecording() {
    if (activeRecorder && activeRecorder.state !== "inactive") {
      try { activeRecorder.stop(); } catch {}
    } else {
      releaseStream(activeStream);
    }
  }

  // ==================== Single Shared Audio Player (Prevents Mobile Decoder Limit!) ====================
  let singleAudio = null;
  function stopSingleChunk() {
    if (singleAudio) {
      try {
        singleAudio.pause();
        singleAudio.removeAttribute("src");
        singleAudio.load();
      } catch {}
      singleAudio = null;
    }
  }

  function playSingleChunk(dataUrl, onEnd) {
    stopSequential();
    stopSingleChunk();
    const audio = new Audio();
    singleAudio = audio;
    audio.src = dataUrl;
    const finish = () => {
      if (singleAudio === audio) {
        stopSingleChunk();
        if (onEnd) onEnd();
      }
    };
    audio.onended = finish;
    audio.onerror = finish;
    audio.play().catch(finish);
  }

  // ==================== Real Web Audio WAV Merger ====================
  function dataUrlToArrayBuffer(dataUrl) {
    const base64 = dataUrl.split(",")[1];
    const bin = atob(base64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function mixToMono(audioBuffer) {
    const len = audioBuffer.length;
    const out = new Float32Array(len);
    const chCount = audioBuffer.numberOfChannels;
    for (let c = 0; c < chCount; c++) {
      const ch = audioBuffer.getChannelData(c);
      for (let i = 0; i < len; i++) out[i] += ch[i] / chCount;
    }
    let peak = 0;
    for (let i = 0; i < len; i++) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.01 && peak < 0.85) {
      const gain = Math.min(2.5, 0.85 / peak);
      for (let i = 0; i < len; i++) out[i] = Math.max(-1, Math.min(1, out[i] * gain));
    }
    return out;
  }

  function resampleLinear(samples, fromRate, toRate) {
    if (fromRate === toRate) return samples;
    const ratio = fromRate / toRate;
    const newLen = Math.round(samples.length / ratio);
    const out = new Float32Array(newLen);
    for (let i = 0; i < newLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = samples[idx] || 0;
      const s1 = samples[Math.min(samples.length - 1, idx + 1)] || 0;
      out[i] = s0 + (s1 - s0) * frac;
    }
    return out;
  }

  function encodeWav16Mono(samples, sampleRate) {
    const numBytes = samples.length * 2;
    const buf = new ArrayBuffer(44 + numBytes);
    const view = new DataView(buf);
    function writeStr(offset, str) {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    }
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + numBytes, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, numBytes, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
    return new Blob([buf], { type: "audio/wav" });
  }

  async function mergeChunksToWav(chunkRows, gapSec = 0.45) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const targetRate = 22050; // 22.05kHz mono WAV: crisp voice + 50% smaller file size

    try {
      const decodedSegments = [];
      for (const row of chunkRows) {
        const ab = dataUrlToArrayBuffer(row.dataUrl);
        const audioBuf = await ctx.decodeAudioData(ab.slice(0));
        const mono = mixToMono(audioBuf);
        const resampled = resampleLinear(mono, audioBuf.sampleRate, targetRate);
        decodedSegments.push(resampled);
      }

      const gapSamples = Math.round(targetRate * Math.max(0, Number(gapSec) || 0));
      let totalSamples = 0;
      decodedSegments.forEach((seg, i) => {
        totalSamples += seg.length;
        if (i < decodedSegments.length - 1) totalSamples += gapSamples;
      });

      const merged = new Float32Array(totalSamples);
      let cursor = 0;
      decodedSegments.forEach((seg, i) => {
        merged.set(seg, cursor);
        cursor += seg.length;
        if (i < decodedSegments.length - 1) cursor += gapSamples;
      });

      const wavBlob = encodeWav16Mono(merged, targetRate);
      const totalSec = Number((totalSamples / targetRate).toFixed(1));
      return { blob: wavBlob, url: URL.createObjectURL(wavBlob), durationSec: totalSec };
    } finally {
      try { await ctx.close(); } catch {}
    }
  }

  // ==================== Sequential Preview Player ====================
  let seqAudio = null;
  let seqToken = 0;

  function stopSequential() {
    seqToken++;
    if (seqAudio) {
      try {
        seqAudio.pause();
        seqAudio.removeAttribute("src");
        seqAudio.load();
      } catch {}
      seqAudio = null;
    }
  }

  async function playSequential(items, gapMs, onIndex, onFinish) {
    stopSingleChunk();
    stopSequential();
    const myToken = ++seqToken;
    for (const item of items) {
      if (myToken !== seqToken) return;
      if (onIndex) onIndex(item.idx);
      await new Promise((resolve) => {
        seqAudio = new Audio(item.row.dataUrl);
        seqAudio.onended = resolve;
        seqAudio.onerror = resolve;
        seqAudio.play().catch(resolve);
      });
      if (seqAudio) {
        try { seqAudio.removeAttribute("src"); seqAudio.load(); } catch {}
        seqAudio = null;
      }
      if (myToken !== seqToken) return;
      if (gapMs > 0) {
        await new Promise((r) => setTimeout(r, gapMs));
      }
    }
    seqAudio = null;
    if (myToken === seqToken && onFinish) onFinish();
  }

  window.VoiceMerger = {
    chunkKey,
    loadAllChunks,
    saveChunk,
    deleteChunk,
    clearLessonChunks,
    startRecording,
    stopRecording,
    playSingleChunk,
    stopSingleChunk,
    mergeChunksToWav,
    playSequential,
    stopSequential,
  };
})();
