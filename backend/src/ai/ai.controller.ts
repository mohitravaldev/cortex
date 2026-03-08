import { Controller, Post, Body } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AiService } from './ai.service';
import { QueryDto, QueryResponseDto } from './dto/query.dto';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';

@ApiTags('ai')
@ApiBearerAuth('access-token')
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('query')
  @ApiOperation({
    summary: 'Ask a question using the RAG pipeline',
    description:
      'Rate-limited. Embeds the query, retrieves relevant chunks via pgvector, and generates an answer.',
  })
  @ApiResponse({ status: 200, description: 'RAG answer with sources', type: QueryResponseDto })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  async query(@CurrentUser() user: JwtPayload, @Body() dto: QueryDto): Promise<QueryResponseDto> {
    return this.aiService.query(dto, user.sub);
  }
}
