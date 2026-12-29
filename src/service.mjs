import path from 'node:path'
import { ASSIST, offices, event, hash, need, str, exact, one, now, verifyLog, specification } from './contracts.mjs'
import { Project, checkSnapshot, verifyResult, checkpointFiles, verifyRecords } from './vault.mjs'
import { create, choose, decide, Engine, nextSteps, openAttempt, deadline, overdue, pendingSummary, skipSummary } from './engine.mjs'
import { Native, gateway } from './orca.mjs'
import { examView, openExam, submitPapers, markPapers, reserve, registry, verifyExam, performance, evaluate, dimensions, weights } from './personnel.mjs'
import { archive, citation, search, addReference, verifyArticle } from './library.mjs'
import { validAvatar, summaryTarget, gatewayAgent } from './identity.mjs'
import { saveBot, adoptNative } from './project-bots.mjs'
import { standard, validateTopology, isDefault, occupant, on } from './topology.mjs'
import { phaseAuto, nextMove, passGate, verifyRoute, subjectOf } from './routing.mjs'

const workOps = ['advance','approve','pause','resume','stop','redesign','repair','recheck','deliver',
  'handoff','archive','verify','preview','history','assess','extend','permit','takeControl','reveal','folder','summary','passGate','skipSummary']
const single = (a,id,label) => { const value=a.find(x=>x.id===id); need(value,'找不到' + label); return value }
export async function context(host) {
  const [current, listing] = await Promise.all([host.host.call('workspace.readContext'),host.host.call('workspace.list')])
  const local = listing.workspaces.filter(x=> (!x.hostId || x.hostId==='local') &&
    path.isAbsolute(x.path) && !/^[/\\]{2}/.test(x.path))
  const match = local.find(x=>x.id===current?.workspaceId)
  need(match,'请先在 Orca 选择一个本机工作区，再打开天枢。远程工作区不会在本机派工')
  return match
}

function attemptView(a,conceal) {
  const { id, kind, task, role, status, at, agent, model, messageId, requestId, session, bot, ended,
    reason, detail, snapshot, checkpoint, late, exit, notSent } = a
  return {id,kind,task,role,status,at,agent,model,effort:a.effort||null,transport:a.transport,messageId,requestId,session,bot,ended,reason,
    detail:conceal && ['inspect','audit'].includes(kind) ? undefined : detail,
    observationError:a.observationError,relayError:a.relayError,snapshot,checkpoint,late,exit,notSent}
}
export function caseView(run) {
  if (!run) return null
  verifyRoute(run)
  const steps=nextSteps(run)
  const concealed = run.phase==='review' || run.phase==='stopped'
  const visible = run.reviews.filter(r=>r.round!==run.round || !concealed)
  const results = run.results.map(r=>({task:r.task,outputs:r.outputs.map(({path,sha256,bytes,checks,inherited})=>({path,sha256,bytes,checks,inherited})),
    tests:r.report.tests.map(t=>({method:t.method.slice(0,180),result:t.result})),summary:r.report.summary.slice(0,350),
    sources:r.report.sources.slice(0,5),limitations:r.report.limitations,record:r.record}))
  return {id:run.id,title:run.title,goal:run.goal,mode:run.mode,phase:run.phase,at:run.at,paused:run.paused,
    governance:run.governance||'wise',mandate:run.mandate,tickets:run.tickets||[],manualReason:run.manualReason,
    round:run.round,version:run.version,blocked:run.blocked,inputs:run.inputs,knowledge:run.knowledge,due:run.due,overdue:overdue(run),
    plan:run.plan || run.original, originalHash:run.original ? hash(run.original) : null, advice:run.advice,
    accepted:run.accepted,approval:run.approval,relay:run.relay||[],selected:run.selected,steps,
    topology:run.topology||null,gate:nextMove(run,steps).gate||null,passed:run.passed||[],auto:phaseAuto(run),
    results,optional:run.optional,assistant:run.assistant,summaryTarget:run.summaryTarget,summaryPending:pendingSummary(run),
    issues:run.issues,escalated:run.escalated,delivery:run.delivery,
    latest:run.snapshots.at(-1)?.record,decisions:run.decisions.slice(-10),reviews:visible.slice(-4),
    attempts:run.attempts.slice(-100).map(a=>attemptView(a,concealed && a.round===run.round)),
    hasPending:run.attempts.some(openAttempt), pendingCount:run.attempts.filter(openAttempt).length }
}
function summary(p) {
  const topology=validateTopology(p.db.topology||standard())
  return { scope:p.scope,name:p.name,revision:p.db.rev,root:p.fs.root,home:p.home,
    topology,topologyHash:hash(topology),
    runs:p.db.runs.map(r=>({id:r.id,title:r.title,mode:r.mode,governance:r.governance||'wise',phase:r.phase,paused:r.paused,at:r.at,
      background:background(r),intervention:!!(r.topology && nextMove(r,nextSteps(r)).gate),summaryPending:!!pendingSummary(r),
      pending:r.attempts.filter(openAttempt).length,round:r.round})),
    archive:p.db.archive.map(({id,title,source,mode,run,at})=>({id,title,source,mode,run,at})),
    exams:p.db.exams.map(({id,title,role,phase,stage})=>({id,title,role,phase,stage})),
    evidence:p.anchor?.sha || null,
    recovery:p.anchor?['TS1',p.scope,p.anchor.rev,p.anchor.sha].join('.'):null }
}
// An uninstall can remove Orca's pointer while the files remain. Never
// auto-adopt a ledger supplied by the workspace, even if it looks newer.
async function recover(p,code) {
  need(!p.anchor && p.db.rev===0,'当前工作区已有记录，禁止覆盖')
  const match=/^TS1\.([a-f0-9]{20})\.([1-9]\d{0,11})\.([a-f0-9]{64})$/.exec(String(code||'').trim())
  need(match && match[1]===p.scope,'恢复码格式错误或属于其他工作区')
  await p.load({sha:match[3],rev:Number(match[2])})
  const db=p.db
  for(const r of db.runs) {
    need(r.scope===p.scope && /^[a-f0-9]{20}$/.test(r.id),'无法核实案卷归属')
    verifyCase(p,r)
    if(!['stopped','delivered'].includes(r.phase)) {
      r.paused=true
      if(r.mandate) r.manualReason='从备份恢复，委托已暂停'
    }
  }
  for(const exam of db.exams) verifyExam(p,exam)
  for(const item of db.archive) verifyArticle(p,item)
  db.mailbox=null
  p.anchor=null
  event(db,null,'从本机存档恢复',match[3])
  await p.save()
  return view(p,db.runs[0],db.exams[0])
}
export function background(r) {
  if(r.mode!=='native' || r.paused || ['stopped','delivered'].includes(r.phase)) return false
  if(r.attempts.some(openAttempt)) return true
  if(['approval','decision'].includes(r.phase)) return phaseAuto(r)
  if(overdue(r) || r.blocked.length || r.tickets?.length) return false
  const move=nextMove(r,nextSteps(r))
  if(move.gate) return false
  if(move.complete || move.summary) return true
  const steps=move.batch
  return steps.length>0 && (steps.every(x=>x.status==='done') ||
    steps.some(x=>['new','handoff'].includes(x.status) && !x.waiting.length))
}
function view(p,run,exam) {
  return {...summary(p),run:caseView(run),exam:exam ? examView(exam) : null,
    events:p.db.events.filter(e=>e.run===run?.id || !e.run).slice(-32).reverse() }
}
function preview(p,run,body) {
  const r = run.results.find(x=>x.task===body.task)
  need(r,'找不到该项成果')
  verifyResult(p,run,r.task)
  if (body.proof) return {file:r.record.file,text:p.fs.checked(r.record).toString('utf8').slice(0,64000)}
  const f = r.outputs.find(x=>x.path===body.path)
  need(f,'找不到成果文件')
  const bytes = p.fs.checked(f)
  return {file:f.file, name:f.path, bytes:f.bytes, sha256:f.sha256,
    text:f.format==='binary' ? null : bytes.subarray(0,128000).toString('utf8'),truncated:bytes.length>128000}
}
export function verifyCase(p,run) {
  verifyLog(p.db.events)
  verifyRecords(p,run)
  const check = f => { if(f) p.fs.checked(f) }
  for (const a of run.attempts) {
    check(a.prompt); check(a.request); check(a.response); check(a.proof); check(a.failure)
    for(const file of a.handoff?.files||[]) check(file)
    for(const file of a.handoff?.drafts||[]) check(file)
    if (a.proof) for (const o of JSON.parse(p.fs.checked(a.proof)).outputs) check(o)
  }
  for (const result of run.results) verifyResult(p,run,result.task)
  for (const s of run.snapshots) check(s.record)
  if (run.snapshots.at(-1)?.round===run.round) checkSnapshot(p,run)
  if (run.delivery) {
    check(run.delivery.record)
    check(run.delivery.summary)
    const file = run.delivery.dest + '/manifest.json'
    const snap = run.snapshots.at(-1)
    check({...snap.record,file})
    for (const f of snap.files) check({...f,file:run.delivery.dest+'/files/'+f.path})
    need(hash(p.fs.tree(run.delivery.dest + '/files',1600))===hash(snap.files.map(x=>x.path).sort()),'交付目录出现额外文件')
  }
  return { run:run.id,at:now(),files:run.results.flatMap(x=>x.outputs).length, verified:run.attempts.filter(x=>x.status==='done').length,
    snapshots:run.snapshots.length,events:p.db.events.length,mode:run.mode }
}

// Avatars are local UI preferences. Do not place pixels, filenames or paths in
// the project's append-only ledger, an appointment, or any model's input.
const avatarKey=(p,role)=>'tianshu.avatar.'+p.scope+'.'+role
async function avatarFor(p,role) {
  const value=await p.storage.get(avatarKey(p,role))
  return validAvatar(value) ? value : null
}
async function saveAvatar(p,body) {
  const role=one(body.role,offices.map(o=>o.role),'岗位')
  const current=await avatarFor(p,role)
  need(hash(current)===body.previous,'头像已在其他窗口更改，请刷新名册')
  const key=avatarKey(p,role)
  if(body.avatar===null) await p.storage.delete(key)
  else {
    need(validAvatar(body.avatar),'无效的岗位头像，请重选内置头像或本地图片')
    await p.storage.set(key,body.avatar)
  }
  const avatar=await avatarFor(p,role)
  need(hash(avatar)===hash(body.avatar),'头像未能保存，请重新打开名册核对')
  return {avatar,avatarRevision:hash(avatar)}
}

export class Service {
  constructor(host,native = new Native(),scope = context) {
    this.host=host
    this.native=native
    if(this.native instanceof Native) this.native.storage=host.storage
    this.resolve=scope
    this.pending=Promise.resolve()
  }
  call(input) {
    const task = this.pending.then(()=>this.request(input))
    this.pending = task.catch(()=>{})
    return task
  }
  async request(input) {
    const body = input || {}
    const op = body.op || 'state'
    const host = this.host
    const p = await new Project(host,await this.resolve(host)).load()
    const db = p.db
    if (op!=='state') need(body.scope===p.scope,'工作区已切换，请刷新后再操作')
    let run = body.run ? single(db.runs,body.run,'该案件') : db.runs[0]
    let exam = body.exam ? single(db.exams,body.exam,'该考试') : db.exams[0]
    if (op==='state') return view(p,run,exam)
    if (op==='roster') {
      const seats=await this.native.roster(db,body.compact===true)
      if(!body.compact) await Promise.all(seats.map(async s=>{
        s.avatar=await avatarFor(p,s.role)
        s.avatarRevision=hash(s.avatar)
      }))
      return {seats,history:db.appointments.slice(-20).reverse(),holds:db.holds}
    }
    if (op==='avatar') return saveAvatar(p,body)
    if (op==='defaults') return {defaults:await this.native.defaults(db)}
    if (op==='agents') return {agents:await this.native.agents()}
    if (op==='catalog') {
      try { return {models:await this.native.catalog(body.agent)} }
      catch(e) {
        if(['capability_unsupported','model_catalog_unavailable'].includes(e.code)) return {models:[],unavailable:true}
        throw e
      }
    }
    if (op==='gateway') {
      need(db.workspaceBots?.[ASSIST]?.agent===gatewayAgent.id,'当前没有启用本机摘要网关')
      return gateway()
    }
    if (op==='registry') return {items:registry(p)}
    if (op==='search') return { hits:search(p,body.query,body.includePractice === true) }
    if (op==='stats') {
      const stats = performance(db)
      return { ...stats,rows:stats.rows.slice(0,90),groups:stats.groups.slice(0,100),dimensions,weights }
    }
    if (op==='bank') return {items:db.runs.filter(r=>r.phase==='delivered').flatMap(r=>r.plan.tasks
      .filter(t=>t.role===body.role).map(t=>({run:r.id,task:t.id,mode:r.mode,
        label:r.title+' · '+t.id,prompt:t.job+'\n验收要求　'+t.accept}))).slice(0,50)}
    if (workOps.includes(op)) need(body.run && run && body.run === run.id,'请先选择案件')
    if (op==='verify') return verifyCase(p,run)
    if (op==='folder'||op==='summary') {
      need(run.phase==='delivered'&&run.delivery,'当前案件尚未交付')
      verifyCase(p,run)
      if(op==='folder') return this.native.openFolder(p.fs.resolve(run.delivery.dest,true))
      const info=run.delivery.summary
      need(info,'本版没有交付说明')
      const text=p.fs.checked(info).toString('utf8')
      return {name:'交付说明',sha256:info.sha256,text:text.slice(0,120000),truncated:text.length>120000}
    }
    if (op==='reveal') {
      const a=single(run.attempts,body.attempt,'派工记录')
      need(run.mode==='native' && a.scope===p.scope && a.run===run.id,'非本案的原生会话')
      need(!(['inspect','audit'].includes(a.kind) && a.round===run.round &&
        !['decision','delivered'].includes(run.phase)),'本轮双审尚未共同揭示')
      return this.native.reveal(a)
    }
    if (op==='checkpoint') {
      need(run && run.id===body.run,'没有指定案件')
      return { files:checkpointFiles(p,run,single(run.attempts,body.attempt,'派工记录')) }
    }
    if (op==='preview') return preview(p,run,body)
    if (op==='history') return {
      native:run.mode==='native',round:run.round,phase:run.phase,
      history:db.events.filter(x=>x.run===run.id).slice(-200).reverse(),
      snapshots:run.snapshots.map(x=>({round:x.round,at:x.at,file:x.record.file,hash:x.record.sha256})),
      attempts:run.attempts.map(a=>attemptView(a,run.phase==='review' && a.round===run.round)),
      spec:run.plan ? specification(run) : null, reviews:run.reviews.filter(r=>r.round!==run.round || run.phase==='decision' || run.phase==='delivered').slice(-10)
    }
    need(body.revision===db.rev,'状态已变化，请刷新再操作')
    if(op==='recover') return recover(p,body.code)
    const engine = new Engine(p,this.native)
    let advance = false
    let save = true
    if (op==='new') {
      exact(body,['op','scope','revision','mode','goal','title','inputs','optional','summaryTarget','ref','governance','delegate','maxWork'],'新任务')
      let target=null
      if(body.mode==='native' && body.optional===true && on(db.topology,ASSIST)) {
        const role=occupant(db.topology,ASSIST)
        target=summaryTarget((await this.native.roster(db)).find(s=>s.role===role))
        need(target && body.summaryTarget && hash(target)===hash(body.summaryTarget),
          '请刷新名册，重新核对摘要模型后勾选。未向模型发送任何材料')
      }
      run = create(p,{...body,summaryTarget:target,knowledge:citation(p,body.ref)})
      advance = true
    } else if(op==='topology') {
      exact(body,['op','scope','revision','topology','previous'],'机构设置')
      need(body.previous===hash(db.topology||standard()),'机构设置已在其他窗口变化，请重新读取')
      const next=validateTopology(body.topology)
      need(occupant(next,ASSIST)===ASSIST || db.workspaceBots?.[ASSIST]?.agent!==gatewayAgent.id,
        '本机网关仅支持摘要，请先在八岗换成 Orca 模型再互换职责')
      if(hash(next)===body.previous) save=false
      else {
        if(isDefault(next)) delete db.topology
        else db.topology=next
        event(db,null,isDefault(next)?'恢复默认机构':'保存机构链路',hash(next))
      }
    } else if(op==='passGate') {
      verifyRecords(p,run)
      passGate(p,run,nextSteps(run),body.gate,body.note)
      advance=true
    } else if(op==='skipSummary') {
      verifyRecords(p,run)
      skipSummary(p,run,body.token)
      advance=true
    } else if (op==='approve') {
      need(!phaseAuto(run),'自动规则仍在处理此案')
      choose(p,run,body.selected,body.original,body.relay)
      advance=true
    } else if(op==='permit') {
      need(run.governance==='sage' && !run.paused && !['delivered','stopped'].includes(run.phase) &&
        !overdue(run) && run.tickets?.some(x=>x.id===body.ticket),'该项尚未就绪、已过期或不属于本案')
      await engine.advance(run,body.ticket)
      save=false
    } else if(op==='takeControl') {
      need(run.mandate && !run.manualReason && !['stopped','delivered'].includes(run.phase),'没有正在执行的本案委托')
      run.manualReason='本人已接管后续裁定'
      event(db,run,'撤回委托',run.manualReason)
    } else if (op==='advance') {
      advance=true
      save=false
    } else if (op==='extend') {
      need(!run.paused && run.phase==='repair','只可调整执行中的整改截止时间')
      run.due=deadline(body.due)
      event(db,run,'调整整改期限',run.due)
      advance=true
    } else if (op==='handoff') {
      await engine.handoff(run,body.attempt,body.note,body.keep)
      save=false
      advance=true
    } else if (['pause','resume','stop','redesign'].includes(op)) {
      need(!['delivered','stopped'].includes(run.phase),'已结束的案件不能恢复派工')
      if (op==='pause' || op==='resume') {
        need(run.paused===(op==='resume'),'暂停状态已变动')
        run.paused=op==='pause'
        event(db,run,run.paused?'暂停新派工':'恢复调度','不取消在途会话')
        advance=!run.paused
      } else {
        const replanning=op==='redesign'
        if (replanning) need(['approval','decision'].includes(run.phase) && !run.attempts.some(openAttempt),'待选批或裁定时才能退回重拟')
        run.phase='stopped'
        run.paused=false
        event(db,run,'终止新派工',replanning?'退回重拟':'保存在途及历史证据')
        if (replanning) {
          const previous = run
          const target=previous.summaryTarget?.role===occupant(db.topology,ASSIST)?previous.summaryTarget:null
          run=create(p,{goal:previous.goal,mode:previous.mode,title:previous.title.slice(0,70)+' · 重拟',delegate:true,
            governance:previous.governance==='sage'?'sage':'wise',optional:!!target,summaryTarget:target,knowledge:previous.knowledge,
            redesign:{prior:previous.id,note:str(body.note,'重拟要求',2000)}})
          run.inputs=previous.inputs.map(f=>({path:f.path,...p.copy(f,p.dir(run)+'/inputs/'+f.path)}))
          if(run.mandate) {
            run.mandate.subject=subjectOf(run)
            run.manualReason='重拟案保留本人立项和交付裁定'
          }
          advance=true
        }
      }
    } else if (['repair','recheck','deliver'].includes(op)) {
      need(!phaseAuto(run),'自动规则仍在处理此案')
      decide(p,run,op,body)
      advance=op!=='deliver'
    } else if (op==='archive') {
      verifyCase(p,run)
      const old = db.archive.length
      archive(p,run,body)
      save=db.archive.length!==old
    } else if (op==='reference') {
      addReference(p,body)
    } else if(op==='register') {
      exact(body,['op','scope','revision','role','bot','previousPin','agent','model','effort','expected'],'项目 Bot 设置')
      await saveBot(this.native,db,body)
    } else if(op==='adopt') {
      await adoptNative(this.native,db,body)
    } else if (['pin','hold','reinstate','appoint'].includes(op)) {
      const role = one(body.role,offices.map(x=>x.role),'岗位')
      const seat = (await this.native.roster(db)).find(x=>x.role===role)
      need(seat && seat.id===body.bot,'名册已变化，请刷新')
      if (op==='hold') db.holds[role]=true
      if (op==='reinstate') {
        need(seat.status==='本项目停任','原生 Bot 尚不可用')
        delete db.holds[role]
      }
      if (op==='pin') {
        need(['身份变更','在任','本项目停任'].includes(seat.status) && seat.id,'该岗位不能绑定')
        db.pins[role]=seat.id
      }
      let row={ role,id:seat.id,at:now(),source:op,previous:seat.pinned,agent:seat.agent }
      if (op==='appoint') {
        need(body.applyNative===true,'任免会改变原生 Bot 默认配置')
        let pending=false
        try {
          row=await this.native.appoint(db,role,seat.id,body.agent,body.model??'',async target=>{
            // An interrupted settings write may already have reached Orca. Do not
            // silently dispatch through an unconfirmed appointment on restart.
            db.holds[role]=true
            db.appointments.push({...target,at:now(),source:'intent'})
            event(db,null,'记录任免意图',role+' · '+target.agent+' · '+(target.model||'默认型号')+' · '+(target.effort||'沿用'))
            await p.save()
            pending=true
          },body.effort,body.expected)
          delete db.holds[role]
        } catch(error) {
          if(!pending) throw error
          if(error.settingsRejected) {
            delete db.holds[role]
            db.appointments.push({...row,source:'rejected'})
            event(db,null,'原生设置未通过校验',role+' · 未写入')
            await p.save()
            throw new Error('Orca 未接受设置。请核对接入方式和可用档位后再试。'+error.message)
          }
          event(db,null,'任免待核对',role+' · 暂停本岗，未重复提交')
          await p.save()
          throw new Error('任免结果未确认，此岗已在本项目停任。请核对原生 Bot 后再复任，勿重复提交。')
        }
      }
      db.appointments.push(row)
      event(db,null,({pin:'绑定身份',hold:'项目停任',reinstate:'项目复任',appoint:'原生任命'})[op],role+' · '+(seat.id||'空缺'))
    } else if (op==='assess') evaluate(p,body)
    else if (op==='exam') exam=openExam(p,body)
    else if (['submit','grade','reserve'].includes(op)) {
      need(exam && body.exam===exam.id,'请先选择考试')
      ;({submit:submitPapers,grade:markPapers,reserve})[op](p,exam,body)
    } else throw new Error('不支持此操作')
    if (save) await p.save()
    if (advance) await engine.advance(run)
    return view(p,run,exam)
  }
}
