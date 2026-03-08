import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { IngestionProcessor } from './ingestion.processor';
import { AiModule } from '../ai/ai.module';

/**
 * IngestionModule — registers the BullMQ "ingestion" queue and the processor.
 *
 * NOTE: In production deployments, run the backend API server and the
 * ingestion worker as separate processes:
 *   - API: `node dist/main.js`              (does NOT activate the worker)
 *   - Worker: `node dist/ingestion/ingestion.worker.js`
 *
 * Including this module in AppModule enables the processor in development
 * (single-process mode). Remove IngestionModule from AppModule imports and
 * rely solely on the standalone worker for production.
 */
@Module({
  imports: [BullModule.registerQueue({ name: 'ingestion' }), AiModule],
  providers: [IngestionProcessor],
})
export class IngestionModule {}
