import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { NotesService } from './notes.service';
import { NotesController } from './notes.controller';

@Module({
  imports: [BullModule.registerQueue({ name: 'ingestion' })],
  providers: [NotesService],
  controllers: [NotesController],
})
export class NotesModule {}
