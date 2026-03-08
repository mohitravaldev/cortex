import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { AuthService } from '../auth.service';
import { JwtPayload } from '../../common/decorators/current-user.decorator';

/**
 * JwtRefreshStrategy — validates refresh tokens.
 *
 * Two-stage check:
 *  1. passport-jwt verifies JWT signature + expiry (done by the parent Strategy).
 *  2. `validate()` asks AuthService to compare the raw token against the stored
 *     bcrypt hash, enabling rotation and reuse detection.
 *
 * The raw token is extracted from `req.body.refreshToken`.
 */
@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(Strategy, 'jwt-refresh') {
  constructor(
    configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromBodyField('refreshToken'),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      passReqToCallback: true,
    });
  }

  async validate(req: Request, payload: JwtPayload): Promise<JwtPayload> {
    const rawToken = req.body?.refreshToken as string | undefined;
    if (!rawToken) {
      throw new UnauthorizedException('refreshToken is required');
    }
    // Delegates hash validation (and reuse detection) to AuthService
    return this.authService.validateRefreshToken(payload.sub, rawToken);
  }
}
