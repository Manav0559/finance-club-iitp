import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const params = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 };
export const digest = value => createHash('sha256').update(value).digest('hex');

export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  if (typeof password !== 'string' || password.length < 16 || password.length > 256)
    throw Error('Use a password of 16 to 256 characters.');
  const hash = await derive(password, salt, 32, params);
  return 'scrypt-v1:' + salt + ':' + hash.toString('hex');
}

export function authConfig(username,hash) {
  if (!username || !/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/.test(hash))
    throw Error('Set MASTER_KEY_HASH on the server.');
  return {
    async verify(name,password) {
      if (typeof password !== 'string' || password.length < 16 || password.length > 256) return false;
      const attempt = await hashPassword(password, hash.split(':')[1]);
      return timingSafeEqual(Buffer.from(attempt), Buffer.from(hash)) && name===username;
    },
    fingerprint: token => digest(username + ':' + hash + ':' + token)
  };
}
