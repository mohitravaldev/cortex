/**
 * Standalone BullMQ worker entry point.
 * Run: node dist/ingestion/ingestion.worker.js
 *
 * This file bootstraps a minimal NestJS application context
 * that only loads the IngestionModule so the processor can run
 * independently from the HTTP API server.
 */
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AiModule } from '../ai/ai.module';
import { IngestionModule } from './ingestion.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: { url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' },
      }),
    }),
    PrismaModule,
    AiModule,
    IngestionModule,
  ],
})
class WorkerAppModule {}

async function bootstrap(): Promise<void> {
  const logger = new Logger('IngestionWorker');
  const app = await NestFactory.createApplicationContext(WorkerAppModule, {
    logger: ['log', 'warn', 'error'],
  });
  await app.init();
  logger.log('🔧 Ingestion worker started — listening on queue "ingestion"');

  // Keep the process alive
  process.on('SIGTERM', async () => {
    logger.log('SIGTERM received — shutting down worker');
    await app.close();
    process.exit(0);
  });
}

bootstrap();
