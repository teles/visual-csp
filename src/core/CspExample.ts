/**
 * A realistic policy for a small store site, loaded by "Try an example" so a
 * first-time visitor sees the visual builder and the findings without having
 * to bring a policy of their own. It mixes good choices (object-src 'none',
 * frame-ancestors 'none') with common mistakes ('unsafe-inline' and hosts known
 * to allow bypasses in script-src).
 */
export const EXAMPLE_POLICY = {
  projectName: 'Example Store',
  projectUrl: 'https://example.com',
  policy: [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com https://www.google.com https://www.gstatic.com https://cdn.jsdelivr.net https://connect.facebook.net",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: https:",
    "connect-src 'self' https://api.example.com https://www.google-analytics.com",
    'frame-src https://www.youtube.com',
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; '),
} as const;
