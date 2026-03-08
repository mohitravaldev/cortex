import { Injectable, ConflictException, UnauthorizedException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from '../common/decorators/current-user.decorator';

// ─── Shared types ─────────────────────────────────────────────────────────────

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthUser {
  id: string;
  email: string;
  roles: string[];
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

// ─── Service ──────────────────────────────────────────────────────────────────

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  /**
   * bcrypt cost factor — 12 rounds balances security and latency (~300 ms on
   * a modern CPU). Do not lower below 10 in production.
   */
  private readonly SALT_ROUNDS = 12;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  // ─── Register ──────────────────────────────────────────────────────────────

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.SALT_ROUNDS);
    const user = await this.prisma.user.create({
      data: { email: dto.email, passwordHash },
    });

    this.logger.log(`User registered: ${user.email}`);
    return this.issueTokens(user.id, user.email, user.roles);
  }

  // ─── Login ─────────────────────────────────────────────────────────────────

  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    this.logger.log(`User logged in: ${user.email}`);
    return this.issueTokens(user.id, user.email, user.roles);
  }

  // ─── Refresh (token rotation) ───────────────────────────────────────────────

  /**
   * Issue a fresh token pair and rotate the stored refresh-token hash.
   * Called after the JwtRefreshStrategy has already validated the incoming
   * token against the stored bcrypt hash.
   */
  async refresh(userId: string, email: string, roles: string[]): Promise<TokenPair> {
    const tokens = await this.generateTokens(userId, email, roles);
    await this.storeRefreshTokenHash(userId, tokens.refreshToken);
    return tokens;
  }

  // ─── Logout ────────────────────────────────────────────────────────────────

  /**
   * Invalidate the stored refresh-token hash so the token cannot be reused.
   * The access token remains valid until it naturally expires.
   */
  async logout(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });
    this.logger.log(`User logged out: ${userId}`);
  }

  // ─── Validate refresh token (called from JwtRefreshStrategy) ───────────────

  /**
   * Verify the raw refresh token against the stored bcrypt hash.
   *
   * Security properties:
   * - Hash mismatch → possible token reuse → hash is immediately cleared
   *   (detects refresh token theft when old token is replayed).
   * - Null hash → user has logged out; token is revoked.
   *
   * @returns JwtPayload to attach to request.user on success.
   * @throws UnauthorizedException on any validation failure.
   */
  async validateRefreshToken(userId: string, rawToken: string): Promise<JwtPayload> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    if (!user || !user.refreshTokenHash) {
      throw new UnauthorizedException('Refresh token invalid or revoked');
    }

    const tokenValid = await bcrypt.compare(rawToken, user.refreshTokenHash);
    if (!tokenValid) {
      // Token reuse detected — immediately revoke to protect the account
      await this.prisma.user.update({
        where: { id: userId },
        data: { refreshTokenHash: null },
      });
      this.logger.warn(`Refresh token reuse detected for user: ${userId}`);
      throw new UnauthorizedException('Refresh token reuse detected — all sessions revoked');
    }

    return { sub: user.id, email: user.email, roles: user.roles };
  }

  // ─── Internal helpers ──────────────────────────────────────────────────────

  /**
   * Generate a token pair, persist the refresh-token hash, and return the
   * full AuthResponse (used by register and login).
   */
  private async issueTokens(userId: string, email: string, roles: string[]): Promise<AuthResponse> {
    const tokens = await this.generateTokens(userId, email, roles);
    await this.storeRefreshTokenHash(userId, tokens.refreshToken);
    return {
      user: { id: userId, email, roles },
      ...tokens,
    };
  }

  private async generateTokens(userId: string, email: string, roles: string[]): Promise<TokenPair> {
    const payload = { sub: userId, email, roles };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.configService.getOrThrow<string>('JWT_SECRET'),
        expiresIn: this.configService.get<string>('JWT_EXPIRES_IN', '15m'),
      }),
      this.jwtService.signAsync(payload, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
      }),
    ]);

    return { accessToken, refreshToken };
  }

  /** Hash and persist the refresh token — one stored hash per user. */
  private async storeRefreshTokenHash(userId: string, refreshToken: string): Promise<void> {
    const hash = await bcrypt.hash(refreshToken, this.SALT_ROUNDS);
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: hash },
    });
  }
}
