import { ImageResponse } from 'next/og';

export const alt =
  'Treefrog Guard — Shinobi Pre-Trade Liquidity & Safe Strike Cap Scroll for Solana';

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
          backgroundColor: '#09080c',
          backgroundImage:
            'radial-gradient(circle at 18% 0%, rgba(255, 90, 31, 0.28), transparent 52%), radial-gradient(circle at 86% 12%, rgba(56, 189, 248, 0.2), transparent 48%)',
          padding: '54px 64px',
          color: '#faf4e8',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Top headband bar */}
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
                width: 72,
                height: 72,
                borderRadius: 16,
                backgroundColor: '#131118',
                border: '3px solid #ff5a1f',
                boxShadow: '5px 5px 0 0 #020104',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg
                width="50"
                height="50"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M14 20.5C18.8 11.6 25 7.8 32 7.8C39 7.8 45.2 11.6 50 20.5"
                  stroke="#38bdf8"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M48.5 22.4L56.2 20.6L54.4 24.6L56.8 27L48.8 26.4Z"
                  fill="#181c2e"
                  stroke="#09080c"
                  strokeWidth="2"
                />
                <path
                  d="M15.6 34.5C12.5 34.2 10.4 31.3 10.4 27.5C10.4 22.9 14 19.3 18.6 19.3C22.1 19.3 25 21.4 26.1 24.2C28 23.6 30 23.2 32 23.2C34 23.2 36 23.6 37.9 24.2C39 21.4 41.9 19.3 45.4 19.3C50 19.3 53.6 22.9 53.6 27.5C53.6 31.3 51.5 34.2 48.4 34.5C49.6 38.3 48.4 43.4 44.6 47.2C41 50.8 36.7 52.6 32 52.6C27.3 52.6 23 50.8 19.4 47.2C15.6 43.4 14.4 38.3 15.6 34.5Z"
                  fill="#ff5a1f"
                  stroke="#09080c"
                  strokeWidth="2.3"
                />
                <path
                  d="M21.6 45C24.7 49.4 28.2 51.4 32 51.4C35.8 51.4 39.3 49.4 42.4 45C38.9 46.6 35.4 47.3 32 47.3C28.6 47.3 25.1 46.6 21.6 45Z"
                  fill="#f5e6c8"
                />
                <path
                  d="M13.6 21.8C19.6 19.9 25.8 19.2 32 19.2C38.2 19.2 44.4 19.9 50.4 21.8L49.5 26.2C43.7 24.7 37.8 24.1 32 24.1C26.2 24.1 20.3 24.7 14.5 26.2L13.6 21.8Z"
                  fill="#181c2e"
                  stroke="#09080c"
                  strokeWidth="2"
                />
                <rect
                  x="24.2"
                  y="19"
                  width="15.6"
                  height="6.4"
                  rx="1.6"
                  fill="#e4ddd0"
                  stroke="#09080c"
                  strokeWidth="1.8"
                />
                <circle cx="19.5" cy="28.3" r="4.8" fill="#09080c" />
                <circle cx="19.5" cy="28.3" r="3.5" fill="#fbbf24" />
                <rect x="16.6" y="27.3" width="5.8" height="2" rx="1" fill="#09080c" />
                <circle cx="44.5" cy="28.3" r="4.8" fill="#09080c" />
                <circle cx="44.5" cy="28.3" r="3.5" fill="#fbbf24" />
                <rect x="41.6" y="27.3" width="5.8" height="2" rx="1" fill="#09080c" />
                <path
                  d="M22.4 41.6C26.2 44.6 37.8 44.6 41.6 41.6"
                  stroke="#09080c"
                  strokeWidth="2.7"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span
                style={{
                  fontSize: 40,
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  color: '#faf4e8',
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
              padding: '10px 20px',
              borderRadius: 10,
              border: '2px solid #3f3149',
              backgroundColor: '#131118',
              boxShadow: '4px 4px 0 0 #020104',
              color: '#38bdf8',
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: '0.06em',
            }}
          >
            MOUNT MYŌBOKU · SHINOBI PRE-TRADE SCROLL · 忍
          </div>
        </div>

        {/* Center headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            style={{
              display: 'flex',
              fontSize: 56,
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: '-0.02em',
              color: '#faf4e8',
            }}
          >
            Unseal the Scroll Before You Strike
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 24,
              lineHeight: 1.4,
              color: '#bfb4a8',
              maxWidth: 960,
            }}
          >
            Simulate true Buy → Sell Jutsu Round-Trip Cost, forge your Safe Strike Cap, stress-test Chakra Drains, and block Genjutsu Traps on Solana.
          </div>
        </div>

        {/* Miniature Manga Panel preview bar */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            padding: '24px 28px',
            borderRadius: 16,
            backgroundColor: '#131118',
            border: '3px solid #3f3149',
            boxShadow: '6px 6px 0 0 #020104',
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
                  color: '#bfb4a8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  fontWeight: 700,
                }}
              >
                Target Strike
              </span>
              <span style={{ fontSize: 32, fontWeight: 800, color: '#faf4e8' }}>
                $5,000
              </span>
            </div>

            <div style={{ display: 'flex', fontSize: 28, color: '#ff5a1f', fontWeight: 800 }}>→</div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span
                style={{
                  fontSize: 14,
                  color: '#22d3a6',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  fontWeight: 700,
                }}
              >
                Safe Strike Cap (5%)
              </span>
              <span style={{ fontSize: 32, fontWeight: 800, color: '#22d3a6' }}>
                $1,250
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                padding: '10px 18px',
                borderRadius: 10,
                backgroundColor: 'rgba(244, 63, 94, 0.16)',
                border: '2px solid #f43f5e',
                boxShadow: '3px 3px 0 0 #020104',
                color: '#f43f5e',
                fontSize: 18,
                fontWeight: 800,
              }}
            >
              18.4% Jutsu Cost · HIGH DANGER · 危
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              width: '100%',
              height: 16,
              borderRadius: 999,
              overflow: 'hidden',
              backgroundColor: '#1c1824',
              border: '2px solid #3f3149',
            }}
          >
            <div style={{ width: '81.6%', height: '100%', backgroundColor: '#22d3a6' }} />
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
