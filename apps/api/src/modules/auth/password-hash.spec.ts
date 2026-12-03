import * as argon2 from 'argon2';
import { describe, expect, it } from 'vitest';

/**
 * What the real argon2 does with the passwords this API stores (ADR-004). The release it was built
 * with until Roadmap GAP-54, 0.45.1, wrote the parameters of a hash in the order m, p, t, which its
 * authors call invalid; passwords stored that way must keep working.
 */
const PASSWORD = 'fixture-password-only-for-tests';
const STORED_BY_0_45_1 =
  '$argon2id$v=19$m=65536,p=4,t=3$u4BB7ydBbP7vo3a87PMSzQ$gt9++W7LR9dIEaQlrxRFiMWX3pzqqtsetCsEBPo2Jag';

describe('password hashes (Roadmap GAP-54)', () => {
  it('still accepts the password of a hash stored by argon2 0.45.1', async () => {
    await expect(argon2.verify(STORED_BY_0_45_1, PASSWORD)).resolves.toBe(true);
  });

  it('refuses another password for that stored hash', async () => {
    await expect(
      argon2.verify(STORED_BY_0_45_1, `${PASSWORD}-not`),
    ).resolves.toBe(false);
  });

  it('writes new hashes with the parameters in the order of the PHC string format', async () => {
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$/);
  });
});
