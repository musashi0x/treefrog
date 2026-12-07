import { ImageResponse } from 'next/og';

export const size = {
  width: 180,
  height: 180,
};

export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0b0a0c',
          borderRadius: 38,
          border: '2px solid #2e2629',
        }}
      >
        <svg
          width="132"
          height="132"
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
          <path
            d="M29.2 22.4C30.4 21.2 33.6 21.2 34.8 22.4M32 20.8V24"
            stroke="#0b0a0c"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <circle cx="19.5" cy="28.2" r="4.6" fill="#0b0a0c" />
          <circle cx="19.5" cy="28.2" r="3.5" fill="#e5b95c" />
          <rect x="16.7" y="27.3" width="5.6" height="1.8" rx="0.9" fill="#0b0a0c" />
          <circle cx="44.5" cy="28.2" r="4.6" fill="#0b0a0c" />
          <circle cx="44.5" cy="28.2" r="3.5" fill="#e5b95c" />
          <rect x="41.7" y="27.3" width="5.6" height="1.8" rx="0.9" fill="#0b0a0c" />
          <circle cx="29.4" cy="36.2" r="1.15" fill="#0b0a0c" />
          <circle cx="34.6" cy="36.2" r="1.15" fill="#0b0a0c" />
          <path
            d="M22.8 41.6C26.4 44.4 37.6 44.4 41.2 41.6"
            stroke="#0b0a0c"
            strokeWidth="2.7"
            strokeLinecap="round"
          />
        </svg>
      </div>
    ),
    {
      ...size,
    },
  );
}
