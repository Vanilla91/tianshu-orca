import { ASSIST, offices, one, need, now, uid, roster, event, hash } from './contracts.mjs'
import { gatewayAgent, gatewayModel } from './identity.mjs'
import { occupant } from './topology.mjs'

// Workspace Bots use the owner's installed Orca agents. Their identity, like
// a native Bot's, outlives model changes. They never impersonate a global Bot.
export const projectSeat = seat=>seat?.source==='project'
const idPattern=/^ts-[a-f0-9]{20}$/
const localSetting=v=>typeof v==='string' && v.length>0 && v.length<=512 && !v.startsWith('-') &&
  !/[\0-\x1f]/.test(v) && !/^(?:auto|default)$/i.test(v)

export function combineRoster(native,db) {
  return native.map(seat=>{
    const role=seat.role
    const item=db.workspaceBots?.[role]
    if(!item) return seat
    need(item.role===role && idPattern.test(item.id) && item.id===db.pins[role] &&
      localSetting(item.agent) && (item.model===null || localSetting(item.model)) &&
      (item.effort===null || (item.model && localSetting(item.effort))),'项目 Bot 身份或配置不一致')
    const row=roster([{...item,name:role,paused:false}],db.pins,db.holds).find(x=>x.role===role)
    if(item.agent===gatewayAgent.id) {
      need(role===ASSIST && item.model===gatewayModel.id,'本地网关的岗位或型号不符')
      row.gatewayOnly=true
      // v1.2 stored this separate preference outside the project Bot.
      row.effort=item.effort || db.summaryEffort || null
    }
    // "身份变更" means there is exactly one local entry with an ID other
    // than our project pin. A switch always requires its own owner action.
    const candidate=seat.status==='身份变更'?{id:seat.id,agent:seat.agent}:null
    return {...row,source:'project',registeredAt:item.registeredAt,candidate}
  })
}

export async function saveBot(native,db,body) {
  const role=one(body.role,offices.map(x=>x.role),'岗位')
  const existing=db.workspaceBots?.[role]
  const agent=body.agent
  let model=body.model||'', effort=body.effort||''
  need(typeof model==='string' && typeof effort==='string','请检查型号与思考深度')
  need(localSetting(agent) && (model || existing && agent===existing.agent && effort),'请选择接入方式和型号')
  let directory
  if(agent===gatewayAgent.id) {
    need(role===ASSIST && occupant(db.topology,ASSIST)===role,'本机网关只能担任成果摘要，请先恢复该岗职责')
    directory=[gatewayModel]
  } else {
    try { directory=await native.catalog(agent) }
    catch(error) {
      if(model!=='default' || !['model_catalog_unavailable','capability_unsupported'].includes(error.code)) throw error
      one(agent,(await native.agents()).map(x=>x.id),'Agent')
      directory=[]
    }
  }
  if(model==='default') model=directory.find(m=>m.isDefault)?.id||null
  else if(!model) model=existing.model
  const spec=directory.find(m=>m.id===model)
  need(!model || spec && localSetting(model),'型号不可用，请刷新模型目录')
  const current=(await native.roster(db)).find(s=>s.role===role)
  need(current && !db.holds[role] && body.bot===current.id && (body.previousPin??null)===current.pinned &&
    (existing ? projectSeat(current) && current.available && current.id===existing.id : current.status==='空缺'),
    '岗位身份已变化，请刷新名册。已有原生 Bot 时请直接绑定')
  if(existing) need(body.expected && ['agent','model','effort'].every(k=>body.expected[k]===current[k]),
    '项目 Bot 设置已变化，请刷新名册')
  if(effort==='default') effort=null
  else if(!effort) effort=existing?.agent===agent && existing.model===model ? current.effort:null
  need(effort===null || spec && localSetting(effort) && spec.efforts.some(x=>x.value===effort),'该型号不支持所选思考深度')
  if(role===ASSIST) delete db.summaryEffort
  const at=now(), id=existing?.id||'ts-'+uid()
  const bot={role,id,agent,model,effort,registeredAt:existing?.registeredAt||at}
  db.workspaceBots??={}
  db.workspaceBots[role]=bot
  db.pins[role]=id
  db.appointments.push({...bot,at,source:existing?'project.set':'project.create',previous:current.pinned})
  event(db,null,existing?'更新项目 Bot':'注册项目 Bot',role+' · '+id+' · '+agent+' · '+(model||'默认型号'))
}

export async function adoptNative(native,db,body) {
  const role=one(body.role,offices.map(x=>x.role),'岗位')
  const row=(await native.roster(db)).find(s=>s.role===role)
  need(projectSeat(row) && row.available && row.id===body.bot && row.candidate?.id && row.candidate.id===body.candidate,
    '同名原生 Bot 已变化，请刷新名册')
  const {id,agent}=row.candidate
  const next=(await native.roster({...db,workspaceBots:{...db.workspaceBots,[role]:null},
    pins:{...db.pins,[role]:id}})).find(s=>s.role===role)
  need(next?.available && next.id===id && next.agent===agent,'原生 Bot 不可用')
  delete db.workspaceBots[role]
  if(role===ASSIST) delete db.summaryEffort
  db.pins[role]=id
  db.appointments.push({role,id,agent,at:now(),source:'adopt',previous:row.id})
  event(db,null,'切换为原生 Bot',role+' · '+id)
}

const local=['--environment','local']
const safeId=id=>typeof id==='string' && /^[a-zA-Z0-9][\w:.@/-]{0,260}$/.test(id)
const address=id=>'orca_session_id:'+id
// No prompt on launch. Check the actual chat and persist its ID before
// submitting work. A terminal fallback never receives any task material.
export async function sendProject(call,p,a) {
  let session,text
  try {
    need(idPattern.test(a.bot) && a.agent!==gatewayAgent.id && localSetting(a.agent) && (!a.model || localSetting(a.model)) &&
      (!a.effort || a.model && localSetting(a.effort)),'项目 Bot 配置不可用')
    text=p.fs.checked(a.prompt).toString('utf8')
    const args=['agent','launch',...local,'--agent',a.agent,'--surface','chat','--worktree','id:'+p.workspaceId]
    if(a.model) args.push('--model',a.model)
    if(a.effort) args.push('--effort',a.effort)
    const {outcome,worktreeId}=await call(args,40000)
    session=outcome?.sessionId
    need(worktreeId===p.workspaceId && outcome?.kind==='structured' && safeId(session),
      '此 Agent 无法在本工作区打开 Orca 聊天，请换用支持聊天的模型')
    need(!p.db.runs.some(r=>r.attempts.some(x=>x.session===session)) &&
      !await p.storage.get('tianshu.chat.'+hash(session)),'Orca 返回了已有会话，尚未投递')
    a.session=session
    await p.save()
  } catch(error) { throw Object.assign(error,{notSent:true}) }
  const result=await call(['agent','send',address(session),...local,'--text',text],30000)
  const r=result?.receipt
  need(result?.status==='accepted' && r?.kind==='chat' && r.orcaSessionId===session &&
    r.chat?.sessionId===session && safeId(r.requestId) && safeId(r.chat?.operationId),'未核实会话收件回执，禁止重投')
  return {session,messageId:r.chat.operationId,requestId:r.requestId}
}

export async function observeProject(call,a,settled) {
  const session=a.session, bot=a.bot
  if(!safeId(session) || !safeId(a.requestId)) return {state:'unknown'}
  const wait=await call(['agent','wait',a.requestId,...local,'--timeout','1'])
  need(wait?.requestId===a.requestId && (!wait.orcaSessionId || wait.orcaSessionId===session),'投递与等待回执不一致')
  if(wait.status==='timed_out') return {state:'waiting',session,bot}
  need(wait.status==='done' && wait.turn==='own' && wait.orcaSessionId===session,'未能确认独立会话结束，请核对 Orca 会话')
  if(wait.outcome!=='success') return settled(a,{session,bot},wait.outcome,'')
  const r=await call(['agent','read',address(session),...local,'--limit','12'])
  need(r?.kind==='chat' && r.source==='chat' && r.orcaSessionId===session &&
    (!r.agent || r.agent===a.agent) && Array.isArray(r.entries),'会话归属与项目 Bot 不一致')
  if(r.state!=='done') return {state:'waiting',session,bot}
  const last=r.entries.findLast(x=>x.kind==='message')
  return settled(a,{session,bot},wait.outcome,
    last?.role==='assistant' && !last.shortened ? String(last.text||'') : '')
}
