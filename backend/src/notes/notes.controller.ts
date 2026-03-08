import { Controller, Get, Post, Body, Query, HttpCode, HttpStatus } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { NotesService } from './notes.service';
import { CreateNoteDto } from './dto/create-note.dto';
import { SyncNotesDto } from './dto/sync-notes.dto';
import { NotesQueryDto } from './dto/notes-query.dto';
import { NoteDto, NotePageDto, SyncResultDto } from './dto/note-response.dto';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';

@ApiTags('notes')
@ApiBearerAuth('access-token')
@Controller('notes')
export class NotesController {
  constructor(private readonly notesService: NotesService) {}

  @Get()
  @ApiOperation({ summary: 'List notes for the authenticated user (cursor pagination)' })
  @ApiOkResponse({ type: NotePageDto })
  async findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: NotesQueryDto,
  ): Promise<NotePageDto> {
    return this.notesService.findAll(user.sub, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new note' })
  @ApiCreatedResponse({ type: NoteDto })
  async create(@CurrentUser() user: JwtPayload, @Body() dto: CreateNoteDto): Promise<NoteDto> {
    return this.notesService.create(user.sub, dto);
  }

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Batch-sync notes from mobile client' })
  @ApiOkResponse({ type: SyncResultDto })
  async sync(@CurrentUser() user: JwtPayload, @Body() dto: SyncNotesDto): Promise<SyncResultDto> {
    return this.notesService.sync(user.sub, dto);
  }
}
