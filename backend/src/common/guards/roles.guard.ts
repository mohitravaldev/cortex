import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { JwtPayload } from '../decorators/current-user.decorator';

/**
 * RolesGuard — enforces role-based access control.
 *
 * Reads the required roles from the `@Roles()` decorator and compares
 * them against the roles embedded in the validated JWT payload.
 *
 * - If no `@Roles()` decorator is present, access is granted (open route).
 * - If the user's roles satisfy at least one required role, access is granted.
 * - Must run AFTER JwtAuthGuard so that `request.user` is populated.
 *
 * Register as APP_GUARD (second, after JwtAuthGuard) in AuthModule.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No @Roles() decorator → any authenticated user (or public route) may proceed
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as JwtPayload | undefined;

    if (!user) {
      // JwtAuthGuard should have already rejected unauthenticated requests;
      // this is a defensive check.
      return false;
    }

    const hasRole = requiredRoles.some((role) => user.roles?.includes(role));
    if (!hasRole) {
      throw new ForbiddenException(
        `Requires one of: [${requiredRoles.join(', ')}]. User has: [${(user.roles ?? []).join(', ')}]`,
      );
    }

    return true;
  }
}
