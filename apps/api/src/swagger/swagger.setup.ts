import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { INestApplication } from '@nestjs/common';

export function setupSwagger(app: INestApplication): void {
  const options = new DocumentBuilder()
    .setTitle('Prolific Store API')
    .setDescription(
      'Backend API for the Prolific Store multi-vendor marketplace. Covers auth, orders, finance, wallets, payouts, reconciliation, and more.',
    )
    .setVersion('1.0')
    .setContact(
      'Prolific Store Engineering',
      'https://prolific.store',
      'engineering@prolific.store',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'Authorization',
        description: 'Enter your JWT token as: Bearer <token>',
        in: 'header',
      },
      'access-token',
    )
    // Swagger UI shows paths *without* the global prefix;
    // addServer here so "Try it out" hits the right URL.
    .addServer('http://localhost:3002/api/v1', 'Local development')
    .addServer('https://api.prolific.store/api/v1', 'Production')
    .build();

  const document = SwaggerModule.createDocument(app, options, {
    deepScanRoutes: true,
  });

  SwaggerModule.setup('docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
    customSiteTitle: 'Prolific Store API Docs',
    customfavIcon: '/favicon.ico',
  });
}
