(process.env as Record<string, string>).NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.APP_URL = 'http://localhost:3000';
process.env.QR_BASE_URL = 'https://example.com';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5432/dine_in_qr';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-at-least-32-chars!!';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-at-least-32-chars!';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.BULLMQ_ENABLED = 'false';
process.env.WHATSAPP_META_WEBHOOK_VERIFY_TOKEN = 'verify-me-123';
process.env.WHATSAPP_META_APP_SECRET = 'meta-app-secret-123';
