import { ImageResponse } from 'next/og';

export const alt =
  'Treefrog Guard — Shinobi Pre-Trade Liquidity & Max Safe Buy Scroll for Solana';

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#0b0a0c',
          backgroundImage:
            'radial-gradient(circle at 18% 0%, rgba(230, 82, 44, 0.22), transparent 54%), radial-gradient(circle at 86% 14%, rgba(229, 185, 92, 0.14), transparent 50%)',
          padding: '56px 64px',
          color: '#f6f1e9',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Top brand bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: 16,
                backgroundColor: 'rgba(230, 82, 44, 0.14)',
                border: '2px solid rgba(230, 82, 44, 0.55)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg
                width="46"
                height="46"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M15 20.5C19.6 12.2 25.4 8.5 32 8.5C38.6 8.5 44.4 12.2 49 20.5"
                  stroke="#e5b95c"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  opacity="0.9"
                />
                <path
                  d="M48.5 22.8L55.2 21.2L53.8 24.8L55.8 26.8L48.8 26.4Z"
                  fill="#1d2236"
                />
                <path
                  d="M15.8 34.5C12.8 34.2 10.8 31.4 10.8 27.6C10.8 23.1 14.3 19.6 18.8 19.6C22.2 19.6 25 21.6 26.1 24.4C28 23.8 30 23.4 32 23.4C34 23.4 36 23.8 37.9 24.4C39 21.6 41.8 19.6 45.2 19.6C49.7 19.6 53.2 23.1 53.2 27.6C53.2 31.4 51.2 34.2 48.2 34.5C49.4 38.2 48.3 43.2 44.5 47C41 50.6 36.7 52.4 32 52.4C27.3 52.4 23 50.6 19.5 47C15.7 43.2 14.6 38.2 15.8 34.5Z"
                  fill="#e6522c"
                />
                <path
                  d="M21.8 45.2C24.8 49.4 28.2 51.4 32 51.4C35.8 51.4 39.2 49.4 42.2 45.2C38.8 46.8 35.4 47.4 32 47.4C28.6 47.4 25.2 46.8 21.8 45.2Z"
                  fill="#f5e6c8"
                  fillOpacity="0.92"
                />
                <path
                  d="M14 22C19.8 20.2 25.8 19.5 32 19.5C38.2 19.5 44.2 20.2 50 22L49.2 26.2C43.6 24.8 37.8 24.2 32 24.2C26.2 24.2 20.4 24.8 14.8 26.2L14 22Z"
                  fill="#1d2236"
                />
                <rect
                  x="25"
                  y="19.6"
                  width="14"
                  height="5.6"
                  rx="1.5"
                  fill="#dfd8cb"
                  stroke="#0b0a0c"
                  strokeWidth="0.9"
                />
                <circle cx="19.5" cy="28.2" r="4.6" fill="#0b0a0c" />
                <circle cx="19.5" cy="28.2" r="3.5" fill="#e5b95c" />
                <rect x="16.7" y="27.3" width="5.6" height="1.8" rx="0.9" fill="#0b0a0c" />
                <circle cx="44.5" cy="28.2" r="4.6" fill="#0b0a0c" />
                <circle cx="44.5" cy="28.2" r="3.5" fill="#e5b95c" />
                <rect x="41.7" y="27.3" width="5.6" height="1.8" rx="0.9" fill="#0b0a0c" />
                <path
                  d="M22.8 41.6C26.4 44.4 37.6 44.4 41.2 41.6"
                  stroke="#0b0a0c"
                  strokeWidth="2.7"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span
                style={{
                  fontSize: 38,
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: '#f6f1e9',
                }}
              >
                Treefrog Guard
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 18px',
              borderRadius: 999,
              border: '1px solid #2e2629',
              backgroundColor: '#131115',
              color: '#e5b95c',
              fontSize: 17,
              fontWeight: 600,
              letterSpacing: '0.04em',
            }}
          >
            MOUNT MYŌBOKU · SOLANA PRE-TRADE SCROLL
          </div>
        </div>

        {/* Center headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            style={{
              display: 'flex',
              fontSize: 54,
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: '-0.02em',
              color: '#f6f1e9',
            }}
          >
            Scout Before You Leap on Solana
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 24,
              lineHeight: 1.4,
              color: '#b5a99c',
              maxWidth: 940,
            }}
          >
            Simulate true Buy → Sell round-trip cost, calculate your Max Safe Buy size, stress-test LP drains, and block ambush traps.
          </div>
        </div>

        {/* Miniature Pre-Trade Scroll preview bar */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            padding: '24px 28px',
            borderRadius: 18,
            backgroundColor: '#131115',
            border: '1px solid #2e2629',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span
                style={{
                  fontSize: 14,
                  color: '#b5a99c',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                }}
              >
                Target Buy
              </span>
              <span style={{ fontSize: 30, fontWeight: 700, color: '#f6f1e9' }}>
                $5,000
              </span>
            </div>

            <div style={{ display: 'flex', fontSize: 26, color: '#7e7268' }}>→</div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span
                style={{
                  fontSize: 14,
                  color: '#34d399',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                }}
              >
                Max Safe Buy (5%)
              </span>
              <span style={{ fontSize: 30, fontWeight: 700, color: '#34d399' }}>
                $1,250
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                padding: '8px 16px',
                borderRadius: 10,
                backgroundColor: 'rgba(244, 63, 94, 0.14)',
                border: '2px solid rgba(244, 63, 94, 0.55)',
                color: '#f43f5e',
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              18.4% Round-Trip Cost · HIGH DANGER
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              width: '100%',
              height: 14,
              borderRadius: 999,
              overflow: 'hidden',
              backgroundColor: '#1c181e',
            }}
          >
            <div style={{ width: '81.6%', height: '100%', backgroundColor: '#34d399' }} />
            <div style={{ width: '18.4%', height: '100%', backgroundColor: '#f43f5e' }} />
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
