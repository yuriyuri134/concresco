// Pass a private MCP client's callTool function as call. Checkpoints contain source, keep them local.
import {createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
const sha=s=>createHash('sha256').update(s).digest('hex')
export async function readDevelopmentSource(call,path,{checkpoint,save=()=>{},signal,retries=3}={}){
  let text=checkpoint?.text??'',digest=checkpoint?.sha256
  if(checkpoint&&(checkpoint.path!==path||checkpoint.checksum!==sha(text)))throw Error('invalid_checkpoint')
  for(;;){
    const offset=text.length
    let page
    for(let attempt=0;;attempt++){
      signal?.throwIfAborted()
      try{
        const result=await call({name:'concresco_dev_read',arguments:{path,offset}})
        if(result.isError)throw Error(result.content[0].text)
        page=result.structuredContent??JSON.parse(result.content[0].text)
        break
      }catch(error){
        if(attempt>=retries||!/busy|timed? ?out|timeout|disconnect|ECONNRESET|temporar|502|503|504/i.test(error.message))throw error
        await delay(300*2**attempt,undefined,{signal})
      }
    }
    if(digest&&digest!==page.sha256)throw Error('source_changed')
    digest=page.sha256
    if(typeof page.text!=='string'||!Number.isInteger(page.total)||page.offset!==offset||sha(page.text)!==page.pageSha256||page.total>524288)throw Error('invalid_page')
    text+=page.text
    if(page.next===null){
      if(text.length!==page.total||sha(text)!==digest)throw Error('invalid_file')
      return {path,text,sha256:digest}
    }
    if(page.next!==text.length||page.next<=offset||page.next>=page.total)throw Error('invalid_cursor')
    await save({path,text,sha256:digest,checksum:sha(text)})
  }
}
