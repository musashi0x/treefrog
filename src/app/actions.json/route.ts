import { NextResponse } from 'next/server';
import { ACTIONS_CORS_HEADERS } from '@/lib/solana-actions';

export function GET() {
  return NextResponse.json(
    {
      rules: [
        {
          pathPattern: '/token/*',
          apiPath: '/api/actions/guard?mint=*',
        },
        {
          pathPattern: '/blink',
          apiPath: '/api/actions/guard',
        },
        {
          pathPattern: '/api/actions/guard',
          apiPath: '/api/actions/guard',
        },
        {
          pathPattern: '/api/actions/guard/**',
          apiPath: '/api/actions/guard/**',
        },
        {
          pathPattern: '/api/actions/exit',
          apiPath: '/api/actions/guard',
        },
        {
          pathPattern: '/api/actions/exit/**',
          apiPath: '/api/actions/guard/**',
        },
      ],
    },
    { status: 200, headers: ACTIONS_CORS_HEADERS },
  );
}

export function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: ACTIONS_CORS_HEADERS });
}
