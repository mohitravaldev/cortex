import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/**
 * Declare which roles are required to access a route.
 *
 * @example
 * @Roles('admin')
 * @Get('admin-only')
 * getAdminData() { ... }
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
