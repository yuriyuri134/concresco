import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(resolve(root, p), 'utf8');

function replaceExactOnce(source, target, replacement, label) {
  const idx = source.indexOf(target);
  if (idx < 0 || source.indexOf(target, idx + target.length) >= 0) {
    throw Error(`Build template mismatch for ${label}: expected exactly one occurrence of ${target}`);
  }
  return source.slice(0, idx) + replacement + source.slice(idx + target.length);
}

let html = replaceExactOnce(
  read('index.html'),
  '<link rel="stylesheet" href="src/style.css">',
  `<style>\n${read('src/style.css')}</style>`,
  'src/style.css'
);
const scripts = [
  'src/data-table.js', 'src/models.js', 'src/packs.js', 'src/domain.js',
  'src/browser-workspace.js', 'src/views-objects.js', 'src/dialogue.js', 'src/app.js'
];
for (const path of scripts) {
  html = replaceExactOnce(html, `<script src="${path}"></script>`, `<script>\n${read(path)}</script>`, path);
}
// Restrict standalone offline prototype so it cannot load remote code or exfiltrate local data.
html = replaceExactOnce(
  html,
  '<meta charset="utf-8">',
  `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none';">`,
  'offline CSP meta'
);

// Optional, private offline copy. No workspace data is included in normal builds.
if (process.argv[3]) {
  const initial = JSON.parse(readFileSync(resolve(process.argv[3]), 'utf8'));
  await import('../src/data-table.js');
  await import('../src/models.js');
  await import('../src/domain.js');
  globalThis.ConcrescoDomain.validate(initial);
  const { createHash } = await import('node:crypto');
  const data = JSON.stringify(initial).replaceAll('<', '\\u003c');
  const edition = createHash('sha256').update(data).digest('hex').slice(0, 24);
  html = replaceExactOnce(
    html,
    '<body>',
    '<body>\n<script type="application/json" id="starter-workspace" data-edition="' + edition + '">' + data + '</script>',
    'starter-workspace'
  );
}

if (/<script\s+[^>]*src=|<link\s+[^>]*rel=["']stylesheet["']/i.test(html)) {
  throw Error('Built standalone HTML still references an external script or stylesheet.');
}

const out = resolve(root, process.argv[2] || 'dist/Concresco.html');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(out);
