import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { del, put } from '@vercel/blob';
import type { EnvConfig } from '../../config/env.schema';
import type {
  StorageProvider,
  UploadedFileResult,
  UploadFileInput,
} from '../storage.interface';

@Injectable()
export class VercelBlobStorageProvider implements StorageProvider {
  private readonly token: string;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.token = this.configService.get('BLOB_READ_WRITE_TOKEN', {
      infer: true,
    });
  }

  async upload(input: UploadFileInput): Promise<UploadedFileResult> {
    if (!this.token) {
      throw new InternalServerErrorException(
        'BLOB_READ_WRITE_TOKEN is required when STORAGE_PROVIDER=vercel_blob',
      );
    }

    const cleanKey = input.key.replace(/^\/+/, '');
    const blob = await put(cleanKey, input.buffer, {
      access: 'public',
      contentType: input.contentType,
      token: this.token,
      addRandomSuffix: true,
    });

    return {
      key: blob.pathname,
      url: blob.url,
    };
  }

  async delete(keyOrUrl: string): Promise<void> {
    if (!this.token || !keyOrUrl) {
      return;
    }
    await del(keyOrUrl, { token: this.token }).catch(() => undefined);
  }
}
