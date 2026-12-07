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
          background: '#09080c',
          borderRadius: 38,
          border: '4px solid #3f3149',
        }}
      >
        <svg
          width="134"
          height="134"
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
            d="M28.5 8.5L32 3.2L35.5 8.5"
            fill="#38bdf8"
            stroke="#09080c"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M48.5 22.4L56.2 20.6L54.4 24.6L56.8 27L48.8 26.4Z"
            fill="#181c2e"
            stroke="#09080c"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M15.6 34.5C12.5 34.2 10.4 31.3 10.4 27.5C10.4 22.9 14 19.3 18.6 19.3C22.1 19.3 25 21.4 26.1 24.2C28 23.6 30 23.2 32 23.2C34 23.2 36 23.6 37.9 24.2C39 21.4 41.9 19.3 45.4 19.3C50 19.3 53.6 22.9 53.6 27.5C53.6 31.3 51.5 34.2 48.4 34.5C49.6 38.3 48.4 43.4 44.6 47.2C41 50.8 36.7 52.6 32 52.6C27.3 52.6 23 50.8 19.4 47.2C15.6 43.4 14.4 38.3 15.6 34.5Z"
            fill="#ff5a1f"
            stroke="#09080c"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <path
            d="M21.6 45C24.7 49.4 28.2 51.4 32 51.4C35.8 51.4 39.3 49.4 42.4 45C38.9 46.6 35.4 47.3 32 47.3C28.6 47.3 25.1 46.6 21.6 45Z"
            fill="#f5e6c8"
            stroke="#09080c"
            strokeWidth="1.2"
          />
          <path
            d="M13 27.6C13.8 24.1 16.5 22.4 19.6 22.9L24.2 24.7L23.5 31.6C20 33 15 32.4 13 27.6Z"
            fill="#ff4500"
            fillOpacity="0.82"
          />
          <path
            d="M51 27.6C50.2 24.1 47.5 22.4 44.4 22.9L39.8 24.7L40.5 31.6C44 33 49 32.4 51 27.6Z"
            fill="#ff4500"
            fillOpacity="0.82"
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
          <circle cx="26.4" cy="22.2" r="0.85" fill="#09080c" />
          <circle cx="37.6" cy="22.2" r="0.85" fill="#09080c" />
          <path
            d="M32 20.6C33.2 20.6 34.1 21.4 34.1 22.3C34.1 23.2 33.3 23.8 32.4 23.8C31.5 23.8 30.8 23.2 30.8 22.4"
            stroke="#09080c"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <circle cx="19.5" cy="28.3" r="4.8" fill="#09080c" />
          <circle cx="19.5" cy="28.3" r="3.5" fill="#fbbf24" />
          <rect x="16.6" y="27.3" width="5.8" height="2" rx="1" fill="#09080c" />
          <circle cx="44.5" cy="28.3" r="4.8" fill="#09080c" />
          <circle cx="44.5" cy="28.3" r="3.5" fill="#fbbf24" />
          <rect x="41.6" y="27.3" width="5.8" height="2" rx="1" fill="#09080c" />
          <circle cx="29.4" cy="36.2" r="1.25" fill="#09080c" />
          <circle cx="34.6" cy="36.2" r="1.25" fill="#09080c" />
          <path
            d="M22.4 41.6C26.2 44.6 37.8 44.6 41.6 41.6"
            stroke="#09080c"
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
