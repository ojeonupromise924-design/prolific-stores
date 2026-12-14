import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

/**
 * Thin wrapper so domain services can log structured events without
 * depending on pino directly. Inject this instead of using the Nest
 * Logger or console.log.
 *
 *   constructor(private readonly log: AppLogger) {}
 *   this.log.info('settlement.approved', { settlementId, amount });
 */
@Injectable()
export class AppLogger {
  constructor(
    @InjectPinoLogger(AppLogger.name)
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(AppLogger.name);
  }

  info(event: string, data?: Record<string, unknown>) {
    this.logger.info(data ?? {}, event);
  }

  warn(event: string, data?: Record<string, unknown>) {
    this.logger.warn(data ?? {}, event);
  }

  error(event: string, error: unknown, data?: Record<string, unknown>) {
    this.logger.error(
      { ...data, err: error instanceof Error ? error.message : String(error) },
      event,
    );
  }

  debug(event: string, data?: Record<string, unknown>) {
    this.logger.debug(data ?? {}, event);
  }
}
