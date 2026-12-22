import {createServer} from 'node:http';
import {createHash,timingSafeEqual} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Server,WebStandardStreamableHTTPServerTransport} from '@modelcontextprotocol/server';
import {createDevelopment,developmentTools} from './muse-engine.mjs';
import {geminiDevRpc} from './gemini-dev-profile.mjs';

const state=fileURLToPath(new URL('.',import.meta.url));
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8').trim();
const baseConfig={...JSON.parse(read('config.json')),state,root:process.env.USERPROFILE+'/concresco-dev-unified'};
const host=read('muse-host.txt');

const tokenMatches=(token,hashFile)=>{
 if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token)||!existsSync(new URL(hashFile,import.meta.url)))return false;
 const expected=Buffer.from(read(hashFile),'hex');
 if(expected.length!==32)return false;
 return timingSafeEqual(createHash('sha256').update(token).digest(),expected);
};

const readBody=req=>new Promise((resolve,reject)=>{
 const chunks=[];let size=0;
 req.on('data',c=>{size+=c.length;if(size>3400000){reject(Object.assign(new Error('too_large'),{status:413}));req.destroy();return}chunks.push(c)});
 req.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}'))}catch{reject(Object.assign(new Error('bad_json'),{status:400}))}});
 req.on('error',reject);
});

const aiStudioTools=developmentTools.filter(t=>t.name!=='concresco_dev_write');

const http=createServer({requestTimeout:25000,headersTimeout:10000},async(req,res)=>{
 const end=(code,body,extra={})=>{res.writeHead(code,extra);res.end(body)};
 const url=new URL(req.url||'/','https://'+host);
 const pathname=url.pathname;
 const gemMatch=pathname.match(/^\/(?:concresco-dev\/)?gemini(?:\/([^/]+))?\/?$/);
 let server;
 try{
  if(![host,host+':443','127.0.0.1:8013'].includes(req.headers.host))return end(403);
  if(gemMatch){
   if(req.method==='OPTIONS')return end(204,'',{
    'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Allow-Headers':'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version'
   });
   if(req.method!=='POST')return end(405,'',{Allow:'POST, OPTIONS'});
   const bearer=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization||'')?.[1]||'';
   let pathToken='';
   if(gemMatch[1]){try{pathToken=decodeURIComponent(gemMatch[1]).trim()}catch{pathToken=''}}
   const key=bearer||pathToken;
   if(!tokenMatches(key,'gemini-dev.sha256'))return end(401,JSON.stringify({error:'Unauthorized'}),{'Content-Type':'application/json'});
   const msg=await readBody(req);
   const call=createDevelopment({...baseConfig,actor:'Gemini'},key);
   const reply=await geminiDevRpc(msg,{tools:developmentTools,callTool:call});
   if(reply===null)return end(202,'',{'Cache-Control':'no-store'});
   return end(200,JSON.stringify(reply),{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  }
  if(pathname==='/concresco-dev/aistudio'||pathname==='/aistudio'){
   if(req.headers.origin)return end(403);
   const key=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization||'')?.[1];
   if(!tokenMatches(key,'ai-studio-dev.sha256'))return end(401,JSON.stringify({error:'Unauthorized'}),{'Content-Type':'application/json'});
   if(req.method!=='POST'){res.setHeader('Allow','POST');return end(405)}
   const msg=await readBody(req);
   if(!msg||typeof msg!=='object'||msg.jsonrpc!=='2.0'||typeof msg.method!=='string')return end(400,JSON.stringify({jsonrpc:'2.0',id:msg?.id??null,error:{code:-32600,message:'Invalid Request'}}),{'Content-Type':'application/json'});
   if(msg.id===undefined||msg.id===null)return end(202);
   if(msg.method==='ping')return end(200,JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{}}),{'Content-Type':'application/json'});
   if(msg.method==='tools/list')return end(200,JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{tools:aiStudioTools}}),{'Content-Type':'application/json'});
   if(msg.method==='tools/call'){
    const name=String(msg.params?.name||'');
    if(!aiStudioTools.some(t=>t.name===name))return end(200,JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{isError:true,content:[{type:'text',text:`Tool "${name}" is not permitted for Google AI Studio.`}]}}),{'Content-Type':'application/json'});
    const call=createDevelopment({...baseConfig,actor:'Google AI Studio'},key);
    const out=await call(name,msg.params?.arguments||{});
    return end(200,JSON.stringify({jsonrpc:'2.0',id:msg.id,result:out}),{'Content-Type':'application/json'});
   }
   return end(200,JSON.stringify({jsonrpc:'2.0',id:msg.id,error:{code:-32601,message:'Method not found'}}),{'Content-Type':'application/json'});
  }
  if(req.headers.origin||!['/mcp','/concresco-dev/mcp'].includes(pathname))return end(403);
  const key=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization||'')?.[1];
  if(!tokenMatches(key,'muse.sha256'))return end(401);
  if(req.method!=='POST'){res.setHeader('Allow','POST');return end(405)}
  const call=createDevelopment({...baseConfig,actor:'Muse'},key);
  server=new Server({name:'Concresco Development Muse',version:'1.0.0'},{capabilities:{tools:{}}});
  server.setRequestHandler('tools/list',()=>({tools:developmentTools}));
  server.setRequestHandler('tools/call',r=>call(r.params.name,r.params.arguments));
  const transport=new WebStandardStreamableHTTPServerTransport({enableJsonResponse:true,sessionIdGenerator:undefined,maxRequestBodySize:3400000});
  await server.connect(transport);
  const headers=new Headers({'accept':'application/json, text/event-stream','content-type':'application/json'});
  if(req.headers['mcp-protocol-version'])headers.set('mcp-protocol-version',req.headers['mcp-protocol-version']);
  const result=await transport.handleRequest(new Request('https://'+host+'/concresco-dev/mcp',{method:'POST',headers,body:req,duplex:'half'}));
  const data=Buffer.from(await result.arrayBuffer());
  res.writeHead(result.status,Object.fromEntries(result.headers));res.end(data);
 }catch(e){
  if(!res.headersSent)end(e?.status||500);else res.destroy();
 }finally{await server?.close()}
});
http.maxConnections=24;
http.listen(8013,'127.0.0.1');
