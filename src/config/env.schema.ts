import { z } from 'zod';

const durationRegex = /^\d+[smhd]$/;

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  QR_BASE_URL: z.string().url().default('https://example.com'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((val) =>
      val
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z
    .string()
    .regex(durationRegex, 'JWT_ACCESS_EXPIRES_IN must match e.g. 15m, 1h')
    .default('15m'),
  JWT_REFRESH_EXPIRES_IN: z
    .string()
    .regex(durationRegex, 'JWT_REFRESH_EXPIRES_IN must match e.g. 7d, 24h')
    .default('7d'),
  SENTRY_DSN: z.string().optional().default(''),
  STORAGE_PROVIDER: z
    .enum(['local', 'vercel_blob', 's3', 'cloudinary'])
    .default('local'),
  LOCAL_UPLOAD_DIR: z.string().default('./uploads'),
  BLOB_READ_WRITE_TOKEN: z.string().optional().default(''),
  WHATSAPP_PROVIDER: z.enum(['mock', 'meta']).default('mock'),
  WHATSAPP_META_ACCESS_TOKEN: z.string().optional().default(''),
  WHATSAPP_META_PHONE_NUMBER_ID: z.string().optional().default(''),
  WHATSAPP_META_APP_SECRET: z.string().optional().default(''),
  WHATSAPP_META_WEBHOOK_VERIFY_TOKEN: z.string().optional().default(''),
  WHATSAPP_BILL_TEMPLATE_NAME: z
    .string()
    .default('restaurant_bill_utility'),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().default('en'),
  BULLMQ_ENABLED: z
    .union([z.boolean(), z.string()])
    .optional()
    .default('true')
    .transform((v) => v === true || v === 'true'),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Environment validation failed: ${formatted}`);
  }
  return parsed.data;
}
