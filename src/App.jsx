import { useEffect, useRef, useState } from 'react';
import KaylaAvatar from './components/KaylaAvatar';

const BG = '#0a0a0f';
const BLUE = '#4a9eff';
const ANALYZE_URL = 'http://localhost:3001/analyze';
const CONTACTS_API_URL = 'http://localhost:3001/contacts';
const CONTACTS_ALERT_URL = 'http://localhost:3001/contacts/alert';
const AUTO_UPDATE_INTERVAL_MS = 30_000;
/** Ms after a voice command before another can run. */
const VOICE_COMMAND_COOLDOWN_MS = 5000;
const COUNTDOWN_SECONDS = 15;
let currentAudioEl = null;
let currentSpeechUrl = null;

/** Set from App so speak + UI stay in sync with pause and TTS state. */
const ttsBridge = {
  getMuted: () => false,
  onStart: (_source) => {},
  onEnd: () => {},
};

/**
 * Final transcripts only from this event's new slice (resultIndex → end).
 * Avoids re-matching commands on older finals from the same session before restart.
 */
function buildFinalTranscript(event) {
  const { results, resultIndex } = event;
  let text = '';
  for (let i = resultIndex; i < results.length; i++) {
    if (results[i].isFinal) {
      text += results[i][0]?.transcript ?? '';
    }
  }
  return text.trim();
}

function hasNewFinalResult(event) {
  for (let i = event.resultIndex; i < event.results.length; i++) {
    if (event.results[i].isFinal) return true;
  }
  return false;
}

function stopElevenLabsPlayback() {
  if (currentAudioEl) {
    currentAudioEl.pause();
    currentAudioEl = null;
  }
  if (currentSpeechUrl) {
    URL.revokeObjectURL(currentSpeechUrl);
    currentSpeechUrl = null;
  }
  isSpeaking = false;
  ttsBridge.onEnd();
}

function parseDescriptionFromResponse(data) {
  if (typeof data === 'string') return data;
  if (data && typeof data.description === 'string') return data.description;
  if (data && typeof data.text === 'string') return data.text;
  if (data && typeof data.message === 'string') return data.message;
  return null;
}

async function speakDescription(
  text,
  { source = 'auto' } = {},
) {
  if (!text || ttsBridge.getMuted()) return;
  if (isSpeaking) return;
  try {
    const res = await fetch('http://localhost:3001/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (ttsBridge.getMuted()) return;
    const audioBlob = await res.blob();
    const audioUrl = URL.createObjectURL(audioBlob);
    if (ttsBridge.getMuted()) {
      URL.revokeObjectURL(audioUrl);
      return;
    }
    currentSpeechUrl = audioUrl;
    const audio = new Audio(audioUrl);
    currentAudioEl = audio;
    isSpeaking = true;
    ttsBridge.onStart(source);
    audio.onended = () => {
      isSpeaking = false;
      currentAudioEl = null;
      if (currentSpeechUrl) {
        URL.revokeObjectURL(currentSpeechUrl);
        currentSpeechUrl = null;
      }
      ttsBridge.onEnd();
    };
    try {
      await audio.play();
    } catch (playErr) {
      console.error('Speech play error:', playErr);
      isSpeaking = false;
      currentAudioEl = null;
      if (currentSpeechUrl) {
        URL.revokeObjectURL(currentSpeechUrl);
        currentSpeechUrl = null;
      }
      ttsBridge.onEnd();
    }
  } catch (err) {
    console.error('Speech error:', err);
    isSpeaking = false;
    currentAudioEl = null;
    if (currentSpeechUrl) {
      URL.revokeObjectURL(currentSpeechUrl);
      currentSpeechUrl = null;
    }
    ttsBridge.onEnd();
  }
}

function isCloseProximityDescription(text) {
  if (!text || typeof text !== 'string') return false;
  const lower = text.toLowerCase();
  if (lower.includes('very close')) return true;
  return /\bclose\b/.test(lower);
}

function shouldApplyNarration(opts, isPaused) {
  return opts.updateNarration === true || !isPaused;
}

/**
 * Valid voice commands only (plain "hey kayla" does nothing).
 * Longer phrases first; returns true if a command ran (caller restarts recognition to clear buffer).
 */
function handleKaylaVoiceCommand(
  transcript,
  {
    setScreen,
    setIsPaused,
    setAutoUpdate,
    setNarration,
    analyzeFrameRef,
    screenRef,
  },
) {
  const t = transcript.toLowerCase();

  if (t.includes('hey kayla cancel')) {
    if (screenRef.current === 'sos' || screenRef.current === 'help') {
      stopElevenLabsPlayback();
      setIsPaused(false);
      setScreen('active');
      return true;
    }
    return false;
  }

  if (t.includes('hey kayla turn auto on')) {
    setAutoUpdate(true);
    setNarration('Auto updates on');
    speakDescription('Auto updates on', { source: 'triggered' });
    return true;
  }
  if (t.includes('hey kayla turn auto off')) {
    setAutoUpdate(false);
    setNarration('Auto updates off');
    speakDescription('Auto updates off', { source: 'triggered' });
    return true;
  }
  if (t.includes('hey kayla help')) {
    setScreen('help');
    return true;
  }
  if (t.includes('hey kayla sos')) {
    setScreen('sos');
    return true;
  }

  if (t.includes('hey kayla turn off auto updates')) {
    setAutoUpdate(false);
    setNarration('Auto updates off');
    speakDescription('Auto updates off', { source: 'triggered' });
    return true;
  }
  if (t.includes('hey kayla turn on auto updates')) {
    setAutoUpdate(true);
    setNarration('Auto updates on');
    speakDescription('Auto updates on', { source: 'triggered' });
    return true;
  }

  if (t.includes('hey kayla update')) {
    setIsPaused(false);
    queueMicrotask(() =>
      analyzeFrameRef.current?.({
        updateNarration: true,
        speechSource: 'triggered',
      }),
    );
    return true;
  }
  if (t.includes('hey kayla pause')) {
    setIsPaused(true);
    stopElevenLabsPlayback();
    return true;
  }
  if (t.includes('hey kayla resume')) {
    setIsPaused(false);
    queueMicrotask(() =>
      analyzeFrameRef.current?.({
        updateNarration: true,
        speechSource: 'triggered',
      }),
    );
    return true;
  }

  return false;
}

export default function App() {
  const kaylaRef = useRef(null);
  const [avatarUrl, setAvatarUrl] = useState(null);
  const [livekitUrl, setLivekitUrl] = useState(null);
  const [livekitToken, setLivekitToken] = useState(null);
  const [screen, setScreen] = useState('launch');
  const [narration, setNarration] = useState('Path is clear.');
  const [isPaused, setIsPaused] = useState(false);
  const isSpeakingRef = useRef(false);
  const [autoUpdate, setAutoUpdate] = useState(false);
  const [contactsList, setContactsList] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [contactsFormError, setContactsFormError] = useState('');
  const [helpContactsList, setHelpContactsList] = useState([]);
  const [helpContactsLoading, setHelpContactsLoading] = useState(false);
  const [sosSecondsLeft, setSosSecondsLeft] = useState(null);
  const [helpSecondsLeft, setHelpSecondsLeft] = useState(null);
  const [ttsUi, setTtsUi] = useState({
    speaking: false,
    source: null,
  });

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const intervalRef = useRef(null);
  const analyzeFrameRef = useRef(null);

  async function fetchAvatarSession() {
    try {
      const res = await fetch('http://localhost:3001/avatar/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      })
      const data = await res.json()
      setLivekitUrl(data.livekit_url)
      setLivekitToken(data.livekit_client_token)
    } catch (err) {
      console.error('Avatar error:', err)
    }
  }

  async function speakDescription(text) {
    if (isSpeakingRef.current) return;
    isSpeakingRef.current = true;
    if (kaylaRef.current) {
      kaylaRef.current.speak(text);
    }
    const duration = Math.max(3000, text.length * 60);
    setTimeout(() => {
      isSpeakingRef.current = false;
    }, duration);
}

  useEffect(() => {
    fetchAvatarSession()
  }, [])
  const isPausedRef = useRef(isPaused);
  const lastVoiceCommandAtRef = useRef(0);
  const commandInProgressRef = useRef(false);
  const manualStopRef = useRef(false);
  const screenRef = useRef(screen);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    ttsBridge.getMuted = () => isPausedRef.current;
    ttsBridge.onStart = (source) =>
      setTtsUi({ speaking: true, source });
    ttsBridge.onEnd = () =>
      setTtsUi({ speaking: false, source: null });
  });

  useEffect(() => {
    const stopFully = screen === 'launch' || screen === 'contacts';

    if (stopFully) {
      setIsPaused(false);
      setAutoUpdate(false);
      stopElevenLabsPlayback();
      setTtsUi({ speaking: false, source: null });
      if (intervalRef.current != null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      const el = videoRef.current;
      if (el) el.srcObject = null;
      return undefined;
    }

    if (screen !== 'active') {
      setIsPaused(false);
      setAutoUpdate(false);
      stopElevenLabsPlayback();
      setTtsUi({ speaking: false, source: null });
      if (intervalRef.current != null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      const el = videoRef.current;
      if (el) el.srcObject = null;
      return undefined;
    }

    if (screen !== 'active') {
      if (intervalRef.current != null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      const el = videoRef.current;
      if (el) el.srcObject = null;
      return undefined;
    }

    let cancelled = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const analyzeLockRef = { current: false };

    async function analyzeFrameImpl(opts = {}) {
      const video = videoRef.current;
      const stream = streamRef.current;
      if (cancelled || !video || !stream || analyzeLockRef.current) return;

      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState !== 'live') return;
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return;

      const allowNarration = shouldApplyNarration(opts, isPausedRef.current);

      analyzeLockRef.current = true;
      try {
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(video, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');

        const res = await fetch(ANALYZE_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: base64 }),
        });

        if (cancelled || !res.ok) {
          if (!cancelled && !res.ok && allowNarration) {
            setNarration('Analysis request failed. Path is clear.');
          }
          return;
        }

        const data = await res.json().catch(() => null);
        const description = parseDescriptionFromResponse(data);
        if (cancelled || !description) return;

        if (allowNarration) {
          setNarration(description);
          const speechSource = opts.speechSource ?? 'auto';
          speakDescription(description, { source: speechSource });
        }
      } catch {
        if (!cancelled && allowNarration) {
          setNarration('Unable to reach analysis service.');
        }
      } finally {
        analyzeLockRef.current = false;
      }
    }

    analyzeFrameRef.current = (o) => analyzeFrameImpl(o);

    (async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const el = videoRef.current;
        if (el) {
          el.srcObject = stream;
          await el.play().catch(() => {});
        }
      } catch {
        if (!cancelled) {
          setNarration('Camera access is required for vision assistance.');
        }
      }
    })();

    return () => {
      cancelled = true;
      analyzeFrameRef.current = null;
      if (intervalRef.current != null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      const el = videoRef.current;
      if (el) el.srcObject = null;
    };
  }, [screen]);

  useEffect(() => {
    if (screen !== 'active' || !autoUpdate || isPaused) {
      if (intervalRef.current != null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return undefined;
    }

    let cancelled = false;
    const tick = () => {
      if (!cancelled && analyzeFrameRef.current) {
        analyzeFrameRef.current();
      }
    };
    tick();
    intervalRef.current = window.setInterval(tick, AUTO_UPDATE_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (intervalRef.current != null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [screen, autoUpdate, isPaused]);

  useEffect(() => {
    if (screen !== 'contacts') return undefined;

    let cancelled = false;
    (async function loadContacts() {
      setContactsLoading(true);
      try {
        const res = await fetch(CONTACTS_API_URL);
        const data = await res.json().catch(() => ({}));
        if (!cancelled) {
          const list = Array.isArray(data.contacts) ? data.contacts : [];
          setContactsList(list.slice(0, 4));
        }
      } catch {
        if (!cancelled) setContactsList([]);
      } finally {
        if (!cancelled) setContactsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [screen]);

  useEffect(() => {
    if (screen !== 'help') return undefined;

    let cancelled = false;
    (async function loadHelpContacts() {
      setHelpContactsLoading(true);
      try {
        const res = await fetch(CONTACTS_API_URL);
        const data = await res.json().catch(() => ({}));
        if (!cancelled && Array.isArray(data.contacts)) {
          setHelpContactsList(data.contacts.slice(0, 4));
        }
      } catch {
        if (!cancelled) setHelpContactsList([]);
      } finally {
        if (!cancelled) setHelpContactsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [screen]);

  useEffect(() => {
    if (screen !== 'help') {
      setHelpSecondsLeft(null);
      return undefined;
    }

    setHelpSecondsLeft(COUNTDOWN_SECONDS);
    speakDescription(
      'Contacting your emergency contacts in 15 seconds, say cancel or press cancel to stop.',
      { source: 'triggered' },
    );

    let remaining = COUNTDOWN_SECONDS;
    const intervalId = window.setInterval(() => {
      remaining -= 1;
      setHelpSecondsLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(intervalId);
        void fetch(CONTACTS_ALERT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ location: null }),
        }).catch(() => {});
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [screen]);

  useEffect(() => {
    if (screen !== 'sos') {
      setSosSecondsLeft(null);
      return undefined;
    }

    setSosSecondsLeft(COUNTDOWN_SECONDS);
    speakDescription(
      'Calling 9 1 1 in 15 seconds, say cancel or press cancel to stop.',
      { source: 'triggered' },
    );

    let remaining = COUNTDOWN_SECONDS;
    const intervalId = window.setInterval(() => {
      remaining -= 1;
      setSosSecondsLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(intervalId);
        window.location.href = 'tel:2092378664';
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [screen]);

  useEffect(() => {
    if (screen !== 'active' && screen !== 'sos' && screen !== 'help') {
      return undefined;
    }

    const SpeechRecognition = window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.log('Speech not supported');
      return undefined;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      console.log('Recognition started');
    };

    recognition.onresult = (event) => {
      if (commandInProgressRef.current) return;
      if (!hasNewFinalResult(event)) return;

      const now = Date.now();
      if (now - lastVoiceCommandAtRef.current < VOICE_COMMAND_COOLDOWN_MS) {
        return;
      }

      const transcript = buildFinalTranscript(event);
      if (!transcript) return;
      if (!transcript.toLowerCase().includes('hey kayla')) return;

      commandInProgressRef.current = true;
      lastVoiceCommandAtRef.current = Date.now();

      console.log(`Heard (final): ${transcript}`);

      const handled = handleKaylaVoiceCommand(transcript, {
        setScreen,
        setIsPaused,
        setAutoUpdate,
        setNarration,
        analyzeFrameRef,
        screenRef,
      });

      if (handled) {
        manualStopRef.current = true;
        try {
          recognition.stop();
        } catch {
          /* noop */
        }
      } else {
        commandInProgressRef.current = false;
      }
    };

    recognition.onerror = (e) => {
      if (e.error !== 'aborted') console.log('Error:', e.error);
    };

    let alive = true;
    recognition.onend = () => {
      if (!alive) return;
      if (manualStopRef.current) {
        manualStopRef.current = false;
        commandInProgressRef.current = false;
        setTimeout(() => {
          if (!alive) return;
          manualStopRef.current = false;
          try {
            recognition.start();
          } catch {
            /* already running */
          }
        }, 500);
        return;
      }
      try {
        recognition.start();
      } catch {
        /* already running */
      }
      manualStopRef.current = false;
    };

    try {
      recognition.start();
    } catch {
      /* duplicate start */
    }

    return () => {
      alive = false;
      commandInProgressRef.current = false;
      manualStopRef.current = false;
      lastVoiceCommandAtRef.current = 0;
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
      recognition.onresult = null;
      recognition.onstart = null;
      recognition.onerror = null;
      recognition.onend = null;
    };
  }, [screen]);

  const hiddenVideoStyle = {
    position: 'fixed',
    width: '2px',
    height: '2px',
    opacity: 0,
    pointerEvents: 'none',
    left: 0,
    top: 0,
    overflow: 'hidden',
  };

  const shell = {
    minHeight: '100dvh',
    background: BG,
    color: '#fff',
    boxSizing: 'border-box',
    padding: '20px 16px 24px',
    display: 'flex',
    flexDirection: 'column',
    fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif',
    WebkitFontSmoothing: 'antialiased',
  };

  const goActive = () => {
    setIsPaused(false);
    setScreen('active');
  };

  const cancelCountdownAndGoActive = () => {
    stopElevenLabsPlayback();
    goActive();
  };

  return (
    <>
      <div style={{position: 'fixed', top: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: '420px', zIndex: screen === 'active' ? 1 : -1, opacity: screen === 'active' ? 1 : 0, pointerEvents: screen === 'active' ? 'auto' : 'none' }}>
        <KaylaAvatar ref={kaylaRef} livekitUrl={livekitUrl} livekitToken={livekitToken} />
      </div>
      <style>{`
        @keyframes sixthSenseSosPulse {
          0%, 100% {
            transform: scale(1);
            filter: drop-shadow(0 0 14px rgba(239, 68, 68, 0.55));
          }
          50% {
            transform: scale(1.08);
            filter: drop-shadow(0 0 32px rgba(239, 68, 68, 0.95));
          }
        }
      `}</style>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-hidden
        style={hiddenVideoStyle}
      />

      {screen === 'launch' && (
        <div style={shell}>
          <header style={{ textAlign: 'center', marginTop: '8vh' }}>
            <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 700, color: '#fff', letterSpacing: '-0.02em' }}>
              Sixth Sense
            </h1>
            <p style={{ margin: '10px 0 0', fontSize: '15px', color: '#9ca3af' }}>
              Your AI seeing companion
            </p>
          </header>

          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 0' }}>
          </div>

          <button
            type="button"
            onClick={goActive}
            style={{ width: '100%', padding: '22px 20px', fontSize: '22px', fontWeight: 800, letterSpacing: '0.06em', color: '#fff', background: BLUE, border: 'none', borderRadius: '14px', cursor: 'pointer', boxShadow: '0 8px 24px rgba(74, 158, 255, 0.35)' }}
          >
            START
          </button>
        </div>
      )}
      {screen === 'active' && (
        <div style={{ ...shell, position: 'relative' }}>
          <button
            type="button"
            aria-label="Emergency contacts"
            onClick={() => setScreen('contacts')}
            style={{
              position: 'absolute',
              top: '12px',
              right: '12px',
              zIndex: 2,
              width: '40px',
              height: '40px',
              padding: 0,
              border: '1px solid #2a2a38',
              borderRadius: '10px',
              background: '#14141f',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden
            >
              <path
                d="M16 11c1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 3-1.34 3-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0h-.29c.28.62.29 1.26.29 1.91V19h6v-1.5c0-1.47-2.97-2.5-6-2.5z"
                fill="#9ca3af"
              />
            </svg>
          </button>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              marginBottom: '16px',
              paddingRight: '48px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <span
                aria-hidden
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  background: isPaused
                    ? '#6b7280'
                    : ttsUi.speaking
                      ? '#a855f7'
                      : '#22c55e',
                  boxShadow:
                    isPaused || ttsUi.speaking
                      ? ttsUi.speaking
                        ? '0 0 0 4px rgba(168, 85, 247, 0.28)'
                        : 'none'
                      : '0 0 0 4px rgba(34, 197, 94, 0.25)',
                }}
              />
              <span
                style={{
                  fontSize: '14px',
                  color: '#d1d5db',
                  fontWeight: 500,
                }}
              >
                {isPaused
                  ? 'Paused...'
                  : ttsUi.speaking
                    ? ttsUi.source === 'triggered'
                      ? 'Speaking… (you asked)'
                      : 'Speaking… (automatic)'
                    : 'Listening...'}
              </span>
            </div>
            {!isPaused && ttsUi.speaking && (
              <span
                style={{
                  fontSize: '12px',
                  color: '#6b7280',
                  paddingLeft: '22px',
                  lineHeight: 1.35,
                }}
              >
                {ttsUi.source === 'triggered'
                  ? 'This reply is from Ask or a voice command.'
                  : 'This reply is from the timed scan.'}
              </span>
            )}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                paddingLeft: '2px',
                paddingTop: '4px',
              }}
            >
              <span
                id="auto-update-label"
                style={{ fontSize: '13px', color: '#9ca3af', fontWeight: 500 }}
              >
                Auto
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoUpdate}
                aria-labelledby="auto-update-label"
                onClick={() => setAutoUpdate((v) => !v)}
                style={{
                  position: 'relative',
                  width: '44px',
                  height: '24px',
                  flexShrink: 0,
                  borderRadius: '12px',
                  border: 'none',
                  cursor: 'pointer',
                  background: autoUpdate ? BLUE : '#374151',
                  transition: 'background 0.15s ease',
                  padding: 0,
                }}
              >
                <span
                  aria-hidden
                  style={{
                    position: 'absolute',
                    top: '3px',
                    left: autoUpdate ? '23px' : '3px',
                    width: '18px',
                    height: '18px',
                    borderRadius: '50%',
                    background: '#fff',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.35)',
                    transition: 'left 0.15s ease',
                  }}
                />
              </button>
            </div>
          </div>

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px', minHeight: 0, paddingTop: '300px' }}>
            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              style={{ width: '100%', maxWidth: '420px', padding: '16px 18px', borderRadius: '12px', background: '#14141f', border: '1px solid #1f1f2e', color: '#fff', fontSize: '16px', lineHeight: 1.5, textAlign: 'center' }}
            >
              {narration}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginTop: 'auto', paddingTop: '8px' }}>
            <button type="button" onClick={() => analyzeFrameRef.current?.()} style={{ padding: '14px 8px', fontSize: '14px', fontWeight: 600, color: '#fff', background: '#374151', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: '10px',
              marginTop: 'auto',
              paddingTop: '8px',
            }}
          >
            <button
              type="button"
              onClick={() =>
                analyzeFrameRef.current?.({
                  updateNarration: true,
                  speechSource: 'triggered',
                })
              }
              style={{
                padding: '14px 8px',
                fontSize: '14px',
                fontWeight: 600,
                color: '#fff',
                background: '#374151',
                border: 'none',
                borderRadius: '12px',
                cursor: 'pointer',
              }}
            >
              Ask
            </button>
            <button
              type="button"
              onClick={() => {
                if (isPaused) {
                  setIsPaused(false);
                  queueMicrotask(() =>
                    analyzeFrameRef.current?.({
                      updateNarration: true,
                      speechSource: 'triggered',
                    }),
                  );
                } else {
                  setIsPaused(true);
                  stopElevenLabsPlayback();
                }
              }}
              style={{
                padding: '14px 8px',
                fontSize: '14px',
                fontWeight: 600,
                color: '#fff',
                background: '#dc2626',
                border: 'none',
                borderRadius: '12px',
                cursor: 'pointer',
              }}
            >
              {isPaused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={() => setScreen('sos')}
              style={{
                padding: '14px 8px',
                fontSize: '14px',
                fontWeight: 600,
                color: '#fff',
                background: '#ea580c',
                border: 'none',
                borderRadius: '12px',
                cursor: 'pointer',
              }}
            >
              SOS
            </button>
          </div>
        </div>
      )}

      {screen === 'contacts' && (
        <div style={shell}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              marginBottom: '20px',
            }}
          >
            <button
              type="button"
              aria-label="Back to active screen"
              onClick={() => setScreen('active')}
              style={{
                flexShrink: 0,
                width: '40px',
                height: '40px',
                border: '1px solid #2a2a38',
                borderRadius: '10px',
                background: '#14141f',
                color: '#fff',
                fontSize: '20px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
            >
              ←
            </button>
            <h1
              style={{
                margin: 0,
                flex: 1,
                fontSize: '20px',
                fontWeight: 700,
                color: '#fff',
                textAlign: 'center',
              }}
            >
              Emergency Contacts
            </h1>
            <span style={{ width: '40px', flexShrink: 0 }} aria-hidden />
          </div>

          {contactsLoading ? (
            <p style={{ color: '#9ca3af', textAlign: 'center', margin: '24px 0' }}>
              Loading…
            </p>
          ) : (
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                marginBottom: '16px',
              }}
            >
              {contactsList.map((c, index) => (
                <li
                  key={`${c.name}-${c.phone}-${index}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    background: '#14141f',
                    border: '1px solid #1f1f2e',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '16px',
                        fontWeight: 600,
                        color: '#fff',
                      }}
                    >
                      {c.name}
                    </div>
                    <div style={{ fontSize: '14px', color: '#9ca3af', marginTop: '4px' }}>
                      {c.phone}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${c.name}`}
                    onClick={async () => {
                      try {
                        const res = await fetch(`${CONTACTS_API_URL}/${index}`, {
                          method: 'DELETE',
                        });
                        const data = await res.json().catch(() => ({}));
                        if (res.ok && Array.isArray(data.contacts)) {
                          setContactsList(data.contacts.slice(0, 4));
                        }
                      } catch {
                        /* noop */
                      }
                    }}
                    style={{
                      flexShrink: 0,
                      padding: '8px 12px',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: '#fff',
                      background: '#dc2626',
                      border: 'none',
                      borderRadius: '8px',
                      cursor: 'pointer',
                    }}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setContactsFormError('');
              const name = newContactName.trim();
              const phone = newContactPhone.trim();
              if (!name || !phone) {
                setContactsFormError('Name and phone are required.');
                return;
              }
              try {
                const res = await fetch(CONTACTS_API_URL, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ name, phone }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                  setContactsFormError(data.error || 'Could not add contact.');
                  return;
                }
                if (Array.isArray(data.contacts)) {
                  setContactsList(data.contacts.slice(0, 4));
                }
                setNewContactName('');
                setNewContactPhone('');
              } catch {
                setContactsFormError('Network error.');
              }
            }}
            style={{
              marginTop: 'auto',
              paddingTop: '12px',
              borderTop: '1px solid #1f1f2e',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            {contactsFormError ? (
              <p style={{ margin: 0, fontSize: '13px', color: '#f87171' }}>
                {contactsFormError}
              </p>
            ) : null}
            <input
              type="text"
              placeholder="Name"
              value={newContactName}
              onChange={(e) => setNewContactName(e.target.value)}
              autoComplete="name"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '12px 14px',
                fontSize: '16px',
                borderRadius: '10px',
                border: '1px solid #2a2a38',
                background: '#12121a',
                color: '#fff',
              }}
            />
            <input
              type="tel"
              placeholder="Phone Number"
              value={newContactPhone}
              onChange={(e) => setNewContactPhone(e.target.value)}
              autoComplete="tel"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '12px 14px',
                fontSize: '16px',
                borderRadius: '10px',
                border: '1px solid #2a2a38',
                background: '#12121a',
                color: '#fff',
              }}
            />
            <button
              type="submit"
              style={{
                padding: '14px 16px',
                fontSize: '15px',
                fontWeight: 600,
                color: '#fff',
                background: BLUE,
                border: 'none',
                borderRadius: '12px',
                cursor: 'pointer',
              }}
            >
              Add
            </button>
          </form>
        </div>
      )}

      {screen === 'sos' && (
        <div
          style={{
            ...shell,
            background:
              'linear-gradient(180deg, rgba(220, 38, 38, 0.2) 0%, rgba(10, 10, 15, 0.96) 40%, #0a0a0f 100%)',
            borderTop: '3px solid rgba(220, 38, 38, 0.45)',
          }}
        >
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '28px',
              minHeight: 0,
              padding: '24px 16px',
            }}
          >
            <div
              aria-hidden
              style={{
                animation: 'sixthSenseSosPulse 1.2s ease-in-out infinite',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 'clamp(72px, 22vw, 110px)',
                lineHeight: 1,
                filter: 'drop-shadow(0 0 18px rgba(239, 68, 68, 0.65))',
              }}
            >
              ☎️
            </div>
            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(28px, 8vw, 40px)',
                fontWeight: 800,
                color: '#ef4444',
                textAlign: 'center',
                letterSpacing: '-0.02em',
              }}
            >
              Calling 911
            </h1>
            <div
              aria-live="polite"
              style={{
                fontSize: 'clamp(44px, 14vw, 64px)',
                fontWeight: 800,
                color: '#fca5a5',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {sosSecondsLeft != null ? sosSecondsLeft : COUNTDOWN_SECONDS}
            </div>

            <button
              type="button"
              onClick={cancelCountdownAndGoActive}
              style={{
                width: '200px',
                height: '200px',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                fontSize: '20px',
                fontWeight: 800,
                color: '#fff',
                background: '#dc2626',
                border: 'none',
                borderRadius: '50%',
                cursor: 'pointer',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
              }}
            >
              CANCEL
            </button>
          </div>
        </div>
      )}

      {screen === 'help' && (
        <div
          style={{
            ...shell,
            background:
              'linear-gradient(180deg, rgba(220, 38, 38, 0.18) 0%, rgba(10, 10, 15, 0.96) 45%, #0a0a0f 100%)',
            borderTop: '3px solid rgba(220, 38, 38, 0.4)',
          }}
        >
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '16px',
              minHeight: 0,
              padding: '24px 16px',
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: '22px',
                fontWeight: 700,
                color: '#fff',
                textAlign: 'center',
                maxWidth: '340px',
                lineHeight: 1.3,
              }}
            >
              Contacting Emergency Contacts
            </h2>

            <div
              aria-live="polite"
              style={{
                fontSize: 'clamp(44px, 14vw, 64px)',
                fontWeight: 800,
                color: '#fca5a5',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {helpSecondsLeft != null ? helpSecondsLeft : COUNTDOWN_SECONDS}
            </div>

            {helpContactsLoading ? (
              <p style={{ color: '#9ca3af', margin: 0 }}>Loading contacts…</p>
            ) : (
              <ul
                style={{
                  listStyle: 'none',
                  margin: 0,
                  padding: 0,
                  width: '100%',
                  maxWidth: '360px',
                  maxHeight: 'min(28vh, 200px)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  overflowY: 'auto',
                }}
              >
                {helpContactsList.map((c, index) => (
                  <li
                    key={`${c.name}-${c.phone}-${index}`}
                    style={{
                      padding: '14px 16px',
                      borderRadius: '12px',
                      background: 'rgba(30, 30, 42, 0.85)',
                      border: '1px solid rgba(239, 68, 68, 0.25)',
                      color: '#e5e7eb',
                      fontSize: '15px',
                      fontWeight: 600,
                    }}
                  >
                    <span style={{ display: 'block', color: '#fff' }}>{c.name}</span>
                    <span
                      style={{
                        display: 'block',
                        marginTop: '4px',
                        fontSize: '14px',
                        fontWeight: 500,
                        color: '#9ca3af',
                      }}
                    >
                      {c.phone}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={cancelCountdownAndGoActive}
              style={{
                width: '200px',
                height: '200px',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                fontSize: '20px',
                fontWeight: 800,
                color: '#fff',
                background: '#dc2626',
                border: 'none',
                borderRadius: '50%',
                cursor: 'pointer',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
              }}
            >
              CANCEL
            </button>
          </div>
        </div>
      )}
    </>
  );
}