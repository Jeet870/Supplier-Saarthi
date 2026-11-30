/**
 * Supplier Saarthi - Client Application Logic (Person C - Day 3)
 * Voice Recording, Transcription, Extraction, Photo Attachment,
 * Compound Records, Dynamic Confirmation & Offline Safety.
 */

(function () {
  'use strict';

  // ==========================================
  // 1. STATE & STORAGE MANAGEMENT
  // ==========================================
  const State = {
    recorder: null,
    audioChunks: [],
    audioBlob: null,
    isRecording: false,
    recordingTimerInterval: null,
    recordingSeconds: 0,
    currentKind: 'delivery', // 'delivery' or 'promise'
    currentRecord: null,
    readbackText: '',
    spokenText: '', // Devanagari twin of the read-back, for the Hindi voice
    flowMode: false, // true while the owner is using Wispr Flow hands-free
    selectedMimeType: 'audio/webm',
    attachedPhotos: [], // Array of uploaded image URLs
    pendingUploads: 0,  // Active photo upload counter
    additionalRecords: [], // Secondary records from compound utterances
  };

  // Keys for persistent storage (maintains backward compatibility with Day 1/2 keys)
  const STORAGE_KEY_CURRENT = 'saarthi_current_record';
  const STORAGE_KEY_READBACK = 'saarthi_readback_text';
  const STORAGE_KEY_SPOKEN = 'saarthi_spoken_text';
  const STORAGE_KEY_OFFLINE = 'saarthi_offline_drafts';

  function saveCurrentDraft(record, readback, spoken) {
    State.currentRecord = record;
    State.readbackText = readback || '';
    State.spokenText = spoken || '';
    try {
      sessionStorage.setItem(STORAGE_KEY_SPOKEN, State.spokenText);
      sessionStorage.setItem(STORAGE_KEY_CURRENT, JSON.stringify(record));
      sessionStorage.setItem(STORAGE_KEY_READBACK, State.readbackText);
    } catch (e) {
      console.warn('SessionStorage write error:', e);
    }
  }

  function loadCurrentDraft() {
    try {
      const rec = sessionStorage.getItem(STORAGE_KEY_CURRENT) || sessionStorage.getItem('munshi_current_record');
      const readback = sessionStorage.getItem(STORAGE_KEY_READBACK) || sessionStorage.getItem('munshi_readback_text');
      if (rec) {
        State.currentRecord = JSON.parse(rec);
        State.readbackText = readback || '';
        State.spokenText = sessionStorage.getItem(STORAGE_KEY_SPOKEN) || '';
        if (State.currentRecord.photos && Array.isArray(State.currentRecord.photos)) {
          State.attachedPhotos = [...State.currentRecord.photos];
        }
        return State.currentRecord;
      }
    } catch (e) {
      console.warn('SessionStorage read error:', e);
    }
    return null;
  }

  function clearCurrentDraft() {
    State.currentRecord = null;
    State.readbackText = '';
    State.spokenText = '';
    State.attachedPhotos = [];
    State.additionalRecords = [];
    try {
      sessionStorage.removeItem(STORAGE_KEY_CURRENT);
      sessionStorage.removeItem(STORAGE_KEY_READBACK);
      sessionStorage.removeItem(STORAGE_KEY_SPOKEN);
      sessionStorage.removeItem('munshi_current_record');
      sessionStorage.removeItem('munshi_readback_text');
    } catch (e) {}
  }

  function saveOfflineDraft(record) {
    try {
      const drafts = JSON.parse(
        localStorage.getItem(STORAGE_KEY_OFFLINE) || localStorage.getItem('munshi_offline_drafts') || '[]'
      );
      record.saved_locally_at = new Date().toISOString();
      record.offline = true;
      drafts.push(record);
      localStorage.setItem(STORAGE_KEY_OFFLINE, JSON.stringify(drafts));
      updateOfflineBanner();
    } catch (e) {
      console.error('Failed to save offline draft:', e);
    }
  }

  // ==========================================
  // 2. AUDIO RECORDER (MediaRecorder API)
  // ==========================================
  function getSupportedMimeType() {
    const types = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
      'audio/wav',
    ];
    for (const t of types) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(t)) {
        return t;
      }
    }
    return '';
  }

  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function startTimer(timerEl) {
    State.recordingSeconds = 0;
    if (timerEl) {
      timerEl.textContent = '00:00';
      timerEl.style.display = 'inline-block';
    }
    if (State.recordingTimerInterval) {
      clearInterval(State.recordingTimerInterval);
    }
    State.recordingTimerInterval = setInterval(() => {
      State.recordingSeconds++;
      if (timerEl) {
        timerEl.textContent = formatTime(State.recordingSeconds);
      }
    }, 1000);
  }

  function stopTimer(timerEl) {
    if (State.recordingTimerInterval) {
      clearInterval(State.recordingTimerInterval);
      State.recordingTimerInterval = null;
    }
    if (timerEl) {
      timerEl.style.display = 'none';
      timerEl.textContent = '00:00';
    }
  }

  async function startRecording(onStart, onStopCallback, onError, timerEl) {
    if (State.isRecording) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError('Aapka browser voice recording support nahi karta. Kripya Chrome ya Safari use karein.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      State.selectedMimeType = getSupportedMimeType();
      const options = State.selectedMimeType ? { mimeType: State.selectedMimeType } : {};

      State.recorder = new MediaRecorder(stream, options);
      State.audioChunks = [];

      State.recorder.ondataavailable = function (e) {
        if (e.data && e.data.size > 0) {
          State.audioChunks.push(e.data);
        }
      };

      State.recorder.onstop = function () {
        stream.getTracks().forEach((track) => track.stop());
        stopTimer(timerEl);

        const type = State.selectedMimeType || (State.audioChunks[0] ? State.audioChunks[0].type : 'audio/webm');
        State.audioBlob = new Blob(State.audioChunks, { type: type });
        State.isRecording = false;

        if (State.audioBlob.size < 100) {
          onError('Recording bahut choti thi ya awaaz nahi aayi. Dobara tap karein.');
          return;
        }

        onStopCallback(State.audioBlob);
      };

      State.recorder.onerror = function (e) {
        stream.getTracks().forEach((track) => track.stop());
        stopTimer(timerEl);
        State.isRecording = false;
        onError('Recorder error: ' + (e.error ? e.error.message : 'Unknown error'));
      };

      State.recorder.start(250);
      State.isRecording = true;
      startTimer(timerEl);
      if (onStart) onStart();
    } catch (err) {
      State.isRecording = false;
      stopTimer(timerEl);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        onError('Microphone permission blocked hai. Browser settings mein jakar Microphone "Allow" karein.');
      } else if (err.name === 'NotFoundError') {
        onError('Koi microphone nahi mila.');
      } else {
        onError('Microphone start nahi ho saka: ' + err.message);
      }
    }
  }

  function stopRecording() {
    if (State.recorder && State.recorder.state !== 'inactive') {
      State.recorder.stop();
    }
  }

  // ==========================================
  // 3. API CALLS: TRANSCRIBE, EXTRACT, SAVE, PHOTO
  // ==========================================
  async function apiTranscribe(audioBlob) {
    const formData = new FormData();
    const mime = (State.selectedMimeType || audioBlob.type || '').toLowerCase();
    const ext = mime.includes('ogg')
      ? '.ogg'
      : mime.includes('mp4')
      ? '.m4a'
      : mime.includes('wav')
      ? '.wav'
      : '.webm';

    // Must strictly use field name 'audio'
    formData.append('audio', audioBlob, 'speech' + ext);

    const response = await fetch('/api/transcribe', {
      method: 'POST',
      body: formData,
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Transcription failed (HTTP ' + response.status + ')');
    }
    return data.text;
  }

  async function apiExtract(transcriptText, kind) {
    const payload = {
      text: transcriptText,
      kind: kind || State.currentKind || 'delivery',
    };

    const response = await fetch('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Extraction failed (HTTP ' + response.status + ')');
    }
    return data;
  }

  async function apiSaveRecord(record) {
    const response = await fetch('/api/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });

    const data = await response.json();
    if (!response.ok) {
      const errMsg = (data.detail && data.detail.error) || data.error || 'Server error';
      throw new Error(errMsg);
    }
    return data;
  }

  // Photo upload targeting POST /api/photos with field name 'file'
  async function apiUploadPhoto(file) {
    const formData = new FormData();
    formData.append('file', file, file.name || 'photo.jpg');

    // Note: Do NOT set Content-Type header manually; browser will set boundary automatically
    const response = await fetch('/api/photos', {
      method: 'POST',
      body: formData,
    });

    const data = await response.json();
    if (!response.ok) {
      const errMsg = (data.detail && data.detail.error) || data.error || 'Photo upload failed';
      throw new Error(errMsg);
    }
    return data.url;
  }

  // ==========================================
  // 4. TTS READ-BACK (Spoken audio)
  // ==========================================
  let currentAudio = null;
  let speakId = 0; // every new speak call cancels the one before it

  function stopSpeaking() {
    speakId++;
    if (currentAudio) {
      try { currentAudio.pause(); } catch (e) {}
      currentAudio = null;
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }

  // Backup voice: the browser's own. Only used when the server voice fails (offline, rate limit...).
  function speakWithBrowserVoice(text) {
    return new Promise((resolve) => {
      if (!window.speechSynthesis) return resolve();
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'hi-IN';
        utterance.rate = 0.95;
        const hiVoice = window.speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith('hi'));
        if (hiVoice) utterance.voice = hiVoice;
        utterance.onend = resolve;
        utterance.onerror = resolve;
        window.speechSynthesis.speak(utterance);
        setTimeout(resolve, 25000); // never hang the screen
      } catch (e) {
        resolve();
      }
    });
  }

  // Speaks the text in Hindi. Returns a Promise<boolean>: true when it was spoken to the end,
  // false when something else started speaking meanwhile (so callers do not carry on).
  async function speakSentence(text) {
    if (!text || typeof text !== 'string') return false;
    const clean = text.trim();
    if (!clean) return false;

    stopSpeaking();
    const myId = speakId;

    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean }),
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const url = URL.createObjectURL(await response.blob());
      if (myId !== speakId) { URL.revokeObjectURL(url); return false; }
      const audio = new Audio(url);
      currentAudio = audio;
      await audio.play();
      await new Promise((resolve) => {
        audio.onended = resolve;
        audio.onerror = resolve;
        audio.onpause = resolve;
      });
      URL.revokeObjectURL(url);
      return myId === speakId;
    } catch (e) {
      console.warn('Hindi voice from the server failed, using the browser voice:', e);
    }

    if (myId !== speakId) return false;
    await speakWithBrowserVoice(clean);
    return myId === speakId;
  }

  // ==========================================
  // 4b. WISPR FLOW HANDS-FREE LISTENING
  // Flow types what the owner says into whichever text box has focus. A small helper on the
  // laptop (scripts/flow_helper.py) presses Flow's hands-free key for us, so this page can START
  // and STOP Flow by itself. It stops when the owner goes quiet.
  // If the helper is not running, the mic button works exactly as before (Groq Whisper).
  // ==========================================
  const FLOW_HELPER = 'http://localhost:8765';
  const FLOW_SILENCE_MS = 1800;     // quiet time after the last word, then we stop Flow
  const FLOW_NO_SPEECH_MS = 9000;   // nobody spoke at all, give up
  const FLOW_MAX_MS = 45000;        // safety limit for one dictation
  const FLOW_PASTE_WAIT_MS = 9000;  // how long we wait for Flow to type the text after stopping

  const FlowVoice = {
    busy: false,
    cancelled: false,
    stoppedByUser: false,
    _ok: null,
    _checkedAt: 0,

    async isAvailable() {
      if (this._ok !== null && Date.now() - this._checkedAt < 15000) return this._ok;
      try {
        const r = await fetch(FLOW_HELPER + '/ping', { signal: AbortSignal.timeout(250) });
        if (!r.ok) {
          this._ok = false;
        } else {
          const data = await r.json();
          this._ok = Boolean(data && data.ok === true && 'flow_on' in data);
        }
      } catch (e) {
        this._ok = false;
      }
      this._checkedAt = Date.now();
      return this._ok;
    },

    stop() {
      if (this.busy) this.stoppedByUser = true;
    },

    cancel() {
      if (this.busy) this.cancelled = true;
    },

    async _post(path) {
      try { await fetch(FLOW_HELPER + path, { method: 'POST' }); } catch (e) {}
    },

    // Starts Flow, waits for the owner to speak and then go quiet, stops Flow, and returns the text
    // that Flow typed into inputEl ('' if nothing was heard).
    async listen(inputEl, opts = {}) {
      const silenceMs = opts.silenceMs || FLOW_SILENCE_MS;
      const noSpeechMs = opts.noSpeechMs || FLOW_NO_SPEECH_MS;
      this.busy = true;
      this.cancelled = false;
      this.stoppedByUser = false;

      inputEl.value = '';
      inputEl.focus();
      // Flow types into the focused box, so keep focus here while we listen.
      const keepFocus = () => { if (!this.cancelled) setTimeout(() => inputEl.focus(), 0); };
      inputEl.addEventListener('blur', keepFocus);

      let stream = null;
      let audioCtx = null;
      let flowStarted = false;
      let backupRecorder = null;
      const backupChunks = [];
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        try {
          const mime = getSupportedMimeType();
          backupRecorder = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
          backupRecorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) backupChunks.push(e.data);
          };
          backupRecorder.start(250);
        } catch (recErr) {
          backupRecorder = null;
        }
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        audioCtx.createMediaStreamSource(stream).connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        const level = () => {
          analyser.getFloatTimeDomainData(samples);
          let sum = 0;
          for (const v of samples) sum += v * v;
          return Math.sqrt(sum / samples.length);
        };
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

        // 1) Listen to the room for 0.8 s, so shop noise is not mistaken for speech.
        let total = 0;
        let count = 0;
        for (const t0 = performance.now(); performance.now() - t0 < 800; count++) {
          total += level();
          await sleep(50);
        }
        const threshold = Math.max(0.02, (total / Math.max(count, 1)) * 3);

        // 2) Start Flow, then wait for speech, then for quiet.
        await this._post('/start');
        flowStarted = true;
        if (opts.onListening) opts.onListening();
        const startedAt = performance.now();
        let heard = false;
        let lastVoice = startedAt;
        while (!this.cancelled && !this.stoppedByUser) {
          await sleep(50);
          const now = performance.now();
          if (level() > threshold) { heard = true; lastVoice = now; }
          if (heard && now - lastVoice > silenceMs) break;
          if (!heard && now - startedAt > noSpeechMs) break;
          if (now - startedAt > FLOW_MAX_MS) break;
        }

        // 3) Stop Flow. It now types the text into the box.
        await this._post('/stop');
        flowStarted = false;
        const stopBackupRecorder = () =>
          new Promise((resolve) => {
            if (!backupRecorder || backupRecorder.state === 'inactive') return resolve(null);
            backupRecorder.onstop = () => {
              const type = backupChunks[0] ? backupChunks[0].type : 'audio/webm';
              resolve(new Blob(backupChunks, { type }));
            };
            backupRecorder.stop();
          });

        if (this.cancelled) {
          await stopBackupRecorder();
          return '';
        }

        let flowText = '';
        if (heard || this.stoppedByUser) {
          if (opts.onProcessing) opts.onProcessing();
          // 4) Wait for the text to arrive and settle.
          flowText = await new Promise((resolve) => {
            let quietTimer = null;
            let giveUp = null;
            const finish = () => {
              clearTimeout(quietTimer);
              clearTimeout(giveUp);
              inputEl.removeEventListener('input', onInput);
              resolve(inputEl.value.trim());
            };
            const onInput = () => {
              clearTimeout(quietTimer);
              quietTimer = setTimeout(finish, 400);
            };
            giveUp = setTimeout(finish, FLOW_PASTE_WAIT_MS);
            inputEl.addEventListener('input', onInput);
            if (inputEl.value.trim()) onInput();
          });
        }

        const backupBlob = await stopBackupRecorder();
        if (flowText) return flowText;
        if (backupBlob && backupBlob.size >= 100) {
          if (opts.onProcessing) opts.onProcessing();
          try {
            return (await apiTranscribe(backupBlob)) || '';
          } catch (whisperErr) {
            console.warn('Whisper fallback failed:', whisperErr);
          }
        }
        return '';
      } catch (err) {
        console.warn('Flow listening failed:', err);
        return '';
      } finally {
        inputEl.removeEventListener('blur', keepFocus);
        if (flowStarted) await this._post('/stop');
        if (stream) stream.getTracks().forEach((tr) => tr.stop());
        if (audioCtx) { try { audioCtx.close(); } catch (e) {} }
        this.busy = false;
      }
    },
  };

  // Flow often adds "ho gaya" at the end when the owner signs off. Remove it before we use the text.
  function cleanDictation(text) {
    return (text || '').replace(/\s*(ho gaya|हो गया)[\s.!।]*$/i, '').trim();
  }

  // "haan" / "nahi" in Roman or Devanagari, with Flow's capital letters and full stops ignored.
  function parseYesNo(raw) {
    const t = (raw || '').toLowerCase().replace(/[^\p{L}\p{M}\s]/gu, '').replace(/\s+/g, ' ').trim();
    if (!t) return 'unclear';
    const yes = ['haan', 'han', 'ha', 'haa', 'yes', 'yeah', 'ji haan', 'theek hai', 'thik hai', 'sahi hai', 'sahi', 'ok', 'okay', 'हाँ', 'हां', 'हा', 'जी हाँ', 'जी हां', 'ठीक है', 'सही है', 'सही'];
    const no = ['nahi', 'nahin', 'nahi hai', 'no', 'nope', 'na', 'galat', 'galat hai', 'नहीं', 'नही', 'ना', 'गलत', 'गलत है'];
    const matches = (list) => list.some((w) => t === w || t.startsWith(w + ' '));
    if (matches(yes)) return 'yes';
    if (matches(no)) return 'no';
    return 'unclear';
  }

  // Delivery Check / Promise Note: tap once, speak, stop talking. No more taps.
  async function flowCapture({ kind, micBtn, micStatus, transcriptBox, textFallback, container }) {
    State.flowMode = true;
    const idleText = micStatus ? micStatus.innerText : '';
    micBtn.classList.add('recording');
    if (micStatus) micStatus.innerText = '⏳ Flow shuru ho raha hai...';

    const heard = await FlowVoice.listen(textFallback, {
      onListening() {
        if (micStatus) micStatus.innerText = '🔴 Sun raha hoon... boliye, ruk jaane par apne aap ruk jayega';
        if (transcriptBox)
          transcriptBox.innerHTML = '<span style="color:var(--danger); font-weight:600;">Listening... (Boliye)</span>';
      },
      onProcessing() {
        if (micStatus) micStatus.innerText = '⏳ Flow text likh raha hai...';
      },
    });
    micBtn.classList.remove('recording');

    const text = cleanDictation(heard);
    if (!text) {
      if (micStatus) micStatus.innerText = idleText || 'Tap karein aur bolna shuru karein';
      if (transcriptBox)
        transcriptBox.innerHTML = '<span style="color:var(--danger); font-weight:600;">Kuch sunai nahi diya. Dobara tap karein.</span>';
      return;
    }

    textFallback.value = text;
    if (transcriptBox) transcriptBox.innerText = `"${text}"`;
    if (micStatus) micStatus.innerText = '⏳ Samajh raha hoon...';
    showBookLoader(container, 'Samajh raha hoon...');
    const loaderStartedAt = Date.now();
    try {
      const extracted = await apiExtract(text, kind);
      await waitMinLoader(loaderStartedAt);
      if (micStatus) micStatus.innerText = '✅ Samajh gaya! Neeche confirm karein.';
      renderConfirmationCard(container, extracted);
      container.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      hideBookLoader(container);
      if (micStatus) micStatus.innerText = idleText || 'Tap karein aur bolna shuru karein';
      if (transcriptBox)
        transcriptBox.innerHTML = `<span style="color:var(--danger); font-weight:600;">Error: ${escapeHtml(err.message)}</span>`;
    }
  }

  function buildBookLoaderHtml(message, small) {
    const wrapCls = small ? 'saarthi-book-loader-wrap saarthi-book-loader-wrap--sm' : 'saarthi-book-loader-wrap';
    return `
      <!-- From Uiverse.io by anand_4957 - https://uiverse.io/anand_4957/hungry-squid-53 | MIT License, Copyright (c) anand_4957 (Anand Kotadiya) -->
      <div class="box-card" style="text-align: center; padding: ${small ? '12px' : '28px 20px'};">
        <div class="${wrapCls}" aria-label="Loading">
          <div class="saarthi-book">
            <div class="saarthi-book__pg-shadow"></div>
            <div class="saarthi-book__pg"></div>
            <div class="saarthi-book__pg saarthi-book__pg--2"></div>
            <div class="saarthi-book__pg saarthi-book__pg--3"></div>
            <div class="saarthi-book__pg saarthi-book__pg--4"></div>
            <div class="saarthi-book__pg saarthi-book__pg--5"></div>
          </div>
        </div>
        <div style="font-size: 15px; font-weight: 700; color: var(--text-main);">${escapeHtml(message || 'Loading...')}</div>
      </div>
    `;
  }
  window.SaarthiBookLoaderHtml = buildBookLoaderHtml;

  function showBookLoader(container, message) {
    if (!container) return;
    container.style.display = 'block';
    container.innerHTML = buildBookLoaderHtml(message, false);
  }

  function hideBookLoader(container) {
    if (!container) return;
    container.style.display = 'none';
    container.innerHTML = '';
  }

  function waitMinLoader(startedAt, minMs = 1000) {
    const elapsed = Date.now() - startedAt;
    const remaining = minMs - elapsed;
    if (remaining <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, remaining));
  }
  window.SaarthiWaitMinLoader = waitMinLoader;

  // One tap on the mic runs Flow when the helper is there. Otherwise the old Whisper mic runs.
  function enableFlowOnMic(micBtn, args) {
    const whisperHandler = micBtn.onclick;
    micBtn.onclick = async function (ev) {
      if (FlowVoice.busy) {            // tapping again while listening stops and transcribes
        FlowVoice.stop();
        return;
      }
      if (!State.isRecording && (await FlowVoice.isAvailable())) {
        flowCapture(args);
        return;
      }
      State.flowMode = false;
      whisperHandler.call(this, ev);
    };
  }

  // After the read-back, listen for "haan" / "nahi" so the owner never touches the screen.
  async function voiceConfirm(container, tries = 0) {
    if (!State.flowMode || !(await FlowVoice.isAvailable())) return;
    const card = container.querySelector('#editable-record-card-0');
    const haanBtn = container.querySelector('#btn-confirm-haan-0');
    const group = card ? card.querySelector('.confirm-btn-group') : null;
    if (!card || !haanBtn || !group || haanBtn.disabled) return;

    let box = container.querySelector('#voice-confirm-input');
    let status = container.querySelector('#voice-confirm-status');
    if (!box) {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'margin-top:14px;padding:10px 12px;border-radius:10px;background:#f0fdf4;border:1px solid #bbf7d0;';
      wrap.innerHTML =
        '<div id="voice-confirm-status" style="font-size:13px;font-weight:700;color:#166534;"></div>' +
        '<input type="text" id="voice-confirm-input" class="form-input" style="margin-top:6px;" placeholder="Flow yahan likhega...">';
      group.insertAdjacentElement('beforebegin', wrap);
      box = wrap.querySelector('#voice-confirm-input');
      status = wrap.querySelector('#voice-confirm-status');
    }

    status.textContent = '🔴 Sun raha hoon... boliye "haan" ya "nahi"';
    const heard = await FlowVoice.listen(box, {
      silenceMs: 1200,
      onProcessing() { status.textContent = '⏳ Flow text likh raha hai...'; },
    });
    if (FlowVoice.cancelled || !document.body.contains(box)) return; // the owner took over, or it was saved

    const answer = parseYesNo(cleanDictation(heard));
    if (answer === 'yes') {
      status.textContent = '✅ Haan suna. Save kar raha hoon...';
      haanBtn.click();
    } else if (answer === 'no') {
      status.textContent = 'Theek hai. Neeche se sudhaar karein.';
      await speakSentence('ठीक है, नीचे से सुधार कर लीजिए।');
      handleRecordEdit(container, 0);
    } else if (tries < 2) {
      status.textContent = 'Samajh nahi aaya, dobara boliye.';
      if (await speakSentence('समझ नहीं आया। हाँ या नहीं बोलिए।')) voiceConfirm(container, tries + 1);
    } else {
      status.textContent = 'Neeche ke button se confirm karein.';
    }
  }

  // ==========================================
  // 5. PHOTO ATTACHMENT & PREVIEW HANDLERS (Task 3C-2)
  // ==========================================
  function setupPhotoAttachment() {
    const photoInput = document.getElementById('delivery-photo-input');
    const triggerBtn = document.getElementById('btn-trigger-photo');
    const statusDiv = document.getElementById('photo-upload-status');
    const previewsDiv = document.getElementById('photo-previews-container');

    if (!photoInput || !triggerBtn) return;

    triggerBtn.onclick = function () {
      photoInput.click();
    };

    photoInput.onchange = async function () {
      const file = photoInput.files && photoInput.files[0];
      if (!file) return;

      // Reset input value so same file can be re-selected if removed
      photoInput.value = '';

      if (statusDiv) {
        statusDiv.style.display = 'flex';
        statusDiv.className = 'photo-upload-status uploading';
        statusDiv.innerHTML = '<span>⏳ Photo upload ho rahi hai...</span>';
      }

      State.pendingUploads++;

      try {
        const photoUrl = await apiUploadPhoto(file);
        State.attachedPhotos.push(photoUrl);

        if (State.currentRecord) {
          State.currentRecord.photos = [...State.attachedPhotos];
        }

        if (statusDiv) {
          statusDiv.style.display = 'none';
        }

        renderPhotoPreviews(previewsDiv);
        refreshConfirmationPhotos();
      } catch (err) {
        console.warn('Photo upload error:', err);
        if (statusDiv) {
          statusDiv.style.display = 'block';
          statusDiv.className = 'photo-upload-status error';
          statusDiv.innerHTML = `
            <div style="font-size: 13px; font-weight: 700;">⚠️ Photo upload nahi ho payi: ${escapeHtml(err.message)}</div>
            <div style="display: flex; gap: 8px; margin-top: 6px;">
              <button type="button" class="btn-action-galat" style="padding: 4px 10px; font-size: 12px;" onclick="document.getElementById('delivery-photo-input').click()">🔄 Retry</button>
              <button type="button" class="btn-action-galat" style="padding: 4px 10px; font-size: 12px;" onclick="document.getElementById('photo-upload-status').style.display='none'">Photo ke Bina Save Karein</button>
            </div>
          `;
        }
      } finally {
        State.pendingUploads = Math.max(0, State.pendingUploads - 1);
      }
    };
  }

  function renderPhotoPreviews(container) {
    if (!container) return;
    if (State.attachedPhotos.length === 0) {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    container.style.display = 'flex';
    container.innerHTML = State.attachedPhotos
      .map(
        (url, idx) => `
        <div class="photo-preview-card" data-photo-idx="${idx}">
          <img src="${escapeHtml(url)}" class="photo-preview-img" alt="Attached evidence" onclick="openPhotoLightbox('${escapeHtml(url)}')">
          <button type="button" class="photo-remove-btn" title="Photo hatayein" onclick="SupplierSaarthiApp.removePhoto(${idx})">×</button>
        </div>
      `
      )
      .join('');
  }

  function removePhoto(idx) {
    if (idx >= 0 && idx < State.attachedPhotos.length) {
      State.attachedPhotos.splice(idx, 1);
      if (State.currentRecord) {
        State.currentRecord.photos = [...State.attachedPhotos];
      }
      const previewsDiv = document.getElementById('photo-previews-container');
      renderPhotoPreviews(previewsDiv);
      refreshConfirmationPhotos();
    }
  }

  function refreshConfirmationPhotos() {
    const confPhotoArea = document.getElementById('confirm-photo-thumbnails');
    if (confPhotoArea) {
      if (State.attachedPhotos.length === 0) {
        confPhotoArea.style.display = 'none';
        confPhotoArea.innerHTML = '';
      } else {
        confPhotoArea.style.display = 'block';
        confPhotoArea.innerHTML = `
          <div style="font-size: 12px; font-weight: 700; color: var(--slate-600); margin-bottom: 6px;">
            📸 Attached Bill/Evidence Photos (${State.attachedPhotos.length}):
          </div>
          <div class="photo-previews-grid">
            ${State.attachedPhotos
              .map(
                (url, idx) => `
                <div class="photo-preview-card">
                  <img src="${escapeHtml(url)}" class="photo-preview-img" alt="Attached photo" onclick="openPhotoLightbox('${escapeHtml(url)}')">
                  <button type="button" class="photo-remove-btn" title="Photo hatayein" onclick="SupplierSaarthiApp.removePhoto(${idx})">×</button>
                </div>
              `
              )
              .join('')}
          </div>
        `;
      }
    }
  }

  // ==========================================
  // 6. CONFIRMATION CARD BUILDER & RENDERER
  // ==========================================
  function renderConfirmationCard(container, data, options = {}) {
    if (!container) return;
    const record = data.record || data;
    const readback = data.readback_text || State.readbackText || '';
    const spoken = data.readback_spoken || State.spokenText || readback;
    const clarification = data.clarification || null;
    const additional = data.additional || [];

    State.additionalRecords = additional;
    saveCurrentDraft(record, readback, data.readback_spoken || '');

    let html = '';

    // Check if this is a compound multi-record utterance (Task 2 Requirement)
    if (additional && additional.length > 0) {
      html += `
        <div class="compound-records-header">
          <div class="compound-records-title">
            <span>📦 + 🤝</span>
            <span>Do Alag Records Pehchane Gaye (Compound Statement)</span>
          </div>
          <div class="compound-records-subtitle">
            Aapke bolne mein Delivery Discrepancy aur Supplier Promise dono hain. Dono ko neeche alag-alag verify karke save karein.
          </div>
        </div>
      `;
    }

    // Clarification Banner if any
    if (clarification) {
      html += `
        <div class="box-card clarification-card" style="border-left: 4px solid var(--warning); background: var(--warning-light); margin-bottom: 16px; padding: 14px 16px;">
          <div style="font-weight: 700; color: #b45309; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">
            <span>❓</span>
            <span>Clarification Zaroori Hai:</span>
          </div>
          <div style="font-size: 13px; color: #78350f; line-height: 1.4;">${escapeHtml(clarification)}</div>
        </div>
      `;
    }

    // Spoken Readback box (only when readback is available and no open clarification question exists)
    if (readback) {
      html += `
        <div class="box-card" style="border-left: 4px solid var(--primary); background: #f0f7ff; margin-bottom: 16px; padding: 14px 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <div style="font-size: 13px; font-weight: 700; color: var(--primary); display: flex; align-items: center; gap: 6px;">
              <span>🗣️</span>
              <span>Bolkar Sunaya Ja Raha Hai (Audio Readback):</span>
            </div>
            <button type="button" id="btn-replay-tts" style="background: none; border: none; font-size: 16px; cursor: pointer; padding: 4px 8px; border-radius: 6px; font-weight: 700; color: var(--primary);" title="Dobara sunein">🔊 Replay</button>
          </div>
          <div id="readback-display" style="background: #ffffff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 10px 12px; font-weight: 600; font-size: 14px; color: #1e3a8a; line-height: 1.5;">
            "${escapeHtml(readback)}"
          </div>
        </div>
      `;
    }

    // Render Primary Record Card
    html += renderSingleRecordFormHtml(record, 0, additional.length > 0 ? 'Record 1: Delivery Check' : null);

    // If additional records exist (Compound statement), render secondary record cards
    if (additional && additional.length > 0) {
      additional.forEach((addlItem, addlIdx) => {
        const addlRec = addlItem.record || addlItem;
        const addlReadback = addlItem.readback_text || '';
        html += `
          <div style="margin-top: 20px;">
            ${renderSingleRecordFormHtml(addlRec, addlIdx + 1, `Record ${addlIdx + 2}: ${addlItem.kind === 'promise' ? 'Supplier Promise' : 'Delivery Discrepancy'}`)}
          </div>
        `;
      });
    }

    container.innerHTML = html;
    container.style.display = 'block';

    // Hook events
    const btnReplay = container.querySelector('#btn-replay-tts');
    if (btnReplay && readback) {
      btnReplay.onclick = () => speakSentence(spoken);
      speakSentence(spoken).then((finished) => {
        if (finished && State.flowMode && additional.length === 0 && !clarification) voiceConfirm(container);
      });
    }

    // Bind primary Haan / Galat
    const btnHaan0 = container.querySelector('#btn-confirm-haan-0');
    if (btnHaan0) {
      btnHaan0.onclick = () => handleRecordSave(container, 0, record);
    }

    const btnGalat0 = container.querySelector('#btn-confirm-galat-0');
    if (btnGalat0) {
      btnGalat0.onclick = () => handleRecordEdit(container, 0);
    }

    // Bind additional Haan / Galat
    if (additional && additional.length > 0) {
      additional.forEach((addlItem, addlIdx) => {
        const idx = addlIdx + 1;
        const addlRec = addlItem.record || addlItem;
        const btnHaanN = container.querySelector(`#btn-confirm-haan-${idx}`);
        if (btnHaanN) {
          btnHaanN.onclick = () => handleRecordSave(container, idx, addlRec);
        }
        const btnGalatN = container.querySelector(`#btn-confirm-galat-${idx}`);
        if (btnGalatN) {
          btnGalatN.onclick = () => handleRecordEdit(container, idx);
        }
      });
    }

    // Render attached photos in the confirmation card if any
    refreshConfirmationPhotos();
  }

  function renderSingleRecordFormHtml(record, cardIdx, titleOverride) {
    const isDelivery = record.record_type === 'DELIVERY_DISCREPANCY';

    let formHtml = `
      <div class="box-card editable-record-card" id="editable-record-card-${cardIdx}" style="padding: 18px; border-left: 4px solid ${isDelivery ? 'var(--danger)' : 'var(--success)'};">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid var(--border);">
          <div class="box-title" style="margin-bottom: 0;">
            ${titleOverride ? escapeHtml(titleOverride) : '📝 Record Details (Editable)'}
          </div>
          <span style="font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px; ${isDelivery ? 'background: #fee2e2; color: #dc2626; border: 1px solid #fecaca;' : 'background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0;'}">
            ${isDelivery ? 'DELIVERY CHECK' : 'PROMISE NOTE'}
          </span>
        </div>

        <!-- Supplier Selector -->
        <div class="form-group" style="margin-bottom: 14px;">
          <label class="form-label">Vyapari (Supplier):</label>
          <select id="confirm-supplier-id-${cardIdx}" class="form-select">
            <option value="">-- Vyapari Chunein --</option>
            <option value="1" ${record.supplier_id === 1 ? 'selected' : ''}>Sharma Distributors</option>
            <option value="2" ${record.supplier_id === 2 ? 'selected' : ''}>Gupta Wholesale</option>
            <option value="3" ${record.supplier_id === 3 ? 'selected' : ''}>Balaji Traders</option>
            <option value="4" ${record.supplier_id === 4 ? 'selected' : ''}>Kumar Provisions</option>
          </select>
        </div>

        <!-- Event Date -->
        <div class="form-group" style="margin-bottom: 14px;">
          <label class="form-label">Tareekh (Date):</label>
          <input type="date" id="confirm-event-date-${cardIdx}" class="form-input" value="${record.event_date || new Date().toISOString().split('T')[0]}">
        </div>
    `;

    if (isDelivery) {
      const lines = record.lines && record.lines.length > 0 ? record.lines : [createEmptyLine()];

      formHtml += `<div id="delivery-lines-container-${cardIdx}">`;
      lines.forEach((line, idx) => {
        formHtml += renderDeliveryLineHtml(line, idx, cardIdx);
      });
      formHtml += `</div>`;

      // Attached photos area (primary delivery record)
      if (cardIdx === 0) {
        formHtml += `<div id="confirm-photo-thumbnails" style="margin-top: 10px; display: none;"></div>`;
      }
    } else {
      // Promise Fields
      formHtml += `
        <div class="form-group" style="margin-bottom: 14px;">
          <label class="form-label">Wada Type (Promise Type):</label>
          <select id="confirm-promise-type-${cardIdx}" class="form-select">
            <option value="DISCOUNT" ${record.promise_type === 'DISCOUNT' ? 'selected' : ''}>DISCOUNT (Chhoot)</option>
            <option value="REPLACEMENT" ${record.promise_type === 'REPLACEMENT' ? 'selected' : ''}>REPLACEMENT (Maal Badlaav)</option>
            <option value="CREDIT_NOTE" ${record.promise_type === 'CREDIT_NOTE' ? 'selected' : ''}>CREDIT_NOTE (Credit / Paisa)</option>
            <option value="FREE_GOODS" ${record.promise_type === 'FREE_GOODS' ? 'selected' : ''}>FREE_GOODS (Free Maal)</option>
            <option value="CREDIT_PERIOD" ${record.promise_type === 'CREDIT_PERIOD' ? 'selected' : ''}>CREDIT_PERIOD (Udhaar Din)</option>
            <option value="PRICE_LOCK" ${record.promise_type === 'PRICE_LOCK' ? 'selected' : ''}>PRICE_LOCK (Bhav Fix)</option>
            <option value="OTHER" ${record.promise_type === 'OTHER' ? 'selected' : ''}>OTHER (Anya)</option>
          </select>
        </div>

        <div class="form-group" style="margin-bottom: 14px;">
          <label class="form-label">Saaman / Product Name:</label>
          <input type="text" id="confirm-promise-product-${cardIdx}" class="form-input" value="${escapeHtml(record.product_name || '')}" placeholder="Jaise: Tata Salt 1kg">
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px;">
          <div class="form-group">
            <label class="form-label">Value (Amount/Qty):</label>
            <input type="number" step="any" id="confirm-promise-value-${cardIdx}" class="form-input" value="${record.value !== null && record.value !== undefined ? record.value : ''}" placeholder="5 ya 500">
          </div>
          <div class="form-group">
            <label class="form-label">Value Type:</label>
            <select id="confirm-promise-value-type-${cardIdx}" class="form-select">
              <option value="PERCENT" ${record.value_type === 'PERCENT' ? 'selected' : ''}>PERCENT (%)</option>
              <option value="AMOUNT_RS" ${record.value_type === 'AMOUNT_RS' ? 'selected' : ''}>AMOUNT_RS (₹)</option>
              <option value="QUANTITY" ${record.value_type === 'QUANTITY' ? 'selected' : ''}>QUANTITY (Sankhya)</option>
              <option value="DAYS" ${record.value_type === 'DAYS' ? 'selected' : ''}>DAYS (Din)</option>
            </select>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px;">
          <div class="form-group">
            <label class="form-label">Applies To:</label>
            <select id="confirm-promise-applies-${cardIdx}" class="form-select">
              <option value="NEXT_ORDER" ${record.applies_to === 'NEXT_ORDER' ? 'selected' : ''}>NEXT_ORDER (Agli Baar)</option>
              <option value="DATE" ${record.applies_to === 'DATE' ? 'selected' : ''}>DATE (Tareekh Par)</option>
              <option value="NONE" ${record.applies_to === 'NONE' ? 'selected' : ''}>NONE</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Follow-up Date:</label>
            <input type="date" id="confirm-promise-date-${cardIdx}" class="form-input" value="${record.follow_up_date || ''}">
          </div>
        </div>
      `;
    }

    formHtml += `
        <!-- Action Buttons: Haan and Galat for this specific card -->
        <div class="confirm-btn-group" style="display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 12px; margin-top: 16px;">
          <button type="button" class="btn-haan" id="btn-confirm-haan-${cardIdx}" style="font-size: 15px; padding: 13px;">
            ✅ HAAN (Sahi Hai - Save Karein)
          </button>
          <button type="button" class="btn-galat" id="btn-confirm-galat-${cardIdx}" style="font-size: 15px; padding: 13px;">
            ✏️ EDIT / THEEK KAREIN
          </button>
        </div>

        <!-- Feedback message area -->
        <div id="save-status-msg-${cardIdx}" style="margin-top: 10px;"></div>
      </div>
    `;

    return formHtml;
  }

  function createEmptyLine() {
    return {
      product_id: null,
      product_name: '',
      unit: 'carton',
      expected_qty: null,
      received_qty: null,
      shortage_qty: null,
      damaged_qty: null,
      issue: 'MISSING_QTY',
      issues: [{ type: 'MISSING_QTY', detail: null, qty: null, custom: false }],
      amount_diff_rs: null,
      note: null,
    };
  }

  function renderDeliveryLineHtml(line, idx, cardIdx) {
    const rawIssues =
      line.issues && line.issues.length > 0
        ? line.issues
        : [{ type: line.issue || 'MISSING_QTY', detail: null, qty: null, custom: false }];

    let issueChipsHtml = '';
    rawIssues.forEach((iss, i) => {
      const isPrimary = i === 0;
      const isCustom = Boolean(iss.custom);
      issueChipsHtml += `
        <div class="issue-badge ${isPrimary ? 'issue-badge-primary' : 'issue-badge-secondary'} ${isCustom ? 'issue-badge-custom' : ''}">
          <span class="issue-type">${escapeHtml(iss.type)}</span>
          ${isPrimary ? '<span class="primary-tag">(Main)</span>' : ''}
          ${isCustom ? '<span class="custom-tag">[Custom]</span>' : ''}
          ${iss.qty ? `<span class="issue-qty">• Qty: ${iss.qty}</span>` : ''}
          ${iss.detail ? `<span class="issue-detail">"${escapeHtml(iss.detail)}"</span>` : ''}
        </div>
      `;
    });

    return `
      <div class="line-item-card" data-line-idx="${idx}" style="background: #f8fafc; border: 1px solid var(--border); border-radius: 12px; padding: 14px; margin-bottom: 12px;">
        <div class="form-group" style="margin-bottom: 10px;">
          <label class="form-label">Saaman (Product Name):</label>
          <input type="text" class="form-input line-product-name" value="${escapeHtml(line.product_name || '')}" placeholder="Jaise: Maggi Noodles 70g">
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 10px;">
          <div class="form-group">
            <label class="form-label">Mangaya (Exp):</label>
            <input type="number" step="any" class="form-input line-expected-qty" value="${line.expected_qty !== null && line.expected_qty !== undefined ? line.expected_qty : ''}">
          </div>
          <div class="form-group">
            <label class="form-label">Aaya (Recv):</label>
            <input type="number" step="any" class="form-input line-received-qty" value="${line.received_qty !== null && line.received_qty !== undefined ? line.received_qty : ''}">
          </div>
          <div class="form-group">
            <label class="form-label">Unit:</label>
            <input type="text" class="form-input line-unit" value="${escapeHtml(line.unit || 'carton')}">
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px;">
          <div class="form-group">
            <label class="form-label">Kami (Short):</label>
            <input type="number" step="any" class="form-input line-shortage-qty" value="${line.shortage_qty !== null && line.shortage_qty !== undefined ? line.shortage_qty : ''}">
          </div>
          <div class="form-group">
            <label class="form-label">Kharab (Damaged):</label>
            <input type="number" step="any" class="form-input line-damaged-qty" value="${line.damaged_qty !== null && line.damaged_qty !== undefined ? line.damaged_qty : ''}">
          </div>
        </div>

        <!-- Detected Problems List -->
        <div class="form-group" style="margin-bottom: 8px;">
          <label class="form-label" style="display: flex; justify-content: space-between; align-items: center;">
            <span>Detected Problems (All Issues):</span>
            <span style="font-size: 11px; color: var(--primary); font-weight: 600;">${rawIssues.length} issue(s)</span>
          </label>
          <div class="issues-container" style="display: flex; flex-direction: column; gap: 6px;">
            ${issueChipsHtml}
          </div>
        </div>

        <!-- Primary Issue Selector -->
        <div class="form-group" style="margin-top: 8px;">
          <label class="form-label">Primary Issue (Mukhya Samasya):</label>
          <select class="form-select line-primary-issue">
            <option value="MISSING_QTY" ${line.issue === 'MISSING_QTY' ? 'selected' : ''}>MISSING_QTY (Maal Kam)</option>
            <option value="DAMAGED" ${line.issue === 'DAMAGED' ? 'selected' : ''}>DAMAGED (Toota-Phuta)</option>
            <option value="QUALITY" ${line.issue === 'QUALITY' ? 'selected' : ''}>QUALITY (Kharab / Keede / Geela)</option>
            <option value="WRONG_SKU" ${line.issue === 'WRONG_SKU' ? 'selected' : ''}>WRONG_SKU (Galat Saaman)</option>
            <option value="PRICE_MISMATCH" ${line.issue === 'PRICE_MISMATCH' ? 'selected' : ''}>PRICE_MISMATCH (Rate Galat)</option>
            <option value="INVOICE_MISMATCH" ${line.issue === 'INVOICE_MISMATCH' ? 'selected' : ''}>INVOICE_MISMATCH (Bill Galat)</option>
            <option value="OTHER" ${line.issue === 'OTHER' ? 'selected' : ''}>OTHER (Anya Samasya)</option>
          </select>
        </div>
      </div>
    `;
  }

  // Save handler for an individual record (primary or additional)
  async function handleRecordSave(container, cardIdx, originalRecord) {
    FlowVoice.cancel();
    stopSpeaking();
    const card = container.querySelector(`#editable-record-card-${cardIdx}`);
    if (!card) return;

    const statusMsg = card.querySelector(`#save-status-msg-${cardIdx}`);
    const btnHaan = card.querySelector(`#btn-confirm-haan-${cardIdx}`);
    const btnGalat = card.querySelector(`#btn-confirm-galat-${cardIdx}`);

    const suppSelect = card.querySelector(`#confirm-supplier-id-${cardIdx}`);
    const suppId = suppSelect ? parseInt(suppSelect.value, 10) : null;
    const suppName = suppSelect && suppSelect.selectedOptions[0] ? suppSelect.selectedOptions[0].text : '';

    if (!suppId) {
      if (statusMsg) {
        statusMsg.innerHTML =
          '<div class="alert alert-warning" style="background:#fef3c7; color:#b45309; padding:10px; border-radius:8px; font-size:13px; font-weight:600;">⚠️ Kripya Vyapari (Supplier) chunein save karne ke liye.</div>';
      }
      if (suppSelect) suppSelect.focus();
      return;
    }

    // Build confirmed record payload from inputs
    const recordPayload = { ...originalRecord };
    recordPayload.supplier_id = suppId;
    recordPayload.supplier_name = suppName;

    const eventDateInput = card.querySelector(`#confirm-event-date-${cardIdx}`);
    if (eventDateInput && eventDateInput.value) {
      recordPayload.event_date = eventDateInput.value;
    }

    if (recordPayload.record_type === 'DELIVERY_DISCREPANCY') {
      const lineCards = card.querySelectorAll('.line-item-card');
      const lines = [];
      lineCards.forEach((lCard, idx) => {
        const existingLine = (recordPayload.lines && recordPayload.lines[idx]) || {};
        const pName = lCard.querySelector('.line-product-name').value;
        const expQty = parseFloat(lCard.querySelector('.line-expected-qty').value) || null;
        const recvQty = parseFloat(lCard.querySelector('.line-received-qty').value) || null;
        const shortQty = parseFloat(lCard.querySelector('.line-shortage-qty').value) || null;
        const damQty = parseFloat(lCard.querySelector('.line-damaged-qty').value) || null;
        const unit = lCard.querySelector('.line-unit').value || 'carton';
        const primaryIssue = lCard.querySelector('.line-primary-issue').value || 'MISSING_QTY';

        lines.push({
          ...existingLine,
          product_name: pName,
          expected_qty: expQty,
          received_qty: recvQty,
          shortage_qty: shortQty,
          damaged_qty: damQty,
          unit: unit,
          issue: primaryIssue,
          issues:
            existingLine.issues && existingLine.issues.length > 0
              ? existingLine.issues
              : [{ type: primaryIssue, detail: null, qty: shortQty || damQty, custom: false }],
        });
      });
      recordPayload.lines = lines;

      // Attach evidence photos (only for delivery records)
      if (cardIdx === 0 && State.attachedPhotos.length > 0) {
        recordPayload.photos = [...State.attachedPhotos];
      }
    } else {
      // Promise record inputs
      const pType = card.querySelector(`#confirm-promise-type-${cardIdx}`);
      const pProd = card.querySelector(`#confirm-promise-product-${cardIdx}`);
      const pVal = card.querySelector(`#confirm-promise-value-${cardIdx}`);
      const pValType = card.querySelector(`#confirm-promise-value-type-${cardIdx}`);
      const pApplies = card.querySelector(`#confirm-promise-applies-${cardIdx}`);
      const pDate = card.querySelector(`#confirm-promise-date-${cardIdx}`);

      if (pType) recordPayload.promise_type = pType.value;
      if (pProd) recordPayload.product_name = pProd.value;
      if (pVal) recordPayload.value = parseFloat(pVal.value) || null;
      if (pValType) recordPayload.value_type = pValType.value;
      if (pApplies) recordPayload.applies_to = pApplies.value || 'NONE';
      if (pDate && pDate.value) recordPayload.follow_up_date = pDate.value;
    }

    recordPayload.confirmed = true;
    recordPayload.status = 'OPEN';

    // Prevent duplicate clicks
    if (btnHaan) {
      btnHaan.disabled = true;
      btnHaan.innerText = '⏳ Saving to Supabase...';
    }
    if (btnGalat) btnGalat.disabled = true;

    try {
      const saved = await apiSaveRecord(recordPayload);

      // Render verified success card for this record
      card.innerHTML = `
        <div style="border-left: 5px solid var(--success); background: #f0fdf4; padding: 20px; border-radius: 12px; text-align: center;">
          <div style="font-size: 36px; margin-bottom: 6px;">✅</div>
          <div style="font-size: 18px; font-weight: 800; color: #15803d; margin-bottom: 4px;">
            Record Safalta Se Save Ho Gaya!
          </div>
          <div style="font-size: 13px; color: #166534; margin-bottom: 14px;">
            Status: <strong>OPEN</strong> | Vyapari: <strong>${escapeHtml(saved.supplier_name || suppName)}</strong>
          </div>
          <div style="display: flex; gap: 8px; justify-content: center;">
            <a href="/timeline/${suppId}" class="btn-haan" style="text-decoration: none; padding: 10px 16px; font-size: 13px;">
              📊 ${escapeHtml(suppName)} ki Timeline Dekhein
            </a>
          </div>
        </div>
      `;

      if (cardIdx === 0 && State.additionalRecords.length === 0) {
        clearCurrentDraft();
      }
    } catch (err) {
      console.warn('Backend save failed, saving as local offline draft:', err);
      saveOfflineDraft(recordPayload);

      // Task 4C-5: Show "Saved offline" card
      card.innerHTML = `
        <div style="border-left: 5px solid #eab308; background: #fefce8; padding: 20px; border-radius: 12px; text-align: center;">
          <div style="font-size: 36px; margin-bottom: 6px;">📱</div>
          <div style="font-size: 18px; font-weight: 800; color: #854d0e; margin-bottom: 4px;">
            Saved offline
          </div>
          <div style="font-size: 13px; color: #713f12; margin-bottom: 14px;">
            Aapka record phone mein surakshit hai. Internet aate hi apne aap Supabase server par sync ho jayega.
          </div>
          <div style="display: flex; gap: 8px; justify-content: center;">
            <a href="/pending" class="btn-haan" style="text-decoration: none; padding: 10px 16px; font-size: 13px; background: #ca8a04;">
              ⏳ Baqaya Records Dekhein
            </a>
          </div>
        </div>
      `;

      if (cardIdx === 0 && State.additionalRecords.length === 0) {
        clearCurrentDraft();
      }
    }
  }

  function handleRecordEdit(container, cardIdx) {
    const card = container.querySelector(`#editable-record-card-${cardIdx}`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth' });
      const firstInput = card.querySelector('input, select');
      if (firstInput) firstInput.focus();
    }
  }

  // ==========================================
  // 7. PAGE INITIALIZERS & WORKFLOW BINDINGS
  // ==========================================
  function initDeliveryPage() {
    State.currentKind = 'delivery';
    const micBtn = document.getElementById('mic-btn');
    const micStatus = document.getElementById('mic-status');
    const recordingTimer = document.getElementById('recording-timer');
    const transcriptBox = document.getElementById('transcript-box');
    const textFallback = document.getElementById('text-fallback');
    const btnExtractText = document.getElementById('btn-extract-text');
    const confirmationContainer = document.getElementById('confirmation-card-area');

    setupPhotoAttachment();

    if (!micBtn) return;

    micBtn.onclick = function () {
      if (State.isRecording) {
        stopRecording();
      } else {
        startRecording(
          function onStart() {
            micBtn.classList.add('recording');
            if (micStatus) micStatus.innerText = '🔴 Awaaz suni ja rahi hai... Tap to STOP';
            if (transcriptBox)
              transcriptBox.innerHTML =
                '<span style="color:var(--danger); font-weight:600;">Listening... (Boliye)</span>';
          },
          async function onStop(blob) {
            micBtn.classList.remove('recording');
            if (micStatus) micStatus.innerText = '⏳ Transcribing with Whisper...';
            if (transcriptBox) transcriptBox.innerHTML = '<em>Awaaz se text banaya ja raha hai...</em>';
            showBookLoader(confirmationContainer, 'Awaaz samajh rahe hain...');
            const loaderStartedAt = Date.now();

            try {
              const text = await apiTranscribe(blob);
              if (!text || !text.trim()) {
                throw new Error('Awaaz saaf nahi aayi, dobara boliye.');
              }
              if (transcriptBox) transcriptBox.innerText = `"${text}"`;
              if (textFallback) textFallback.value = text;
              if (micStatus) micStatus.innerText = '⏳ Extracting delivery details...';
              showBookLoader(confirmationContainer, 'Delivery details nikal rahe hain...');

              const extracted = await apiExtract(text, 'delivery');
              await waitMinLoader(loaderStartedAt);
              if (micStatus) micStatus.innerText = '✅ Extracted! Neeche confirm karein.';

              renderConfirmationCard(confirmationContainer, extracted);
              confirmationContainer.scrollIntoView({ behavior: 'smooth' });
            } catch (err) {
              hideBookLoader(confirmationContainer);
              if (micStatus) micStatus.innerText = 'Tap karein aur bolna shuru karein';
              if (transcriptBox) {
                transcriptBox.innerHTML = `
                  <div style="color: var(--danger); font-size: 13px; font-weight:600;">
                    ❌ Error: ${escapeHtml(err.message)}
                  </div>
                  <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">
                    Aap keyboard fallback box mein likhkar bhi proceed kar sakte hain.
                  </div>
                `;
              }
            }
          },
          function onError(errMsg) {
            micBtn.classList.remove('recording');
            if (micStatus) micStatus.innerText = 'Tap karein aur bolna shuru karein';
            if (transcriptBox) {
              transcriptBox.innerHTML = `<span style="color:var(--danger); font-weight:600;">❌ ${escapeHtml(errMsg)}</span>`;
            }
            alert('Mic Error: ' + errMsg);
          },
          recordingTimer
        );
      }
    };

    enableFlowOnMic(micBtn, { kind: 'delivery', micBtn, micStatus, transcriptBox, textFallback, container: confirmationContainer });

    if (btnExtractText && textFallback) {
      btnExtractText.onclick = async function () {
        State.flowMode = false;
        const text = textFallback.value.trim();
        if (!text) {
          alert('Kripya text box mein kuch likhein.');
          return;
        }
        btnExtractText.disabled = true;
        btnExtractText.innerText = '⏳ Processing...';
        showBookLoader(confirmationContainer, 'Delivery details nikal rahe hain...');
        const loaderStartedAt = Date.now();
        try {
          const extracted = await apiExtract(text, 'delivery');
          await waitMinLoader(loaderStartedAt);
          renderConfirmationCard(confirmationContainer, extracted);
          confirmationContainer.scrollIntoView({ behavior: 'smooth' });
        } catch (err) {
          hideBookLoader(confirmationContainer);
          alert('Extraction error: ' + err.message);
        } finally {
          btnExtractText.disabled = false;
          btnExtractText.innerText = 'Extract Karein ➔';
        }
      };
    }
  }

  function initPromisePage() {
    State.currentKind = 'promise';
    const micBtn = document.getElementById('mic-btn-promise');
    const micStatus = document.getElementById('mic-status-promise');
    const recordingTimer = document.getElementById('recording-timer-promise');
    const transcriptBox = document.getElementById('transcript-box-promise');
    const textFallback = document.getElementById('text-fallback-promise');
    const btnExtractText = document.getElementById('btn-extract-promise-text');
    const confirmationContainer = document.getElementById('confirmation-card-area-promise');

    if (!micBtn) return;

    micBtn.onclick = function () {
      if (State.isRecording) {
        stopRecording();
      } else {
        startRecording(
          function onStart() {
            micBtn.classList.add('recording');
            if (micStatus) micStatus.innerText = '🔴 Wada suni ja rahi hai... Tap to STOP';
            if (transcriptBox)
              transcriptBox.innerHTML =
                '<span style="color:var(--danger); font-weight:600;">Listening... (Wada boliye)</span>';
          },
          async function onStop(blob) {
            micBtn.classList.remove('recording');
            if (micStatus) micStatus.innerText = '⏳ Transcribing with Whisper...';
            showBookLoader(confirmationContainer, 'Awaaz samajh rahe hain...');
            const loaderStartedAt = Date.now();

            try {
              const text = await apiTranscribe(blob);
              if (!text || !text.trim()) {
                throw new Error('Awaaz saaf nahi aayi, dobara boliye.');
              }
              if (transcriptBox) transcriptBox.innerText = `"${text}"`;
              if (textFallback) textFallback.value = text;
              if (micStatus) micStatus.innerText = '⏳ Extracting promise details...';
              showBookLoader(confirmationContainer, 'Wada samajh rahe hain...');

              const extracted = await apiExtract(text, 'promise');
              await waitMinLoader(loaderStartedAt);
              if (micStatus) micStatus.innerText = '✅ Wada record ho gaya! Neeche confirm karein.';

              renderConfirmationCard(confirmationContainer, extracted);
              confirmationContainer.scrollIntoView({ behavior: 'smooth' });
            } catch (err) {
              hideBookLoader(confirmationContainer);
              if (micStatus) micStatus.innerText = 'Wada bolne ke liye tap karein';
              if (transcriptBox) {
                transcriptBox.innerHTML = `<span style="color:var(--danger); font-weight:600;">Error: ${escapeHtml(
                  err.message
                )}</span>`;
              }
            }
          },
          function onError(errMsg) {
            micBtn.classList.remove('recording');
            if (transcriptBox) {
              transcriptBox.innerHTML = `<span style="color:var(--danger); font-weight:600;">❌ ${escapeHtml(errMsg)}</span>`;
            }
            alert('Mic Error: ' + errMsg);
          },
          recordingTimer
        );
      }
    };

    enableFlowOnMic(micBtn, { kind: 'promise', micBtn, micStatus, transcriptBox, textFallback, container: confirmationContainer });

    if (btnExtractText && textFallback) {
      btnExtractText.onclick = async function () {
        State.flowMode = false;
        const text = textFallback.value.trim();
        if (!text) return;
        btnExtractText.disabled = true;
        showBookLoader(confirmationContainer, 'Wada samajh rahe hain...');
        const loaderStartedAt = Date.now();
        try {
          const extracted = await apiExtract(text, 'promise');
          await waitMinLoader(loaderStartedAt);
          renderConfirmationCard(confirmationContainer, extracted);
          confirmationContainer.scrollIntoView({ behavior: 'smooth' });
        } catch (err) {
          hideBookLoader(confirmationContainer);
          alert('Extraction error: ' + err.message);
        } finally {
          btnExtractText.disabled = false;
        }
      };
    }
  }

  function initConfirmationStandalonePage() {
    const container = document.getElementById('standalone-confirmation-area');
    if (!container) return;

    const existing = loadCurrentDraft();
    if (existing) {
      renderConfirmationCard(container, {
        record: existing,
        readback_text: State.readbackText,
        readback_spoken: State.spokenText,
      });
    } else {
      fetch('/static/mock/extract-delivery.json')
        .then((r) => r.json())
        .then((mock) => {
          renderConfirmationCard(container, mock);
        })
        .catch((e) => {
          container.innerHTML =
            '<div class="alert alert-warning" style="background:#fef3c7; color:#b45309; padding:12px; border-radius:8px;">Koi pending confirmation record nahi mila.</div>';
        });
    }
  }

  function updateOfflineBanner() {
    const headerStatus = document.querySelector('.header-status');
    if (!headerStatus) return;

    const drafts = JSON.parse(
      localStorage.getItem(STORAGE_KEY_OFFLINE) || localStorage.getItem('munshi_offline_drafts') || '[]'
    );
    const hasDrafts = drafts.length > 0;

    if (!navigator.onLine) {
      headerStatus.innerHTML =
        `<span class="status-dot" style="background:#f59e0b;"></span><span>Offline ${hasDrafts ? `(${drafts.length} drafts)` : ''}</span>`;
      headerStatus.style.background = '#fef3c7';
      headerStatus.style.color = '#b45309';
    } else {
      if (hasDrafts) {
        headerStatus.innerHTML = `<span class="status-dot" style="background:#2563eb;"></span><span>Syncing ${drafts.length}...</span>`;
        headerStatus.style.background = '#dbeafe';
        headerStatus.style.color = '#1d4ed8';
      } else {
        headerStatus.innerHTML = '<span class="status-dot"></span><span>Online</span>';
        headerStatus.style.background = 'var(--success-light)';
        headerStatus.style.color = 'var(--success)';
      }
    }
  }

  // Task 4C-5: Background Sync of Offline Drafts
  async function syncOfflineDrafts() {
    if (!navigator.onLine) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_OFFLINE) || localStorage.getItem('munshi_offline_drafts') || '[]';
      const drafts = JSON.parse(raw);
      if (!drafts || drafts.length === 0) return;

      console.log(`[Supplier Saarthi] Syncing ${drafts.length} offline drafts...`);
      const remaining = [];
      let syncedCount = 0;

      for (const draft of drafts) {
        try {
          const payload = { ...draft };
          delete payload.offline;
          delete payload.saved_locally_at;
          payload.confirmed = true;
          await apiSaveRecord(payload);
          syncedCount++;
        } catch (e) {
          console.warn('[Supplier Saarthi] Failed to sync draft, will retry later:', e);
          remaining.push(draft);
        }
      }

      localStorage.setItem(STORAGE_KEY_OFFLINE, JSON.stringify(remaining));
      updateOfflineBanner();

      if (syncedCount > 0) {
        const notif = document.createElement('div');
        notif.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#15803d;color:#ffffff;padding:10px 18px;border-radius:24px;font-size:13px;font-weight:700;z-index:9999;box-shadow:0 4px 12px rgba(0,0,0,0.2);';
        notif.textContent = `✅ ${syncedCount} Offline Record(s) Server par sync ho gaye!`;
        document.body.appendChild(notif);
        setTimeout(() => notif.remove(), 4000);
      }
    } catch (e) {
      console.error('[Supplier Saarthi] Offline sync error:', e);
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Global Lightbox helpers
  window.openPhotoLightbox = function (url) {
    const modal = document.getElementById('photo-lightbox');
    const img = document.getElementById('photo-lightbox-img');
    if (modal && img) {
      img.src = url;
      modal.classList.add('active');
    }
  };

  window.closePhotoLightbox = function (e) {
    const modal = document.getElementById('photo-lightbox');
    if (modal) {
      modal.classList.remove('active');
    }
  };

  window.SaarthiSpeak = speakSentence; // used by pending.html for spoken answers

  // Auto-init on DOMContentLoaded
  document.addEventListener('DOMContentLoaded', function () {
    updateOfflineBanner();
    window.addEventListener('online', function () {
      updateOfflineBanner();
      syncOfflineDrafts();
    });
    window.addEventListener('offline', updateOfflineBanner);

    // Initial check to sync any unsynced offline records
    if (navigator.onLine) {
      syncOfflineDrafts();
    }

    initDeliveryPage();
    initPromisePage();
    initConfirmationStandalonePage();

    // Hidden Demo Reset: Tap logo 5 times in 3 seconds (Task 4B-2 / 4C-4)
    let logoTapCount = 0;
    let logoTapTimer = null;
    const brandLogo = document.querySelector('.brand-group');
    if (brandLogo) {
      brandLogo.addEventListener('click', function (e) {
        logoTapCount++;
        if (logoTapCount === 1) {
          logoTapTimer = setTimeout(() => {
            logoTapCount = 0;
          }, 3000);
        }
        if (logoTapCount >= 5) {
          e.preventDefault();
          clearTimeout(logoTapTimer);
          logoTapCount = 0;
          if (confirm('Reset demo data to initial story?')) {
            fetch('/api/demo/reset', { method: 'POST' })
              .then((r) => r.json())
              .then((d) => {
                alert('Demo data reset successfully! (' + (d.count || 7) + ' records)');
                window.location.href = '/';
              })
              .catch((err) => alert('Failed to reset: ' + err));
          }
        }
      });
    }
  });

  // Export functions for testing & global access
  const appExport = {
    State,
    startRecording,
    stopRecording,
    apiTranscribe,
    apiExtract,
    apiSaveRecord,
    apiUploadPhoto,
    renderConfirmationCard,
    saveOfflineDraft,
    syncOfflineDrafts,
    loadCurrentDraft,
    clearCurrentDraft,
    removePhoto,
  };

  window.SupplierSaarthiApp = appExport;
  window.MunshiApp = appExport; // Compatibility alias
})();
