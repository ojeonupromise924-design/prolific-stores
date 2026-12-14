import type { Params } from 'nestjs-pino';

/**
 * Centralised logging configuration.
 *
 * Environment variables:
 *   LOG_LEVEL   - trace | debug | info | warn | error | fatal (default: info)
 *   LOG_PRETTY  - "true" to human-print logs (default: true outside production)
 *   NODE_ENV    - when "production", defaults to JSON output and info level
 */
export function buildLoggerParams(): Params {
  const isProduction = process.env.NODE_ENV === 'production';
  const level = process.env.LOG_LEVEL ?? (isProduction ? 'info' : 'debug');
  const pretty =
    process.env.LOG_PRETTY !== undefined
      ? process.env.LOG_PRETTY === 'true'
      : !isProduction;

  return {
    pinoHttp: {
      level,
      // Redact credentials and cookies from logs.
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          'req.body.password',
          'req.body.refresh_token',
        ],
        censor: '[REDACTED]',
      },
      autoLogging: {
        ignore: (req) => req.url === '/health' || req.url === '/docs',
      },
      customProps: () => ({
        context: 'HTTP',
      }),
      // Attach a correlation id: reuse an inbound one, otherwise generate.
      genReqId: (req, res) => {
        const existing =
          (req.headers['x-request-id'] as string | undefined) ??
          (req.headers['x-correlation-id'] as string | undefined);
        const id = existing ?? crypto.randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      transport: pretty
        ? {
            target: 'pino-pretty',
            options: {
              colorize: true,
              singleLine: false,
              translateTime: 'SYS:standard',
              ignore: 'pid,hostname',
            },
          }
        : undefined,
    },
  };
}
