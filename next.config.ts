import type { NextConfig } from "next";

const gtmEnabled = Boolean(process.env.NEXT_PUBLIC_GTM_ID);

const cspDirectives = [
  "default-src 'self'",
  [
    "script-src 'self' 'unsafe-inline'",
    process.env.NODE_ENV !== "production" ? "'unsafe-eval'" : "",
    gtmEnabled ? "https://www.googletagmanager.com" : "",
  ]
    .filter(Boolean)
    .join(" "),
  "style-src 'self' 'unsafe-inline'",
  [
    "img-src 'self' data: blob:",
    gtmEnabled ? "https://www.googletagmanager.com https://www.google-analytics.com" : "",
  ]
    .filter(Boolean)
    .join(" "),
  "font-src 'self' data:",
  [
    "connect-src 'self'",
    gtmEnabled ? "https://www.googletagmanager.com https://www.google-analytics.com" : "",
  ]
    .filter(Boolean)
    .join(" "),
  gtmEnabled ? "frame-src https://www.googletagmanager.com" : "frame-src 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: cspDirectives.join("; "),
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
