import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsObject } from 'class-validator';

export class ImportPosDto {
  @ApiPropertyOptional({
    description:
      'Raw text of the receipt or POS record. ' +
      'Required when no file is uploaded; optional when a file is provided ' +
      '(the file text takes precedence, but rawText is stored alongside it).',
    example: 'Receipt #1042 | Date: 2024-03-01 | Total: $11.07 | Payment: Card',
  })
  @IsOptional()
  @IsString()
  rawText?: string;

  @ApiPropertyOptional({
    description:
      'Additional structured metadata to merge into `parsedJson`. ' +
      'Send as a JSON string in the multipart form field ' +
      '(e.g. `{"vendor":"Acme","ref":"INV-001","currency":"USD"}`).',
    example: '{"vendor":"Acme Corp","ref":"INV-2024-0055","currency":"USD"}',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch {
        return {};
      }
    }
    return typeof value === 'object' && value !== null ? value : {};
  })
  @IsObject({ message: 'metadata must be a valid JSON object' })
  metadata?: Record<string, unknown>;
}
