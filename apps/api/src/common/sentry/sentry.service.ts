import { Injectable, Scope } from '@nestjs/common';
import * as Sentry from '@sentry/node';

type LogLevel = 'fatal' | 'error' | 'warning' | 'info' | 'debug';

/**
 * Thin wrapper around Sentry for domain code. Inject into services and
 * controllers to record caught exceptions and attach user/tag context.
 */
@Injectable({ scope: Scope.REQUEST })
export class SentryService {
  capture(
    message: string,
    level: LogLevel = 'error',
    extra?: Record<string, unknown>,
  ): string {
    return Sentry.captureMessage(message, { level, extra });
  }

  captureException(
    exception: unknown,
    extra?: Record<string, unknown>,
  ): string {
    return Sentry.captureException(exception, { extra });
  }

  setUser(user: {
    id?: string | null;
    email?: string | null;
    username?: string | null;
    ip_address?: string | null;
  }): void {
    Sentry.setUser({
      id: user.id ?? undefined,
      email: user.email ?? undefined,
      username: user.username ?? undefined,
      ip_address: user.ip_address ?? undefined,
    });
  }

  setTag(key: string, value: string): void {
    Sentry.setTag(key, value);
  }

  setExtra(key: string, value: unknown): void {
    Sentry.setExtra(key, value);
  }

  breadcrumb(message: string, category = 'custom'): void {
    Sentry.addBreadcrumb({
      message,
      category,
      timestamp: new Date().getTime() / 1000,
    });
  }
}
