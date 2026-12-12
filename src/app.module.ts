import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { BillsModule } from './bills/bills.module';
import { type EnvConfig, validateEnv } from './config/env.schema';
import { CouponsModule } from './coupons/coupons.module';
import { HealthModule } from './health/health.module';
import { MenuModule } from './menu/menu.module';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';
import { PrivacyModule } from './privacy/privacy.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RedisModule } from './redis/redis.module';
import { ReportsModule } from './reports/reports.module';
import { RestaurantsModule } from './restaurants/restaurants.module';
import { ReviewsModule } from './reviews/reviews.module';
import { SessionsModule } from './sessions/sessions.module';
import { StaffModule } from './staff/staff.module';
import { StorageModule } from './storage/storage.module';
import { TablesModule } from './tables/tables.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvConfig, true>) => {
        const nodeEnv = configService.get('NODE_ENV', { infer: true });
        const level = configService.get('LOG_LEVEL', { infer: true });

        return {
          pinoHttp: {
            level: nodeEnv === 'test' ? 'silent' : level,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.body.password',
                'req.body.refreshToken',
              ],
              censor: '[REDACTED]',
            },
            transport:
              nodeEnv === 'development'
                ? {
                    target: 'pino-pretty',
                    options: {
                      colorize: true,
                      singleLine: true,
                    },
                  }
                : undefined,
          },
        };
      },
    }),
    PrismaModule,
    RedisModule,
    RateLimitModule,
    AuditModule,
    StorageModule,
    RealtimeModule,
    HealthModule,
    AuthModule,
    RestaurantsModule,
    StaffModule,
    TablesModule,
    MenuModule,
    SessionsModule,
    OrdersModule,
    BillsModule,
    WhatsappModule.register(),
    ReviewsModule,
    ReportsModule,
    CouponsModule,
    PrivacyModule,
  ],
})
export class AppModule {}
