import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ─── Single note ──────────────────────────────────────────────────────────────

export class NoteDto {
  @ApiProperty({ example: 'clt3n2x0y0000abc123defghi' })
  id!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty({ example: 'Q1 Sales Strategy' })
  title!: string;

  @ApiProperty({ example: 'Focus on enterprise clients...' })
  body!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    example: [{ filename: 'invoice.pdf', url: 's3://bucket/key' }],
  })
  attachments!: unknown[];

  @ApiPropertyOptional({ example: '2024-03-01T10:00:00.000Z', nullable: true })
  syncedAt!: string | null;
}

// ─── Paginated list ───────────────────────────────────────────────────────────

export class NotePageDto {
  @ApiProperty({ type: [NoteDto] })
  items!: NoteDto[];

  @ApiPropertyOptional({
    description: 'Pass this value as `cursor` on the next request. Null on the last page.',
    example: 'clt3n2x0y0000abc123defghi',
    nullable: true,
  })
  nextCursor!: string | null;

  @ApiProperty({ description: 'True when more pages exist beyond this one.' })
  hasMore!: boolean;

  @ApiProperty({ description: 'Total notes owned by this user (irrespective of pagination).' })
  total!: number;
}

// ─── Sync result ──────────────────────────────────────────────────────────────

export class SyncMappingDto {
  @ApiProperty({ description: 'Client-generated correlation ID supplied in the request.' })
  clientId!: string;

  @ApiProperty({ description: 'Server-assigned note ID for the newly created note.' })
  serverId!: string;
}

export class SyncResultDto {
  @ApiProperty({
    type: [SyncMappingDto],
    description: 'Notes that did not exist on the server and were created.',
  })
  added!: SyncMappingDto[];

  @ApiProperty({
    type: [NoteDto],
    description: 'Notes that existed but had a stale server version; updated with client data.',
  })
  updated!: NoteDto[];

  @ApiProperty({
    type: [String],
    description: 'Server IDs of notes where the server version was already up-to-date.',
  })
  unchanged!: string[];

  @ApiProperty({ description: 'Total items processed in this sync batch.' })
  total!: number;
}
