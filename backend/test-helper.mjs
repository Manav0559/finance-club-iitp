import {PGlite} from '@electric-sql/pglite';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createApp} from './api.mjs';
import {hashPassword} from './auth.mjs';

export async function createTestApp({
  path = ':memory:',
  email = 'test@example.org',
  password = randomBytes(24).toString('base64url'),
  registrationLimit,
  origin = 'http://localhost:8787'
} = {}) {
  const db = new PGlite(path === ':memory:' ? undefined : path);
  const env = {ADMIN_EMAIL:email, ADMIN_PASSWORD_HASH:await hashPassword(password), ALLOWED_ORIGIN:origin, REGISTER_LIMIT:registrationLimit};
  const sql = await readFile(new URL('../migrations/20261219093000_club.sql', import.meta.url), 'utf8');
  await db.exec(sql);
  return {fetch:createApp(db, env), close:()=>db.close(), db, email, password};
}
