#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const partsDir = path.join(root, 'src/components/finance');
let b64 = '';
for (let i = 0; i < 20; i++) {
  const p = path.join(partsDir, `FinanceView.b64.${i}`);
  if (!fs.existsSync(p)) break;
  b64 += fs.readFileSync(p, 'utf8').trim();
}
if (!b64) {
  console.error('No FinanceView.b64.* parts found');
  process.exit(1);
}
const out = path.join(partsDir, 'FinanceView.tsx');
fs.writeFileSync(out, Buffer.from(b64, 'base64').toString('utf8'));
console.log('Assembled', out, fs.statSync(out).size, 'bytes');
