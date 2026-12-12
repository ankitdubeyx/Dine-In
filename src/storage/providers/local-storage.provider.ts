import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type { EnvConfig } from '../../config/env.schema';
import type {
  StorageProvider,
  UploadedFileResult,
  UploadFileInput,
} from '../storage.interface';

@Injectable()
export class LocalStorageProvider implements StorageProvider {
  private readonly rootDir: string;
  private readonly appUrl: string;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.rootDir = path.resolve(
      this.configService.get('LOCAL_UPLOAD_DIR', { infer: true }),
    );
    this.appUrl = this.configService
      .get('APP_URL', { infer: true })
      .replace(/\/$/, '');
  }

  async upload(input: UploadFileInput): Promise<UploadedFileResult> {
    const safeRelative = input.key.replace(/^\/+/, '');
    const targetPath = path.resolve(this.rootDir, safeRelative);

    if (!targetPath.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new Error('Invalid storage key path');
    }

    await mkdir(path.dirname(targetPath), { recursive: true });
    await writeFile(targetPath, input.buffer);

    return {
      key: safeRelative,
      url: `${this.appUrl}/uploads/${safeRelative}`,
    };
  }

  async delete(keyOrUrl: string): Promise<void> {
    const key = keyOrUrl.startsWith(`${this.appUrl}/uploads/`)
      ? keyOrUrl.slice(`${this.appUrl}/uploads/`.length)
      : keyOrUrl.replace(/^\/+/, '');

    const targetPath = path.resolve(this.rootDir, key);
    if (!targetPath.startsWith(`${this.rootDir}${path.sep}`)) {
      return;
    }

    await unlink(targetPath).catch(() => undefined);
  }
}
