import * as Sentry from '@sentry/node';

/**
 * Initialise Sentry for the NestJS API.
 *
 * Environment variables:
 *   SENTRY_DSN                 - required; without it Sentry is a no-op
 *   SENTRY_ENVIRONMENT         - default: development
 *   SENTRY_RELEASE             - default: npm package version
 *   SENTRY_TRACES_SAMPLE_RATE  - default: 1.0 in dev, 0.1 in production
 *   SENTRY_DEBUG               - "true" to enable Sentry debug logs
 */
export function initSentry(): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) {
    console.warn('[Sentry] SENTRY_DSN not set — error tracking disabled');
    return;
  }

  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? 'development',
    release: process.env.SENTRY_RELEASE ?? process.env.npm_package_version,
    tracesSampleRate: Number(
      process.env.SENTRY_TRACES_SAMPLE_RATE ??
        (process.env.NODE_ENV === 'production' ? 0.1 : 1.0),
    ),
    debug: process.env.SENTRY_DEBUG === 'true',
    beforeSend(event) {
      // Strip credentials from request metadata.
      if (event.request?.headers) {
        const headers = event.request.headers;
        for (const key of Object.keys(headers)) {
          if (/authorization|cookie/i.test(key)) {
            headers[key] = '[REDACTED]';
          }
        }
      }

      if (event.request?.data && typeof event.request.data === 'object') {
        const data = event.request.data as Record<string, unknown>;
        for (const key of Object.keys(data)) {
          if (/password|token|secret/i.test(key)) {
            data[key] = '[REDACTED]';
          }
        }
      }

      if (event.extra) {
        for (const key of Object.keys(event.extra)) {
          if (/password|token|secret|authorization|cookie/i.test(key)) {
            event.extra[key] = '[REDACTED]';
          }
        }
      }

      return event;
    },
  });
}
