import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes with argon2id and verifies matching password', async () => {
    const hash = await service.hash('MasalaDosa@2026');
    expect(hash).toMatch(/^\$argon2id\$/);
    await expect(service.verify(hash, 'MasalaDosa@2026')).resolves.toBe(true);
    await expect(service.verify(hash, 'WrongPassword')).resolves.toBe(false);
  });

  it('returns false for malformed hashes', async () => {
    await expect(service.verify('not-a-hash', 'anything')).resolves.toBe(false);
  });
});
