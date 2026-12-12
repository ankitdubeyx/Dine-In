import { validateEnv } from './env.schema';

describe('validateEnv', () => {
  const validBase = {
    NODE_ENV: 'development',
    PORT: '3000',
    APP_URL: 'http://localhost:3000',
    QR_BASE_URL: 'https://menu.example.in',
    CORS_ORIGINS: 'http://localhost:3000, https://admin.example.in',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/dine_in_qr',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
  };

  it('parses valid environment variables and transforms CORS_ORIGINS and PORT', () => {
    const parsed = validateEnv(validBase);

    expect(parsed.PORT).toBe(3000);
    expect(parsed.CORS_ORIGINS).toEqual([
      'http://localhost:3000',
      'https://admin.example.in',
    ]);
    expect(parsed.JWT_ACCESS_EXPIRES_IN).toBe('15m');
  });

  it('throws when JWT_ACCESS_SECRET is shorter than 32 characters', () => {
    expect(() =>
      validateEnv({ ...validBase, JWT_ACCESS_SECRET: 'too-short' }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('throws when DATABASE_URL is missing', () => {
    const { DATABASE_URL: _removed, ...rest } = validBase;
    expect(() => validateEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('throws when duration format is invalid', () => {
    expect(() =>
      validateEnv({ ...validBase, JWT_ACCESS_EXPIRES_IN: '15minutes' }),
    ).toThrow(/JWT_ACCESS_EXPIRES_IN/);
  });
});
