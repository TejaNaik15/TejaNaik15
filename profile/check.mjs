import { readdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';
const dir = new URL('cards/', import.meta.url);
let bad = 0;
const files = await readdir(dir);
for (const f of files) {
  const svg = await readFile(new URL(f, dir));
  try {
    await sharp(svg).png().toBuffer(); // fails on broken XML
    if (/<script|(href|src)="http|url\(http/.test(svg.toString())) throw new Error('script or outside file');
  } catch (e) { bad++; console.error(f, e.message); }
}
console.log(`${files.length} SVGs checked, ${bad} invalid`);
process.exit(bad ? 1 : 0);
