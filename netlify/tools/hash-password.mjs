// Makes the value for ADMIN_PASSWORD_HASH (Netlify › Environment variables), so the password itself
// is never stored anywhere:   node netlify/tools/hash-password.mjs
// (the password is asked for interactively and not shown or kept in your shell history)
import { createInterface } from 'node:readline';
import { hashPassword } from '../lib/core.mjs';

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
rl._writeToOutput = (s) => { if (!rl.muted) rl.output.write(s); };
rl.question('كلمة المرور: ', async (pw) => {
  rl.close();
  process.stdout.write('\n');
  if (String(pw).length < 8) { console.error('كلمة المرور قصيرة (8 أحرف على الأقل).'); process.exit(1); }
  console.log('\nADMIN_PASSWORD_HASH =\n' + (await hashPassword(pw)) + '\n');
});
rl.muted = true;
