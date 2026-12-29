import { modelName, effortName, summaryTarget, summaryLabel } from './identity.mjs'
import { isDefault, automaticPhases, describe, sequence, canRelay, occupant, on, ASSIST } from './topology.mjs'
// Tagged templates escape all untrusted text, including model output, names and paths.
class Markup { constructor(value) { this.value=value } }
export function encode(v) {
  if (v instanceof Markup) return v.value
  if (v==null || v===false) return ''
  if (Array.isArray(v)) return v.map(encode).join('')
  return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
}
export function html(parts,...args) {
  return new Markup(parts.map((p,i)=>p+encode(args[i])).join(''))
}
const paths = {
  organization:'M8 3h8v5H8zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4M6 16v-4h12v4',
  undo:'M3 10h12a5 5 0 0 1 0 10H9M9 4l-6 6 6 6',
  grip:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  power:'M12 3v9M6 6a9 9 0 1 0 12 0',
  home:'M4 5h16v15H4ZM8 3v4m8-4v4M8 11h8m-8 4h5',
  people:'M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0M16 4a4 4 0 0 1 0 7m1 3a5 5 0 0 1 4 5',
  chart:'M4 20V4m0 16h17M9 16v-4m5 4V6m5 10V9',
  exam:'m2 9 10-5 10 5-10 5L2 9Zm4 2v6q6 5 12 0v-6m4-2v7',
  library:'M4 5q4-2 8 1v14q-4-3-8-1V5Zm16 0q-4-2-8 1v14q4-3 8-1V5Z',
  send:'m4 12 16-8-6 16-3-6-7-2ZM11 14l9-10',
  plus:'M5 12h14M12 5v14', arrow:'M5 12h14m-6-6 6 6-6 6', right:'m9 6 6 6-6 6',
  close:'M6 6l12 12M6 18 18 6', back:'M20 12H4m6-6-6 6 6 6',
  check:'m5 12 4 4L19 6', play:'M7 4v16l13-8Z',refresh:'M20 10a8 8 0 1 0-2 7m2-13v6h-6',
  help:'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3h.01',
  folder:'M3 6h7l2 2h9v11H3Z',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  clock:'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 7v5l4 2',
  file:'M6 3h8l5 5v13H6ZM14 3v6h5m-10 4h7m-7 4h5',
  shield:'M12 3Q7 6 4 6v5q0 7 8 10 8-3 8-10V6q-3 0-8-3Zm-4 9 3 3 5-6',
  copy:'M8 8h12v13H8ZM4 16V4h11',dots:'M5 12h.1M12 12h.1M19 12h.1',
  pin:'M4 4h16v15H4zM8 4v8l4-3 4 3V4',
  pause:'M8 5v14M16 5v14', download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4'
}
export const icon = (key,size=16) => html`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`
export const btn = (act,label,style='',ico='',id='') => html`<button type="button" class="${style}" data-act="${act}" data-id="${id}">${ico && icon(ico)}${label}</button>`
export const ib = (act,label,ico,id='') => html`<button class="icon-btn" data-act="${act}" data-id="${id}" aria-label="${label}" title="${label}">${icon(ico,17)}</button>`
export const flag = (s,tone='')=>html`<span class="tag ${tone}">${s}</span>`
export const date = v=>v ? new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v)) : '—'
export const short = s=>s ? s.replace(/^practice-/,'').slice(0,10) : '—'
export const checked = (name,value,title,extra='',on=false)=>html`<label class="choice"><input type="checkbox" name="${name}" value="${value}" ${on?'checked':''}><span>${title}${extra && html`<small>${extra}</small>`}</span></label>`
export const input = (key,label,placeholder='',value='',type='text')=>html`<label class="field">${label}<input id="${key}" type="${type}" value="${value}" placeholder="${placeholder}" autocomplete="off"></label>`
export const area = (key,label,placeholder='',value='',rows=3)=>html`<label class="field">${label}<textarea rows="${rows}" id="${key}" placeholder="${placeholder}">${value}</textarea></label>`
export const select = (key,label,items,value)=>html`<label class="field">${label}<select id="${key}">${items.map(item=>html`<option value="${item.id}" ${item.id===value?'selected':''}>${item.name}</option>`)}</select></label>`
export const empty = (label,desc,ico='file')=>html`<section class="empty">${icon(ico,26)}<strong>${label}</strong><p>${desc}</p></section>`
export const header = (title,subtitle='',right='')=>html`<div class="line heading"><div><h2>${title}</h2>${subtitle&&html`<p>${subtitle}</p>`}</div>${right}</div>`
export const section = (title,right='')=>html`<div class="line subheading"><h3>${title}</h3>${right}</div>`
export const digest = (label,v)=>html`<details class="hash"><summary>${label} <code>${short(v)}…</code></summary><code>${v}</code></details>`
export const roleOpts = seats=>seats.map(x=>({id:x.role,name:x.office+' · '+x.title}))
export const active = r=>r && !['stopped','delivered'].includes(r.phase)
export const phaseLabel = {plan:'中书拟案',advice:'门下轻审',approval:'待立项',work:'执行中',repair:'整改中',review:'独立审查',decision:'待裁定',delivered:'已交付',stopped:'已终止'}
export const kindLabel = {plan:'拟案',advice:'轻审',work:'执行',repair:'整改',summary:'成果摘要',inspect:'验收',audit:'重点审计'}
export const names = {Architect:'拟案',Counselor:'轻审',Engineer:'工程',Researcher:'考据',Specialist:'攻坚',Dispatcher:'成果摘要',Inspector:'全面验收',Auditor:'重点审计'}
export const role = id=>names[id?.replace('TIANSHU-','')] || id
const status = r=>r.paused ? flag('已暂停','warn') : r.gate||r.intervention?flag('待介入','warn'):flag(r.summaryPending?'成果摘要':phaseLabel[r.phase],
  ['approval','decision'].includes(r.phase)?'warn':r.phase==='delivered'?'good':r.phase==='stopped'?'':'accent')
const article = (title,text)=>html`<details class="box"><summary>${title}</summary><p class="wrap">${text}</p></details>`
const tabs = [['home','案牍','home'],['roles','八岗','people'],['organization','机构','organization'],['stats','考课','chart'],['exams','科举','exam'],['library','典藏','library']]
const modes = {
  wise:['明君','两道裁定','mingjun','先批方案，再验成果','提交拟案'],
  foolish:['昏君','只管许愿','hunjun','本案委托，保留双审','委托执行'],
  sage:['圣人','逐项奏请','shengren','每次派工由你允行','建立案卷']
}
const modeName=id=>(modes[id]||modes.wise)[0]
function modePicker(style,custom) {
  return html`<div class="modes" role="group" aria-label="三等治道">
    ${Object.entries(modes).map(([key,[name,tip,image]])=>html`<button type="button" data-act="mode" data-id="${key}" aria-pressed="${key===style?'true':'false'}">
      <span class="ruler"><img src="../assets/emperor_${image}.png" alt=""></span>
      <span><strong>${name}</strong><small>${custom&&key==='wise'?'按图介入':tip}</small></span></button>`)}
  </div>`
}
export function banner(s) {
  return html`<div class="brand"><div class="brand-name">天枢<span>TIANSHU</span></div>
  <div class="project" title="${s?.root}">${icon('folder',14)} <span>${s?.name||'本机工作区'}</span></div></div>
  <div class="actions">${ib('refresh','刷新当前工作区','refresh')}${ib('help','使用说明','help')}</div>`
}
export const navigation = tab=>tabs.map(([key,label,ico])=>html`<button class="tab" data-act="tab" data-id="${key}" title="${key==='organization'?'机构设置':label}" aria-current="${tab===key?'page':'false'}">${icon(ico,17)}${label}</button>`)
export function summaryChoice(s,ui) {
  if(!on(s.topology,ASSIST)) return null
  return summaryTarget(ui.seats?.find(x=>x.role===occupant(s.topology,ASSIST)))
}
function summaryPicker(s,ui) {
  if(!on(s.topology,ASSIST)) return html`<small>成果摘要已在机构设置中停用。</small>`
  const target=summaryChoice(s,ui)
  const selected=target && JSON.stringify(target)===JSON.stringify(ui.optional)
  return html`<div class="line"><b>成果摘要</b>${btn('configureSummary','设置摘要模型','link','people')}</div>
    ${target?checked('optional','yes','本案启用 · '+summaryLabel(target),
      '仅提供任务编号、文件名和工作摘要。'+(target.route==='gateway'?'仅在本机整理。':'会使用所选模型的额度。'),selected):
      html`<small>摘要岗未就绪。可先设置模型，或直接提交任务。</small>`}`
}
export function home(s,ui) {
  const pending = s.runs.filter(active)
  const ready = ui.seats?.filter(x=>x.available).length
  const scope = ui.seats ? html`<button class="roster-link" data-act="tab" data-id="roles"><i class="dot ${ready<8?'amber':''}"></i>${ready} / 8 在任</button>` :
    btn('refreshSeats','核对名册','link','refresh')
  const filter = ui.filter || 'all'
  const style=ui.governance||'wise'
  const custom=!isDefault(s.topology)
  const auto=automaticPhases(s.topology,style)
  const delegated=auto.map(x=>x==='approval'?'立项':'交付').join('、')
  const shown = s.runs.filter(r=>filter==='all' || (filter==='open'?active(r):r.mode===filter))
  return html`${header('新建任务','',scope)}
  ${modePicker(style,custom)}
  ${custom && html`<section class="org-preview"><div class="line"><b>本案链路</b>${btn('tab','机构设置','link','organization','organization')}</div>
    <small>${describe(s.topology,style)}</small>
    ${!sequence(s.topology).reviewers.length && html`<small class="warn-text">未启用独立审查</small>`}</section>`}
  <section class="composer">
    <textarea id="goal" maxlength="12000" rows="4" aria-label="任务需求" placeholder="描述目标、要交付的成果和验收条件…">${ui.draft||''}</textarea>
    ${ui.ref && html`<div class="cite">${icon('library')}<span>${ui.ref.title} · 第 ${ui.ref.line} 行</span>${ib('uncite','移除引用','close')}</div>`}
    <details id="inputDetails" ${ui.inputs||ui.optional||ui.inputsOpen?'open':''}><summary>${icon('plus',14)} 输入文件及成果摘要</summary>
      ${area('inputs','工作区相对路径，每行一个','如 docs/说明.md',ui.inputs||'',2)}
      ${summaryPicker(s,ui)}
    </details>
    ${auto.length>0 && html`<div class="mandate">
      <label class="line">执行次数上限（含整改）<input id="maxWork" type="number" min="1" max="20" value="${ui.maxWork??8}"></label>
      <small>本案自动处理${delegated}。${auto.includes('approval')?'立项时采纳全部建议。':''}${auto.includes('decision')?'交付前最多两轮整改。':''}拟案、轻审和审查另计。超额、争议或成果受限时转人工。</small>
    </div>`}
    <div class="composer-foot"><span class="muted">${icon('shield',14)} ${custom?auto.length?'委托'+delegated:'按机构图派工':modes[style][3]}</span>${btn('new',custom&&auto.length?'按图委托':modes[style][4],'primary','send')}</div>
  </section>
  <button class="rehearse" data-act="practice"><span class="seal">演</span><span><strong>朕要一座桥</strong><small>${modeName(style)}模式 · 离线演练，不调用模型</small></span>${icon('right',17)}</button>
  ${section('案卷',html`<select id="filter" aria-label="筛选案卷" class="bare">${[['all','全部 · '+s.runs.length],['open','进行中 · '+pending.length],['native','原生任务'],['practice','演练']].map(([key,name])=>html`<option value="${key}" ${filter===key?'selected':''}>${name}</option>`)}</select>`)}
  ${shown.length?html`<div class="box list">${shown.map(r=>html`<button class="item" data-act="open" data-id="${r.id}"><div class="grow"><strong>${r.title}</strong><small>${modeName(r.governance)} · ${r.mode==='native'?'原生任务':'离线演练'} · ${date(r.at)}${r.pending?' · '+r.pending+' 项在途':''}</small></div>${status(r)}${icon('right',15)}</button>`)}</div>`:
    empty('暂无匹配案卷','在上方提交需求，或先用造桥样例试运行。','home')}
  ${!ui.seats && ui.rosterError && html`<p class="warn-text">${ui.rosterError}</p>`}
  <div class="hint">${icon('shield')}<span>原生任务使用本机 Orca 的在任 Bot，可能消耗订阅额度。成果先存入本案目录。</span></div>`
}
function track(r) {
  if(r.topology) return html`<details class="box"><summary>本案机构链路 · 已锁定</summary>
    <p>${describe(r.topology,r.governance)}</p>
    ${r.passed?.map(g=>html`<small>${date(g.at)} · ${g.where}已放行　${g.note}</small>`)}</details>`
  const index = ({plan:0,advice:1,approval:2,work:3,repair:3,review:5,decision:6,delivered:7})[r.phase]
  if(index==null) return ''
  return html`<ol class="track" aria-label="七步进度">${['拟案','轻审','立项',r.phase==='repair'?'整改':'执行','封存','双审','裁定'].map((n,i)=>html`<li class="${i<index?'past':i===index?'current':''}"><i>${i<index?icon('check',12):i+1}</i>${n}</li>`)}</ol>`
}
export function dependencyMap(r) {
  const tasks=r.plan.tasks
  if(tasks.length<2) return ''
  const coords=new Map()
  const levels=new Map()
  // Plans have already passed cycle and missing-dependency checks in the worker.
  for(let pass=0;pass<tasks.length;pass++) {
    const ready=tasks.filter(t=>!levels.has(t.id)&&t.deps.every(d=>levels.has(d)))
    if(!ready.length) break
    for(const task of ready) levels.set(task.id,pass)
  }
  if(levels.size!==tasks.length) return html`<p class="alert">任务依赖不完整</p>`
  const count=Math.max(...levels.values())+1
  const columns=Array.from({length:count},(_,i)=>tasks.filter(t=>levels.get(t.id)===i))
  const width=116+(count-1)*144
  const rows=Math.max(...columns.map(col=>col.length))
  const height=rows*60+4
  columns.forEach((col,i)=>col.forEach((t,j)=>{
    coords.set(t.id,{x:6+i*144,y:2+Math.round((j+0.5)*rows*60/col.length)-22})
  }))
  return html`<details class="box graph" ${count<=2&&rows<=3?'open':''}>
    <summary>行令图 · ${count} 层依赖</summary>
    <div class="diagram" tabindex="0" aria-label="任务依赖图，详细说明见下方任务书">
    <svg role="img" aria-label="${tasks.length} 项任务，从左到右按依赖关系排列" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs><marker id="dag-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path fill="var(--jade)" d="M0 0L8 4L0 8Z"/></marker></defs>
      ${tasks.flatMap(t=>t.deps.map(dep=>{
        const a=coords.get(dep),b=coords.get(t.id)
        const x=a.x+104,y=a.y+22,x2=b.x-3,y2=b.y+22
        const d=x2-x<60?('M'+x+' '+y+' C'+(x+17)+' '+y+' '+(x2-17)+' '+y2+' '+x2+' '+y2):
          ('M'+x+' '+y+' Q'+(x+17)+' '+y+' '+(x+18)+' 2 H'+(x2-18)+' Q'+(x2-15)+' '+y2+' '+x2+' '+y2)
        return html`<path d="${d}" stroke="var(--jade)" stroke-width="1.3" fill="none" marker-end="url(#dag-arrow)"><title>${dep} → ${t.id}</title></path>`
      }))}
      ${tasks.map(t=>{
        const {x,y}=coords.get(t.id)
        const step=r.steps.find(z=>z.task===t.id)
        const done=r.results.some(z=>z.task===t.id)&&(!step||step.status==='done')
        const live=['sent','uncertain','claimed'].includes(step?.status)
        return html`<g transform="translate(${x} ${y})" class="${done?'passed':live?'running':''}">
          <title>${t.id} · ${t.job}</title>
          <rect width="104" height="44" rx="7"/>
          <text x="52" y="18">${t.id.length<13?t.id:t.id.slice(0,10)+'…'}</text>
          <text x="52" y="34">${role(step?.role||occupant(r.topology,t.role))}${done?' · 已验':live?' · 在途':''}</text>
        </g>`
      })}
    </svg></div></details>`
}
function planCard(r) {
  const tasks = r.plan.tasks
  return html`${section('任务书与依赖',flag('并发 '+r.plan.parallel+' · 上限 '+r.plan.budget+' 次'))}
  ${dependencyMap(r)}
  <div class="box list">${tasks.map(t=>{
    const done = r.results.find(x=>x.task===t.id)
    const step = r.steps.find(x=>x.task===t.id)
    return html`<details class="task"><summary><span class="line"><strong>${t.id} · ${role(step?.role||occupant(r.topology,t.role))}</strong>
      ${step?.waiting.length ? flag('等待依赖') : step?.status==='sent' ? flag('在途','accent') : done ? flag('已核验','good') : flag(t.difficulty)}</span>
      <small>${t.deps.length?'依赖 '+t.deps.join('、'):'可独立执行'} → ${t.files.map(x=>x.path).join('、')}</small></summary>
      <p class="wrap">${t.job}</p><b>验收条件</b><p class="wrap">${t.accept}</p>
      ${t.files.map(f=>html`<small>${f.path} · ${f.format} ${f.contains.length?' · 必含 '+f.contains.join('、'):''}</small>`)}</details>`
  })}</div>`
}
function approvalCard(r) {
  const eligible=r.mode==='native' && canRelay(r.topology) ? r.plan.tasks.filter(t=>t.role==='TIANSHU-Specialist') : []
  return html`<section class="box gate"><h3>${sequence(r.topology).adviser?'选择门下意见':'核对立项方案'}</h3>
    <p>${r.advice.summary}</p>
    ${r.advice.items.map(x=>checked('lr',x.id,x.id+' · '+x.task+'　'+x.reason,'追加验收条件　'+x.add))}
    ${eligible.length>0&&html`<h3>建设接力（可选）</h3>
      <p>仅在订阅耗尽、旧会话确认退出后，按攻坚 → 考据 → 工程接力。每项需预留两次执行。审查岗不参与。</p>
      ${eligible.map(x=>checked('relay',x.id,'准许 '+x.id+' 按建设顺位接力'))}`}
    <div class="buttons">${btn('approve','批准立项','primary','check')}${btn('redesign','退回重拟')}</div>
    <small>${r.advice.items.length?'勾选项将追加到对应任务。留空即批准原案并开始执行。':'批准后将按任务书与当前链路执行。'}</small>
  </section>`
}
function reviewCards(r) {
  const count=sequence(r.topology).reviewers.length
  return html`${section(r.round?'第 '+r.round+' 轮复验':count===2?'双审意见':'审查意见',count?flag(count===2?'同版分席':'单席审查','good'):flag('未启用独立审查','warn'))}
  ${r.reviews.filter(x=>x.round===r.round).map(x=>html`<section class="box">
       <div class="line"><b>${role(x.role)}</b><code>${short(x.session)}</code></div>
       <p class="wrap">${x.report.summary}</p>
       ${x.report.rechecked.map(k=>html`<small>${k.id} · ${k.pass?'通过':'未通过'}　${k.evidence}</small>`)}
       ${digest('审查包 SHA-256',x.snapshot)}</section>`)}
  ${r.issues.length ? html`<section class="box"><h3>编号意见</h3>
    ${r.issues.map(i=>i.open && r.phase==='decision' && !r.paused ?
      checked('issues',i.id,i.id+' · '+i.severity+' · '+i.task+'　'+i.text,(i.disputed?'两席有分歧　':'')+i.evidence+' · 已整改 '+i.rounds+'/2 轮') :
      html`<p>${flag(i.open?'未解决':'已通过',i.open?'warn':'good')} ${i.id} · ${i.text}<small>${i.evidence}</small></p>`)}
    ${r.phase==='decision' && !r.paused && r.issues.some(i=>i.open) && html`
    ${!r.escalated && input('due','整改截止时间（可选）','','','datetime-local')}<div class="buttons">
    ${!r.escalated&&btn('repair','整改所选项')}${btn('recheck','专项复查')}</div>`}</section>` : ''}
  ${r.escalated && html`<p class="alert">整改已达两轮或出现新阻断，已停止整改。可接受限制、退回重拟或终止。</p>`}`
}
function results(r) {
  return html`${section('实物与证据',btn('verify','重新核验','link','shield'))}
  <div class="box list">${r.results.map((x,i)=>html`<div class="proof">
    <div class="line"><b>${x.task}</b>${btn('proof','查看记录','link','file',i)}</div>
    <p>${x.summary}</p>
    ${x.outputs.map((o,j)=>html`<button class="item file" data-act="preview" data-id="${i}:${j}">${icon('file')}<span class="grow">${o.path}<small>${o.bytes} B · SHA-256 ${short(o.sha256)}…</small>
      ${o.inherited && html`<small>沿用前任　${o.inherited.agent} · ${short(o.inherited.action)}</small>`}</span>${icon('right',14)}</button>`)}
    ${x.tests.some(t=>t.result==='未测') && flag('存在未测项','warn')}
    ${x.limitations.map(l=>html`<small class="warn-text">${l}</small>`)}</div>`)}</div>
    ${r.assistant && r.optional && article('成果摘要'+(r.summaryTarget?' · '+summaryLabel(r.summaryTarget):''),r.assistant.skipped?r.assistant.reason:r.assistant.summary)}`
}
export function runView(s) {
  const r=s.run
  const archived=s.archive.some(x=>x.run===r.id)
  const live=active(r)
  const acting=live&&!r.paused
  const busy=acting&&!r.gate&&!['approval','decision'].includes(r.phase)
  const shown=r.attempts.filter(x=>(x.kind!=='summary'||x.id===r.summaryPending) &&
    (x.observationError||['failed','uncertain','claimed'].includes(x.status)))
  const limited = r.issues.some(i=>i.open) || r.results.some(x=>x.limitations.length || x.tests.some(t=>t.result==='未测'))
  return html`<div class="line top">${btn('home','全部案卷','link','back')}<div class="actions">${status(r)}${ib('history','查看完整记录','clock')}</div></div>
    <h2>${r.title}</h2><small>${modeName(r.governance)} · ${r.mode==='native'?'原生任务':'离线演练 · 不计入考课'} · ${date(r.at)} · V${r.version}</small>
    ${track(r)}
    ${r.mandate && html`<section class="box"><div class="line"><strong>${r.manualReason?'已转本人处理':'本案委托'}</strong>
      ${live&&!r.manualReason&&btn('takeControl','接管裁定','link','pin')}</div>
      <small>${r.manualReason||('委托上限 '+r.mandate.maxWork+' 次，审查后最多两轮自动整改。')}
      ${r.approval && ' · 立项由'+r.approval.actor+'处理'}${r.delivery&&' · 交付由'+r.decisions.at(-1).actor+'处理'}</small></section>`}
    ${article('原始需求',r.goal+(r.inputs.length?'\n\n输入　'+r.inputs.map(f=>f.path).join('、'):'')+(r.knowledge?'\n\n引用　'+r.knowledge.title:''))}
    ${r.paused&&html`<p class="alert">已暂停新派工。在途会话不会被强行关闭，恢复时先核对回执。</p>`}
    ${acting&&r.gate&&html`<section class="box gate"><div class="line"><h3>${r.gate.label}</h3>${flag(r.gate.where,'warn')}</div>
      <p>已暂停新派工。可查看下方案卷，放行后按当前链路继续。</p>
      ${area('gateNote','介入记录（可选）','仅记入本案，不发送给 Bot','',2)}
      <div class="buttons">${btn('passGate','放行并继续','primary','play',r.gate.id)}</div></section>`}
    ${acting && r.phase==='repair' && html`<section class="box">
      <div class="line"><span>${r.overdue?'已超期，暂停新派工':r.due?'截止 '+date(r.due):'未设整改期限'}</span>${btn('extendForm','调整期限','link','clock')}</div></section>`}
    ${busy && html`<section class="box"><div class="line"><strong>${r.summaryPending?'成果摘要':phaseLabel[r.phase]}</strong>${btn('advance','核对进度','link','refresh')}</div>
       <p>${r.pendingCount ? r.pendingCount+' 项在途，本工作区内自动核对。' : r.tickets?.length?'请选择本次允行的动作。':'确认岗位状态后可继续推进。'}</p>
       ${r.summaryPending && html`<small>${summaryLabel(r.summaryTarget)} · ${r.pendingCount?'跳过后将继续推进，已启动的会话可能仍在运行。':'跳过后本轮不发送摘要请求。'}</small>
         ${btn('skipSummary','跳过本轮摘要','link','arrow',r.summaryPending)}`}
       ${r.phase==='review' && html`<small>本轮全部回执齐全前，审查意见保持隐藏。</small>`}
       ${r.steps.map(x=>html`<small>${role(x.role)} ${x.task} · ${x.waiting.length?'等待 '+x.waiting.join('、'):taskState(x.status)}</small>`)}
       ${r.blocked.map(b=>html`<div class="line alert"><span>${role(b.role)} · ${b.reason}</span>${btn('tab','查看八岗','link','','roles')}</div>`)}
     </section>`}
    ${busy && !r.overdue && r.tickets?.map(t=>html`<section class="box gate">
      <div class="line"><h3>${role(t.role)}${t.task?' · '+t.task:''}</h3>${btn('permit','允行此项','primary','play',t.id)}</div>
      <small>${t.agent||'原生岗位'} · ${modelName(t.model)||'按在任设置'}${t.effort?' · 思考 '+effortName(t.effort):''} · ${short(t.bot)}</small>
      <p>${t.task?r.plan.tasks.find(x=>x.id===t.task).job:
        ({plan:'读取本案需求与所选材料，编制任务书。',advice:'独立轻审原案一次，逐条提出建议。',summary:'根据任务编号、文件名和工作摘要整理成果索引。',inspect:'独立核验全部产物与测试证据。',audit:'独立复核技术路线与关键结论。'}[t.kind])}</p>
    </section>`)}
    ${shown.map(a=>html`<section class="box warnbox"><strong>${a.task || role(a.role)} · ${taskState(a.status)}</strong>
       ${a.observationError && html`<p>核对受阻，保留本次投递　${a.observationError}</p>`}
       ${a.relayError && html`<p>接力已暂停　${a.relayError}</p>`}
       <p>${a.detail || a.reason || '未确认是否已投递，不会重复发送。'}</p>${a.requestId && html`<code>${a.requestId}</code>`}
       ${acting && a.status==='failed' && (['success','failure','cancellation','cancelled'].includes(a.exit) || a.notSent) ? btn('handoff','核对后交接','', 'arrow',a.id) : ''}</section>`)}
    ${r.delivery && html`<section class="box gate"><div class="line"><h3>交付目录</h3>${ib('copyPath','复制目录路径','copy')}</div>
      <code class="selectable">${s.root}/${r.delivery.dest}/files</code>
      <div class="buttons">${btn('folder','打开目录','primary','folder')}
      ${r.delivery.summary&&btn('summary','交付说明','','file')}</div><div class="buttons">
      ${archived ? flag('已入藏','good') : btn('archive','授权入藏','primary','library')}${btn('history','查看记录','', 'clock')}</div></section>`}
    ${r.latest && digest('快照 SHA-256',r.latest.sha256)}
    ${r.phase==='approval' && r.plan && planCard(r)}
    ${r.phase==='approval' && acting && !r.auto && approvalCard(r)}
    ${['decision','delivered'].includes(r.phase)&&reviewCards(r)}
    ${r.results.length>0 && results(r)}
    ${r.phase==='decision' && acting && !r.auto && html`<section class="box gate"><h3>裁定交付</h3>
      ${limited && checked('acceptLimits','yes','接受已列明的限制与未决事项')}
      ${area('decisionNote','裁定说明（可选）','记录本次交付边界','',2)}
      <div class="buttons">${btn('deliver','确认交付','primary','check')}${btn('redesign','退回重拟')}</div></section>`}
    ${r.plan && r.phase!=='approval' && planCard(r)}
    ${r.approval && digest('立项 SHA-256',r.approval.hash)}
    ${r.relay?.length>0&&html`<small>已授权建设接力　${r.relay.join('、')}</small>`}
    <div class="buttons lower">${live&&btn(r.paused?'resume':'pause',r.paused?'恢复':'暂停派工','',r.paused?'play':'pause')}
      ${live && btn('stop','终止','danger-link')}${!live && r.hasPending && btn('advance','核对迟到回执')}
      ${btn('history','记录','link','clock')}${btn('home','返回案牍','link','back')}</div>`
}
export const taskState = key=>({new:'待派工',claimed:'待对账',sent:'等待回执',done:'已核验',failed:'未通过',uncertain:'投递待核',handoff:'待交接',skipped:'已跳过'})[key]||key
