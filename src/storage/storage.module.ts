import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../config/env.schema';
import { LocalStorageProvider } from './providers/local-storage.provider';
import { VercelBlobStorageProvider } from './providers/vercel-blob.provider';
import { STORAGE_PROVIDER_TOKEN } from './storage.interface';

@Global()
@Module({
  providers: [
    LocalStorageProvider,
    VercelBlobStorageProvider,
    {
      provide: STORAGE_PROVIDER_TOKEN,
      inject: [ConfigService, LocalStorageProvider, VercelBlobStorageProvider],
      useFactory: (
        configService: ConfigService<EnvConfig, true>,
        localProvider: LocalStorageProvider,
        vercelBlobProvider: VercelBlobStorageProvider,
      ) => {
        const driver = configService.get('STORAGE_PROVIDER', { infer: true });
        switch (driver) {
          case 'vercel_blob':
            return vercelBlobProvider;
          case 'local':
            return localProvider;
          default:
            throw new Error(
              `Storage provider '${driver}' is not implemented; use 'local' or 'vercel_blob'`,
            );
        }
      },
    },
  ],
  exports: [STORAGE_PROVIDER_TOKEN],
})
export class StorageModule {}
