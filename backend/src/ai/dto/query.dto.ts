import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, Min, Max, MinLength } from 'class-validator';

export class QueryDto {
  @ApiProperty({ example: 'What was the total revenue last month?', minLength: 3 })
  @IsString()
  @MinLength(3)
  question!: string;

  @ApiPropertyOptional({ description: 'Page number for paginated sources (1-based)', default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Sources per page', default: 8, maximum: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  pageSize?: number = 8;
}

export class SourceDto {
  @ApiProperty({ example: 'note' })
  objectType!: string;

  @ApiProperty()
  objectId!: string;

  @ApiProperty()
  chunkIndex!: number;

  @ApiProperty()
  score!: number;
}

export class QueryResponseDto {
  @ApiProperty({ description: 'HTML-safe answer text' })
  answer!: string;

  @ApiProperty({ type: [SourceDto] })
  sources!: SourceDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  pageSize!: number;

  @ApiProperty()
  totalSources!: number;
}
