import { html, encode, btn, ib, section, flag, checked, area, select, input, banner, navigation,
  home, runView, role, digest, icon, short, summaryChoice } from './ui.mjs'
import { rolesView,statsView,rubric,assessForm,examsView,examForm,
  libraryView,sourceForm,historyView,registryView } from './views.mjs'
import { seatDetail, appointForm, avatarForm } from './seats.mjs'
import { drawAvatars, readAvatar } from './avatar.mjs'
import { gatewayAgent, gatewayModel } from './identity.mjs'
import { move, toggle, standard, readyLayout, automaticPhases, validateTopology, ASSIST, occupant } from './topology.mjs'
import { institutionView, nodeForm, wireEditor } from './institution.mjs'

const $ = id => document.getElementById(id)
const value = id => $(id)?.value ?? ''
const values = name => [...document.querySelectorAll('input[name="'+name+'"]:checked')].map(x=>x.value)
const yes = name => !!values(name).length
const number = id => value(id).trim()==='' ? null : Number(value(id))
const dialog = $('dialog')
const newUI = ()=>({tab:'home',current:false, draft:'',inputs:'',optional:false,filter:'all',governance:'wise',maxWork:8})
let ui = newUI()
let state, working=false, pendingRefresh=false, lastContext, toastTimer, watchTimer, watchTurn=0, backoff=0
const actOnRun = ['approve','advance','pause','resume','redesign','repair','deliver','recheck','handoff','stop','archive','extend','permit','takeControl','passGate','skipSummary']
const fullRoster=()=>['roles','organization'].includes(ui.tab)

async function rpc(op,params={}) {
  const body={op,...params}
  if(op!=='state') { body.scope=state.scope; body.revision=state.revision }
  const res=await window.orca.plugin.request('tianshu',body,{timeoutMs:115000})
  if(!res?.ok) throw new Error(res?.error||'没有收到后台答复，请刷新核对进度。')
  return res.data
}
function paint(reset=false) {
  $('banner').innerHTML=encode(banner(state))
  $('nav').innerHTML=encode(navigation(ui.tab))
  const view=ui.tab==='home' ? (ui.current && state.run ? runView(state) : home(state,ui)) :
    ui.tab==='organization'?institutionView(state,ui):
    ui.tab==='roles'?rolesView(ui) : ui.tab==='exams'?examsView(state,ui) :
    ui.tab==='stats'?statsView(ui) : libraryView(state,ui)
  $('main').innerHTML=encode(view)
  if(fullRoster()) drawAvatars($('main'),ui.seats)
  $('foot').innerHTML=encode(html`<span>天枢 1.3</span><span>${icon('folder',12)} <span title="${state.root}">${state.name}</span></span>`)
  if(reset) window.scrollTo(0,0)
}
function notify(message,bad=false) {
  clearTimeout(toastTimer)
  const e=dialog.open?$('dialogNotice'):$('notice')
  if (!e) return
  e.textContent=message
  e.className=bad?'error':'success'
  e.hidden=false
  if(dialog.open) dialog.scrollTop=0
  toastTimer=setTimeout(()=>{e.hidden=true},bad?10000:4200)
}
function close() { if(dialog.open) dialog.close(); dialog.replaceChildren() }
function show(title,body) {
  dialog.innerHTML=encode(html`<div class="dialog-title line"><h2>${title}</h2>${ib('close','关闭','close')}</div>
    <div class="dialog-body"><div id="dialogNotice" role="alert" hidden></div>${body}</div>`)
  drawAvatars(dialog,ui.seats,ui.avatar)
  if(!dialog.open) dialog.showModal()
  dialog.scrollTop=0
}
function help() {
  show('天枢 · 使用说明',html`<h3>从一个目标开始</h3>
    <p>先点“朕要一座桥”，体验拟案、轻审、立项、执行、封存、双审和裁定。演练只使用本地样例。</p>
    <h3>三等治道</h3>
    <p>明君由你批方案、验成果。昏君仅委托本案，在次数内采纳全部建议并自动处理，保留实物核验和双审，随时可接管。圣人每次只允许一项派工，身份变化后需再选。每次新建后默认回到明君。</p>
    <p>提交原生任务前，在八岗确认所需 Bot。输入文件仅限工作区内明确列出的文件，材料会提供给相关模型。立项后才会派出执行任务。原生 Bot 使用专用空终端作为收件箱，请保留它。项目 Bot 派工直接使用独立 Orca 聊天。</p>
    <h3>岗位设置</h3>
    <p>在「八岗」选择岗位。空岗首次保存模型会自动注册项目 Bot。已有原生 Bot 可绑定后更换模型或思考深度。头像默认跟随模型，也可换用立绘或本地图片。自定义仅限本工作区。</p>
    <p>成果摘要也能换模型。在新案「输入文件及成果摘要」中按需勾选。只发送任务编号、文件名和工作摘要。设置变化后已建案件不改派。</p>
    <h3>机构设置</h3>
    <p>在「机构」页拖动 Bot 卡片换岗，拖到连线上拆成串行，拖到并行区合并分支。两处用户介入都能移动。右键或 Delete 启停，单击节点也可以选位置。改动立即保存，Ctrl+Z 撤销。立项或交付处没有介入点时，按本案规则处理。</p>
    <h3>如何接续</h3>
    <p>保持 Orca 和本工作区打开。插件后台会核对在途回执。切换工作区后，回来打开案卷继续。状态不明不会重投。暂停和终止停止新派工，已投递的 Bot 会话仍可能继续。若标为待核，请在对应 Bot 的原生会话核对。</p>
    <h3>验收与归档</h3>
    <p>只读验收会核对非空、格式、指定文本和 SHA-256。岗位自报测试单列，插件不会执行模型提交的命令。裁定后生成独立交付目录。入藏须单独选择，典藏按本机工作区隔离。</p>
    <p>后台作为本机受信任进程运行。不同会话各有单独材料目录，Bot 仍有账户权限。请只提交适合相应模型处理的材料。</p>
    ${state && html`<h3>备份与恢复</h3>
      <code>${state.root}/${state.home}</code>
      ${state.recovery ? html`<p>备份上方完整目录，同时另存当前恢复码。每次写入后恢复码会变化。仅适用于同一工作区。</p>
        <code class="selectable">${state.recovery}</code>
        ${btn('copyRecovery','复制恢复码','link','copy')}`:
        html`<p>重装后可用本人保存的恢复码读取本机原目录。只恢复同一工作区，未完成任务会暂停。请勿使用他人提供的恢复码。</p>
        ${area('recoverCode','恢复码','TS1.…','',2)}${btn('recover','核对并恢复案卷','','shield')}`}`}`)
}
function applyHints() {
  for(const s of ui.seats||[]) s.defaultModel=ui.defaults?.find(x=>x.agent===s.agent)?.model||null
}
async function loadHints(rows) {
  try {
    const {defaults}=await rpc('defaults')
    if(rows!==ui.seats) return
    ui.defaults=defaults
    applyHints()
    if(ui.tab==='roles') paint()
  } catch { /* Agent names remain available while directories are offline. */ }
}
async function seats(redraw=true,refreshHints=false) {
  try {
    const info=await rpc('roster',{compact:!fullRoster()})
    ui.seats=info.seats; ui.history=info.history; ui.rosterError=''
    if(ui.optional && JSON.stringify(summaryChoice(state,ui))!==JSON.stringify(ui.optional)) ui.optional=false
    if(fullRoster()) {
      applyHints()
      if(refreshHints || !ui.defaults) void loadHints(ui.seats)
    }
  } catch(e) { ui.seats=null;ui.rosterError=e.message }
  if(redraw) paint()
}
async function refresh(reset=false) {
  const next=await rpc('state')
  if(state?.scope!==next.scope) { ui=newUI(); close(); reset=true }
  else if(ui.current && state.run && state.run.id!==next.run?.id && next.runs.some(x=>x.id===state.run.id)) {
    state=await rpc('state',{run:state.run.id})
    await seats(false)
    paint(reset)
    return
  }
  state=next
  if (ui.tab==='stats') ui.stats=await rpc('stats')
  paint(reset)
  await seats()
}
async function mutate(op,params={},msg) {
  if(actOnRun.includes(op)) params.run=state.run.id
  if(['grade','submit','reserve'].includes(op)) params.exam=state.exam.id
  state=await rpc(op,params)
  close()
  $('notice').hidden=true
  if (op==='new') {
    if(params.mode!=='practice') { ui.draft='';ui.optional=false;ui.inputs='';ui.inputsOpen=false;ui.ref=null }
    ui.current=true;ui.tab='home';ui.governance='wise';ui.maxWork=8
  }
  if (['hold','reinstate','pin','appoint','register','adopt'].includes(op)) await seats(false)
  if (op==='assess') ui.stats=await rpc('stats')
  if (op==='reference') {ui.hits=null;ui.query=''}
  paint(!['advance','hold','reinstate','pin','appoint','register','adopt'].includes(op))
  if(msg) notify(msg)
}
async function tab(key) {
  close()
  ui.tab=key
  ui.current=false
  if (fullRoster() || key==='home' || (key==='exams' && !ui.seats)) await seats(false,key==='roles')
  if (key==='stats') ui.stats=await rpc('stats')
  paint(true)
}
function watch() {
  clearTimeout(watchTimer)
  const runs=state?.runs.filter(r=>r.background) || []
  if(!runs.length) { backoff=0; return }
  watchTimer=setTimeout(async ()=>{
    if(working || dialog.open || document.hidden) return watch()
    const run=runs[watchTurn++ % runs.length]
    working=true
    try {
      const next=await rpc('state',{run:run.id,...(state.exam?{exam:state.exam.id}:{})})
      if(next.revision!==state.revision) {
        backoff=0
        const current=state.run?.id,prior=state.topologyHash
        state=current && current!==run.id ? await rpc('state',{run:current,...(state.exam?{exam:state.exam.id}:{})}) : next
        if(ui.tab==='organization' && state.topologyHash!==prior) {ui.undos=[];paint()}
        else if (ui.tab==='home' && (!ui.current || current===run.id)) paint()
        else notify('案卷有进展 · '+run.title)
      } else backoff=Math.min(4,backoff+1)
    } catch(e) {backoff=4; notify(e.message,true)}
    finally { working=false; if(pendingRefresh) void synchronize(); else watch() }
  },[6500,10000,16000,24000,35000][backoff])
}
async function synchronize() {
  if(working) {pendingRefresh=true;return}
  pendingRefresh=false
  await runAction(()=>refresh())
}
async function runAction(fn) {
  if(working) return
  working=true
  clearTimeout(watchTimer)
  document.body.setAttribute('aria-busy','true')
  try { await fn() }
  catch(e) {
    if(!state) {
      $('banner').innerHTML=encode(banner())
      $('main').innerHTML=encode(html`<section class="box error"><h3>暂时无法读取工作区</h3><p>${e.message}</p>${btn('refresh','重试','','refresh')}</section>`)
    } else {
      notify(e.message||'操作没有完成，请刷新核对。',true)
      try {
        const next=await rpc('state',{...(ui.current?{run:state.run.id}:{}),...(state.exam?{exam:state.exam.id}:{})})
        if(next.scope===state.scope && next.revision!==state.revision) {
          state=next
          if(ui.tab==='roles') await seats(false)
          paint()
        }
      } catch { /* A workspace change is handled by the context event. */ }
    }
  } finally {
    working=false; document.body.removeAttribute('aria-busy')
    if(pendingRefresh) void synchronize();else watch()
  }
}
async function bank() {
  ui.bank=(await rpc('bank',{role:value('examRole')})).items
  $('bank').innerHTML=encode(select('bankChoice','从已交付任务取题',[{id:'',name:'自行出题'},
    ...ui.bank.map((x,i)=>({id:String(i),name:(x.mode==='practice'?'演练 · ':'')+x.label}))],''))
}
function seatDetails(seat) {
  ui.seat=seat
  show(seat.office+' · '+seat.title,seatDetail(seat))
}
function editAvatar(choice) {
  ui.avatar=choice
  show('岗位头像',avatarForm(ui.seat,choice))
}
function showAppointment(choice='') {
  show('模型与思考深度',appointForm(ui.seat,ui.agent,ui.agents,ui.models,choice,ui.modelError))
  allowSave()
}
function allowSave() {
  const save=dialog.querySelector('[data-act="appoint"]')
  if(save) save.disabled=!value('modelSelect') && (ui.seat?.status==='空缺'||!values('depth')[0])
}
async function appointment(agent) {
  if(!agent) throw new Error('没有可用的接入方式，请先在 Orca 安装并登录 Agent。')
  const current=ui
  ui.agent=agent
  ui.modelError=''
  if(agent===gatewayAgent.id) {
    ui.models=[gatewayModel]
    return showAppointment(ui.seat.agent===agent?'':gatewayModel.id)
  }
  try {
    const {models,unavailable}=await rpc('catalog',{agent})
    if(current!==ui || !dialog.open) return
    ui.models=models
    if(unavailable) ui.modelError='该接入方式暂未提供模型目录，可以切换接入方式或恢复默认型号。'
  } catch {
    if(current!==ui || !dialog.open) return
    ui.models=[]
    ui.modelError='暂时无法读取型号，请在 Orca 检查登录状态后重试。'
  }
  showAppointment()
}
async function change(key) {
  if(key==='filter'){ui.filter=value(key);paint()}
  if(key==='agentSelect') await appointment(value(key))
  if(key==='modelSelect') showAppointment(value(key))
  if(key==='avatarFile') {
    const file=$(key)?.files?.[0],current=ui
    if(!file) return
    $(key).value=''
    const choice=await readAvatar(file)
    if(ui===current && dialog.open) editAvatar(choice)
  }
  if(key==='examSelect') {state=await rpc('state',{exam:value(key)});paint()}
  if(key==='examRole') await bank()
  if(key==='bankChoice'&&value(key)!=='') $('q2').value=ui.bank[Number(value(key))].prompt
  if(key==='importFile'||/^paper\d+$/.test(key)) {
    const f=$(key).files[0]
    if(!f) return
    if(f.size>256000) throw new Error('请选取 256 KB 以内的文本摘录')
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
    if(key!=='importFile') {
      if(!text.trim()||text.length>9000||text.includes('\0')) throw new Error('请选择 1–9,000 字符的 UTF-8 答卷')
      $('answer'+key.slice(5)).value=text
      return
    }
    if(text.length>64000 || text.includes('\0')) throw new Error('请选择 64,000 字以内的 UTF-8 文本')
    $('refTitle').value=f.name
    $('refSource').value=f.name
    $('refBody').value=text
  }
}
async function editTopology(tree,undo=false) {
  if(!tree) return
  const current=state.topology,previous=state.topologyHash
  const topology=validateTopology(tree)
  if(JSON.stringify(topology)===JSON.stringify(current)) {close();return}
  const stack=ui.undos||[]
  if(undo && stack.at(-1)?.after!==previous) {
    ui.undos=[]
    paint()
    throw new Error('机构图已更新，无法撤销其他窗口的设置。')
  }
  try {
    state=await rpc('topology',{topology,previous})
  } catch(e) {
    // A background receipt may have advanced the ledger without editing the graph.
    const latest=await rpc('state')
    if(latest.scope!==state.scope || latest.revision===state.revision) throw e
    state=latest
    if(state.topologyHash!==previous) {
      ui.undos=[]
      close()
      paint()
      throw new Error('已重新读取其他窗口更新的机构图，请重试。')
    }
    state=await rpc('topology',{topology,previous})
  }
  ui.undos=undo?stack.slice(0,-1):[...stack.slice(-24),{tree:current,after:state.topologyHash}]
  if(ui.optional && JSON.stringify(summaryChoice(state,ui))!==JSON.stringify(ui.optional)) ui.optional=false
  close()
  $('notice').hidden=true
  paint()
}
function reposition(slot,kind,to) {
  return editTopology(move(state.topology,slot,kind,kind==='swap'?to:Number(to)))
}
async function action(act,id) {
  const r=state?.run
  const seat=ui.seat
  const exam=state?.exam
  switch(act) {
    case 'refresh': return refresh()
    case 'help': return help()
    case 'copyRecovery': {
      try { await navigator.clipboard.writeText(state.recovery);notify('已复制当前恢复码') }
      catch {show('恢复码',area('copyBox','选中后按 Ctrl+C','',state.recovery));$('copyBox').select()}
      return
    }
    case 'recover':return mutate('recover',{code:value('recoverCode')},'已恢复案卷，未完成任务已暂停')
    case 'close': return close()
    case 'tab': return tab(id)
    case 'home': return tab('home')
    case 'orgNode': return show('调整节点',nodeForm(state.topology,id,ui.seats))
    case 'orgUndo': return editTopology(ui.undos?.at(-1)?.tree,true)
    case 'orgReset': return editTopology(standard())
    case 'orgReady': {
      await seats(false)
      if(!ui.seats) throw new Error(ui.rosterError)
      return editTopology(readyLayout(state.topology,ui.seats))
    }
    case 'orgToggle': return editTopology(toggle(state.topology,id))
    case 'orgMove': return reposition(id,...value('orgDestination').split(':'))
    case 'passGate': return mutate(act,{gate:id,note:value('gateNote')},'已记录介入并继续派工。')
    case 'skipSummary': return mutate(act,{token:id},'已跳过本轮摘要。')
    case 'refreshSeats': return seats(true,true)
    case 'mode':ui.governance=id;paint();return
    case 'permit':return mutate(act,{ticket:id})
    case 'takeControl':return mutate(act,{},'后续立项和裁定由本人处理')
    case 'new': {
      const goal=value('goal')
      if(!goal.trim()){ $('goal').focus(); throw new Error('请先填写目标和交付要求。') }
      const delegate=automaticPhases(state.topology,ui.governance).length>0
      return mutate('new',{mode:'native',goal,governance:ui.governance,delegate,
        maxWork:delegate?number('maxWork'):8,inputs:value('inputs').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),
        optional:yes('optional'),summaryTarget:yes('optional')?ui.optional:null,ref:ui.ref||null},'已创建原生任务')
    }
    case 'practice': return mutate('new',{mode:'practice',governance:ui.governance})
    case 'open': state=await rpc('state',{run:id});ui.tab='home';ui.current=true;paint(true);return
    case 'approve': return mutate(act,{selected:values('lr'),original:r.originalHash,relay:values('relay')},'已冻结立项版本')
    case 'repair': case 'recheck': return mutate(act,{ids:values('issues'),snapshot:r.latest.sha256,
      due:act==='repair'&&value('due')?new Date(value('due')).toISOString():null})
    case 'extendForm':return show('调整整改期限',html`${input('newDue','新的截止时间','','','datetime-local')}${btn('extend','更新时间','primary')}`)
    case 'extend':return mutate('extend',{due:value('newDue')?new Date(value('newDue')).toISOString():null})
    case 'deliver': return mutate(act,{snapshot:r.latest.sha256,note:value('decisionNote'),acceptLimits:yes('acceptLimits')},'交付文件已复核')
    case 'archive': return mutate(act,{snapshot:r.latest.sha256},'本版已入藏，可在典藏页检索')
    case 'advance':case 'pause':case 'resume': return mutate(act)
    case 'stop': return show('终止新派工',html`<p>终止后此案不能恢复。已发出的原生会话仍可能继续，原有记录会保留。</p>${btn('confirmStop','终止此案','danger')}`)
    case 'confirmStop': return mutate('stop')
    case 'redesign':return show('退回中书省',html`<p>封存原案，按原始需求和补充意见另案重拟。</p>${area('redesignNote','具体要求','指出需要重做的地方')}${btn('redesignSave','封存并重拟','primary')}`)
    case 'redesignSave':return mutate('redesign',{note:value('redesignNote')})
    case 'handoff': {
      const {files}=await rpc('checkpoint',{run:r.id,attempt:id})
      return show('按原岗交接',html`<p>将重新核对上一会话是否结束。确认退出后才开新会话，同岗当前任职者只接手剩余工作。</p>
        ${r.attempts.find(x=>x.id===id)?.task && html`<p>未选中的非空文件会作为草稿交给下任参考，须重新提交并核验。</p>`}
        ${files.length>0&&html`<h3>可沿用实物</h3><p>勾选确认无误的文件，将保留前任归属。仅检查了格式和已声明的断言。</p>
        ${files.map(x=>checked('keep',x.path+'|'+x.sha256,x.path,x.bytes+' B · '+x.sha256))}`}
        ${area('handoffNote','剩余工作与检查点','列出已完成部分和未完成部分')}${btn('handoffSave','核对并交接','primary','arrow',id)}`)
    }
    case 'handoffSave': return mutate('handoff',{attempt:id,note:value('handoffNote'),keep:values('keep')})
    case 'verify': {
      const v=await rpc('verify',{run:r.id})
      return notify('核验通过 · '+v.files+' 份成果 · '+v.verified+' 次回执 · '+v.snapshots+' 版快照')
    }
    case 'folder': return rpc('folder',{run:r.id})
    case 'summary': case 'proof': case 'preview': {
      const [i,j]=id.split(':').map(Number)
      const x=r.results[i]
      const item=act==='summary'?await rpc('summary',{run:r.id}):
        await rpc('preview',{run:r.id,task:x.task,proof:act==='proof',path:x.outputs[j]?.path||''})
      ui.preview=item
      return show(item.name||'检查记录',html`${item.sha256 && digest('SHA-256',item.sha256)}
        <pre>${item.text??'二进制成果请在交付目录中查看。'}</pre>
        ${item.truncated && html`<p>只预览前 128 KB，请在目录中查看全文。</p>`}
        ${item.text && !item.truncated && window.orca.files && btn('savePreview','另存为文本','', 'download')}`)
    }
    case 'savePreview': return window.orca.files.saveAs({suggestedName:(ui.preview.name||'核验记录.json').split('/').at(-1)+'.txt',mimeType:'text/plain',data:ui.preview.text})
    case 'copyPath': {
      const text=state.root+'/'+r.delivery.dest+'/files'
      try { await navigator.clipboard.writeText(text); notify('已复制交付路径') }
      catch {show('交付目录',area('copyBox','选中后按 Ctrl+C','',text));$('copyBox').select()}
      return
    }
    case 'history':return show('案卷记录',historyView(await rpc('history',{run:r.id})))
    case 'reveal':await rpc('reveal',{run:r.id,attempt:id});close();return
    case 'seat': return seatDetails(ui.seats[Number(id)])
    case 'configureSummary': {
      ui.inputsOpen=true
      const info=await rpc('roster')
      ui.seats=info.seats
      const current=ui.seats.find(s=>s.role===occupant(state.topology,ASSIST))
      if(!current) throw new Error('未找到摘要岗位，请刷新名册')
      paint()
      return seatDetails(current)
    }
    case 'backToSeat': return seatDetails(seat)
    case 'avatarEditor': return editAvatar(seat.avatar)
    case 'choosePortrait': return editAvatar({portrait:id})
    case 'followModel': return editAvatar(null)
    case 'saveAvatar': {
      const saved=await rpc('avatar',{role:seat.role,previous:seat.avatarRevision,avatar:ui.avatar})
      Object.assign(seat,saved)
      close()
      paint()
      notify(seat.avatar?'头像已保存，仅对本项目此岗生效。':'头像已恢复跟随模型。')
      return
    }
    case 'hold':case 'reinstate':case 'pin':return mutate(act,{role:seat.role,bot:seat.id},'名册已更新。待派任务可回到案卷继续。')
    case 'adopt':return mutate('adopt',{role:seat.role,bot:seat.id,candidate:seat.candidate.id},'后续派工已切换至原生 Bot。')
    case 'pinConfigure':case 'appointment': {
      if(act==='pinConfigure') {
        state=await rpc('pin',{role:seat.role,bot:seat.id})
        ui.seats=(await rpc('roster')).seats
        applyHints()
        paint()
        ui.seat=ui.seats?.find(x=>x.role===seat.role && x.id===seat.id && x.available)
        if(!ui.seat) {close();throw new Error('名册已变化，请刷新。')}
        if(!dialog.open) return
        seatDetails(ui.seat)
      }
      ui.agents=(await rpc('agents')).agents.filter(a=>a.id!==gatewayAgent.id)
      if(ui.seat.role===ASSIST && (ui.seat.source==='project'||ui.seat.status==='空缺') &&
          occupant(state.topology,ASSIST)===ASSIST) ui.agents.push(gatewayAgent)
      if(!dialog.open) return
      return appointment(ui.agents.some(a=>a.id===ui.seat.agent)?ui.seat.agent:ui.agents[0]?.id)
    }
    case 'appoint': {
      const model=value('modelSelect'),effort=values('depth')[0]||''
      if(!model && !effort) throw new Error('请选择新型号或思考深度。')
      if(!model && value('agentSelect')!==seat.agent) throw new Error('切换接入方式时请选择型号或使用默认型号。')
      const expected={agent:seat.agent,model:seat.model,effort:seat.effort}
      if(seat.status==='空缺'||seat.source==='project') return mutate('register',{
        role:seat.role,bot:seat.id,previousPin:seat.pinned,agent:value('agentSelect'),model,effort,expected},
        seat.status==='空缺'?'已注册项目 Bot，可在机构设置中编排。':'项目 Bot 设置已更新。')
      return mutate('appoint',{role:seat.role,bot:seat.id,agent:value('agentSelect'),model,effort,expected,applyNative:true},
        '已核对 Orca 回执，岗位设置已更新。')
    }
    case 'gateway':ui.gateway=await rpc('gateway');paint();return
    case 'registry':return show('备官榜',registryView((await rpc('registry')).items))
    case 'openExam':state=await rpc('state',{exam:id});return tab('exams')
    case 'rubric':return show('七维考课口径',rubric(ui.stats))
    case 'assess':ui.row=ui.stats.rows[Number(id)];return show('履历与补录',assessForm(ui.stats,ui.row))
    case 'assessSave':return mutate('assess',{run:ui.row.run,attempt:ui.row.attempt,model:value('observedModel'),
      scores:ui.stats.dimensions.map((_,i)=>number('score'+i)),cost:number('cost'),unit:value('unit'),evidence:value('evidence')},'评价已登记')
    case 'startExam': {
      if(!ui.seats) await seats(false)
      if(!ui.seats) throw new Error('请先核对八岗名册')
      show('设科出题',examForm(ui));return bank()
    }
    case 'examSave': {
      const source=value('bankChoice')!==''?ui.bank[Number(value('bankChoice'))]:null
      return mutate('exam',{title:value('examTitle'),role:value('examRole'),
        candidates:value('candidates').split(/\r?\n/).map(s=>s.trim()).filter(Boolean),source:source?{run:source.run,task:source.task}:null,
        prompts:[0,1,2].map(i=>value('q'+i)),marks:[0,1,2].map(i=>number('pass'+i)),ready:yes('examReady'),budget:value('examBudget')})
    }
    case 'submitPapers':return mutate('submit',{papers:exam.candidates.map((c,i)=>({id:c.id,answer:value('answer'+i)}))})
    case 'grade':return mutate('grade',{rows:exam.papers.map((x,i)=>({serial:x.serial,value:number('mark'+i),reason:value('markReason'+i)}))})
    case 'reserveForm':return show('铨选 · '+exam.candidates[Number(id)].name,html`
      ${select('reserveStatus','决定',['备官','暂缓','撤销'].map(id=>({id,name:id})),'备官')}
      ${area('reserveReason','理由','请注明适用范围与额度条件')}${btn('reserveSave','记录决定','primary','check',id)}`)
    case 'reserveSave':return mutate('reserve',{candidate:exam.candidates[Number(id)].id,status:value('reserveStatus'),reason:value('reserveReason')},'已登记，原生任职未变化')
    case 'reference':return show('收录参考资料',sourceForm())
    case 'saveReference':return mutate('reference',{title:value('refTitle'),source:value('refSource'),text:value('refBody')},'资料已入藏')
    case 'searchTitle': case 'search': {
      ui.query=act==='searchTitle'?id:value('query')
      ui.includePractice=yes('includePractice')
      ui.hits=(await rpc('search',{query:ui.query,includePractice:ui.includePractice})).hits
      paint(true);return
    }
    case 'cite':ui.ref=ui.hits[Number(id)];return tab('home')
    case 'uncite':ui.ref=null;paint();return
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-act]')
  if(!b) return
  e.preventDefault()
  if(b.dataset.act==='close') return close()
  void runAction(()=>action(b.dataset.act,b.dataset.id))
})
document.addEventListener('input',e=>{
  if(e.target.id==='goal')ui.draft=e.target.value
  if(e.target.id==='maxWork')ui.maxWork=e.target.value
  if(e.target.id==='inputs')ui.inputs=e.target.value
  if(e.target.name==='optional')ui.optional=e.target.checked?summaryChoice(state,ui):false
  if(e.target.id==='query')ui.query=e.target.value
})
document.addEventListener('keydown',e=>{
  if(e.key==='Enter' && e.target.id==='query') void runAction(()=>action('search'))
})
document.addEventListener('change',e=>{
  if(e.target.name==='depth') allowSave()
  if(/^paper\d+$/.test(e.target.id)||['filter','agentSelect','modelSelect','avatarFile','examSelect','examRole','bankChoice','importFile'].includes(e.target.id))
    void runAction(()=>change(e.target.id))
})
window.orca.on('workspace.changed',event=>{
  const id=event.context?.workspaceId||null
  if(lastContext!==undefined && id!==lastContext) {close(); state=null; ui=newUI(); $('main').textContent='正在切换工作区…';void synchronize()}
  lastContext=id
})
wireEditor($('main'),{
  tree:()=>state.topology,locked:()=>working||!state||dialog.open,
  toggle:id=>void runAction(()=>action('orgToggle',id)),
  drop:(slot,kind,to)=>void runAction(()=>reposition(slot,kind,to)),
  undo:()=>void runAction(()=>action('orgUndo')),warn:text=>notify(text,true)
})
void synchronize()
