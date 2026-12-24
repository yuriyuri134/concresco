export function mountSpaceChat({context,meta,request,draft,css,onCommit}){
  if(document.getElementById('space-chat-panel'))return
  const getMeta=meta||context
  const style=document.createElement('link')
  style.rel='stylesheet';style.href=css;document.head.append(style)
  const panel=document.createElement('div')
  panel.id='space-chat-panel'
  panel.innerHTML='<button id="sc-launch" type="button">◌ 空间对话</button><section id="sc-sheet" aria-label="空间对话" hidden><div class="sc-row"><strong>空间对话</strong><small>本机 Codex</small><button id="sc-close" aria-label="收起空间对话">收起</button></div><div class="sc-row"><select id="sc-target" aria-label="对话空间"></select><button id="sc-follow">跟随页面</button><button id="sc-new">新分支</button></div><div id="sc-branch" class="sc-row" hidden><input aria-label="分支名称" maxlength="50" placeholder="分支名称"><button id="sc-create">创建</button><button id="sc-cancel">取消</button></div><details id="sc-info"><summary id="sc-source"></summary><pre id="sc-preview"></pre></details><div id="sc-log" role="log" aria-live="off"></div><div id="sc-status" role="status"></div><div id="sc-compose"><label><input id="sc-attach" type="checkbox" checked>附上当前材料</label> <label title="仅本轮，允许查找、计算、创建分支、保存空间笔记和准备草稿"><input type="checkbox" id="sc-allow">允许空间操作</label><select id="sc-access" aria-label="研究库权限" style="max-width:100%;font-size:12px" disabled><option value="">仅对话与笔记</option><option value="read">读取当前空间</option><option value="write">读写当前空间</option><option value="global">读写整个研究库</option></select><button id="sc-quote" hidden></button><textarea id="sc-input" rows="3" maxlength="6000" placeholder="问当前材料，或交给子空间研究…" aria-label="给空间 Agent 发消息"></textarea><div class="sc-row"><button id="sc-delegate">委派给当前子空间</button><button id="sc-stop" hidden>停止</button><button id="sc-send">发送</button></div></div></section>'
  document.body.append(panel)
  const el=s=>panel.querySelector('#sc-'+s), log=el('log'),input=el('input'),status=el('status'),select=el('target')
  const localRequests=new Set(),synced=new Set()
  let target='here',previous='',seq=0,last='',reply=null,open=false,posting=false,timer,shown,seenScope=''
  const drafts=new Map()
  el('new').onclick=()=>{el('branch').hidden=false;el('branch').querySelector('input').focus()}
  el('cancel').onclick=()=>el('branch').hidden=true
  el('create').onclick=async()=>{
    const label=el('branch').querySelector('input')
    if(!label.value.trim()||!shown||posting)return
    el('create').disabled=true
    try{
      const data=await request({op:'branch',parent:shown.id,parentLabel:context().label,label:label.value.trim(),scope:context().scope,requestId:crypto.randomUUID()})
      if(data.error)throw Error(data.error)
      label.value='';el('branch').hidden=true;switchTo(data.id)
      status.textContent='分支独立接续。可附上当前材料，或引用原对话中的回答。'
    }catch(e){status.textContent=e.message}finally{el('create').disabled=false}
  }
  const make=(tag,text,parent)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n}
  const action=(parent,label,fn)=>{const b=make('button',label,parent);b.onclick=fn}
  function switchTo(next){
    resetAccess();status.textContent='';el('attach').checked=next==='here'||next==='main'
    drafts.set(previous,input.value);target=next;previous='';last='';reply=null;el('quote').hidden=true;refresh()
  }
  function quote(row,to,origin){
    switchTo(to);reply={id:row.id,origin}
    el('quote').textContent='引用 · '+row.question.slice(0,18)+' ×';el('quote').hidden=false
    el('attach').checked=false
    input.focus()
  }
  el('quote').onclick=()=>{reply=null;el('quote').hidden=true}
  function draw(data,ctx){
    if(onCommit){
      const changed=data.rows.filter(r=>localRequests.has(r.inReplyTo||r.id)&&r.status!=='running'&&r.actions?.some(a=>a.saved)&&!synced.has(r.inReplyTo||r.id))
      if(changed.length){
        const ids=changed.map(r=>r.inReplyTo||r.id)
        for(const id of ids)synced.add(id)
        Promise.resolve(onCommit()).then(note=>{if(note)status.textContent=note}).catch(()=>{
          for(const id of ids)synced.delete(id)
          status.textContent='研究库已写入，页面同步失败。请保存当前编辑后刷新。'
        })
      }
    }
    shown=data
    const here=data.local
    const rooms=[['here',here==='main'?'主空间 · 跟随页面':'当前 · '+ctx.label],['main','主空间'],...data.rooms.filter(r=>r.id!=='main'&&(r.id!==here||target===r.id)).map(r=>[r.id,(r.branch?'↳ ':'')+r.label+(r.running?' · 回答中':'')])]
    if(!rooms.some(([id])=>id===target))rooms.push([target,ctx.label])
    const options=JSON.stringify(rooms)
    if(select.dataset.options!==options){
      select.replaceChildren(...rooms.map(([id,name])=>new Option(name,id)))
      select.dataset.options=options
    }
    select.value=target
    const current=data.rooms.find(r=>r.id===data.id)
    if(current?.branch&&current.parent){
      el('follow').textContent='返回上级'
      el('follow').onclick=()=>switchTo(current.parent)
    }else{
      el('follow').textContent='跟随页面'
      el('follow').onclick=()=>switchTo('here')
    }
    if(status.textContent.startsWith('已委派')&&!data.rooms.some(r=>r.running))status.textContent=''
    const running=data.rooms.find(r=>r.id===data.id)?.running
    el('stop').hidden=!running;el('send').disabled=!!running||posting
    el('delegate').hidden=data.id!=='main'||here==='main'
    el('delegate').disabled=posting||!!data.rooms.find(r=>r.id===here)?.running
    const fingerprint=JSON.stringify([data.id,here,data.rooms.map(r=>r.id),data.notes||[],data.rows])
    if(last===fingerprint)return
    const bottom=!last||log.scrollTop+log.clientHeight>=log.scrollHeight-70
    const old=log.scrollTop;last=fingerprint
    log.replaceChildren()
    if(!data.rows.length){
      make('h3',data.id==='main'?'一起看全局':'从这里开始研究',log)
      make('p','每个空间保留独立对话。切到主空间可委派当前页面，子空间完成后自动回传。发送前可展开核对材料。',log)
    }
    if(data.notes?.length){
      const n=make('details','',log)
      make('summary','空间笔记 · '+data.notes.length,n)
      for(const entry of data.notes.slice().reverse()){make('p',entry.text,n);make('small',entry.source,n)}
    }
    for(const row of data.rows){
      const a=make('div','',log);a.className='sc-turn'
      const meta=make('small',[row.via?(row.to?'委派 → ':'来自 ')+row.via:'',row.source,new Date(row.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})].filter(Boolean).join(' · '),a)
      meta.title=row.source
      make('div',row.question,a).className='sc-q'
      for(const step of row.actions||[]){
        const d=make('details','',a)
        const verb=({overview:'概览',read:'读取',search:'检索',table:'查表比较',create:'新增记录',calculate:'计算',history:'历史',impact:'影响',activity:'活动',createActivity:'新建活动',point:'结构点',link:'建立关系',propose:'提交提议',relations:'查看关系',field:'现场',evaluate:'推演',saveRun:'保存运行',reference:'引用',proposals:'提议'})[step.op]||step.op
        const title=({research:(step.saved?'已写入 · ':'研究库 · ')+verb,note:'保存笔记',find:'查找',compare:'比较',branch:'子空间',draft:'草稿'})[step.name]||'操作'
        let caption=step.result.slice(0,48)
        if(step.name==='research'&&step.status==='done'){
          try{
            const r=JSON.parse(step.result)
            caption=r.title||r.message||r.reason||(r.delta!=null?'差值 '+r.delta:r.total!=null?r.total+' 条':r.id||r.revision||'已读取')
          }catch{}
        }
        make('summary',(step.status==='done'?'✓ ':step.status==='running'?'… ':'× ')+title+' · '+caption,d)
        for(const raw of [step.value,step.result]){
          let body=raw;try{body=JSON.stringify(JSON.parse(raw),null,2)}catch{}
          const p=make('pre',body,d);p.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;font:12px/1.6 monospace'
        }
        if(step.name==='research'&&step.status==='done'){
          try{
            const r=JSON.parse(step.result)
            const link=(label,url)=>{
              const l=make('a',label,a)
              l.href=url;l.target='_blank';l.rel='noopener'
              l.style.cssText='display:inline-block;margin:5px 10px 4px 0;color:#146858;text-decoration:underline;font-size:13px'
            }
            if(r.activity)link('打开活动','/?view=activity&id='+encodeURIComponent(r.activity))
            if(r.id&&step.op==='activity')link('查看活动版本 '+r.revision,'/?view=activity&id='+encodeURIComponent(r.id))
            if(r.id&&step.op==='point')link('查看结构点','/?view=material&id='+encodeURIComponent(r.id))
            if(r.space&&r.id&&['read','create','saveRun','calculate'].includes(step.op)){
              const url=(id,version)=>'/#space='+encodeURIComponent(r.space)+'&record='+encodeURIComponent(id)+'&version='+encodeURIComponent(version||'')
              link('打开研究记录',url(r.id,r.version))
              if(r.source?.itemId)link('查看原始依据',url(r.source.itemId,r.source.versionId))
            }
          }catch{}
        }
        if(step.record)action(d,'复制记录编号',async()=>{try{await navigator.clipboard.writeText(step.record);status.textContent='已复制记录编号'}catch{status.textContent=step.record}})
        if(step.target)action(d,'进入分支',()=>switchTo(step.target))
        if(step.name==='draft'&&draft)action(d,'填入本页草稿',()=>{status.textContent=draft({...row,answer:step.value})||''})
      }
      if(row.ticket||row.receipt){
        const d=make('details','',a);make('summary',row.receipt?'已收到回执':'消息与执行记录',d)
        for(const [name,v] of [['消息',row.id],['原消息',row.inReplyTo],['任务',row.ticket],['执行',row.assignment],['投递',row.outbound],['回执',row.receipt]])if(v)make('div',name+' · '+v,d).style.overflowWrap='anywhere'
      }
      if(row.answer)make('div',row.answer,a).className='sc-a'
      if(row.status==='running')make('small','正在回答…',a)
      if(row.error)make('p',row.error,a)
      if(row.to||row.from&&row.from!==data.id)action(a,row.to?'查看子空间':'打开来源空间',()=>switchTo(row.to||row.from))
      if(row.status==='done'||row.status==='received'){
        if(current?.branch&&current.parent!=='main')action(a,'交给上级',()=>quote(row,current.parent,data.id))
        if(data.id!=='main')action(a,'带回主空间',()=>quote(row,'main',data.id))
        else if(here!=='main')action(a,'交给当前子空间',()=>quote(row,'here','main'))
        action(a,'引用追问',()=>quote(row,target,data.id))
        for(const child of data.rooms.filter(r=>r.branch&&r.parent===data.id))action(a,'转交 · '+child.label,()=>quote(row,child.id,data.id))
        action(a,'复制',async()=>{try{await navigator.clipboard.writeText(row.answer);status.textContent='已复制'}catch{status.textContent='请选中回答复制'}})
        if(draft)action(a,'转为草稿',()=>{status.textContent=draft(row)||''})
      }
    }
    log.scrollTop=bottom?log.scrollHeight:old
  }
  async function refresh(){
    clearTimeout(timer)
    if(!open||document.hidden)return
    const ctx=getMeta(),ticket=++seq
    if(previous&&seenScope!==ctx.scope)resetAccess()
    if(previous&&target!=='here'&&seenScope!==ctx.scope){
      el('attach').checked=false
      status.textContent='页面已切换，对话仍固定在原空间。新材料未附上。'
    }
    const slot=target==='here'?'here:'+ctx.scope:target
    if(slot!==previous){
      if(previous)drafts.set(previous,input.value)
      input.value=drafts.get(slot)||'';previous=slot;last=''
      if(seenScope&&seenScope!==ctx.scope){reply=null;el('quote').hidden=true}
    }
    seenScope=ctx.scope
    el('source').textContent=(el('attach').checked?'随消息发送 · ':'未附材料 · ')+ctx.source
    if(el('info').open)el('preview').textContent=context().evidence||'当前没有已选材料'
    try{
      const data=await request({op:'list',scope:ctx.scope,target})
      if(ticket!==seq)return
      if(data.error)throw Error(data.error)
      draw(data,ctx)
    }catch(e){status.textContent=e.message}
    finally{if(ticket===seq&&open&&!document.hidden)timer=setTimeout(refresh,shown?.rooms.some(r=>r.running)?650:1700)}
  }
  function toggle(value){
    open=value;el('sheet').hidden=!value;el('launch').hidden=value
    document.body.classList.toggle('sc-open',value)
    if(open){refresh();input.focus()}else{clearTimeout(timer);seq++;el('launch').focus()}
  }
  el('info').ontoggle=()=>{if(el('info').open)el('preview').textContent=context().evidence||'当前没有已选材料'}
  document.addEventListener('visibilitychange',()=>{if(open&&!document.hidden)refresh();else clearTimeout(timer)})
  el('launch').onclick=()=>toggle(true);el('close').onclick=()=>toggle(false)
  el('follow').onclick=()=>switchTo('here')
  el('attach').onchange=refresh
  select.onchange=()=>switchTo(select.value)
  const resetAccess=()=>{el('allow').checked=false;el('access').disabled=true;el('access').value=''}
  el('allow').onchange=()=>{el('access').disabled=!el('allow').checked;if(!el('allow').checked)resetAccess()}
  let pending
  async function send(delegate=false){
    const question=input.value.trim()
    if(posting||!question)return
    const ctx=context(),dest=delegate?'here':target
    if(ctx.scope!==seenScope||el('attach').checked&&el('source').textContent!=='随消息发送 · '+ctx.source){status.textContent='页面已切换，请核对新的材料后发送。';refresh();return}
    posting=true;status.textContent='正在提交…';input.disabled=true
    const slot=previous
    try{
      const signature=JSON.stringify([slot,dest,question,delegate,reply?.id,ctx.scope,el('allow').checked,el('access').value])
      if(pending?.signature!==signature)pending={signature,id:crypto.randomUUID()}
      localRequests.add('dsh-superagent:'+pending.id)
      const data=await request({op:'send',target:dest,requestId:pending.id,allow:el('allow').checked,access:el('access').value,question,scope:ctx.scope,label:ctx.label,source:el('attach').checked?ctx.source:'未附页面',evidence:el('attach').checked?ctx.evidence:'',delegate,origin:delegate?'main':reply?.origin,quote:reply?.id})
      if(data.error)throw Error(data.error)
      pending=null;resetAccess();drafts.delete(slot)
      if(previous===slot){input.value='';reply=null;el('quote').hidden=true;last=''}
      status.textContent=delegate?'已委派，结果会自动回到主空间。':''
    }catch(e){status.textContent=e.message}
    finally{posting=false;input.disabled=false;refresh();input.focus()}
  }
  el('send').onclick=()=>send();el('delegate').onclick=()=>send(true)
  el('stop').onclick=async()=>{if(shown)try{await request({op:'stop',target:shown.id});refresh()}catch(e){status.textContent=e.message}}
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}}
  panel.addEventListener('keydown',e=>e.stopPropagation())
  panel.addEventListener('click',e=>e.stopPropagation())
  window.addEventListener('hashchange',()=>{if(open)refresh()})
}
