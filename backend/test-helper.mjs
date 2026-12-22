import {PGlite} from '@electric-sql/pglite';
import {randomBytes} from 'node:crypto';
import {migrate} from './migrate.mjs';
import {createApp} from './api.mjs';
import {hashPassword} from './auth.mjs';

export async function createTestApp({
  path = ':memory:',
  password = randomBytes(24).toString('base64url'),
  registrationLimit,
  origin = 'http://localhost:8787'
} = {}) {
  const db = new PGlite(path === ':memory:' ? undefined : path);
  const env = {MASTER_KEY_HASH:await hashPassword(password), ALLOWED_ORIGIN:origin, REGISTER_LIMIT:registrationLimit};
  await migrate(db);
  return {fetch:createApp(db, env), close:()=>db.close(), db, username:'master', password};
}
