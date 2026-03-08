import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional, IsString, IsInt, Min, Max } from 'class-validator';

export class PosQueryDto {
  @ApiPropertyOptional({
    description:
      'Opaque cursor (server-provided POS record ID from the previous page). ' +
      'Omit to fetch the first page.',
    example: 'clt3n2x0y0000abc123defghi',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Number of records to return per page.',
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  limit?: number = 20;
}
