import { useEffect, useRef, useState } from 'react';

const BG = '#0a0a0f';
const BLUE = '#4a9eff';
const ANALYZE_URL = 'http://localhost:3001/analyze';
const CAPTURE_INTERVAL_MS = 15_000;
let isSpeaking = false;

function parseDescriptionFromResponse(data) {
  if (typeof data === 'string') return data;
  if (data && typeof data.description === 'string') return data.description;
  if (data && typeof data.text === 'string') return data.text;
  if (data && typeof data.message === 'string') return data.message;
  return null;
}

async function speakDescription(text) {
  if (isSpeaking) return; // skip if already speaking
  try {
    isSpeaking = true;
    const res = await fetch('http://localhost:3001/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    const audioBlob = await res.blob()
    const audioUrl = URL.createObjectURL(audioBlob)
    const audio = new Audio(audioUrl)
    audio.play()
    audio.onended = () => {
      isSpeaking = false;
    }
  } catch (err) {
    console.error('Speech error:', err)
    isSpeaking = false;
  }
}

function isCloseProximityDescription(text) {
  if (!text || typeof text !== 'string') return false;
  const lower = text.toLowerCase();
  if (lower.includes('very close')) return true;
  return /\bclose\b/.test(lower);
}

export default function App() {
  const [screen, setScreen] = useState('launch');
  const [narration, setNarration] = useState('Path is clear.');
  const [isPaused, setIsPaused] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const intervalRef = useRef(null);
  const analyzeFrameRef = useRef(null);

  useEffect(() => {
    if (screen !== 'active') {
      setIsPaused(false);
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

    async function analyzeFrameImpl() {
      const video = videoRef.current;
      const stream = streamRef.current;
      if (cancelled || !video || !stream || analyzeLockRef.current) return;

      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState !== 'live') return;
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return;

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
          if (!cancelled && !res.ok) {
            setNarration('Analysis request failed. Path is clear.');
          }
          return;
        }

        const data = await res.json().catch(() => null);
        const description = parseDescriptionFromResponse(data);
        if (cancelled || !description) return;

        setNarration(description);
        speakDescription(description);

        if (isCloseProximityDescription(description)) {
          analyzeLockRef.current = false;
          setTimeout(() => {
            if (!cancelled) analyzeFrameImpl();
          }, 0);
        }
      } catch {
        if (!cancelled) {
          setNarration('Unable to reach analysis service.');
        }
      } finally {
        analyzeLockRef.current = false;
      }
    }

    analyzeFrameRef.current = analyzeFrameImpl;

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
    if (screen !== 'active' || isPaused) {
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
    intervalRef.current = window.setInterval(tick, CAPTURE_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (intervalRef.current != null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [screen, isPaused]);

  useEffect(() => {
    if (screen !== 'active' || isPaused) return undefined;

    const SpeechRecognition = window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.log('Speech not supported');
      return undefined;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onstart = () => console.log('Recognition started');

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join('')
        .trim();
      console.log(`Heard: ${transcript}`);
      if (transcript.toLowerCase().includes('hey kayla')) {
        analyzeFrameRef.current?.();
      }
    };

    recognition.onerror = (e) => console.log('Error:', e.error);

    let alive = true;
    recognition.onend = () => {
      if (!alive) return;
      try {
        recognition.start();
      } catch {
        /* already running */
      }
    };

    try {
      recognition.start();
    } catch {
      /* duplicate start */
    }

    return () => {
      alive = false;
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
  }, [screen, isPaused]);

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
    fontFamily:
      'system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif',
    WebkitFontSmoothing: 'antialiased',
  };

  const goActive = () => {
    setIsPaused(false);
    setScreen('active');
  };

  return (
    <>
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
            <h1
              style={{
                margin: 0,
                fontSize: '28px',
                fontWeight: 700,
                color: '#fff',
                letterSpacing: '-0.02em',
              }}
            >
              Sixth Sense
            </h1>
            <p
              style={{
                margin: '10px 0 0',
                fontSize: '15px',
                color: '#9ca3af',
              }}
            >
              Your AI seeing companion
            </p>
          </header>

          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '32px 0',
            }}
          >
            <div
              role="img"
              aria-label="Avatar placeholder"
              style={{
                width: 'min(56vw, 220px)',
                height: 'min(56vw, 220px)',
                borderRadius: '50%',
                border: `3px solid ${BLUE}`,
                background: '#12121a',
              }}
            />
          </div>

          <button
            type="button"
            onClick={goActive}
            style={{
              width: '100%',
              padding: '22px 20px',
              fontSize: '22px',
              fontWeight: 800,
              letterSpacing: '0.06em',
              color: '#fff',
              background: BLUE,
              border: 'none',
              borderRadius: '14px',
              cursor: 'pointer',
              boxShadow: '0 8px 24px rgba(74, 158, 255, 0.35)',
            }}
          >
            START
          </button>
        </div>
      )}

      {screen === 'active' && (
        <div style={shell}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginBottom: '16px',
            }}
          >
            <span
              aria-hidden
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '50%',
                background: isPaused ? '#6b7280' : '#22c55e',
                boxShadow: isPaused
                  ? 'none'
                  : '0 0 0 4px rgba(34, 197, 94, 0.25)',
              }}
            />
            <span
              style={{ fontSize: '14px', color: '#d1d5db', fontWeight: 500 }}
            >
              {isPaused ? 'Paused' : 'Listening...'}
            </span>
          </div>

          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '20px',
              minHeight: 0,
            }}
          >
            <div
              role="img"
              aria-label="Avatar placeholder"
              style={{
                width: 'min(52vw, 200px)',
                height: 'min(52vw, 200px)',
                borderRadius: '50%',
                border: `3px solid ${BLUE}`,
                background: '#12121a',
              }}
            />

            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              style={{
                width: '100%',
                maxWidth: '420px',
                padding: '16px 18px',
                borderRadius: '12px',
                background: '#14141f',
                border: '1px solid #1f1f2e',
                color: '#fff',
                fontSize: '16px',
                lineHeight: 1.5,
                textAlign: 'center',
              }}
            >
              {narration}
            </div>
          </div>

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
              onClick={() => analyzeFrameRef.current?.()}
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
              onClick={() => setIsPaused((p) => !p)}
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
              onClick={() => setScreen('emergency')}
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

      {screen === 'emergency' && (
        <div
          style={{
            ...shell,
            background:
              'linear-gradient(180deg, rgba(220, 38, 38, 0.22) 0%, rgba(10, 10, 15, 0.96) 45%, #0a0a0f 100%)',
            borderTop: '3px solid rgba(220, 38, 38, 0.5)',
          }}
        >
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              paddingTop: '10vh',
              gap: '16px',
            }}
          >
            <div
              aria-hidden
              style={{
                fontSize: '56px',
                lineHeight: 1,
                filter: 'drop-shadow(0 4px 12px rgba(220, 38, 38, 0.4))',
              }}
            >
              ⚠️
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: '22px',
                fontWeight: 700,
                color: '#ef4444',
              }}
            >
              SOS Active
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: '15px',
                color: '#9ca3af',
                textAlign: 'center',
                maxWidth: '320px',
                lineHeight: 1.45,
              }}
            >
              Notifying your emergency contacts
            </p>

            <ul
              style={{
                listStyle: 'none',
                margin: '24px 0 0',
                padding: 0,
                width: '100%',
                maxWidth: '360px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              {['Mom', 'John'].map((name) => (
                <li
                  key={name}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'rgba(30, 30, 42, 0.85)',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    color: '#e5e7eb',
                    fontSize: '16px',
                    fontWeight: 600,
                  }}
                >
                  {name}
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            onClick={goActive}
            style={{
              width: '100%',
              marginTop: 'auto',
              padding: '16px 20px',
              fontSize: '16px',
              fontWeight: 600,
              color: '#fff',
              background: '#4b5563',
              border: 'none',
              borderRadius: '14px',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
        </div>
      )}
    </>
  );
}
