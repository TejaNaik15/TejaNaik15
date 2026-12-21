import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';

process.chdir(new URL('..', import.meta.url).pathname);
const require = createRequire(import.meta.url);
const cfg = JSON.parse(await readFile('profile/config.json'));
const fontFile = await readFile(require.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2'));

// ---------- data ----------
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function sample() {
  const r = rng(42), days = [], end = Date.UTC(2026, 11, 20);
  for (let i = 364; i >= 0; i--) {
    const level = r() < 0.35 ? 0 : 1 + Math.floor(r() * r() * 4);
    days.push({ date: new Date(end - i * 864e5).toISOString().slice(0, 10), count: level * 2, level });
  }
  return { sample: true, commits: 480, prs: 24, issues: 9, stars: 60, repos: 17, followers: 30,
    total: days.reduce((a, d) => a + d.count, 0), days,
    languages: { JavaScript: 55, TypeScript: 20, Python: 12, HTML: 8, CSS: 5 } };
}
const data = existsSync('profile/data/github.json') ? JSON.parse(await readFile('profile/data/github.json')) : sample();

// ---------- helpers ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const clip = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const day = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

async function card(name, w, h, theme, draw, { dur = 12, isSample = false, bare = false } = {}) {
  const c = cfg.colors[theme], rules = new Map(), chars = new Set();
  const pct = t => Math.min(86, +(t / dur * 100).toFixed(2));
  const anim = (key, frames, extra = '') => {
    if (!rules.has(key)) rules.set(key, `.${key}{animation:${key} ${dur}s linear infinite;${extra}}@keyframes ${key}{${frames}}`);
    return key;
  };
  const k = {
    c, anim, pct,
    pop: t => { const p = pct(t); return anim(`p${Math.round(p * 10)}`,
      `0%,${p}%{opacity:0;transform:scale(0)}${p + 2}%{opacity:1;transform:scale(1.2)}${p + 4}%,92%{opacity:1;transform:scale(1)}96%,100%{opacity:0;transform:scale(0)}`,
      'transform-box:fill-box;transform-origin:center'); },
    fade: t => { const p = pct(t); return anim(`f${Math.round(p * 10)}`, `0%,${p}%{opacity:0}${p + 4}%,92%{opacity:1}96%,100%{opacity:0}`); },
    sq: (x, y, s, fill, cls = '') => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${+(s * 0.22).toFixed(1)}" fill="${fill}"${cls ? ` class="${cls}"` : ''}/>`,
    text: (x, y, s, size = 20, fill = c.text, extra = '') => {
      for (const ch of String(s)) chars.add(ch);
      return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${esc(s)}</text>`;
    },
  };
  let body = draw(k);
  if (isSample) body += k.text(w - 24, h - 14, 'Sample data', 14, c.dim, 'text-anchor="end"');
  const font = chars.size
    ? `@font-face{font-family:M;src:url(data:font/woff2;base64,${(await subsetFont(fontFile, [...chars].join(''), { targetFormat: 'woff2' })).toString('base64')})}text{font-family:M,monospace}`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>${font}${[...rules.values()].join('')}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>`
    + (bare ? '' : `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>`)
    + body + '</svg>';
  await writeFile(`profile/cards/${name}-${theme}.svg`, svg);
}

function icon(label, x, y, size, color) {
  const alias = { html5: 'siHtml5', css: 'siCss', 'next.js': 'siNextdotjs', 'node.js': 'siNodedotjs', 'tailwind css': 'siTailwindcss', email: 'siGmail' };
  const slug = label.toLowerCase();
  const found = icons[alias[slug] ?? 'si' + slug.charAt(0).toUpperCase() + slug.slice(1).replace(/[^a-z0-9]/g, '')];
  if (found) return `<path transform="translate(${x} ${y}) scale(${size / 24})" fill="${color}" d="${found.path}"/>`;
  // simple line icon for logos simple-icons does not ship (e.g. LinkedIn)
  return `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"><rect x="2" y="2" width="20" height="20" rx="4"/><path d="M7 10v7M7 7v.1M11 17v-7M11 13c0-4 6-4 6 0v4"/></g>`;
}

// ---------- portrait ----------
async function portrait() {
  const src = [cfg.photo, 'profile/data/avatar'].find(p => p && existsSync(p));
  if (!src) return null;
  let img = sharp(await sharp(src).rotate().flatten({ background: '#ffffff' }).toBuffer());
  if (cfg.crop) { // {x, y, size} as fractions of the photo width / height
    const m = await img.metadata(), side = Math.round(cfg.crop.size * Math.min(m.width, m.height));
    img = img.extract({ left: Math.round(cfg.crop.x * m.width), top: Math.round(cfg.crop.y * m.height), width: side, height: side });
  }
  const px = await img.resize(40, 40, { fit: 'cover', position: sharp.strategy.attention }).toColourspace('srgb').removeAlpha().raw().toBuffer();
  const at = (x, y) => [...px.subarray((y * 40 + x) * 3, (y * 40 + x) * 3 + 3)];
  const edge = [];
  for (let i = 0; i < 40; i++) edge.push(at(i, 0), at(0, i), at(39, i));
  const bg = [0, 1, 2].map(n => edge.map(p => p[n]).sort((a, b) => a - b)[60]);
  const dist = p => Math.hypot(...p.map((v, n) => v - bg[n]));
  // flood fill from the top and sides so light skin or eyes inside the face are kept
  const empty = new Set(), queue = [];
  for (let i = 0; i < 40; i++) queue.push([i, 0], [0, i], [39, i]);
  while (queue.length) {
    const [x, y] = queue.pop(), id = y * 40 + x;
    if (x < 0 || y < 0 || x > 39 || y > 39 || empty.has(id) || dist(at(x, y)) > 45) continue;
    empty.add(id); queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  const lum = p => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
  const all = [];
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (!empty.has(y * 40 + x)) all.push(lum(at(x, y)));
  all.sort((a, b) => a - b);
  const lo = all[Math.floor(all.length * 0.02)] ?? 0, hi = all[Math.floor(all.length * 0.98)] ?? 255;
  return Array.from({ length: 1600 }, (_, i) => empty.has(i) ? null
    : Math.max(0, Math.min(6, Math.floor((lum(at(i % 40, Math.floor(i / 40))) - lo) / (hi - lo || 1) * 7))));
}

const FONT = { A:'0E11111F111111',B:'1E11111E11111E',C:'0E11101010110E',D:'1E11111111111E',E:'1F10101E10101F',F:'1F10101E101010',G:'0E11101713110F',H:'1111111F111111',I:'0E04040404040E',J:'0702020202120C',K:'11121418141211',L:'1010101010101F',M:'111B1515111111',N:'11111915131111',O:'0E11111111110E',P:'1E11111E101010',Q:'0E11111115120D',R:'1E11111E141211',S:'0F10100E01011E',T:'1F040404040404',U:'1111111111110E',V:'11111111110A04',W:'1111111515150A',X:'11110A040A1111',Y:'1111110A040404',Z:'1F01020408101F',' ':'00000000000000' };

// ---------- cards ----------
const header = face => k => {
  const { c } = k, r = rng(7);
  let out = '';
  if (face) face.forEach((v, i) => {
    if (v === null) out += k.sq(36 + (i % 40) * 8.7, 36 + Math.floor(i / 40) * 8.7, 7.4, c.levels[0]);
    else {
      const shade = cfg.colors[c === cfg.colors.light ? 'light' : 'dark'].face[c === cfg.colors.light ? 6 - v : v];
      out += k.sq(36 + (i % 40) * 8.7, 36 + Math.floor(i / 40) * 8.7, 7.4, shade, k.pop(0.2 + Math.floor(i / 40) * 0.05 + (i % 40) * 0.02));
    }
  });
  else for (let i = 0; i < 1600; i++) out += k.sq(36 + (i % 40) * 8.7, 36 + Math.floor(i / 40) * 8.7, 7.4, c.levels[0]);
  const name = cfg.name.toUpperCase().slice(0, 8), cols = name.length * 6 + 1;
  const cell = Math.min(24, Math.floor(790 / cols)), x0 = 440, y0 = 70;
  let lit = '';
  for (let x = 0; x < cols; x++) for (let y = 0; y < 9; y++) {
    const ch = Math.floor((x - 1) / 6), col = (x - 1) % 6;
    const row = FONT[name[ch]]?.slice((y - 1) * 2, y * 2);
    const on = x > 0 && col < 5 && y > 0 && y < 8 && row && (parseInt(row, 16) >> (4 - col)) & 1;
    const lv = 1 + Math.floor(r() * 4), p = k.pct(2 + x / cols * 2);
    const cls = on
      ? k.anim(`n${x}l${lv}`, `0%,9%{fill:${c.levels[lv]}}14%,${p}%{fill:${c.levels[0]}}${p + 3}%,93%{fill:${c.levels[3]}}100%{fill:${c.levels[lv]}}`)
      : k.anim(`g${lv}`, `0%,9%{fill:${c.levels[lv]}}16%,93%{fill:${c.levels[0]}}100%{fill:${c.levels[lv]}}`);
    const px = x0 + x * cell, py = y0 + y * cell;
    out += k.sq(px, py, cell - 3, on ? c.levels[3] : c.levels[0], cls);
    if (on) lit += k.sq(px, py, cell - 3, '#000');
  }
  const sweep = k.anim('sw', `0%,38%{opacity:0;transform:translateX(0)}40%{opacity:.55}60%{opacity:.55;transform:translateX(${cols * cell + 160}px)}61%,100%{opacity:0}`);
  out += `<clipPath id="nm">${lit}</clipPath><g clip-path="url(#nm)"><g class="${sweep}" opacity="0"><rect x="${x0 - 120}" y="${y0}" width="70" height="${9 * cell}" fill="#fff"/></g></g>`;
  const ty = y0 + 9 * cell + 48;
  out += `<g class="${k.fade(3.8)}">${k.text(x0, ty, clip(cfg.role, 60), 22)}${k.text(x0, ty + 36, cfg.location, 18, c.dim)}</g>`;
  return out;
};

const about = k => {
  const { c } = k, list = cfg.about.slice(0, 6);
  const line = k.anim('br', `0%,4%{transform:scaleY(0)}${k.pct(0.5 + list.length * 0.8)}%,92%{transform:scaleY(1)}96%,100%{transform:scaleY(0)}`, 'transform-box:fill-box;transform-origin:top');
  let out = k.text(40, 50, '$ git log --graph', 20, c.dim);
  out += `<rect x="48" y="94" width="4" height="${(list.length - 1) * 52}" fill="${c.levels[2]}" class="${line}"/>`;
  list.forEach((a, i) => {
    const y = 94 + i * 52, hash = createHash('sha1').update(a.message).digest('hex').slice(0, 7);
    const head = i === 0 ? '(HEAD -> main) ' : '';
    out += k.sq(40, y - 10, 20, c.levels[i === 0 ? 4 : 3], k.pop(0.4 + i * 0.8));
    out += `<g class="${k.fade(0.6 + i * 0.8)}">${k.text(82, y + 6, hash, 19, c.levels[3])}${head ? k.text(180, y + 6, head.trim(), 19, c.levels[3], 'font-weight="700"') : ''}${k.text(head ? 360 : 180, y + 6, clip(a.message, head ? 58 : 72), 19)}${k.text(1240, y + 6, a.date, 17, c.dim, 'text-anchor="end"')}</g>`;
  });
  return out;
};

const stack = k => cfg.stack.slice(0, 16).map((s, i) => {
  const x = 40 + (i % 8) * 152.6, y = 32 + Math.floor(i / 8) * 156, p = k.pct(0.3 + i * 0.2);
  const flip = k.anim(`x${i}`, `0%,${p}%{transform:scaleX(0)}${p + 4}%,92%{transform:scaleX(1)}96%,100%{transform:scaleX(0)}`, 'transform-box:fill-box;transform-origin:center');
  return `<g class="${flip}">${k.sq(x, y, 132, k.c.levels[0])}${icon(s, x + 42, y + 26, 48, k.c.levels[3])}${k.text(x + 66, y + 110, s, 15, k.c.text, 'text-anchor="middle"')}</g>`;
}).join('');

const stats = k => {
  const { c } = k;
  const list = [['commits', data.commits], ['PRs', data.prs], ['issues', data.issues], ['stars', data.stars], ['repos', data.repos]];
  const max = Math.log(1 + Math.max(1, ...list.map(l => l[1])));
  let out = k.text(32, 44, 'Stats', 24) + k.text(598, 44, 'commits: last 12 months', 14, c.dim, 'text-anchor="end"');
  list.forEach(([label, v], i) => {
    const blocks = v > 0 ? Math.max(1, Math.round(Math.log(1 + v) / max * 10)) : 0, x = 52 + i * 112;
    for (let b = 0; b < blocks; b++) {
      const t = k.pct(0.3 + i * 0.3 + b * 0.18);
      const drop = k.anim(`d${i}_${b}`, `0%,${t}%{opacity:0;transform:translateY(-80px)}${t + 4}%,92%{opacity:1;transform:translateY(0)}96%,100%{opacity:0}`);
      out += k.sq(x + 24, 322 - b * 23, 20, c.levels[1 + Math.min(3, Math.floor(b / 3))], drop);
      out += k.sq(x + 47, 322 - b * 23, 20, c.levels[1 + Math.min(3, Math.floor(b / 3))], drop);
    }
    out += `<g class="${k.fade(2.8 + i * 0.2)}">${k.text(x + 45, 312 - blocks * 23, v.toLocaleString('en-US'), 22, c.text, 'text-anchor="middle"')}</g>`;
    out += k.text(x + 45, 364, label, 16, c.dim, 'text-anchor="middle"');
  });
  return out;
};

const languages = k => {
  const { c } = k;
  let top = Object.entries(data.languages).sort((a, b) => b[1] - a[1]);
  const total = top.reduce((a, l) => a + l[1], 0);
  if (top.length > 5) top = [...top.slice(0, 4), ['Other', top.slice(4).reduce((a, l) => a + l[1], 0)]];
  // largest remainder, so the squares always add up to 100
  const parts = top.map(([n, v]) => ({ n, exact: v / total * 100, sq: Math.floor(v / total * 100) }));
  let left = total ? 100 - parts.reduce((a, p) => a + p.sq, 0) : 0;
  [...parts].sort((a, b) => (b.exact % 1) - (a.exact % 1)).forEach(p => { if (left-- > 0) p.sq++; });
  const shade = [c.levels[4], c.levels[3], c.levels[2], c.levels[1], c.dim];
  const cells = parts.flatMap((p, i) => Array(p.sq).fill(shade[i]));
  let out = k.text(32, 44, 'Languages', 24);
  for (let i = 0; i < 100; i++) out += k.sq(32 + (i % 10) * 31, 66 + Math.floor(i / 10) * 31, 27, c.levels[0]) + (cells[i] ? k.sq(32 + (i % 10) * 31, 66 + Math.floor(i / 10) * 31, 27, cells[i], k.pop(0.3 + i * 0.035)) : '');
  parts.forEach((p, i) => {
    const y = 100 + i * 50;
    out += `<g class="${k.fade(0.8 + i * 0.5)}">${k.sq(372, y - 16, 20, shade[i])}${k.text(402, y, clip(p.n, 14), 18)}${k.text(402, y + 22, `${p.exact.toFixed(1)}%`, 15, c.dim)}</g>`;
  });
  if (!total) out += k.text(372, 100, 'No code yet', 18, c.dim);
  return out;
};

function streaks(days) {
  let run = 0, best = { n: 0, end: -1 };
  days.forEach((d, i) => { run = d.count ? run + 1 : 0; if (run > best.n) best = { n: run, end: i }; });
  let end = days.length - 1;
  if (end >= 0 && !days[end].count) end--; // today may still be empty
  let n = 0;
  while (end - n >= 0 && days[end - n].count) n++;
  const range = (e, len) => len ? `${day(days[e - len + 1].date)} to ${day(days[e].date)}` : 'none yet';
  return { longest: best.n, start: best.end - best.n + 1, longestRange: range(best.end, best.n), current: n, currentRange: range(end, n) };
}

const streak = k => {
  const { c } = k, s = streaks(data.days);
  const offset = data.days.length ? new Date(data.days[0].date + 'T00:00:00Z').getUTCDay() : 0;
  let out = k.text(32, 44, 'The last year', 24);
  const step = Math.min(0.25, 4 / Math.max(1, s.longest));
  data.days.forEach((d, i) => {
    const w = Math.floor((i + offset) / 7), x = 32 + w * 17.2, y = 70 + ((i + offset) % 7) * 17.2;
    out += k.sq(x, y, 14, c.levels[d.level], k.pop(0.2 + w * 0.04));
    const n = i - s.start;
    if (s.longest && n >= 0 && n < s.longest) {
      const t = k.pct(3 + n * step);
      out += `<rect x="${x - 1}" y="${y - 1}" width="16" height="16" rx="4" fill="none" stroke="${c.text}" stroke-width="2" class="${k.anim(`s${n}`, `0%,${t}%{opacity:0}${t + 1}%,92%{opacity:1}96%,100%{opacity:0}`)}"/>`;
    }
  });
  [['Total contributions', data.total, 'past 12 months'], ["Current streak", `${s.current} ${s.current === 1 ? "day" : "days"}`, s.currentRange], ["Longest streak", `${s.longest} ${s.longest === 1 ? "day" : "days"}`, s.longestRange]]
    .forEach(([label, v, sub], i) => {
      const y = 52 + i * 78;
      out += `<g class="${k.fade(1 + i * 0.4)}">${k.text(990, y, label, 15, c.dim)}${k.text(990, y + 30, v.toLocaleString('en-US'), 28, c.levels[3])}${k.text(990, y + 50, sub, 13, c.dim)}</g>`;
    });
  return out;
};

const heading = k => k.text(40, 58, 'Projects', 30) + Array.from({ length: 24 }, (_, i) => k.sq(760 + i * 20, 37, 16, k.c.levels[1 + (i * 7 % 4)], k.pop(0.2 + i * 0.08))).join('');

const langColor = { JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', HTML: '#e34c26', CSS: '#663399' };
function wrap(s, n) {
  const lines = [''];
  for (const word of s.split(' ')) {
    const i = lines.length - 1;
    if (lines[i] && (lines[i] + ' ' + word).length > n) lines.push(word); else lines[i] += (lines[i] ? ' ' : '') + word;
  }
  return lines.slice(0, 3);
}
const project = p => k => {
  const { c } = k;
  let out = Array.from({ length: 5 }, (_, i) => k.sq(500 + i * 20, 24, 16, c.levels[i], k.pop(0.2 + i * 0.12))).join('');
  out += `<g class="${k.fade(0.5)}">${k.text(28, 44, clip(p.name, 34), 22, c.levels[3])}</g>`;
  wrap(p.description, 52).forEach((l, i) => { out += `<g class="${k.fade(0.9 + i * 0.25)}">${k.text(28, 90 + i * 28, l, 18)}</g>`; });
  out += `<g class="${k.fade(1.8)}">${k.sq(28, 188, 14, langColor[p.language] ?? c.levels[3])}${k.text(50, 200, p.language, 15, c.dim)}`;
  let x = 180;
  for (const tag of p.tags.slice(0, 3)) {
    const w = tag.length * 9 + 20;
    out += `<rect x="${x}" y="181" width="${w}" height="28" rx="6" fill="${c.levels[0]}"/>` + k.text(x + w / 2, 200, tag, 15, c.text, 'text-anchor="middle"');
    x += w + 10;
  }
  return out + '</g>';
};

const link = l => k => `<g class="${k.fade(0.4)}">${icon(l.label, 40, 27, 34, k.c.levels[3])}${k.text(92, 52, l.label, 22)}</g>`
  + Array.from({ length: 3 }, (_, i) => k.sq(262, 24 + i * 15, 11, k.c.levels[i + 1], k.pop(0.6 + i * 0.3))).join('');

const footer = k => {
  const { c } = k;
  return k.text(40, 56, '$ git push origin main', 22) + Array.from({ length: 36 }, (_, i) => k.sq(40 + i * 33.4, 80, 28, c.levels[0]) + k.sq(40 + i * 33.4, 80, 28, c.levels[3], k.pop(0.8 + i * 0.12))).join('')
    + `<g class="${k.fade(5.6)}">${k.text(40, 148, 'Everything up-to-date', 22, c.dim)}</g>`;
};

// ---------- build ----------
await rm('profile/cards', { recursive: true, force: true });
await mkdir('profile/cards', { recursive: true });
const face = await portrait();
const isSample = !!data.sample;
for (const theme of ['light', 'dark']) {
  await card('header', 1280, 420, theme, header(face));
  await card('about', 1280, 110 + cfg.about.slice(0, 6).length * 52, theme, about);
  await card('stack', 1280, 340, theme, stack);
  await card('stats', 630, 400, theme, stats, { isSample });
  await card('languages', 630, 400, theme, languages, { isSample });
  await card('streak', 1280, 280, theme, streak, { dur: 14, isSample });
  await card('projects', 1280, 90, theme, heading, { dur: 10 });
  for (const [i, p] of cfg.projects.slice(0, 4).entries()) await card(`project-${i + 1}`, 630, 230, theme, project(p), { dur: 11 });
  for (const [i, l] of cfg.links.slice(0, 4).entries()) await card(`link-${i + 1}`, 300, 88, theme, link(l), { dur: 10 });
  await card('footer', 1280, 180, theme, footer, { dur: 10 });
}

const pic = (name, width, alt) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
const wrapLink = (url, inner) => `<a href="${esc(url)}">${inner}</a>`;
const s = streaks(data.days), note = isSample ? ' (sample data)' : '';
const projects = cfg.projects.slice(0, 4).map((p, i) => wrapLink(p.link, pic(`project-${i + 1}`, '49%', `${p.name}: ${p.description}`)));
const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json instead. -->
<p align="center">
${pic('header', '100%', `${cfg.name}, ${cfg.role}, ${cfg.location}`)}
${pic('about', '100%', 'About me: ' + cfg.about.map(a => `${a.message} (${a.date})`).join('; '))}
${pic('stack', '100%', 'Stack: ' + cfg.stack.join(', '))}
</p>
<p align="center">
${pic('stats', '49%', `${data.commits} commits, ${data.prs} pull requests, ${data.issues} issues, ${data.stars} stars, ${data.repos} repos${note}`)}
${pic('languages', '49%', 'Languages: ' + Object.keys(data.languages).slice(0, 5).join(', ') + note)}
</p>
<p align="center">
${pic('streak', '100%', `${data.total} contributions, current streak ${s.current} days, longest ${s.longest} days${note}`)}
${pic('projects', '100%', 'Projects')}
</p>
<p align="center">
${projects.slice(0, 2).join('\n')}
${projects.slice(2).join('\n')}
</p>
<p align="center">
${cfg.links.slice(0, 4).map((l, i) => wrapLink(l.url, pic(`link-${i + 1}`, '23%', l.label))).join('\n')}
</p>
<p align="center">
${pic('footer', '100%', 'git push origin main: everything up-to-date')}
</p>
`;
await writeFile('README.md', readme);
console.log(`Rendered cards${isSample ? ' with SAMPLE data' : ''}. Portrait: ${face ? 'yes' : 'no photo found'}.`);
