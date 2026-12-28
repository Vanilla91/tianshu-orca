import { randomInt } from 'node:crypto'
import { now, uid, hash, digest, roleName, list, integer, str, need, event, uniq, one, pretty } from './contracts.mjs'

export const dimensions = ['质量','效率','经济性','稳定性','持续性','协作','履职规范']
export const weights = [30,15,15,10,15,10,5]
export const subjects = ['分科初试','岗位复试','匿名实战']
const score = v => integer(v,'评分',0,100)
const mean = a => a.length ? Math.round(a.reduce((x,y)=>x+y,0)/a.length*10)/10 : null
const outcome = a => a.status === 'done' ? '完成' : a.reason || '待核'
const closed = a => a.ended && !a.notSent && !['claimed','sent','uncertain'].includes(a.status)
const underlyingFailure = a => ['quota','auth','network','limit','service'].includes(a.reason)

export function evaluate(project,body) {
  const {db} = project
  const r = db.runs.find(x=>x.id===body.run && x.mode==='native')
  const a = r?.attempts.find(x=>x.id===body.attempt && closed(x))
  need(a,'只可评价已结束的原生工作')
  const scores = list(body.scores,'七维分数',7,7).map(v=>v===null ? null : score(v))
  const model = body.model ? str(body.model,'有证据的型号',160) : null
  const cost = body.cost ?? null
  if (cost !== null) {
    need(Number.isFinite(cost) && cost >= 0 && cost < 1e8, '账单数值无效')
    one(body.unit,['CNY','USD'],'货币')
  }
  need(scores.some(s=>s!==null) || model || cost !== null, '请至少补充一项有依据的数据')
  const record = { run:r.id, attempt:a.id, at:now(), scores, evidence:str(body.evidence,'评价依据',1200),
    model, cost, unit:cost===null ? null : body.unit, source:'用户登记' }
  db.ledger.push(record)
  event(db,r,'登记考课依据',a.id + ' · ' + hash(record))
}

// Each dimension has its own denominator. Missing measurements never become a zero,
// and a transport or quota failure is not counted as a wrong technical answer.
export function performance(db) {
  const rows = []
  for (const run of db.runs.filter(r=>r.mode==='native')) {
    for (const a of run.attempts.filter(closed)) {
      const manual = db.ledger.findLast(x=>x.attempt===a.id)
      const difficulty = run.plan?.tasks.find(t=>t.id===a.task)?.difficulty || '常规'
      const elapsed = Math.max(0,Math.round((Date.parse(a.ended)-Date.parse(a.at))/1000))
      const done = a.status === 'done'
      const objective = !underlyingFailure(a) && (done || a.reason==='validation')
      const touched = a.task ? run.issues.filter(i=>i.task===a.task) : []
      const firstPass = touched.length === 0
      const rating = [
        run.phase==='delivered' && a.kind==='work' && done ? (firstPass ? 100 : touched.some(x=>x.open) ? 50 : 80) : null,
        done ? Math.min(100, Math.round(100*({基础:300,常规:900,攻坚:1800})[difficulty]/Math.max(1,elapsed))) : null,
        null,
        objective ? (done ? 100 : 0) : null,
        a.reason==='quota' ? 0 : done ? 100 : null,
        null,
        a.before && a.after ? (a.before.sha256===a.after.sha256 && done ? 100 : 0) : null
      ]
      const self = a.usage || run.results.find(x=>x.attempt===a.id)?.report?.usage
      const manualScores = manual?.scores || []
      rows.push({ run:run.id, title:run.title, attempt:a.id, task:a.task, kind:a.kind, role:a.role, bot:a.bot,
        agent:a.agent, model:manual?.model || a.model || null, effort:a.effort || null, difficulty, elapsed, at:a.ended,
        status:outcome(a), rework:a.kind==='repair', session:a.session, record:a.response?.sha256 || null,
        cost:manual?.cost ?? null, unit:manual?.unit ?? null, reported:self ?? null,
        scores:rating.map((v,i)=>manualScores[i] ?? v), manual:manual || null })
    }
  }
  rows.sort((a,b)=>b.at.localeCompare(a.at))
  const cohorts = new Map()
  for (const r of rows) {
    const id = hash([r.role,r.agent,r.model,r.effort,r.kind,r.difficulty,r.bot])
    if (!cohorts.has(id)) cohorts.set(id,[])
    cohorts.get(id).push(r)
  }
  const groups = [...cohorts.entries()].map(([key,samples])=>{
    const first = samples[0]
    const stats = dimensions.map((name,i)=>{
      const series = samples.map(x=>x.scores[i]).filter(x=>x!==null)
      return { name, weight:weights[i], value:mean(series), n:series.length,
        trend:series.length < 6 ? null : Math.round((mean(series.slice(0,3))-mean(series.slice(3,6)))*10)/10 }
    })
    const complete = samples.filter(x=>x.scores.every(s=>s!==null))
    const total = first.model && complete.length >= 3 ?
      mean(complete.map(r=>r.scores.reduce((sum,v,i)=>sum+v*weights[i],0)/100)) : null
    return {key,role:first.role,agent:first.agent,model:first.model,effort:first.effort,kind:first.kind,difficulty:first.difficulty,
      n:samples.length, complete:complete.length,stats,total,seconds:samples.reduce((s,x)=>s+x.elapsed,0),
      interrupted:samples.filter(x=>x.status!=='完成').length, attempts:samples.map(s=>s.attempt) }
  })
  const money = ['CNY','USD'].map(unit=>({unit, n:rows.filter(x=>x.unit===unit).length,
    total:Math.round(rows.filter(x=>x.unit===unit).reduce((s,x)=>s+x.cost,0)*10000)/10000}))
  return {groups,rows,money,unknown:rows.filter(x=>x.cost===null).length}
}

function shuffle(values) {
  const a = [...values]
  for (let i=a.length-1;i>0;i--) {
    const j = randomInt(i+1)
    ;[a[i],a[j]]=[a[j],a[i]]
  }
  return a
}
export function openExam(p,body) {
  const role = body.role
  need(roleName(role),'请选择岗位')
  const lines = uniq(list(body.candidates,'候选',8,2).map(s=>str(s,'候选名称',100).trim()),'候选')
  need(body.ready === true,'请核实接入、工具、配额与回避条件')
  const prompts = list(body.prompts,'考题',3,3).map(x=>str(x,'题目',1800))
  const marks = list(body.marks ?? [60,70,80],'分数线',3,3).map(score)
  const title = str(body.title,'科目',60)
  const source = body.source || null
  if (source) {
    const run = p.db.runs.find(r=>r.id===source.run && r.phase==='delivered')
    need(run?.plan.tasks.some(t=>t.id===source.task && t.role === role),'历史题目与岗位不符')
  }
  const exam = {id:uid(),title,role,prompts,marks,source,at:now(),stage:0,
    budget:str(body.budget,'预计消耗与共享额度',400),candidates:lines.map(name=>({id:uid(),name,eligible:true,decisions:[]})), rounds:[],phase:'collect'}
  p.db.exams.unshift(exam)
  event(p.db,null,'开科',title + ' · ' + role)
  return exam
}
export function submitPapers(p,exam,body) {
  need(exam.phase==='collect','本轮已封名')
  const candidates = exam.candidates.filter(c=>c.eligible)
  const entries = list(body.papers,'答卷',candidates.length,candidates.length)
  const serials = shuffle(candidates.map((_,i)=>'卷 ' + String.fromCharCode(65+i)))
  const texts=candidates.map(c=>str(entries.find(x=>x.id===c.id)?.answer,'答卷',9000))
  const papers = candidates.map((c,i)=>{
    const text = texts[i]
    const original = p.fs.put(p.home+'/exams/'+exam.id+'/'+exam.stage+'/'+c.id+'-'+digest(text).slice(0,16)+'.txt',text)
    let blind = text
    for (const name of exam.candidates.map(x=>x.name).sort((a,b)=>b.length-a.length))
      blind = blind.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu'),'[已隐去]')
    return { candidate:c.id,serial:serials[i],blind,original }
  })
  exam.rounds.push({ stage:exam.stage, at:now(), papers:papers.sort((a,b)=>a.serial.localeCompare(b.serial)) })
  exam.phase='grade'
  event(p.db,null,'答卷封名',exam.title + ' · ' + subjects[exam.stage])
}
export function markPapers(p,exam,body) {
  need(exam.phase==='grade','当前没有待评分的试卷')
  const round = exam.rounds.at(-1)
  const rows = list(body.rows,'评分',round.papers.length,round.papers.length)
  for (const paper of round.papers) {
    p.fs.checked(paper.original)
    const mark = rows.find(x=>x.serial===paper.serial)
    paper.score = score(mark?.value)
    paper.reason = str(mark.reason,'评分依据',500)
    const c = exam.candidates.find(x=>x.id===paper.candidate)
    c.eligible = paper.score >= exam.marks[exam.stage]
  }
  round.scored = now()
  event(p.db,null,'封存评分',exam.title + ' · ' + subjects[exam.stage] + ' · ' + hash(round))
  if (exam.stage === 2 || !exam.candidates.some(c=>c.eligible)) {
    exam.phase='finished'
    const scores=pretty({
      id:exam.id, role:exam.role,title:exam.title,prompts:exam.prompts,marks:exam.marks,
      rounds:exam.rounds.map(r=>({...r,papers:r.papers.map(({blind,...x})=>x)})),candidates:exam.candidates
    })
    exam.proof = p.fs.put(p.home + '/exams/' + exam.id + '/scores-'+digest(scores).slice(0,16)+'.json',scores)
  } else { exam.stage++; exam.phase='collect' }
}
export function reserve(p,exam,body) {
  need(exam.phase==='finished' && exam.stage===2,'尚未完成匿名实战')
  verifyExam(p,exam)
  const candidate = exam.candidates.find(c=>c.id===body.candidate)
  need(candidate?.eligible,'未达到候补条件')
  const decision = {at:now(), status:one(body.status,['备官','暂缓','撤销'],'铨选决定'),
    reason:str(body.reason,'铨选依据',400)}
  candidate.decisions.push(decision)
  event(p.db,null,'铨选记录',exam.title + ' · ' + candidate.name + ' · ' + decision.status)
}
export function verifyExam(p,exam) {
  if(exam.proof) {
    const doc=JSON.parse(p.fs.checked(exam.proof))
    need(doc.id===exam.id && doc.role===exam.role && hash(doc.prompts)===hash(exam.prompts),'封榜资料不符')
  }
  for(const round of exam.rounds) for(const paper of round.papers) p.fs.checked(paper.original)
  return true
}
export function registry(p) {
  const rows=[]
  for(const exam of p.db.exams.filter(x=>x.phase==='finished'&&x.stage===2)) {
    let verified=true
    try { verifyExam(p,exam) } catch { verified=false }
    for(const c of exam.candidates.filter(x=>x.eligible)) {
      const scores=exam.rounds.map(r=>r.papers.find(x=>x.candidate===c.id).score)
      const latest=c.decisions.at(-1)
      rows.push({exam:exam.id,candidate:c.name,role:exam.role,title:exam.title,at:latest?.at||exam.rounds[2].scored,
        budget:exam.budget,scores,status:verified ? latest?.status||'待铨选' : '待核原件',verified,
        reason:latest?.reason,proof:exam.proof.sha256})
    }
  }
  return rows.sort((a,b)=>a.role.localeCompare(b.role)||b.scores[2]-a.scores[2]||b.at.localeCompare(a.at))
}
export function examView(e) {
  const view = {id:e.id,title:e.title,role:e.role,stage:e.stage,phase:e.phase,marks:e.marks,
    prompt:e.prompts[e.stage],budget:e.budget,at:e.at,stageTitle:subjects[e.stage]}
  if (e.phase === 'grade') {
    // The panel never receives the identity map, file paths or the original bodies while grading.
    view.papers = e.rounds.at(-1).papers.map(({serial,blind})=>({serial,blind}))
  } else if (e.phase === 'collect') {
    view.candidates = e.candidates.filter(c=>c.eligible).map(({id,name})=>({id,name}))
  } else {
    view.proof = e.proof.sha256
    view.candidates = e.candidates.map(c=>({ ...c, results:e.rounds.map(round=>{
      const paper = round.papers.find(x=>x.candidate===c.id)
      return paper ? {score:paper.score,reason:paper.reason,evidence:paper.original.sha256} : null
    }) }))
  }
  return view
}
