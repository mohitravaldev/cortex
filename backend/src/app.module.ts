import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { BullModule } from '@nestjs/bullmq';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { NotesModule } from './notes/notes.module';
import { AiModule } from './ai/ai.module';
import { HealthModule } from './health/health.module';
import { IngestionModule } from './ingestion/ingestion.module';

@Module({
  imports: [
    // ─── Config (global) ─────────────────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // ─── Rate limiting (global) ───────────────────────────────────────────────
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => [
        {
          ttl: cfg.get<number>('RATE_LIMIT_TTL', 60) * 1000,
          limit: cfg.get<number>('RATE_LIMIT_MAX', 20),
        },
      ],
    }),

    // ─── BullMQ (global connection) ───────────────────────────────────────────
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        connection: {
          url: cfg.getOrThrow<string>('REDIS_URL'),
        },
      }),
    }),

    // ─── Feature modules ─────────────────────────────────────────────────────
    PrismaModule,
    AuthModule,
    NotesModule,
    AiModule,
    HealthModule,
    IngestionModule,
  ],
})
export class AppModule {}
