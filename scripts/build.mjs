import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>readFileSync(resolve(root,p),'utf8');
let html=read('index.html').replace('<link rel="stylesheet" href="src/style.css">',`<style>\n${read('src/style.css')}</style>`);
for(const path of ['src/data-table.js','src/models.js','src/packs.js','src/domain.js','src/browser-workspace.js','src/views-objects.js','src/app.js'])html=html.replace(`<script src="${path}"></script>`,()=>`<script>\n${read(path)}</script>`);
const out=resolve(root,process.argv[2]||'dist/Concresco.html');mkdirSync(dirname(out),{recursive:true});writeFileSync(out,html);console.log(out);
