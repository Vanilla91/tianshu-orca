import { html, btn, icon, flag, select } from './ui.mjs'
import { portrait } from './seats.mjs'
import { modelName } from './identity.mjs'
import { titleOf, groupOf, move, on, people, isUser, location, automaticPhases, standard,
  occupant, offices, roles, ASSIST, ARCH, checks } from './topology.mjs'

const name=(t,slot)=>isUser(slot)?titleOf(slot):titleOf(occupant(t,slot))
const groupName=(tree,row)=>row.map(s=>name(tree,s)).join('、')
const caption=(s,slot)=>!s?.available?s?.status||'未读名册':slot===ASSIST?'本机 Qwen':
  modelName(s.model||s.defaultModel).split('/').at(-1)||s.agent||'已绑定'
const change=(tree,slot)=>slot!==occupant(tree,slot)
const nodeSelector='[data-org]'
const actions=(tree,slot)=>{
  const options=[]
  function add(action,to,label) {
    try {
      const next=move(tree,slot,action,to)
      if(JSON.stringify(next)!==JSON.stringify(tree)) options.push({id:action+':'+to,name:label})
    } catch { /* Invalid drops have no menu entry. */ }
  }
  for(let n=0;n<=tree.rows.length;n++) {
    const row=tree.rows[n]
    add('insert',n,row?'插入到「'+groupName(tree,row)+'」之前':'插入到交付之前')
    if(row&&!row.includes(slot)) add('join',n,'与「'+groupName(tree,row)+'」并行')
  }
  for(const target of roles) if(slot!==target) add('swap',target,'与「'+name(tree,target)+'」互换职责')
  return options
}
export function nodeForm(t,slot,seats) {
  const options=actions(t,slot)
  const id=occupant(t,slot), index=seats?.findIndex(x=>x.role===id)??-1
  const enabled=on(t,slot)
  const human=isUser(slot)
  return html`<div class="line"><strong>${titleOf(id)}${change(t,slot)?'岗承办 · '+titleOf(slot):''}</strong>
    ${flag(enabled?'已激活':'未激活',enabled?'good':'')}</div>
    ${human ? html`<p>当前时机 · ${location(t,slot)}</p><small>放在拟案、轻审、执行或审查之前会暂停等候。放在立项或交付位置可直接裁定。昏君模式跳过常规介入点。</small>`:
      html`<p>${id}</p><small>${index>=0?caption(seats[index],slot)+' · '+seats[index].status:'暂时无法获取名册'}。${slot===ASSIST?'本地摘要只能放在全部执行岗之后。':'互换职责后，头像、模型与思考深度随 Bot 移动。'}</small>`}
    <div class="buttons">${btn('orgToggle',enabled?'停用此节点':'激活此节点','','power',slot)}
      ${index>=0 && btn('seat','岗位设置','link','people',index)}</div>
    ${options.length>0 && html`${select('orgDestination','调整运行链路',options,options[0].id)}
      ${btn('orgMove','移动并保存','primary wide','arrow',slot)}`}`
}

// SVG paths split and rejoin around the exact centers of the cards. Each
// line doubles as a target for inserting a new serial step.
function wire(t,i) {
  const a=t.rows[i-1]||[null],b=t.rows[i]||[null]
  const path=(row,j,up)=>{
    const x=(j+.5)*300/row.length
    const d=up?'M'+x+' 0 V5 Q'+x+' 12 '+(x===150?x:x<150?x+8:x-8)+' 12 H150':
      'M150 12 H'+(x===150?x:x<150?x+8:x-8)+' Q'+x+' 12 '+x+' 19 V24'
    return html`<path d="${d}" class="${row[j]&&!on(t,row[j])?'off':''}" vector-effect="non-scaling-stroke"/>`
  }
  return html`<div class="org-wire" data-drop="insert" data-to="${i}">
    <svg aria-hidden="true" viewBox="0 0 300 24" preserveAspectRatio="none" width="100%" height="100%">
      ${a.map((_,j)=>path(a,j,true))}${b.map((_,j)=>path(b,j,false))}
      ${b.map((s,j)=>html`<path d="M${(j+.5)*300/b.length-3} 19l3 4 3-4" class="${s&&!on(t,s)?'off':''}" vector-effect="non-scaling-stroke"/>`)}
    </svg>
    <span class="org-insert">插入到此处</span>
    ${t.rows[i] && ['work','review'].includes(groupOf(b[0])) &&
      html`<span class="org-join" data-drop="join" data-to="${i}">＋ 并行</span>`}
  </div>`
}
function node(t,slot,seats) {
  const enabled=on(t,slot),human=isUser(slot), id=occupant(t,slot)
  const seat=seats?.find(s=>s.role===id)
  const item=offices.find(o=>o.role===slot)
  const sub=human?location(t,slot):caption(seat,slot)
  const label=titleOf(slot), duty=change(t,slot)?'由'+titleOf(id)+'岗承办':item?.office
  const state=enabled?'已激活':'未激活'
  const hint=human?sub:duty+' · '+sub
  return html`<button type="button" class="org-node ${human?'human':''} ${enabled?'':'off'}" data-act="orgNode" data-id="${slot}"
    data-org="${slot}" data-drop="swap" data-to="${slot}" aria-pressed="${String(enabled)}"
    title="${label} · ${hint} · ${state}。拖动改线，右键启停，单击调整">
    <span class="grip">${icon('grip',15)}</span>
    ${human?html`<span class="org-user">${icon('user',17)}</span>`:portrait(seat||{role:id})}
    <span class="org-text">
      <strong>${!human && html`<span class="org-office">${item.office} · </span>`}${label}</strong>
      <small class="${!human && enabled && !seat?.available?'warn-text':''}">${!enabled&&!human?'未激活':change(t,slot)?duty:sub}</small>
    </span>
    <span class="org-state" aria-label="${state}"><i></i><span>${state}</span></span>
  </button>`
}
export function institutionView(state,ui) {
  const t=state.topology || standard()
  const count=roles.filter(s=>on(t,s)).length
  const points=people.filter(s=>on(t,s)).length
  const missing=roles.filter(slot=>on(t,slot) && slot!==ASSIST &&
    ui.seats?.find(s=>s.role===occupant(t,slot) && !s.available))
  const available=ui.seats?.some(s=>s.available && s.role!==ASSIST && !t.off.includes(s.role))
  const auto=automaticPhases(t,'wise')
  const notices=[
    !on(t,ARCH) && '未设专职拟案，首位执行者兼拟任务书。',
    checks.every(s=>!on(t,s)) && '本案将跳过独立审查，交付说明会注明。',
    !!auto.length && '按当前图，'+auto.map(x=>x==='approval'?'立项':'交付').join('和')+'由本案规则处理。'
  ].filter(Boolean)
  return html`<section class="organization">
    <div class="line org-toolbar">
      <h2>机构设置</h2><div class="actions">
        <button data-act="orgUndo" class="link" ${!ui.undos?.length?'disabled':''}>${icon('undo',14)}撤销</button>
        ${btn('orgReset','恢复默认','link')}</div>
    </div>
    <p class="org-hint">拖到连线上串行，拖到「＋ 并行」合流。<br>卡片互拖换岗，右键启停。单击可选位置。</p>
    ${ui.rosterError && html`<p class="alert">${ui.rosterError}</p>`}
    ${missing.length>0 && html`<div class="org-missing">
      <div class="line"><span>${missing.length} 个已激活岗位未就绪</span>${available?btn('orgReady','仅用在任岗','link','check'):btn('tab','前往八岗','link','people','roles')}</div>
      ${available && html`<small>仅保留已激活且在任的 Bot。缺少执行岗时，由首位在任 Bot 接手工程。</small>`}</div>`}
    ${notices.length>0 && html`<p class="org-warnings">${notices.join('')}</p>`}
    <div class="org-board" id="orgBoard" aria-label="运行拓扑">
      <div class="line org-meta"><span>${count} 岗激活 · ${points} 处介入</span><span>${icon('check',13)} 自动保存</span></div>
      <div class="org-cap">新建任务</div>
      ${t.rows.map((row,i)=>html`${wire(t,i)}
        <div class="org-row ${row.length>1?'multi':''}">${row.map(slot=>node(t,slot,ui.seats))}</div>`)}
      ${wire(t,t.rows.length)}<div class="org-cap">交付成果</div>
    </div>
    <small class="org-note">仅对本工作区的新案生效。在途案卷保留原图。明君按图介入，圣人另需逐项允行，昏君跳过常规介入点。摘要仍需在新案中开启。</small>
    ${btn('home','回案牍试运行','wide','play')}
    </section>`
}

// Pointer capture also works when Orca embeds the panel in a sandboxed frame
// where OS drag-and-drop can be intercepted by the workspace tab bar.
export function wireEditor(root,{tree,locked,toggle,drop,undo,warn}) {
  let drag=null,ignoreClick=false,frame
  const stop=()=>{
    if(!drag) return
    cancelAnimationFrame(frame)
    const {source,board,ghost,pointer}=drag
    drag=null
    if(source.hasPointerCapture(pointer)) source.releasePointerCapture(pointer)
    board.classList.remove('dragging')
    board.querySelectorAll('.possible,.over,.moving').forEach(e=>e.classList.remove('possible','over','moving'))
    ghost?.remove()
  }
  function hover() {
    const {x,y,board}=drag
    const hit=document.elementFromPoint(x,y)?.closest('[data-drop]')
    const target=hit?.classList.contains('possible') && board.contains(hit)?hit:null
    if(target===drag.over) return
    drag.over?.classList.remove('over')
    target?.classList.add('over')
    drag.over=target
  }
  function scroll() {
    if(!drag?.ghost) return
    if(!drag.board.isConnected) return stop()
    const y=drag.y,low=document.getElementById('nav').getBoundingClientRect().bottom
    const delta=y<low+32?-12:y>window.innerHeight-48?12:0
    if(delta) { window.scrollBy(0,delta);hover() }
    frame=requestAnimationFrame(scroll)
  }
  root.addEventListener('contextmenu',e=>{
    const node=e.target.closest(nodeSelector)
    if(!node) return
    e.preventDefault()
    stop()
    if(!locked()) toggle(node.dataset.org)
  })
  root.addEventListener('pointerdown',e=>{
    const source=e.target.closest(nodeSelector)
    if(!source||e.button!==0||!e.isPrimary||locked()) return
    stop()
    ignoreClick=false
    const board=source.closest('#orgBoard')
    drag={source,board,slot:source.dataset.org,pointer:e.pointerId,x:e.clientX,y:e.clientY}
    source.setPointerCapture(e.pointerId)
  })
  root.addEventListener('dragstart',e=>{if(e.target.closest(nodeSelector))e.preventDefault()})
  root.addEventListener('pointermove',e=>{
    if(!drag||drag.pointer!==e.pointerId) return
    if(!drag.ghost) {
      if(Math.hypot(drag.x-e.clientX,drag.y-e.clientY)<6) return
      const opts=actions(tree(),drag.slot)
      drag.source.classList.add('moving')
      drag.board.classList.add('dragging')
      drag.board.querySelectorAll('[data-drop]').forEach(el=>{
        if(opts.some(o=>o.id===el.dataset.drop+':'+el.dataset.to)) el.classList.add('possible')
      })
      const ghost=document.createElement('div')
      ghost.className='org-ghost'
      ghost.textContent=name(tree(),drag.slot)
      document.body.append(ghost)
      drag.ghost=ghost
      frame=requestAnimationFrame(scroll)
    }
    e.preventDefault()
    drag.x=e.clientX
    drag.y=e.clientY
    drag.ghost.style.transform='translate('+Math.max(5,Math.min(innerWidth-126,drag.x+8))+'px,'+(drag.y-34)+'px)'
    hover()
  })
  root.addEventListener('pointerup',e=>{
    if(!drag||drag.pointer!==e.pointerId) return
    if(!drag.ghost) return stop()
    e.preventDefault()
    hover()
    const {slot,over}=drag
    ignoreClick=true
    setTimeout(()=>{ignoreClick=false},180)
    stop()
    if(over && !locked()) drop(slot,over.dataset.drop,over.dataset.to)
    else if(!over) warn(isUser(slot)?'请拖到两个阶段之间的连线。':'当前位置不可用。单击卡片可查看所有可选位置。')
  })
  root.addEventListener('lostpointercapture',stop)
  root.addEventListener('pointercancel',stop)
  root.addEventListener('click',e=>{
    if(ignoreClick && e.detail && e.target.closest('.organization')) {
      ignoreClick=false
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  },true)
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape') stop()
    if(!root.querySelector('#orgBoard')||document.querySelector('dialog[open]')||locked()) return
    if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z') {e.preventDefault(); stop(); undo()}
    const slot=e.target.closest(nodeSelector)?.dataset.org
    if(slot && e.key==='Delete') {e.preventDefault();toggle(slot)}
  })
  window.addEventListener('blur',stop)
}
