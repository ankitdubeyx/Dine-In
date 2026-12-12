export const STORAGE_PROVIDER_TOKEN = 'STORAGE_PROVIDER';

export interface UploadFileInput {
  key: string;
  buffer: Buffer;
  contentType: string;
}

export interface UploadedFileResult {
  key: string;
  url: string;
}

export interface StorageProvider {
  upload(input: UploadFileInput): Promise<UploadedFileResult>;
  delete(keyOrUrl: string): Promise<void>;
}
