import { createMiddleware } from 'hono/factory';

/** Adds the security headers to every API answer (SEG-10, SEG-11). */
export const securityHeaders = createMiddleware(async (context, next) => {
  await next();
  context.header('X-Content-Type-Options', 'nosniff');
  context.header('Referrer-Policy', 'no-referrer');
  context.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  context.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  context.header('Cache-Control', 'no-store');
  context.res.headers.delete('X-Powered-By');
});
