// Makes the hash for USER_PASSWORD (see netlify/account.js): asks for the
// password, so it doesn't end up in the shell's history.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { hashPassword } from '../netlify/account.js';

const MIN_LENGTH = 12;
const { stdin } = process;
const silent = new Writable({ write: (chunk, encoding, done) => done() });
const lines = createInterface({
  input: stdin,
  output: silent, // doesn't show what is typed
  terminal: stdin.isTTY,
});
if (stdin.isTTY) process.stderr.write('Password (not shown): ');
lines.once('line', async password => {
  lines.close();
  if (stdin.isTTY) process.stderr.write('\n');
  if (password.length < MIN_LENGTH) {
    console.error(`Use at least ${MIN_LENGTH} characters.`);
    process.exitCode = 1;
    return;
  }
  console.log(await hashPassword(password));
});
