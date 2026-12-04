// Prints a new Ed25519 private key as a JWT_PRIVATE_KEY line for `.env` or a hosting
// dashboard (PEM on one line, newlines written as \n). The key signs access tokens:
// keep it secret, never commit it, and use a different key per environment.
// Usage: npm run keys:jwt >> .env   (or copy the line into the dashboard)
import { generateKeyPairSync } from 'node:crypto';

const { privateKey } = generateKeyPairSync('ed25519');
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().trim();
process.stdout.write(`JWT_PRIVATE_KEY="${pem.replaceAll('\n', '\\n')}"\n`);
