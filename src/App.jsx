import { useState } from 'react';

const BG = '#0a0a0f';
const BLUE = '#4a9eff';

export default function App() {
  const [screen, setScreen] = useState('launch');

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

  if (screen === 'launch') {
    return (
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
          onClick={() => setScreen('active')}
          style={{
            width: '100%',
            padding: '18px 20px',
            fontSize: '18px',
            fontWeight: 700,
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
    );
  }

  if (screen === 'active') {
    return (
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
              background: '#22c55e',
              boxShadow: '0 0 0 4px rgba(34, 197, 94, 0.25)',
            }}
          />
          <span style={{ fontSize: '14px', color: '#d1d5db', fontWeight: 500 }}>
            Listening...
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
            Path is clear.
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
            Pause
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
    );
  }

  /* emergency */
  return (
    <div
      style={{
        ...shell,
        background: 'linear-gradient(180deg, rgba(220, 38, 38, 0.22) 0%, rgba(10, 10, 15, 0.96) 45%, #0a0a0f 100%)',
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
        onClick={() => setScreen('active')}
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
  );
}
