import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';

// ─── Shared test fixtures ──────────────────────────────────────────────────────

const USER_ID = 'cuid_test_user_1';
const USER_EMAIL = 'test@example.com';
const USER_ROLES = ['user'];

/** Build a fake DB user row. passwordHash is pre-generated in beforeEach. */
function makeUser(
  overrides: Partial<{
    passwordHash: string;
    refreshTokenHash: string | null;
    roles: string[];
  }> = {},
) {
  return {
    id: USER_ID,
    email: USER_EMAIL,
    passwordHash: overrides.passwordHash ?? '$2b$12$placeholder',
    refreshTokenHash: overrides.refreshTokenHash ?? null,
    roles: overrides.roles ?? USER_ROLES,
    createdAt: new Date(),
  };
}

// ─── Mocks ─────────────────────────────────────────────────────────────────────

const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

const mockJwt = {
  signAsync: jest.fn(),
};

const mockConfig = {
  getOrThrow: jest.fn((key: string) => {
    if (key === 'JWT_SECRET') return 'test-access-secret';
    if (key === 'JWT_REFRESH_SECRET') return 'test-refresh-secret';
    return key;
  }),
  get: jest.fn((key: string, defaultVal?: string) => {
    if (key === 'JWT_EXPIRES_IN') return '15m';
    if (key === 'JWT_REFRESH_EXPIRES_IN') return '7d';
    return defaultVal;
  }),
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

/** Spy on bcrypt.hash and return a predictable value. */
function mockBcryptHash(returnValue = 'hashed-value'): jest.SpyInstance {
  return jest.spyOn(bcrypt, 'hash').mockResolvedValue(returnValue as never);
}

/** Spy on bcrypt.compare and control the result. */
function mockBcryptCompare(result: boolean): jest.SpyInstance {
  return jest.spyOn(bcrypt, 'compare').mockResolvedValue(result as never);
}

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwt },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);

    // Default: signAsync returns distinct tokens so we can differentiate them
    mockJwt.signAsync.mockResolvedValueOnce('access-token').mockResolvedValueOnce('refresh-token');

    jest.clearAllMocks();

    // Re-apply after clearAllMocks
    mockJwt.signAsync.mockResolvedValueOnce('access-token').mockResolvedValueOnce('refresh-token');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ─── register ───────────────────────────────────────────────────────────────

  describe('register', () => {
    it('hashes the password with SALT_ROUNDS=12 and stores the user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue(makeUser({ passwordHash: 'pw-hash' }));
      mockPrisma.user.update.mockResolvedValue({});
      const hashSpy = mockBcryptHash('pw-hash');

      await service.register({ email: USER_EMAIL, password: 'StrongPass1!' });

      // First call: password hash (rounds=12)
      expect(hashSpy).toHaveBeenCalledWith('StrongPass1!', 12);
    });

    it('returns user profile and a token pair', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue(makeUser());
      mockPrisma.user.update.mockResolvedValue({});
      mockBcryptHash('any-hash');

      const result = await service.register({ email: USER_EMAIL, password: 'StrongPass1!' });

      expect(result.user).toEqual({ id: USER_ID, email: USER_EMAIL, roles: USER_ROLES });
      expect(result.accessToken).toBe('access-token');
      expect(result.refreshToken).toBe('refresh-token');
    });

    it('stores the refresh-token hash immediately after registration', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue(makeUser());
      mockPrisma.user.update.mockResolvedValue({});
      mockBcryptHash('rt-hash');

      await service.register({ email: USER_EMAIL, password: 'StrongPass1!' });

      // Second bcrypt.hash call is for the refresh token
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { refreshTokenHash: 'rt-hash' },
      });
    });

    it('throws ConflictException when the email is already taken', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(makeUser());

      await expect(
        service.register({ email: USER_EMAIL, password: 'StrongPass1!' }),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.user.create).not.toHaveBeenCalled();
    });
  });

  // ─── login ──────────────────────────────────────────────────────────────────

  describe('login', () => {
    it('returns token pair when credentials are valid', async () => {
      const hash = await bcrypt.hash('StrongPass1!', 10);
      mockPrisma.user.findUnique.mockResolvedValue(makeUser({ passwordHash: hash }));
      mockPrisma.user.update.mockResolvedValue({});
      mockBcryptHash('rt-hash');

      // Restore signAsync mocks (they were consumed above)
      mockJwt.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');

      const result = await service.login({ email: USER_EMAIL, password: 'StrongPass1!' });

      expect(result.accessToken).toBe('access-token');
      expect(result.refreshToken).toBe('refresh-token');
      expect(result.user.email).toBe(USER_EMAIL);
    });

    it('rotates (stores) the refresh-token hash on successful login', async () => {
      const hash = await bcrypt.hash('StrongPass1!', 10);
      mockPrisma.user.findUnique.mockResolvedValue(makeUser({ passwordHash: hash }));
      mockPrisma.user.update.mockResolvedValue({});
      const hashSpy = mockBcryptHash('new-rt-hash');

      mockJwt.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');

      await service.login({ email: USER_EMAIL, password: 'StrongPass1!' });

      // The refresh token ('refresh-token') should have been hashed and stored
      expect(hashSpy).toHaveBeenCalledWith('refresh-token', 12);
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { refreshTokenHash: 'new-rt-hash' },
      });
    });

    it('throws UnauthorizedException when user is not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(service.login({ email: 'nobody@example.com', password: 'any' })).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws UnauthorizedException on wrong password', async () => {
      const hash = await bcrypt.hash('correct-password', 10);
      mockPrisma.user.findUnique.mockResolvedValue(makeUser({ passwordHash: hash }));

      await expect(
        service.login({ email: USER_EMAIL, password: 'wrong-password' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('does not reveal which field was wrong (same error message)', async () => {
      // User not found
      mockPrisma.user.findUnique.mockResolvedValue(null);
      const err1 = await service.login({ email: 'x@x.com', password: 'any' }).catch((e) => e);

      // Wrong password
      const hash = await bcrypt.hash('real', 10);
      mockPrisma.user.findUnique.mockResolvedValue(makeUser({ passwordHash: hash }));
      const err2 = await service.login({ email: USER_EMAIL, password: 'bad' }).catch((e) => e);

      expect(err1.message).toBe(err2.message);
    });
  });

  // ─── refresh ─────────────────────────────────────────────────────────────────

  describe('refresh', () => {
    it('generates a new token pair', async () => {
      mockPrisma.user.update.mockResolvedValue({});
      mockBcryptHash('new-rt-hash');
      mockJwt.signAsync.mockReset();
      mockJwt.signAsync.mockResolvedValueOnce('new-access').mockResolvedValueOnce('new-refresh');

      const result = await service.refresh(USER_ID, USER_EMAIL, USER_ROLES);

      expect(result.accessToken).toBe('new-access');
      expect(result.refreshToken).toBe('new-refresh');
    });

    it('stores the new refresh-token hash (rotation)', async () => {
      mockPrisma.user.update.mockResolvedValue({});
      const hashSpy = mockBcryptHash('rotated-hash');
      mockJwt.signAsync.mockReset();
      mockJwt.signAsync.mockResolvedValueOnce('new-access').mockResolvedValueOnce('new-refresh');

      await service.refresh(USER_ID, USER_EMAIL, USER_ROLES);

      expect(hashSpy).toHaveBeenCalledWith('new-refresh', 12);
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { refreshTokenHash: 'rotated-hash' },
      });
    });

    it('includes roles in the new access token payload', async () => {
      mockPrisma.user.update.mockResolvedValue({});
      mockBcryptHash('h');
      mockJwt.signAsync.mockResolvedValue('tok');

      await service.refresh(USER_ID, USER_EMAIL, ['user', 'admin']);

      const payloadArg = mockJwt.signAsync.mock.calls[0][0];
      expect(payloadArg.roles).toEqual(['user', 'admin']);
    });
  });

  // ─── logout ──────────────────────────────────────────────────────────────────

  describe('logout', () => {
    it('clears the refresh-token hash in the database', async () => {
      mockPrisma.user.update.mockResolvedValue({});

      await service.logout(USER_ID);

      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { refreshTokenHash: null },
      });
    });

    it('resolves without returning a value', async () => {
      mockPrisma.user.update.mockResolvedValue({});
      const result = await service.logout(USER_ID);
      expect(result).toBeUndefined();
    });
  });

  // ─── validateRefreshToken ─────────────────────────────────────────────────────

  describe('validateRefreshToken', () => {
    it('returns JwtPayload when token matches stored hash', async () => {
      const storedHash = '$2b$12$valid-hash';
      mockPrisma.user.findUnique.mockResolvedValue(
        makeUser({ refreshTokenHash: storedHash, roles: ['user', 'admin'] }),
      );
      mockBcryptCompare(true);

      const result = await service.validateRefreshToken(USER_ID, 'raw-refresh-token');

      expect(result).toEqual({ sub: USER_ID, email: USER_EMAIL, roles: ['user', 'admin'] });
    });

    it('throws UnauthorizedException when user does not exist', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(service.validateRefreshToken(USER_ID, 'any-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws when refreshTokenHash is null (logged out)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(makeUser({ refreshTokenHash: null }));

      await expect(service.validateRefreshToken(USER_ID, 'any-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('clears stored hash and throws on token reuse (hash mismatch)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(
        makeUser({ refreshTokenHash: '$2b$12$some-old-hash' }),
      );
      mockBcryptCompare(false); // mismatch → reuse
      mockPrisma.user.update.mockResolvedValue({});

      await expect(service.validateRefreshToken(USER_ID, 'replayed-old-token')).rejects.toThrow(
        UnauthorizedException,
      );

      // Verify hash was cleared (all sessions revoked)
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { refreshTokenHash: null },
      });
    });

    it('calls bcrypt.compare with the raw token and stored hash', async () => {
      const storedHash = '$2b$12$abc';
      mockPrisma.user.findUnique.mockResolvedValue(makeUser({ refreshTokenHash: storedHash }));
      const compareSpy = mockBcryptCompare(true);

      await service.validateRefreshToken(USER_ID, 'my-raw-token');

      expect(compareSpy).toHaveBeenCalledWith('my-raw-token', storedHash);
    });
  });

  // ─── token payload shape ─────────────────────────────────────────────────────

  describe('JWT payload', () => {
    it('includes sub, email, and roles in both tokens', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue(makeUser({ roles: ['user'] }));
      mockPrisma.user.update.mockResolvedValue({});
      mockBcryptHash('h');
      mockJwt.signAsync.mockResolvedValue('tok');

      await service.register({ email: USER_EMAIL, password: 'StrongPass1!' });

      const [accessPayload] = mockJwt.signAsync.mock.calls[0];
      expect(accessPayload).toMatchObject({ sub: USER_ID, email: USER_EMAIL, roles: ['user'] });

      const [refreshPayload] = mockJwt.signAsync.mock.calls[1];
      expect(refreshPayload).toMatchObject({ sub: USER_ID, email: USER_EMAIL, roles: ['user'] });
    });

    it('signs access token with JWT_SECRET and correct expiry', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue(makeUser());
      mockPrisma.user.update.mockResolvedValue({});
      mockBcryptHash('h');
      mockJwt.signAsync.mockResolvedValue('tok');

      await service.register({ email: USER_EMAIL, password: 'StrongPass1!' });

      const [, accessOpts] = mockJwt.signAsync.mock.calls[0];
      expect(accessOpts.secret).toBe('test-access-secret');
      expect(accessOpts.expiresIn).toBe('15m');
    });

    it('signs refresh token with JWT_REFRESH_SECRET and correct expiry', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue(makeUser());
      mockPrisma.user.update.mockResolvedValue({});
      mockBcryptHash('h');
      mockJwt.signAsync.mockResolvedValue('tok');

      await service.register({ email: USER_EMAIL, password: 'StrongPass1!' });

      const [, refreshOpts] = mockJwt.signAsync.mock.calls[1];
      expect(refreshOpts.secret).toBe('test-refresh-secret');
      expect(refreshOpts.expiresIn).toBe('7d');
    });
  });
});
