import { ConfigService } from '@nestjs/config';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { LocalStorageProvider } from './providers/local-storage.provider';

describe('LocalStorageProvider', () => {
  let tmpDir: string;
  let provider: LocalStorageProvider;

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'qr-storage-test-'));
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'LOCAL_UPLOAD_DIR') return tmpDir;
        if (key === 'APP_URL') return 'http://localhost:3000';
        return '';
      }),
    } as unknown as ConfigService;
    provider = new LocalStorageProvider(configService as never);
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('stores and deletes uploaded files safely', async () => {
    const result = await provider.upload({
      key: 'restaurants/r1/logo.png',
      buffer: Buffer.from('fake-png-bytes'),
      contentType: 'image/png',
    });

    expect(result.url).toBe('http://localhost:3000/uploads/restaurants/r1/logo.png');
    expect(existsSync(path.join(tmpDir, 'restaurants/r1/logo.png'))).toBe(true);

    await provider.delete(result.url);
    expect(existsSync(path.join(tmpDir, 'restaurants/r1/logo.png'))).toBe(false);
  });

  it('blocks path traversal keys', async () => {
    await expect(
      provider.upload({
        key: '../../etc/passwd',
        buffer: Buffer.from('bad'),
        contentType: 'text/plain',
      }),
    ).rejects.toThrow(/Invalid storage key path/);
  });
});
