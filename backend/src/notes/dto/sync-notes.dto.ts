import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsString,
  IsOptional,
  ValidateNested,
  MaxLength,
  IsNotEmpty,
  IsDateString,
  ArrayNotEmpty,
} from 'class-validator';

export class SyncNoteItemDto {
  @ApiProperty({
    description:
      'Client-generated correlation ID (e.g. UUID). ' +
      'Returned in the `added` diff so the client can map local → server IDs.',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsString()
  @IsNotEmpty()
  clientId!: string;

  @ApiPropertyOptional({
    description:
      'Server-assigned note ID. ' +
      'Provide this when the note was previously synced and the client is sending an update. ' +
      'Omit for brand-new (offline-created) notes.',
    example: 'clt3n2x0y0000abc123defghi',
  })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiPropertyOptional({
    description:
      'ISO-8601 timestamp of when the client last modified this note. ' +
      'Used to resolve conflicts: if this is newer than the server `syncedAt`, ' +
      'the server record is overwritten.',
    example: '2024-03-15T08:30:00.000Z',
  })
  @IsOptional()
  @IsDateString({}, { message: 'clientUpdatedAt must be a valid ISO-8601 date string' })
  clientUpdatedAt?: string;

  @ApiProperty({ example: 'Inventory Checklist', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiProperty({ example: 'Monthly inventory audit items...' })
  @IsString()
  @IsNotEmpty()
  body!: string;

  @ApiPropertyOptional({ type: 'array', items: { type: 'object' } })
  @IsOptional()
  @IsArray()
  @Transform(({ key, obj }) => (obj as Record<string, unknown>)[key])
  attachments?: Record<string, unknown>[];
}

export class SyncNotesDto {
  @ApiProperty({
    type: [SyncNoteItemDto],
    description: 'Array of notes to sync. At least one item required.',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => SyncNoteItemDto)
  notes!: SyncNoteItemDto[];
}
