import { ImageResponse } from 'next/og';

export const alt = 'Treefrog Guard — Pre-Trade Liquidity & Max Safe Buy Guard for Solana';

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
          backgroundColor: '#050907',
          backgroundImage:
            'radial-gradient(circle at 20% 0%, rgba(101, 232, 88, 0.16), transparent 55%), radial-gradient(circle at 88% 15%, rgba(45, 212, 191, 0.14), transparent 50%)',
          padding: '56px 64px',
          color: '#edf4ef',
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
                width: 64,
                height: 64,
                borderRadius: 16,
                backgroundColor: 'rgba(101, 232, 88, 0.12)',
                border: '2px solid rgba(101, 232, 88, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg
                width="42"
                height="42"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M14 23C18.5 14 24.8 10 32 10C39.2 10 45.5 14 50 23"
                  stroke="#2dd4bf"
                  strokeWidth="3"
                  strokeLinecap="round"
                  opacity="0.85"
                />
                <path
                  d="M16 34C13 34 11 31.2 11 27.5C11 23 14.5 19.5 19 19.5C22.4 19.5 25.1 21.6 26.2 24.6C28.1 23.9 30 23.5 32 23.5C34 23.5 35.9 23.9 37.8 24.6C38.9 21.6 41.6 19.5 45 19.5C49.5 19.5 53 23 53 27.5C53 31.2 51 34 48 34C49.2 37.6 48.2 42.6 44.5 46.5C41 50.2 36.7 52 32 52C27.3 52 23 50.2 19.5 46.5C15.8 42.6 14.8 37.6 16 34Z"
                  fill="#65e858"
                />
                <circle cx="19.5" cy="27.5" r="4.2" fill="#050907" />
                <circle cx="20.7" cy="26.3" r="1.4" fill="#edf4ef" />
                <circle cx="44.5" cy="27.5" r="4.2" fill="#050907" />
                <circle cx="45.7" cy="26.3" r="1.4" fill="#edf4ef" />
                <path
                  d="M23 41.5C26.2 44.2 37.8 44.2 41 41.5"
                  stroke="#050907"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <span style={{ fontSize: 38, fontWeight: 700, letterSpacing: '-0.02em' }}>
                Treefrog Guard
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 18px',
              borderRadius: 999,
              border: '1px solid #1d2f25',
              backgroundColor: '#0b120e',
              color: '#93ab9c',
              fontSize: 18,
              fontWeight: 600,
            }}
          >
            Pre-Trade Solana Safety Terminal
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
              letterSpacing: '-0.03em',
              color: '#edf4ef',
            }}
          >
            Check Before You Ape on Solana
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 24,
              lineHeight: 1.4,
              color: '#93ab9c',
              maxWidth: 940,
            }}
          >
            Simulate true Buy → Sell round-trip cost, calculate your Max Safe Buy size, stress-test LP drains, and block honeypot traps.
          </div>
        </div>

        {/* Miniature Pre-Trade Round-Trip preview bar */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            padding: '24px 28px',
            borderRadius: 18,
            backgroundColor: '#0b120e',
            border: '1px solid #1d2f25',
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
              <span style={{ fontSize: 14, color: '#93ab9c', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Target Buy
              </span>
              <span style={{ fontSize: 30, fontWeight: 700, color: '#edf4ef' }}>
                $5,000
              </span>
            </div>

            <div style={{ display: 'flex', fontSize: 26, color: '#5d7567' }}>→</div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 14, color: '#2dd4bf', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Max Safe Buy (5%)
              </span>
              <span style={{ fontSize: 30, fontWeight: 700, color: '#2dd4bf' }}>
                $1,250
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                padding: '8px 14px',
                borderRadius: 10,
                backgroundColor: 'rgba(244, 63, 94, 0.14)',
                border: '1px solid rgba(244, 63, 94, 0.45)',
                color: '#f43f5e',
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              18.4% Round-Trip Cost · HIGH RISK
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              width: '100%',
              height: 14,
              borderRadius: 999,
              overflow: 'hidden',
              backgroundColor: '#121d17',
            }}
          >
            <div style={{ width: '81.6%', height: '100%', backgroundColor: '#2dd4bf' }} />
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
