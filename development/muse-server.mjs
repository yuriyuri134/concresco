import {createServer} from 'node:http';
import {createHash,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Server,WebStandardStreamableHTTPServerTransport} from '@modelcontextprotocol/server';
import {createDevelopment,developmentTools} from './muse-engine.mjs';
const state=fileURLToPath(new URL('.',import.meta.url));
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8').trim();
const config={...JSON.parse(read('config.json')),state,root:process.env.USERPROFILE+'/concresco-dev-unified',actor:'Muse'};
const host=read('muse-host.txt');
const http=createServer({requestTimeout:20000,headersTimeout:10000},async(req,res)=>{
 const end=code=>{res.writeHead(code);res.end()};
 let server;
 try{
 if(![host,host+':443','127.0.0.1:8013'].includes(req.headers.host)||req.headers.origin||!['/mcp','/concresco-dev/mcp'].includes(req.url))return end(403);
 const key=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization||'')?.[1];
 if(!key||!timingSafeEqual(createHash('sha256').update(key).digest(),Buffer.from(read('muse.sha256'),'hex')))return end(401);
 if(req.method!=='POST'){res.setHeader('Allow','POST');return end(405)}
 const call=createDevelopment(config,key);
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
 }catch{if(!res.headersSent)end(500);else res.destroy()}finally{await server?.close()}
});
http.maxConnections=24;
http.listen(8013,'127.0.0.1');
