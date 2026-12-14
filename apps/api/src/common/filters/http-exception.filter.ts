import * as Sentry from '@sentry/node';
import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Response, Request } from 'express';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

interface ErrorResponse {
  success: boolean;
  message: string;
  error: string | Record<string, unknown>;
  statusCode: number;
  timestamp: string;
  path: string;
  requestId?: string;
}

@Catch()
@Injectable()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(
    @InjectPinoLogger(HttpExceptionFilter.name)
    private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let error: string | Record<string, unknown> = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse() as
        string | { message: string | string[]; error?: string };
      if (typeof res === 'string') {
        message = res;
      } else {
        message =
          typeof res.message === 'string'
            ? res.message
            : Array.isArray(res.message)
              ? res.message.join('; ')
              : (res.message ?? message);
        error = res.error ?? exception.message;
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      error = exception.stack ?? exception.message;
    }

    const requestId = (request.headers['x-request-id'] as string) || undefined;

    // Server-side faults get a full log line; 4xx are routine client errors.
    if (status >= 500) {
      Sentry.captureException(exception, {
        extra: {
          requestId,
          path: request.url,
          method: request.method,
          statusCode: status,
        },
      });
      this.logger.error(
        { requestId, path: request.url, method: request.method, status },
        exception instanceof Error ? exception.stack : String(exception),
      );
    } else if (status >= 400) {
      this.logger.warn(
        { requestId, path: request.url, method: request.method, status },
        message,
      );
    }

    const body: ErrorResponse = {
      success: false,
      message,
      error,
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      requestId,
    };

    response.status(status).json(body);
  }
}
