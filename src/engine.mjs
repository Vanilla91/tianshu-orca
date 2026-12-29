import {
  COUNSEL, ASSIST, AUDIT, INSPECT, SPECIAL, constructionRelay, canExecute, offices, need, event, now, uid, hash,
  str, list, uniq, one, exact, revise, adviceOf, approvalFor, frozen, specification, reviewOf, pretty,
  actorFor, confirmedExit, quotaExit, integer
} from './contracts.mjs'
import { collect, snapshot, checkSnapshot, deliver, verifyResult, saveCheckpoint, retainDrafts, checkpointFiles, verifyRecords, decisionRecord } from './vault.mjs'
import { executionReport, inspectPacket, makeAttempt, openResponse, practice, bridgeGoal, summarySource } from './packets.mjs'
import { Native, summarize } from './orca.mjs'
import { summaryTarget } from './identity.mjs'
import { occupant, on, canRelay, isDefault, validateTopology, automaticPhases } from './topology.mjs'
import { flowOf, phaseAuto, subjectOf, activeReviews, verifyRoute, routedPlan, nextMove } from './routing.mjs'

export const openAttempt = a => ['claimed','sent','uncertain'].includes(a.status)
const reviewing = a => ['inspect','audit'].includes(a.kind)
const jobs = a => ['work','repair'].includes(a.kind)
const practiceRoster = offices.map(o=>({...o,available:true,status:'演练',id:'practice-' + o.role,agent:'演练'}))
const lastFor = (run,key) => run.attempts.findLast(a=>a.key === key)
export const overdue = run=>run.phase==='repair' && !!run.due && Date.parse(run.due)<=Date.now()
export function deadline(value) {
  need(typeof value==='string' && Number.isFinite(Date.parse(value)) && Date.parse(value)>Date.now(),'请填写未来的整改截止时间')
  return new Date(value).toISOString()
}
const stepKey = (run,s) => [run.version,run.round,s.kind,s.task || '-'].join('.')
function executionCount(run) { return run.attempts.filter(a=>jobs(a) && !a.notSent).length }

export function create(project, { goal, title, mode, inputs = [], optional = false, summaryTarget:target, knowledge, redesign,
    governance='wise', delegate=false, maxWork=8 }) {
  one(mode,['practice','native'],'运行模式')
  one(governance,['wise','sage','foolish'],'治道')
  const demo = mode === 'practice'
  const tree=project.db.topology && validateTopology(project.db.topology)
  const auto=automaticPhases(tree,governance)
  need(demo || !auto.length || delegate===true,'当前机构含自动裁定，请确认本案的委托范围')
  if (demo) { title='造桥 · 沙盘演练'; goal=bridgeGoal; inputs=[]; optional=false; knowledge=null }
  const run = { id:uid(), scope:project.scope, mode, governance, title:str(title || goal?.trim().slice(0,32),'案名',80),
    goal:str(goal,'需求',12000), at:now(), phase:'plan', paused:false, version:1, round:0,
    original:null, plan:null, advice:null, accepted:[], approval:null, optional:optional===true, assistant:null,
    attempts:[], results:[], snapshots:[], reviews:[], issues:[], selected:[], decisions:[], blocked:[],
    delivery:null, knowledge:knowledge || null, redesign:redesign || null }
  if(!isDefault(tree)) {
    run.topology=tree
    run.topologyHash=hash(tree)
    run.passed=[]
    if(!on(tree,ASSIST)) run.optional=false
  }
  if(run.optional && target) {
    need(target.role===occupant(tree,ASSIST),'摘要承办岗已变化，请核对机构设置')
    run.summaryTarget=target
  }
  if(auto.length && run.topology) need(maxWork>=flowOf(run).teams.length,'委托上限不能少于串行执行组数')
  run.inputs = project.inputFiles(run,inputs)
  if(auto.length) {
    run.mandate={at:run.at, maxWork:integer(maxWork,'委托执行上限',1,20), maxRounds:2, parallel:2,
      scope:run.scope,run:run.id,mode,subject:subjectOf(run),...(run.topology?{auto}:{})}
  }
  project.db.runs.unshift(run)
  event(project.db,run,'新建',demo ? '离线造桥演练' : '原始需求已封入本案')
  if(run.topology) event(project.db,run,'锁定机构链路',run.topologyHash)
  if(run.mandate) event(project.db,run,demo?'沙盘托管':'仅本案委托',hash(run.mandate))
  return run
}

export function choose(project, run, selected, current, relay=[], automatic=false) {
  need(run.phase === 'approval' && !run.paused && current === hash(run.original),'原案已变动或不处于选批阶段')
  need(!automatic || phaseAuto(run),'本案要求本人立项')
  verifyRecords(project,run)
  const plan = revise(run,selected)
  const chain=uniq(list(relay,'建设接力任务'),'建设接力任务')
  need(chain.every(id=>plan.tasks.some(t=>t.id===id && t.role===SPECIAL)),'只可为本案的攻坚任务批准建设接力')
  if(chain.length) {
    need(canRelay(run.topology),'建设接力须三席执行岗均激活并保留原职责')
    need(run.mode==='native','演练未启用建设接力')
    need(plan.budget>=plan.tasks.length+2*chain.length,'执行上限须为每条建设接力额外预留两次，当前可不勾选')
    run.relay=[...chain]
  }
  run.accepted = [...selected]
  run.plan = plan
  run.version = selected.length ? 2 : 1
  run.approval = { actor:actorFor(run,automatic), at:now(), hash:approvalFor(run) }
  if(automatic) run.approval.delegated=true
  const folder=project.dir(run)+'/plan/'+run.approval.hash.slice(0,16)+'/'
  const spec = project.fs.put(folder+'approved.md',specification(run))
  const record = decisionRecord(project,folder+'approved.json','approval',{plan:run.plan,original:run.original,advice:run.advice,
    selected,relay:run.relay||[],approval:run.approval,inputs:run.inputs,knowledge:run.knowledge,
    governance:run.governance||'wise',mandate:run.mandate||null,redesign:run.redesign,spec,
    ...(run.topology?{topology:run.topology}:{}),...(run.summaryTarget?{summaryTarget:run.summaryTarget}:{})})
  run.planRecord = record
  run.phase = 'work'
  event(project.db,run,'立项冻结',run.approval.hash)
}

function seal(project, run) {
  verifyRecords(project,run)
  const snap = snapshot(project,run)
  run.snapshots.push(snap)
  run.phase = 'review'
  run.reviewRoles = activeReviews(run)
  event(project.db,run,'封存',snap.record.sha256)
}
function reveal(project,run) {
  verifyRecords(project,run)
  const reports = run.reviews.filter(r=>r.round === run.round)
  need(run.reviewRoles.every(role=>reports.some(r=>r.role === role)),'审查尚未齐全')
  const fresh = reports.flatMap(r=>r.report.findings)
  for (const id of run.selected) {
    const issue = run.issues.find(i=>i.id === id)
    const checks = reports.map(r=>r.report.rechecked.find(x=>x.id === id))
    issue.open = !checks.every(c=>c?.pass)
    issue.disputed = checks.some(c=>c.pass) && checks.some(c=>!c.pass)
  }
  run.issues.push(...fresh)
  run.escalated = run.issues.some(x=>x.open && x.rounds >= 2) ||
    (run.round > 0 && fresh.some(x=>x.severity === '阻断'))
  run.phase = 'decision'
  event(project.db,run,run.escalated ? '停下待裁' : '呈交裁定', '本轮 ' + reports.length + ' 份独立审查，新增 ' + fresh.length + ' 项意见')
}
export function decide(project,run,action,body,automatic=false) {
  need(run.phase === 'decision' && !run.paused,'当前无法裁定')
  need(!automatic || phaseAuto(run),'本案要求本人裁定')
  verifyRecords(project,run)
  const snap = checkSnapshot(project,run)
  need(body.snapshot === snap.record.sha256, '所见快照已过期，请重新核对')
  const open = run.issues.filter(i=>i.open)
  const actor = actorFor(run,automatic)
  const record = { action, actor, snapshot:body.snapshot, at:now(), round:run.round }
  if(automatic) record.delegated=true
  if (action === 'deliver') {
    const limited = open.length || run.results.some(r=>r.report.limitations.length ||
      r.report.tests.some(t=>t.result!=='通过'))
    if (limited) need(body.acceptLimits === true,'尚有未决意见或未测项，请明确接受限制')
    record.limits = open.map(i=>i.id)
    record.acceptLimits = !!body.acceptLimits
    record.note = String(body.note || '').slice(0,1500)
    run.delivery = deliver(project,run,record)
    run.phase = 'delivered'
  } else {
    one(action,['repair','recheck'],'裁定')
    const ids = uniq(list(body.ids,'所选意见',40,1),'意见编号')
    const selected = ids.map(id=>open.find(i=>i.id===id))
    need(selected.every(Boolean),'请选择本案尚未解决的意见')
    if (action === 'repair') {
      need(!run.escalated && selected.every(i=>i.rounds < 2),'已触及整改上限或出现新阻断，请裁定或重新设计')
      need(executionCount(run) + new Set(selected.map(i=>i.task)).size <= run.plan.budget,'执行上限不足，需重新立项')
      run.due=body.due ? deadline(body.due) : null
      record.due=run.due
      for (const i of selected) i.rounds++
    }
    record.ids = [...ids]
    run.selected = [...ids]
    run.round++
    if (action === 'repair') {
      run.phase = 'repair'
      if(run.assistant) {
        run.pastIndexes??=[]
        run.pastIndexes.push({round:run.round-1,...run.assistant})
        run.assistant=null
      }
    }
    else {
      seal(project,run)
    }
  }
  run.decisions.push(record)
  event(project.db,run,({repair:'指定整改',deliver:'裁定交付',recheck:'专项复查'})[action],record.ids?.join('、') || snap.record.sha256)
}

function checkMandate(run) {
  const m=run.mandate
  need(m && m.scope===run.scope && m.run===run.id && m.mode===run.mode && m.at===run.at &&
    m.subject===subjectOf(run) && m.maxRounds===2 && m.parallel===2,
    '委托与当前案件不一致')
  integer(m.maxWork,'委托执行上限',1,20)
  return m
}

// Delegation applies only to this request. It never signs for a person, archives,
// appoints, transfers to another model, or writes over project files.
function applyMandate(p,run) {
  const m=checkMandate(run)
  const stop=reason=>{
    run.manualReason=reason
    event(p.db,run,'转本人处理',reason)
  }
  if(run.phase==='approval') {
    if(run.original.budget>m.maxWork || run.original.parallel>m.parallel)
      return stop('中书所拟执行上限或并发超出本案委托')
    const all=run.advice.items.map(i=>i.id)
    try { revise(run,all) } catch { return stop('建议合并后超出任务书限制') }
    choose(p,run,all,hash(run.original),[],true)
    return
  }
  if(executionCount(run)>m.maxWork) return stop('执行次数已超过本案自动裁定上限')
  const snapshot=run.snapshots.at(-1).record.sha256
  const open=run.issues.filter(x=>x.open)
  if(open.length) {
    if(run.escalated || run.round>=m.maxRounds || open.length>40 ||
       executionCount(run)+new Set(open.map(i=>i.task)).size>Math.min(run.plan.budget,m.maxWork))
      return stop('未决意见已达到委托边界，暂停自动处理')
    decide(p,run,'repair',{snapshot,ids:open.map(x=>x.id)},true)
  } else {
    if(run.mode==='native' && run.results.some(x=>x.report.limitations.length ||
      x.report.tests.some(t=>t.result!=='通过'))) return stop('成果含未测项或限制，须本人判断')
    decide(p,run,'deliver',{snapshot,acceptLimits:run.mode==='practice',note:'委托规则生成，仅限本案交付目录。'},true)
  }
}

function ticketFor(run,step,seat) {
  const {key,role,task,kind}=step
  const target={key,role,task:task||null,kind,bot:seat.id,agent:seat.agent,model:seat.model||null,effort:seat.effort||null}
  return {...target,id:hash([run.id,run.scope,run.phase,run.approval?.hash||null,step.checkpoint||null,target])}
}

// A skip is scoped to this exact round and attempt. It does not cancel an
// existing Orca conversation or authorize another model to receive material.
export function pendingSummary(run) {
  if(run.phase!=='review' || !run.summaryTarget || run.assistant || !nextMove(run,nextSteps(run)).summary) return null
  const a=lastFor(run,stepKey(run,{kind:'summary'}))
  return a && openAttempt(a) ? a.id : run.tickets?.find(t=>t.kind==='summary')?.id || null
}
function omitSummary(p,run,reason) {
  run.assistant={skipped:true,reason}
  run.tickets=[]
  event(p.db,run,'跳过可选摘要',reason)
}
export function skipSummary(p,run,token) {
  need(!run.paused && token && token===pendingSummary(run),'本轮摘要已结束或派工已变化')
  const a=run.attempts.find(x=>x.id===token)
  if(a) {
    a.status='skipped'
    a.detail='本人选择不等待此摘要，保留派工记录'
  }
  omitSummary(p,run,a?'已跳过本轮摘要，原会话可能仍在运行':'本人跳过本轮摘要，未派工')
}

export function nextSteps(run) {
  let steps = []
  const flow=flowOf(run)
  if (run.phase === 'plan') steps = [{slot:flow.plan.at(-1)[0],role:flow.planner,kind:'plan'}]
  if (run.phase === 'advice' && flow.adviser) steps = [{slot:COUNSEL,role:flow.adviser,kind:'advice'}]
  if (run.phase === 'review') steps = flow.reviewers.map(slot=>({slot,role:occupant(run.topology,slot),
    kind:slot===INSPECT?'inspect':'audit'})).filter(s=>run.reviewRoles.includes(s.role))
  if (['work','repair'].includes(run.phase)) {
    const ids = new Set(run.issues.filter(i=>run.selected.includes(i.id)).map(i=>i.task))
    const tasks = run.plan.tasks.filter(t=>run.phase === 'work' || ids.has(t.id))
    steps = tasks.map(t=>({slot:t.role,role:occupant(run.topology,t.role),kind:run.phase,task:t.id, dependencies:t.deps.filter(d=>tasks.some(x=>x.id===d))}))
  }
  return steps.map(s=>{
    const key = stepKey(run,s)
    const last = lastFor(run,key)
    const waiting = (s.dependencies || []).filter(d=>lastFor(run,stepKey(run,{kind:s.kind,task:d}))?.status !== 'done')
    return {...s,role:last?.handoff?.nextRole || last?.role || s.role,key,waiting,status:last?.status || 'new',checkpoint:last?.handoff || null}
  })
}

export class Engine {
  constructor(project,native = new Native(),optional = summarize) {
    this.p = project
    this.native = native
    this.optional = optional
  }
  async seats(run) {
    if (run.mode === 'practice') return practiceRoster
    const rows = await this.native.roster(this.p.db)
    for (const r of rows) {
      if (!this.p.db.pins[r.role] && r.available) {
        this.p.db.pins[r.role] = r.id
        event(this.p.db,run,'核对原生岗位', r.role + ' · ' + r.id)
      }
    }
    return rows
  }
  async step(run,s,seat) {
    const p = this.p
    const real = run.mode === 'native'
    verifyRecords(p,run)
    if (jobs(s) || reviewing(s)) {
      frozen(run)
      p.fs.checked(run.planRecord)
      if (jobs(s)) {
        const task = run.plan.tasks.find(t=>t.id === s.task)
        need(canExecute(run,task,s.role,s.checkpoint) && !s.waiting.length,'派工与依赖不一致')
        need(executionCount(run) < run.plan.budget,'执行次数已用完')
        task.deps.forEach(id=>verifyResult(p,run,id))
      }
    }
    const mailbox = real && seat.source!=='project' ? await this.native.mailbox(p) : null
    const a = makeAttempt(p,run,s,seat,mailbox?.handle || null)
    if (real) a.before = p.inventory()
    run.attempts.push(a)
    event(p.db,run,'登记派工意图',a.key + ' · ' + a.id)
    await p.save()
    if (!real) {
      const obs = practice(p,run,a)
      this.settle(run,a,obs)
    } else {
      try {
        const result = await this.native.send(p,a)
        Object.assign(a,result,{status:'sent'})
        event(p.db,run,'消息已送达',a.key + ' · ' + a.messageId)
      } catch (e) {
        a.status = e.notSent ? 'failed' : 'uncertain'
        a.notSent = !!e.notSent
        a.reason = 'transport'
        a.detail = String(e.message).slice(0,500)
        a.requestId = e.requestId || null
        event(p.db,run,a.notSent ? '投递前拒绝' : '等待对账',a.id + ' · ' + a.detail)
      }
    }
    await p.save()
  }
  settle(run,a,obs) {
    const p = this.p
    need(openAttempt(a),'该项已结算')
    need(a.run === run.id && a.scope === run.scope && run.scope === p.scope && a.round === run.round,'跨案或过期回执')
    need(obs.bot === a.bot && obs.session && (!a.session || obs.session === a.session),'派工身份不符')
    need(!p.db.runs.some(r=>r.attempts.some(x=>x.id !== a.id && x.session === obs.session)), '会话已被其他动作使用')
    a.session = obs.session
    a.ended = Number.isFinite(obs.settledAt) && obs.settledAt>=Date.parse(a.at) && obs.settledAt<=Date.now()+10000 ?
      new Date(obs.settledAt).toISOString() : now()
    a.exit = obs.outcome || 'unknown'
    try {
      if (obs.state === 'failed') {
        a.reason = obs.reason
        if(obs.quotaSource) a.quotaSource=obs.quotaSource
        a.failure = p.put(run,'receipts/'+a.id+'.failure.json',pretty({action:a.id,bot:a.bot,
          session:a.session,exit:a.exit,reason:obs.reason,quotaSource:a.quotaSource||null,detail:obs.detail}))
        throw new Error(obs.detail)
      }
      if (run.mode === 'native') {
        a.after = p.inventory()
        need(a.before.sha256 === a.after.sha256,'项目目录有其他变动，请核对后再交接')
      }
      const result = openResponse(p,a,obs)
      if (a.kind === 'plan') {
        const plan = routedPlan(result,run)
        p.put(run,'plan/original.json',pretty(plan))
        run.original = plan
        run.phase = 'advice'
      } else if (a.kind === 'advice') {
        run.advice = adviceOf(result,run.original)
        run.phase = 'approval'
      } else if (a.kind==='summary') {
        frozen(run)
        const target=run.summaryTarget
        need(target && target.role===a.role && target.bot===a.bot && target.agent===a.agent &&
          target.model===a.model && target.effort===a.effort && target.route===(a.transport||'native'),'摘要身份与授权不符')
        const sourceHash=hash(summarySource(run))
        need(sourceHash===hash(p.fs.json(a.request.file).material.index),'成果摘要材料已变化')
        exact(result,['summary'],'成果摘要')
        run.assistant={skipped:false,attempt:a.id,summary:str(result.summary,'成果摘要',4000),sourceHash,at:now()}
      } else if (jobs(a)) {
        frozen(run)
        const report = executionReport(result)
        a.usage=report.usage
        const proof = collect(p,run,a,report)
        const index = run.results.findIndex(r=>r.task===a.task)
        if (index < 0) run.results.push(proof)
        else run.results[index] = proof
        a.proof = proof.record
      } else {
        frozen(run)
        need(a.snapshot === checkSnapshot(p,run).record.sha256,'审查对象已变化')
        const report = reviewOf(result,run,a.role,a.kind==='inspect'?INSPECT:AUDIT)
        const prior = run.reviews.filter(r=>r.round === a.round)
        need(prior.every(r=>r.role !== a.role && r.bot !== a.bot && r.session !== a.session &&
          r.snapshot === a.snapshot && r.input === a.input && r.rawHash !== hash(result)),
          '两席必须同版、异岗、异会话，不能复用一份意见')
        run.reviews.push({role:a.role,kind:a.kind,bot:a.bot,session:a.session,round:a.round,input:a.input,
          snapshot:a.snapshot,rawHash:hash(result),report,record:a.response})
      }
      a.status = 'done'
      event(p.db,run,'核验完成',a.key + ' · ' + a.response.sha256)
    } catch (e) {
      a.status = 'failed'
      a.reason ||= 'validation'
      a.detail = String(e.message).slice(0,800)
      event(p.db,run, '未通过核验', a.key + ' · ' + a.detail)
    }
  }
  async reconcile(run) {
    const p = this.p
    let changed = false
    for (const a of run.attempts.filter(openAttempt)) {
      if (run.mode === 'practice') {
        this.settle(run,a,practice(p,run,a))
        changed = true
        continue
      }
      let obs
      try {
        obs = await this.native.observe(a)
      } catch (error) {
        const message=String(error.message||'无法读取会话').slice(0,300)
        if (a.observationError!==message) {
          a.observationError=message
          event(p.db,run,'等待会话恢复',a.key)
          changed=true
        }
        continue
      }
      if (a.observationError) { delete a.observationError; changed=true }
      if (obs.recovered && !a.messageId) {
        Object.assign(a,obs.recovered,{status:'sent'})
        changed = true
      }
      if (obs.session) {
        need(obs.bot === a.bot && (!a.session || a.session === obs.session),'来源与派工不一致')
        const key = 'tianshu.chat.' + hash(obs.session)
        const prior = await p.storage.get(key)
        need(!prior || prior === a.id,'该原生会话已绑定其他项目或任务')
        if (!prior) await p.storage.set(key,a.id)
        if (a.session !== obs.session) { a.session=obs.session; changed=true }
      }
      if (['failed','ready'].includes(obs.state)) {
        if (run.paused || run.phase === 'stopped') {
          if (!a.late) {
            a.late = {at:now(), state:obs.state, sha256:obs.sha256 || null}
            event(p.db,run,'迟到回执，未结算',a.key)
            changed = true
          }
        } else { this.settle(run,a,obs); changed=true }
      }
    }
    if (changed) await p.save()
  }
  async summarize(run,permit) {
    const p=this.p
    frozen(run)
    const skip=async reason=>{
      omitSummary(p,run,reason)
      await p.save()
    }
    if(!run.optional || run.mode!=='native' || !on(run.topology,ASSIST)) return skip('本案未启用成果摘要')
    // A v1.2 checkbox authorized loopback only, never a new Agent or model.
    if(!run.summaryTarget) return skip('旧案没有指定摘要模型，未发送材料')
    const role=occupant(run.topology,ASSIST)
    const step={kind:'summary',role,slot:ASSIST,key:stepKey(run,{kind:'summary'})}
    const prior=lastFor(run,step.key)
    if(prior) {
      if(openAttempt(prior)) return
      need(prior.status==='failed','摘要回执与案卷不一致')
      return skip('本轮摘要未完成，未改派其他模型。详情见派工记录。')
    }
    checkSnapshot(p,run)
    let seat
    try { seat=(await this.seats(run)).find(s=>s.role===role) }
    catch { return skip('无法核对摘要岗位，未派工') }
    if(!seat?.available || hash(summaryTarget(seat))!==hash(run.summaryTarget))
      return skip('摘要岗位、型号或深度已变化，未发送材料')
    if(run.governance==='sage') {
      const ticket=ticketFor(run,step,seat)
      if(permit!==ticket.id) {
        if(run.tickets?.[0]?.id!==ticket.id) { run.tickets=[ticket]; await p.save() }
        return
      }
      event(p.db,run,'逐项允行',ticket.key+' · '+ticket.id)
      run.tickets=[]
    }
    if(run.summaryTarget.route==='gateway') {
      run.assistant={skipped:true,reason:'网关状态未确认，恢复时不重复请求'}
      await p.save()
      try { run.assistant=await this.optional(summarySource(run),seat.effort) }
      catch { return skip('本机网关未完成摘要，未改派其他模型') }
      event(p.db,run,run.assistant.skipped?'跳过可选摘要':'网关摘要完成',run.assistant.reason||run.assistant.sourceHash)
      await p.save()
      return
    }
    try { await this.step(run,step,seat) }
    catch(error) {
      if(lastFor(run,step.key)) throw error
      return skip('摘要派工准备未完成，未改派其他模型')
    }
    if(lastFor(run,step.key).status==='failed') return skip('摘要投递前被拒绝，未改派其他模型')
  }
  async advance(run,permit=null) {
    const p = this.p
    need(run.scope === p.scope,'工作区不符')
    verifyRoute(run)
    await this.reconcile(run)
    if (run.paused || ['stopped','delivered'].includes(run.phase)) return
    if(run.mandate || run.governance==='foolish') checkMandate(run)
    if (run.relay?.length && canRelay(run.topology) && !overdue(run) && ['work','repair'].includes(run.phase)) {
      for (const s of nextSteps(run).filter(x=>x.status==='failed' && run.relay.includes(x.task))) {
        const a=lastFor(run,s.key)
        if (!quotaExit(a) || executionCount(run)>=run.plan.budget) continue
        const next=constructionRelay[constructionRelay.indexOf(a.role)+1]
        if (!next || !constructionRelay.includes(a.role)) continue
        // A quota report is insufficient. Recheck the exact session and its workspace
        // before moving the same task to the pre-authorized next seat.
        let files
        try {
          const confirm=await this.native.observe(a)
          need(confirm.session===a.session && confirm.bot===a.bot && confirm.state==='failed' &&
            confirm.reason==='quota' && confirm.outcome===a.exit && confirm.quotaSource===a.quotaSource,
            '尚不能确认同一前任已耗尽且退出')
          const original=JSON.parse(p.fs.checked(a.failure))
          need(original.detail===confirm.detail && p.inventory().sha256===a.before.sha256,'原始耗尽凭证或工作区有变动')
          frozen(run)
          inspectPacket(p,a)
          for (const prior of a.checkpoint?.files||[]) {
            p.fs.checked(prior)
            p.fs.checked({...prior,file:a.folder+'/out/'+prior.path})
          }
          const specs=run.plan.tasks.find(t=>t.id===a.task).files
          files=checkpointFiles(p,run,a).filter(file=>{
            const spec=specs.find(s=>s.path===file.path)
            return spec.format==='json'||spec.contains.length||a.checkpoint?.files?.some(x=>x.path===file.path)
          })
        } catch(error) {
          const why=String(error.message).slice(0,300)
          if(a.relayError!==why) {
            a.relayError=why
            event(p.db,run,'建设接力暂缓',a.key+' · '+why)
            await p.save()
          }
          continue
        }
        delete a.relayError
        const keep=files.map(x=>x.path+'|'+x.sha256)
        const remaining=run.plan.tasks.find(t=>t.id===a.task).files.filter(x=>!files.some(f=>f.path===x.path))
        a.handoff={previous:a.id,reason:'quota',nextRole:next,files:saveCheckpoint(p,run,a,keep),drafts:retainDrafts(p,run,a,files),
          remaining:'仅补足未交付文件并复核全项。未交付文件　'+(remaining.map(x=>x.path).join('、')||'无，仍须核验')}
        a.status='handoff'
        event(p.db,run,'建设接力已核对退出',a.task+' · '+a.role+' → '+next+' · 沿用 '+files.length+' 项，另附草稿 '+a.handoff.drafts.length+' 份')
        await p.save()
      }
    }
    for (let turns=0;turns<80;turns++) {
      if(phaseAuto(run) && ['approval','decision'].includes(run.phase)) {
        applyMandate(p,run)
        await p.save()
        if(run.manualReason || run.phase==='delivered') return
        continue
      }
      if(['approval','decision'].includes(run.phase)) return
      const steps = nextSteps(run)
      const move=nextMove(run,steps)
      if(move.gate) {
        if(run.tickets?.length || run.blocked.length) {
          run.tickets=[]
          run.blocked=[]
          await p.save()
        }
        return
      }
      if(move.summary) {
        await this.summarize(run,permit)
        if(!run.assistant) return
        permit=null
        continue
      }
      if(move.complete || (steps.length && steps.every(s=>s.status === 'done'))) {
        if (run.phase === 'advice' && !steps.length) {
          run.advice={summary:'本案未启用轻审。',items:[]}
          run.phase='approval'
          event(p.db,run,'跳过轻审','机构设置未激活轻审岗')
        } else if (run.phase === 'review') reveal(p,run)
        else if (['work','repair'].includes(run.phase)) {
          frozen(run)
          if(!on(run.topology,ASSIST)) run.assistant={skipped:true,reason:'机构设置未激活成果摘要'}
          seal(p,run)
        } else throw new Error('阶段记录异常')
        run.blocked = []
        run.tickets=[]
        await p.save()
        continue
      }
      const available = move.batch.filter(s=>['new','handoff'].includes(s.status) && !s.waiting.length)
      const limit = ['work','repair'].includes(run.phase) ? run.plan.parallel : 2
      const capacity = limit - run.attempts.filter(openAttempt).length
      if (!available.length || capacity <= 0) {
        if(run.tickets?.length) { run.tickets=[]; await p.save() }
        return
      }
      if (overdue(run)) {
        if (!run.blocked.some(x=>x.reason==='已超期')) {
          run.blocked=available.map(x=>({reason:'已超期',task:x.task,role:x.role}))
          event(p.db,run,'整改超期','只对账，暂缓未派出的整改工作')
          await p.save()
        }
        return
      }
      const seats = await this.seats(run)
      const blocked = []
      const tickets = []
      let started = 0
      for (const step of available) {
        if (started >= capacity) break
        const seat = seats.find(x=>x.role === step.role)
        if (!seat?.available || seat.gatewayOnly || (jobs(step) && executionCount(run) >= run.plan.budget)) {
          blocked.push({role:step.role,task:step.task || null,reason:seat?.gatewayOnly?'本机网关仅可摘要，请换用其他模型':!seat?.available ? seat?.status || '空缺' : '执行上限已到'})
          continue
        }
        if(run.governance==='sage') {
          const ticket=ticketFor(run,step,seat)
          if(!permit || ticket.id!==permit) { tickets.push(ticket); continue }
          event(p.db,run,'逐项允行',ticket.key+' · '+ticket.id)
          run.tickets=[]
          permit=null
        }
        await this.step(run,step,seat)
        started++
        if(run.governance==='sage') break
      }
      if(run.governance==='sage' && started) continue
      if(run.governance==='sage' && hash(run.tickets||[])!==hash(tickets)) {
        run.tickets=tickets
        await p.save()
      }
      if (hash(blocked) !== hash(run.blocked)) {
        run.blocked = blocked
        event(p.db,run,'更新等待岗位',blocked.map(b=>b.role + ' ' + b.reason).join('、') || '岗位可用')
        await p.save()
      }
      if (!started || run.mode === 'native') return
    }
    throw new Error('超出本次推进上限，请核对任务')
  }
  async handoff(run,id,note,keep=[]) {
    need(!run.paused && !['stopped','delivered'].includes(run.phase) && !overdue(run),'当前案件已暂停、终止或超期')
    const a = run.attempts.find(x=>x.id===id)
    need(a?.kind!=='summary','可选摘要不会重新派工')
    need(a?.status === 'failed' && lastFor(run,a.key) === a && a.round === run.round,'只有已失败的当前动作可交接')
    need(confirmedExit(a.exit) || a.notSent,'前任尚未确认退出')
    if (!a.notSent) {
      const obs = await this.native.observe(a)
      need(obs.session === a.session && obs.bot === a.bot && ['failed','ready'].includes(obs.state) &&
        obs.outcome===a.exit && confirmedExit(obs.outcome),'前任状态变化，不能发起交接')
    }
    if(a.task) frozen(run)
    const files=a.notSent ? a.checkpoint?.files||[] : saveCheckpoint(this.p,run,a,keep)
    a.handoff = { previous:a.id, remaining:str(note,'剩余工作',1000), reason:a.reason,nextRole:a.role,
      files,drafts:a.notSent ? a.checkpoint?.drafts||[] : retainDrafts(this.p,run,a,files) }
    a.status = 'handoff'
    event(this.p.db,run,'核对退出，按原岗交接',a.key + ' · ' + a.id)
    await this.p.save()
  }
}
