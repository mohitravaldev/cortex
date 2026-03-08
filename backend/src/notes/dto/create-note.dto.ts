import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, IsOptional, MaxLength, IsNotEmpty, IsArray } from 'class-validator';

export class CreateNoteDto {
  @ApiProperty({
    example: 'Q1 Sales Strategy',
    maxLength: 255,
    description: 'Note title — must not be blank.',
  })
  @IsString()
  @IsNotEmpty({ message: 'title must not be empty' })
  @MaxLength(255)
  title!: string;

  @ApiProperty({
    example: 'Focus on enterprise clients this quarter...',
    description: 'Note body — supports plain text or Markdown.',
  })
  @IsString()
  @IsNotEmpty({ message: 'body must not be empty' })
  body!: string;

  @ApiPropertyOptional({
    description: 'Array of attachment metadata objects (e.g. S3 references).',
    type: 'array',
    items: { type: 'object' },
    example: [{ filename: 'invoice.pdf', url: 's3://cortex-uploads/invoice.pdf' }],
  })
  @IsOptional()
  @IsArray()
  @Transform(({ key, obj }) => (obj as Record<string, unknown>)[key])
  attachments?: Record<string, unknown>[];
}
