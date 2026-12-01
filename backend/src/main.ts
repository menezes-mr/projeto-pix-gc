import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { createServer, Server } from 'node:http';
import { collectDefaultMetrics, Histogram, Registry } from 'prom-client';
import { pixRegistry, registrarAgendamentos } from './metrics/pix-metrics';
import { PrismaService } from './prisma/prisma.service';
import type { Request, Response, NextFunction } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  registrarAgendamentos(app.get(PrismaService));
  const duration = new Histogram({
    name: 'pix_http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status_code'],
    registers: [registry],
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const route: unknown = (req.route as { path?: unknown } | undefined)
        ?.path;
      const normalized =
        typeof route === 'string'
          ? `${req.baseUrl || ''}${route}`
          : 'unmatched';
      duration.observe(
        {
          method: req.method,
          route: normalized,
          status_code: String(res.statusCode),
        },
        Number(process.hrtime.bigint() - start) / 1e9,
      );
    });
    next();
  });
  const metricsServer = createServer((req, res) => {
    void (async () => {
      if (req.url !== '/metrics') {
        res.writeHead(404).end();
        return;
      }
      try {
        res.setHeader('Content-Type', registry.contentType);
        res.end((await registry.metrics()) + (await pixRegistry.metrics()));
      } catch {
        res.writeHead(500).end();
      }
    })();
  });
  metricsServer.listen(9464, '0.0.0.0');
  app.enableShutdownHooks();
  (app.getHttpServer() as Server).on('close', () => metricsServer.close());
  const httpInstance = app.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
  };
  httpInstance.disable?.('x-powered-by');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.enableCors({
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(',').map((item) => item.trim())
      : true,
  });

  const config = new DocumentBuilder()
    .setTitle('UruBank API')
    .setDescription('API do sistema bancário e de pagamentos PIX do UruBank')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  await app.listen(process.env.PORT ?? 3333);
}
bootstrap().catch(console.error);
