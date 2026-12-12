import crypto from 'node:crypto';

const pin = process.argv[2];
if (!pin || pin.length < 4) {
  console.error('Uso: npm run gen-pin -- TU_PIN_SECRETO (mínimo 4 caracteres)');
  process.exit(1);
}

const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(pin, salt, 64).toString('hex');
const sessionSecret = crypto.randomBytes(32).toString('hex');

console.log('\nCopiá estas dos variables en .env.local y en Vercel:\n');
console.log(`ADMIN_PIN_HASH=${salt}:${hash}`);
console.log(`ADMIN_SESSION_SECRET=${sessionSecret}\n`);
