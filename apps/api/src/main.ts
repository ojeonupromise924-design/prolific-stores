import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { TransformInterceptor } from './interceptors/transform.interceptor';
import { setupSwagger } from './swagger/swagger.setup';
import { initSentry } from './common/sentry/sentry.config';
import 'dotenv/config';

async function bootstrap() {
  // Initialise error tracking before anything else so startup errors are captured.
  initSentry();

  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    bufferLogs: true,
  });

  // Route all Nest internals through pino.
  app.useLogger(app.get(Logger));

  app.use(cookieParser());
  app.use(helmet());

  app.enableCors({
    origin: [
      process.env.FRONTEND_URL || 'http://localhost:3000',
      'http://localhost:3001',
    ],
    credentials: true,
  });

  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // --- API versioning prefix ---
  app.setGlobalPrefix('api/v1');

  setupSwagger(app);

  const PORT = process.env.PORT || 3002;
  await app.listen(PORT);

  const logger = app.get(Logger);
  logger.log(`API running on port ${PORT}`, 'Bootstrap');
  logger.log(
    `API docs available at http://localhost:${PORT}/docs`,
    'Bootstrap',
  );
}
void bootstrap();
