import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import { BillsModule } from '../bills/bills.module';
import type { EnvConfig } from '../config/env.schema';
import { SessionsModule } from '../sessions/sessions.module';
import { MetaCloudWhatsAppProvider } from './providers/meta-cloud-whatsapp.provider';
import { MockWhatsAppProvider } from './providers/mock-whatsapp.provider';
import {
  WHATSAPP_PROVIDER_TOKEN,
  WHATSAPP_QUEUE_NAME,
} from './whatsapp-provider.interface';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappProcessor } from './whatsapp.processor';
import { WhatsappService } from './whatsapp.service';

@Module({})
export class WhatsappModule {
  static register(): DynamicModule {
    const bullEnabled = process.env.BULLMQ_ENABLED !== 'false';

    return {
      module: WhatsappModule,
      imports: [
        AuthModule,
        SessionsModule,
        BillsModule,
        ...(bullEnabled
          ? [
              BullModule.forRootAsync({
                inject: [ConfigService],
                useFactory: (configService: ConfigService<EnvConfig, true>) => ({
                  connection: {
                    url: configService.get('REDIS_URL', { infer: true }),
                  },
                }),
              }),
              BullModule.registerQueue({ name: WHATSAPP_QUEUE_NAME }),
            ]
          : []),
      ],
      controllers: [WhatsappController],
      providers: [
        MockWhatsAppProvider,
        MetaCloudWhatsAppProvider,
        {
          provide: WHATSAPP_PROVIDER_TOKEN,
          inject: [
            ConfigService,
            MockWhatsAppProvider,
            MetaCloudWhatsAppProvider,
          ],
          useFactory: (
            configService: ConfigService<EnvConfig, true>,
            mockProvider: MockWhatsAppProvider,
            metaProvider: MetaCloudWhatsAppProvider,
          ) => {
            const driver = configService.get('WHATSAPP_PROVIDER', {
              infer: true,
            });
            return driver === 'meta' ? metaProvider : mockProvider;
          },
        },
        WhatsappService,
        ...(bullEnabled ? [WhatsappProcessor] : []),
      ],
      exports: [WhatsappService, WHATSAPP_PROVIDER_TOKEN],
    };
  }
}
