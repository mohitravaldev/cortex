import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { PosService } from './pos.service';
import { PosController } from './pos.controller';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'ingestion' }),
    MulterModule.register({
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB hard limit (validated again in controller)
    }),
  ],
  providers: [PosService],
  controllers: [PosController],
})
export class PosModule {}
