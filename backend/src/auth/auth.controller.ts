import { Controller, Post, Body, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiTags,
  ApiOperation,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  ApiConflictResponse,
  ApiBearerAuth,
  ApiBadRequestResponse,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { AuthResponseDto, TokenPairDto, MessageDto } from './dto/auth-response.dto';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // ─── Register ──────────────────────────────────────────────────────────────

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Register a new user',
    description:
      'Creates an account, hashes the password with bcrypt (12 rounds), and ' +
      'returns a JWT access + refresh token pair.',
  })
  @ApiBody({ type: RegisterDto })
  @ApiCreatedResponse({ type: AuthResponseDto, description: 'User created — returns token pair' })
  @ApiConflictResponse({ description: 'Email already registered' })
  @ApiBadRequestResponse({ description: 'Validation failed (email format, password rules)' })
  async register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    return this.authService.register(dto) as Promise<AuthResponseDto>;
  }

  // ─── Login ─────────────────────────────────────────────────────────────────

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Log in with email + password',
    description:
      'Validates credentials, rotates the refresh-token hash in the database, ' +
      'and returns a fresh token pair.',
  })
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({ type: AuthResponseDto, description: 'Authenticated — returns token pair' })
  @ApiUnauthorizedResponse({ description: 'Invalid email or password' })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  async login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    return this.authService.login(dto) as Promise<AuthResponseDto>;
  }

  // ─── Refresh ───────────────────────────────────────────────────────────────

  @Public()
  @UseGuards(AuthGuard('jwt-refresh'))
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate the refresh token and get a new access token',
    description:
      'Validates the refresh token against the stored bcrypt hash. On success, ' +
      'generates a new token pair and stores the new refresh-token hash ' +
      '(old token is immediately invalidated — rotation). ' +
      'Replayed tokens are detected and all sessions are revoked.',
  })
  @ApiBody({ type: RefreshDto })
  @ApiOkResponse({ type: TokenPairDto, description: 'New token pair' })
  @ApiUnauthorizedResponse({
    description: 'Token invalid, expired, revoked, or reuse detected',
  })
  async refresh(@CurrentUser() user: JwtPayload, @Body() _dto: RefreshDto): Promise<TokenPairDto> {
    return this.authService.refresh(user.sub, user.email, user.roles);
  }

  // ─── Logout ────────────────────────────────────────────────────────────────

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Invalidate the current refresh token',
    description:
      'Clears the stored refresh-token hash for the authenticated user. ' +
      'The access token remains valid until it naturally expires. ' +
      'After logout, any attempt to use the old refresh token will be rejected.',
  })
  @ApiOkResponse({ type: MessageDto, description: 'Logged out successfully' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  async logout(@CurrentUser() user: JwtPayload): Promise<MessageDto> {
    await this.authService.logout(user.sub);
    return { message: 'Logged out successfully' };
  }
}
