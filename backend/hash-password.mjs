import { hashPassword } from './auth.mjs';
import { stdin } from 'node:process';

// Keep plaintext out of shell history and the process arguments.
if (stdin.isTTY) {
  process.stderr.write('Admin password (16–256 characters, input hidden): ');
  stdin.setRawMode(true);
}
stdin.setEncoding('utf8');
let password = '';
for await (const chunk of stdin) {
  if (chunk.includes('\x03')) process.exit(1);
  for (const char of chunk.split(/[\r\n]/, 1)[0]) {
    if (char === '\b' || char === '\x7f') password = password.slice(0, -1);
    else password += char;
  }
  if (/[\r\n]/.test(chunk)) break;
}
if (stdin.isTTY) {
  stdin.setRawMode(false);
  process.stderr.write('\n');
}
console.log(await hashPassword(password));
