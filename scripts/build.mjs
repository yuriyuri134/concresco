import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>readFileSync(resolve(root,p),'utf8');
let html=read('index.html').replace('<link rel="stylesheet" href="src/style.css">',`<style>\n${read('src/style.css')}</style>`);
for(const path of ['src/data-table.js','src/models.js','src/packs.js','src/domain.js','src/browser-workspace.js','src/views-objects.js','src/dialogue.js','src/app.js'])html=html.replace(`<script src="${path}"></script>`,()=>`<script>\n${read(path)}</script>`);
// Optional, private offline copy. No workspace data is included in normal builds.
if(process.argv[3]){
  const initial=JSON.parse(readFileSync(resolve(process.argv[3]),'utf8'));
  await import('../src/data-table.js');
  await import('../src/models.js');
  await import('../src/domain.js');
  globalThis.ConcrescoDomain.validate(initial);
  const {createHash}=await import('node:crypto');
  const data=JSON.stringify(initial).replaceAll('<','\\u003c');
  const edition=createHash('sha256').update(data).digest('hex').slice(0,24);
  html=html.replace('<body>',()=>'<body>\n<script type="application/json" id="starter-workspace" data-edition="'+edition+'">'+data+'</script>');
}
const out=resolve(root,process.argv[2]||'dist/Concresco.html');mkdirSync(dirname(out),{recursive:true});writeFileSync(out,html);console.log(out);
