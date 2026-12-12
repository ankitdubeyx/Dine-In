import { BadRequestException } from '@nestjs/common';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateImageFile(
  file: Express.Multer.File | undefined,
): { buffer: Buffer; contentType: string; ext: string } {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new BadRequestException('Image file is required');
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new BadRequestException('Image file must not exceed 5 MB');
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
    throw new BadRequestException(
      'Only JPEG, PNG, and WebP images are allowed',
    );
  }

  return {
    buffer: file.buffer,
    contentType: file.mimetype,
    ext: MIME_TO_EXT[file.mimetype],
  };
}
