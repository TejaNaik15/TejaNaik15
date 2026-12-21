import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
process.chdir(new URL('..', import.meta.url).pathname);
const readme = await readFile('README.md', 'utf8');
async function page(theme) {
  let html = readme.replace(/<source[^>]*>/g, '').replace(/-light\.svg/g, `-${theme}.svg`);
  for (const [, path] of html.matchAll(/src="(profile\/cards\/[^"]+)"/g))
    html = html.replace(path, `data:image/svg+xml;base64,${(await readFile(path)).toString('base64')}`);
  const [bg, fg] = theme === 'dark' ? ['#0d1117', '#f0f6fc'] : ['#ffffff', '#1f2328'];
  return `<section style="background:${bg};color:${fg};padding:24px"><h2 style="max-width:846px;margin:0 auto 16px;font:600 16px sans-serif">${theme}</h2><div style="max-width:846px;margin:auto">${html}</div></section>`;
}
const out = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Profile preview</title><body style="margin:0">${await page('light')}${await page('dark')}`;
await writeFile('preview.html', out);
if (!process.argv.includes('--no-serve'))
  createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(out))
    .listen(4173, () => console.log('Preview: http://localhost:4173'));
