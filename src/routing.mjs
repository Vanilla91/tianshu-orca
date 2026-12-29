import { hash, need, planOf, now, actorFor, event } from './contracts.mjs'
import { sequence, people, isUser, ASSIST, occupant, titleOf, location, automaticPhases, validateTopology } from './topology.mjs'

export const flowOf=run=>sequence(run.topology,run.governance)
export const phaseAuto=(r,phase=r.phase)=>!r.manualReason && (r.governance==='foolish' ||
  !!r.mandate?.auto?.includes(phase))
export const subjectOf=r=>hash([r.goal,r.inputs,r.knowledge,r.optional,...(r.topology?[r.topology]:[]),
  ...(r.summaryTarget?[r.summaryTarget]:[])])
export function verifyRoute(run) {
  if(!run.topology) {
    need(!run.topologyHash && !run.mandate?.auto,'本案机构记录不完整')
    return
  }
  const expected=validateTopology(run.topology)
  need(run.topologyHash===hash(expected) && hash(expected)===hash(run.topology),'本案机构链路已变化')
  const required=automaticPhases(expected,run.governance)
  need(hash(required)===hash(run.mandate?.auto||[]),'机构介入点与本案委托不一致')
  if(run.mandate) need(run.mandate.subject===subjectOf(run),'委托与当前案件不一致')
}

export function routedPlan(raw,run) {
  const plan=planOf(raw)
  if(!run.topology) return plan
  const {teams}=flowOf(run)
  const rank=t=>teams.findIndex(slots=>slots.includes(t.role))
  // The demo's bridge depends on both measurements. Give the final assembly
  // to the last active stage even if the operator reversed the default order.
  if(run.mode==='practice') {
    const first=teams[0], last=teams.at(-1)
    const tasks=plan.tasks
    if(teams.length>1) {
      tasks[0].role=first[0]
      tasks[1].role=teams.flat().length>2?teams.flat()[1]:first[0]
      tasks[2].role=last.at(-1)
    }
    for(const t of tasks) if(rank(t)<0) t.role=first[0]
  }
  for(const t of plan.tasks) {
    need(rank(t)>=0,'任务 '+t.id+' 使用了未激活执行岗 '+t.role+'，请按机构图重拟')
    const before=plan.tasks.filter(b=>rank(b)<rank(t)).map(b=>b.id)
    need(!t.deps.some(id=>rank(plan.tasks.find(b=>b.id===id))>rank(t)),
      '任务 '+t.id+' 反向依赖了后续执行岗，请按机构图调整任务书')
    // All upstream deliverables and evidence are input to downstream jobs.
    // Keep same-layer dependencies from the original plan.
    t.deps=[...new Set([...t.deps,...before])]
  }
  need(teams.every(team=>plan.tasks.some(t=>team.includes(t.role))),
    '任务书缺少机构图中的串行执行阶段，请为每个激活的串行组安排任务')
  return planOf(plan)
}

function stopFor(run,slot) {
  const where=location(run.topology,slot)
  const id=hash([run.scope,run.id,run.topologyHash,run.phase,run.round,slot,run.approval?.hash||null])
  return {id,slot,where,round:run.round,label:titleOf(slot)}
}
// At any point only the first unfinished layer may run. Gates are derived
// from the immutable case diagram and completed work, never from UI state.
export function nextMove(run,steps) {
  if(!run.topology && run.phase==='review' && !run.assistant) return {summary:true,batch:[]}
  if(!run.topology || !['plan','advice','work','repair','review'].includes(run.phase)) return {batch:steps}
  const flow=flowOf(run)
  for(const row of flow[run.phase]) {
    const slot=row[0]
    if(isUser(slot)) {
      const gate=stopFor(run,slot)
      if(!run.passed?.some(p=>p.id===gate.id)) return {gate,batch:[]}
    } else if(slot===ASSIST) {
      if(!run.assistant) return {summary:true,batch:[]}
    } else {
      const batch=steps.filter(s=>row.includes(s.slot))
      if(batch.some(s=>s.status!=='done')) return {batch}
    }
  }
  return {batch:[],complete:true}
}
export function passGate(project,run,steps,id,note='') {
  const {gate}=nextMove(run,steps)
  need(!run.paused && gate && gate.id===id && people.includes(gate.slot),'介入点已过期或未到达')
  need(typeof note==='string' && note.length<=1200 && !note.includes('\0'),'介入记录最多 1200 字')
  run.passed??=[]
  run.passed.push({...gate,actor:actorFor(run),at:now(),note:note.trim()})
  event(project.db,run,'用户介入放行',gate.label+' · '+gate.where+' · '+gate.id)
}

export const activeReviews=r=>flowOf(r).reviewers.map(slot=>occupant(r.topology,slot))
export function planningContext(run) {
  const teams=flowOf(run).teams
  return {teams,allowed:teams.flat(),bindings:teams.flat().map(slot=>({slot,bot:occupant(run.topology,slot)}))}
}
