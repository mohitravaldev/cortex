import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  UploadedFile,
  UseInterceptors,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiBody,
} from '@nestjs/swagger';
import { PosService } from './pos.service';
import { ImportPosDto } from './dto/import-pos.dto';
import { PosQueryDto } from './dto/pos-query.dto';
import { ImportResultDto, PosPageDto } from './dto/pos-response.dto';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_RE = /^(image\/(jpeg|png|webp)|application\/pdf)$/;

@ApiTags('pos')
@ApiBearerAuth('access-token')
@Controller('pos')
export class PosController {
  constructor(private readonly posService: PosService) {}

  @Get()
  @ApiOperation({ summary: 'List POS records for the authenticated user (cursor pagination)' })
  @ApiOkResponse({ type: PosPageDto })
  async findAll(@CurrentUser() user: JwtPayload, @Query() query: PosQueryDto): Promise<PosPageDto> {
    return this.posService.findAll(user.sub, query);
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Import a POS record (image/PDF and/or raw text)' })
  @ApiBody({
    description:
      'POS import — upload a file and/or provide rawText. At least one is required. ' +
      'Optionally include a `metadata` JSON string to merge extra fields into parsedJson.',
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Receipt image (JPEG/PNG/WebP) or PDF — max 10 MB',
        },
        rawText: { type: 'string', description: 'Raw text of the receipt' },
        metadata: {
          type: 'string',
          description: 'JSON-encoded metadata object (e.g. {"vendor":"Acme","currency":"USD"})',
        },
      },
    },
  })
  @ApiCreatedResponse({ type: ImportResultDto })
  async import(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ImportPosDto,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_FILE_BYTES }),
          new FileTypeValidator({ fileType: ALLOWED_MIME_RE }),
        ],
        fileIsRequired: false,
      }),
    )
    file?: Express.Multer.File,
  ): Promise<ImportResultDto> {
    return this.posService.import(user.sub, dto, file);
  }
}
