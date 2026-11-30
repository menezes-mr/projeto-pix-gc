import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { createServer } from 'node:http';
import { collectDefaultMetrics, Histogram, Registry } from 'prom-client';
import type { Request, Response, NextFunction } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const duration = new Histogram({ name: 'pix_http_request_duration_seconds', help: 'HTTP request duration in seconds', labelNames: ['method', 'route', 'status_code'], registers: [registry] });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const route = req.route?.path;
      const normalized = typeof route === 'string' ? `${req.baseUrl || ''}${route}` : 'unmatched';
      duration.observe({ method: req.method, route: normalized, status_code: String(res.statusCode) }, Number(process.hrtime.bigint() - start) / 1e9);
    });
    next();
  });
  const metricsServer = createServer(async (req, res) => {
    if (req.url !== '/metrics') { res.writeHead(404).end(); return; }
    try { res.setHeader('Content-Type', registry.contentType); res.end(await registry.metrics()); }
    catch { res.writeHead(500).end(); }
  });
  metricsServer.listen(9464, '0.0.0.0');
  app.enableShutdownHooks();
  app.getHttpServer().on('close', () => metricsServer.close());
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
    .setTitle('Projeto PIX GC')
    .setDescription('API do sistema de pagamentos PIX')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  await app.listen(process.env.PORT ?? 3333);
}
bootstrap().catch(console.error);
