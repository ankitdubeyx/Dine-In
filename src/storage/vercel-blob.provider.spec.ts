import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VercelBlobStorageProvider } from './providers/vercel-blob.provider';

describe('VercelBlobStorageProvider', () => {
  it('throws a clear error if BLOB_READ_WRITE_TOKEN is missing on upload', async () => {
    const configService = {
      get: jest.fn().mockReturnValue(''),
    } as unknown as ConfigService;

    const provider = new VercelBlobStorageProvider(configService as never);

    await expect(
      provider.upload({
        key: 'restaurants/r1/logo.png',
        buffer: Buffer.from('img'),
        contentType: 'image/png',
      }),
    ).rejects.toThrow(InternalServerErrorException);
  });
});
