import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ─── Single record ────────────────────────────────────────────────────────────

export class PosRecordDto {
  @ApiProperty({ example: 'clt3n2x0y0000abc123defghi' })
  id!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty({ example: 'Receipt #1042 | Total: $11.07' })
  rawText!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    example: { receiptNumber: '1042', total: 11.07, date: '2024-03-01' },
  })
  parsedJson!: Record<string, unknown>;

  @ApiProperty({ example: '2024-03-01T10:00:00.000Z' })
  createdAt!: string;
}

// ─── Paginated list ───────────────────────────────────────────────────────────

export class PosPageDto {
  @ApiProperty({ type: [PosRecordDto] })
  items!: PosRecordDto[];

  @ApiPropertyOptional({
    description: 'Pass as `cursor` on the next request. Null on the last page.',
    nullable: true,
  })
  nextCursor!: string | null;

  @ApiProperty()
  hasMore!: boolean;

  @ApiProperty({ description: 'Total POS records owned by this user.' })
  total!: number;
}

// ─── Import result ────────────────────────────────────────────────────────────

export class ImportResultDto {
  @ApiProperty({ type: PosRecordDto })
  record!: PosRecordDto;

  @ApiProperty({
    description: 'BullMQ job ID for the ingestion job queued for this record.',
    example: 'pos-clt3n2x0y0000abc123defghi',
  })
  jobId!: string;

  @ApiProperty({
    description: 'Human-readable hint describing how the record was parsed.',
    example: 'Parsed using heuristic text extraction',
  })
  parseHint!: string;
}
