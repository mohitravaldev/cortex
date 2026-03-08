import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD } from '@nestjs/core';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { JwtRefreshStrategy } from './strategies/jwt-refresh.strategy';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';

/**
 * AuthModule
 *
 * Registers two global APP_GUARDs (applied to every route in order):
 *  1. JwtAuthGuard  — enforces JWT authentication; routes decorated with
 *                     @Public() are exempt.
 *  2. RolesGuard    — enforces role-based access; routes without @Roles()
 *                     are freely accessible to any authenticated user.
 *
 * Strategies:
 *  - jwt          (access token, Bearer header)
 *  - jwt-refresh  (refresh token, request body field `refreshToken`)
 */
@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    // Secrets are injected per-call in AuthService.generateTokens()
    // so we register JwtModule without a global secret here.
    JwtModule.register({}),
  ],
  providers: [
    AuthService,
    JwtStrategy,
    JwtRefreshStrategy,
    // Guard #1 — authentication
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // Guard #2 — authorisation (runs after authentication)
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
  controllers: [AuthController],
  exports: [AuthService],
})
export class AuthModule {}
