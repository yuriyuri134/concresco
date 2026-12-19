import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>readFileSync(resolve(root,p),'utf8');
if(process.argv[2]==='--install-8011'){
 await install8011();
}else{
let html=read('index.html').replace('<link rel="stylesheet" href="src/style.css">',`<style>\n${read('src/style.css')}</style>`);
for(const path of ['src/data-table.js','src/domain.js','src/browser-workspace.js','src/objects.js','src/app.js'])html=html.replace(`<script src="${path}"></script>`,()=>`<script>\n${read(path)}</script>`);
const out=resolve(root,process.argv[2]||'dist/Concresco.html');mkdirSync(dirname(out),{recursive:true});writeFileSync(out,html);console.log(out);
}

// Explicit opt-in only. The normal build is still a single-file export.
// The local server reads these four static files on each request.
async function install8011(){
 const {homedir}=await import('node:os');
 const {createHash}=await import('node:crypto');
 const {realpathSync,lstatSync,renameSync,unlinkSync,mkdtempSync}=await import('node:fs');
 const origin='http://127.0.0.1:8011';
 const studio=resolve(homedir(),'concresco-studio');
 const previous={
  "src/objects.js": [
    "37520b86d939501b0737ebb88488a4846e29348d19d4b2ca97c9b2737cf7078f",
    "5b7b78d9ad7902527884608c43d3b8bc77f59fa93adcb6e449214f4751c032d5",
    "49bf35a33d9e12cb8678c3ce44ea2759301bb1a5a3552b10abc189284b12cbac",
    "83f2896fb904596285542ecd4fb6486b5754c1685f953801f8d9cddf81c5ba2c"
  ],
  "src/style.css": [
    "a136fc342b689f69b0f572693b59545b3983a0d43fe18744876cc664bcba6097",
    "918976f714d8d61d7652c05e8f446f584354fb6090c3516e5a7e4c45c99fb3c8"
  ],
  "src/app.js": [
    "1ca601e2baf1e40c96dd6ab6d08a74e68e07ffeae96ada4c283f5c3badba5b06",
    "ca7c5fc2f9268174763dc6dde4c4163850d0f9dcdf8ecdfab7250aafe66be23f"
  ],
  "index.html": [
    "f62d59c545a70c71d0bfbb3eff583a00d6cf214667924790e4eb3b39ccdf9c31"
  ]
};
 const hash=s=>createHash('sha256').update(s.replaceAll('\r\n','\n')).digest('hex');
 function regular(p){
  if(!lstatSync(p).isFile()||realpathSync(p)!==p)throw Error('Expected a regular file: '+p);
  return readFileSync(p,'utf8');
 }
 async function live(name){
  const response=await fetch(origin+'/'+(name==='index.html'?'':name),{redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('8011 returned '+response.status+' for '+name);
  return response.text();
 }
 const plan=[];
 for(const [name,allowed] of Object.entries(previous)){
  const dest=resolve(studio,name),old=regular(dest),next=regular(resolve(root,name));
  if(hash(await live(name))!==hash(old))throw Error('8011 is serving a different version of '+name);
  if(hash(old)===hash(next))continue;
  if(!allowed.includes(hash(old)))throw Error('Unrecognized edits in '+dest+'. Kept unchanged.');
  plan.push({name,dest,old,next});
 }
 if(!plan.length){console.log('Already current: '+origin);return}
 const backup=mkdtempSync(resolve(homedir(),'concresco-8011-backup-'));
 console.log('Backup: '+backup);
 for(const {name,old} of plan){
  const path=resolve(backup,name);
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,old,{flag:'wx'});
 }
 function replace(path,text){
  const tmp=path+'.stage-'+process.pid;
  writeFileSync(tmp,text,{flag:'wx'});
  try{renameSync(tmp,path)}catch(err){unlinkSync(tmp);throw err}
 }
 const installed=[];
 try{
  for(const file of plan){
   if(regular(file.dest)!==file.old)throw Error('Concurrent edit: '+file.name);
   replace(file.dest,file.next);installed.push(file);
  }
  for(const {name,next} of plan){
   if(hash(await live(name))!==hash(next))throw Error('Unexpected response for '+name);
  }
 }catch(err){
  for(const f of installed.reverse())if(regular(f.dest)===f.next)replace(f.dest,f.old);
  throw err;
 }
 console.log('Verified '+origin+'/#object=us');
}
