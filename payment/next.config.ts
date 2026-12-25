import type { NextConfig } from 'next';

// Kopfzeilen für alles. Die Content-Security-Policy der Seiten setzt src/proxy.ts, weil sie je Anfrage eine Nonce braucht.
const headers = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), usb=(), browsing-topics=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];
const apiHeaders = [
  { key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'" },
  { key: 'Cache-Control', value: 'no-store' },
];

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: import.meta.dirname,
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ['pg', 'nodemailer'],
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      { source: '/:path*', headers },
      { source: '/api/:path*', headers: apiHeaders },
      { source: '/hooks/:path*', headers: apiHeaders },
    ];
  },
};
export default config;
