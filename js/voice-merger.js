// Voice Chunk Recorder + IndexedDB Persistence + Real Web Audio WAV Merger
// Allows recording each paragraph/chunk separately, fixing any chunk, playing sequentially,
// and stitching all recorded chunks into 1 downloadable studio .wav file!
(function () {
  const DB_NAME = "mm_speaking_my_voice_v1";
  const STORE = "chunks";

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "key" }); // `${lessonId}__${idx}`
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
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
      for (let i = 0; i < totalCount + 10; i++) {
        store.delete(chunkKey(lessonId, i));
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  // ==================== MediaRecorder ====================
  let recorder = null;
  let stream = null;
  let chunksBuf = [];
  let startTs = 0;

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
      attempts.push({ mimeType, audioBitsPerSecond: 64000 });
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
      return "ไมโครโฟนถูกแอปอื่นใช้งานอยู่ กรุณาปิดแอปอื่นที่ใช้ไมค์แล้วลองใหม่ครับ";
    }
    return `เปิดไมโครโฟนไม่สำเร็จ (${name || "Error"}${msg ? ": " + msg : ""})`;
  }

  async function startRecording({ onDone, onError }) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError(
        !window.isSecureContext
          ? "ต้องเปิดผ่าน https:// เท่านั้นจึงจะอัดเสียงได้ครับ"
          : "เบราว์เซอร์นี้ไม่รองรับการอัดเสียง (กรุณาเปิดใน Google Chrome หรือ Safari)"
      );
      return false;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        cleanupStream();
        onError(explainMicError(err));
        return false;
      }
    }

    try {
      const mimeType = pickMime();
      recorder = createSafeRecorder(stream, mimeType);
      chunksBuf = [];
      startTs = Date.now();

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksBuf.push(e.data);
      };
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksBuf, { type: finalMime });
        const durSec = Math.max(0.3, (Date.now() - startTs) / 1000);
        cleanupStream();
        onDone(blob, durSec);
      };
      try { recorder.start(150); } catch { recorder.start(); }
      return true;
    } catch (err) {
      cleanupStream();
      onError(explainMicError(err));
      return false;
    }
  }

  function stopRecording() {
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch {}
    } else {
      cleanupStream();
    }
  }

  function cleanupStream() {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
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
    // Gentle peak normalization so every recorded chunk has balanced loudness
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
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // byte rate
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // bits per sample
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
    const targetRate = 44100;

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
      try { seqAudio.pause(); seqAudio.currentTime = 0; } catch {}
      seqAudio = null;
    }
  }

  async function playSequential(items, gapMs, onIndex, onFinish) {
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
    mergeChunksToWav,
    playSequential,
    stopSequential,
  };
})();
