// Stamps a version on every module URL in index.html, so a new deploy never
// runs alongside stale cached modules (GitHub Pages caches files for 10 minutes,
// and browsers can keep imported modules even through a refresh).
// Run before each commit that goes live: npm run stamp
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const file = new URL('index.html', root);
const d = new Date(), p = (n) => String(n).padStart(2, '0');
const v = `${d.getFullYear() % 100}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;

const imports = { three: 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js' };
for (const f of readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js')).sort()) imports[`./js/${f}`] = `./js/${f}?v=${v}`;
const map = `<script type="importmap">\n${JSON.stringify({ imports }, null, 2)}\n</script>`;

let html = readFileSync(file, 'utf8');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>/, map);
html = html.replace(/<script type="module" src="[^"]*"><\/script>/, `<script type="module" src="./js/main.js?v=${v}"></script>`);
html = html.replace(/<div class="ver">[^<]*<\/div>/, `<div class="ver">v${v}</div>`);
writeFileSync(file, html);
console.log('stamped', v);
