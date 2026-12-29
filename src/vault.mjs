import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { describe } from './topology.mjs'
import { summaryLabel } from './identity.mjs'
import { verifyRoute } from './routing.mjs'
import { digest, hash, need, publicPath, relative, verifyLog, pretty, uid, now, str, list, uniq, canExecute, frozen, confirmedExit } from './contracts.mjs'

const MiB = 1024 * 1024
const decoder = new TextDecoder('utf-8', { fatal:true })
const insensitive = s => process.platform === 'win32' ? s.toLowerCase() : s
function inspect(file, directory) {
  const stat = fs.lstatSync(file, { throwIfNoEntry:false })
  if (!stat) return null
  need(!stat.isSymbolicLink() && (directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1),
    '拒绝链接、特殊文件或错误路径类型 ' + path.basename(file))
  need(insensitive(fs.realpathSync.native(file)) === insensitive(file), '路径发生重定向 ' + path.basename(file))
  return stat
}

// Only child paths reached by walking every component are ever used for I/O.
// No file or command name from an agent is executed by the plugin.
export class Files {
  constructor(root) {
    need(path.isAbsolute(root) && !/^[/\\]{2}/.test(root), '仅支持本机工作区')
    this.root = fs.realpathSync.native(root)
    need(!/^[/\\]{2}/.test(this.root) && inspect(this.root,true), '无法确认工作区')
  }
  resolve(name, dir = false, create = false) {
    const parts = relative(name).split('/')
    let p = this.root
    for (let i=0; i < parts.length; i++) {
      p = path.join(p, parts[i])
      const folder = dir || i < parts.length - 1
      let stat = inspect(p, folder)
      if (!stat && folder && create) {
        fs.mkdirSync(p, { mode:0o700 })
        stat = inspect(p,true)
      }
      if (folder) need(stat, '目录不存在 ' + parts.slice(0,i+1).join('/'))
    }
    return p
  }
  folder(name) { return this.resolve(name, true, true) }
  exists(name) {
    try { return !!inspect(this.resolve(name),false) }
    catch (e) { if (e.code === 'ENOENT' || e.message.startsWith('目录不存在 ')) return false; throw e }
  }
  read(name, max = 32 * MiB) {
    const file = this.resolve(name)
    const before = inspect(file,false)
    need(before && before.size <= max, '文件缺失或过大 ' + name)
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0))
    try {
      const st = fs.fstatSync(fd)
      need(st.dev === before.dev && st.ino === before.ino && st.size === before.size && st.nlink === 1, '文件已变化 ' + name)
      const data = Buffer.alloc(st.size)
      let offset = 0
      while (offset < data.length) {
        const n = fs.readSync(fd,data,offset,data.length-offset,null)
        need(n > 0, '文件读取中断 ' + name)
        offset += n
      }
      const after = fs.fstatSync(fd)
      need(st.mtimeMs === after.mtimeMs && st.size === after.size, '文件读取时变动 ' + name)
      return data
    } finally { fs.closeSync(fd) }
  }
  json(name, max = 2 * MiB) {
    const text = decoder.decode(this.read(name,max))
    try { return JSON.parse(text) } catch { throw new Error('JSON 无法解析 ' + name) }
  }
  put(name, bytes) {
    const data = Buffer.from(bytes)
    const dest = this.resolve(name, false, true)
    const sum = digest(data)
    if (!inspect(dest,false)) {
      const temp = path.join(path.dirname(dest), '.ts-' + uid() + '.tmp')
      const fd = fs.openSync(temp, 'wx', 0o600)
      try {
        fs.writeFileSync(fd,data)
        fs.fsyncSync(fd)
      } finally { fs.closeSync(fd) }
      // Exclusive copy prevents replacing a user's existing file, even on a retry.
      try { fs.copyFileSync(temp,dest,fs.constants.COPYFILE_EXCL) }
      finally { if (inspect(temp,false)) fs.unlinkSync(temp) }
    }
    const read = this.read(name,Math.max(data.length,1))
    need(read.length === data.length && digest(read) === sum,'文件已存在且内容不同，已拒绝覆盖 ' + name)
    return { file:name, sha256:sum, bytes:data.length }
  }
  checked(record) {
    const data = this.read(record.file, record.bytes)
    need(record.bytes === data.length && record.sha256 === digest(data), '证据摘要不符 ' + record.file)
    return data
  }
  tree(folder, max = 240) {
    const files = []
    let entries = 0
    const walk = (dir, depth) => {
      need(depth < 20,'目录过深')
      for (const entry of fs.readdirSync(this.resolve(dir,true), {withFileTypes:true})) {
        need(++entries <= max,'目录项超出验收范围')
        const name = dir + '/' + entry.name
        if (entry.isDirectory()) walk(name, depth + 1)
        else {
          need(entry.isFile(),'不支持链接或特殊文件 ' + name)
          this.resolve(name)
          files.push(name.slice(folder.length + 1))
        }
      }
    }
    walk(folder,0)
    return files.sort()
  }
}

function blank(scope) {
  return { schema:1, scope, rev:0, pins:{}, holds:{}, appointments:[], events:[], runs:[], archive:[],
    exams:[], ledger:[], previous:null, mailbox:null }
}
export class Project {
  constructor(host, context) {
    this.storage = host.storage
    this.workspaceId = str(context.id, '工作区', 1000)
    this.name = str(context.name,'工作区名称',500)
    this.fs = new Files(context.path)
    this.scope = hash([this.workspaceId,insensitive(this.fs.root)]).slice(0,20)
    this.key = 'tianshu.v1.' + this.scope
    this.home = '.tianshu/' + this.scope
  }
  async load(recoveryHead = null) {
    const head = recoveryHead ?? await this.storage.get(this.key)
    this.anchor = head ?? null
    this.db = blank(this.scope)
    if (head) {
      need(/^[a-f0-9]{64}$/.test(head.sha),'本机存档指针无效')
      const data = this.fs.read(this.home + '/ledger/' + head.sha + '.json', 64 * MiB)
      need(digest(data) === head.sha, '项目记录发生变动，已禁止派工。请从备份恢复原记录')
      this.db = JSON.parse(decoder.decode(data))
      need(this.db.schema === 1 && this.db.scope === this.scope && this.db.rev === head.rev, '记录版本或工作区不一致')
      verifyLog(this.db.events)
    }
    return this
  }
  async save() {
    const current = await this.storage.get(this.key) ?? null
    need(hash(current) === hash(this.anchor), '工作区已更新，请重新读取后再操作')
    verifyLog(this.db.events)
    this.db.rev++
    this.db.previous = this.anchor?.sha ?? null
    const data = Buffer.from(JSON.stringify(this.db))
    need(data.length < 64 * MiB, '记录已满，请先导出历史')
    const head = { rev:this.db.rev, sha:digest(data) }
    this.fs.put(this.home + '/ledger/' + head.sha + '.json', data)
    await this.storage.set(this.key,head)
    this.anchor = head
  }
  dir(run) { return this.home + '/runs/' + run.id }
  put(run, name, data) { return this.fs.put(this.dir(run) + '/' + relative(name), data) }
  inputFiles(run, files) {
    let total = 0
    return uniq(list(files, '输入',16).map(publicPath), '输入').map(file => {
      const data = this.fs.read(file,8 * MiB)
      need((total += data.length) <= 32 * MiB,'输入总量超过 32 MiB')
      return { path:file, ...this.put(run,'inputs/' + file,data) }
    })
  }
  copy(record, dest) {
    return this.fs.put(dest, this.fs.checked(record))
  }
  // Watch for changes outside the assigned directory without opening unrelated private files.
  // The receipt reports the coverage explicitly. No attempt is made to roll back such changes.
  inventory() {
    const entries = []
    const exclusions = ['.git','.tianshu','node_modules','__pycache__','.venv','.pytest_cache']
    const walk = (base, prefix, depth) => {
      need(depth <= 55,'工作区目录层级过深')
      for (const item of fs.readdirSync(base, {withFileTypes:true})) {
        if (exclusions.includes(item.name)) continue
        const name = prefix + item.name
        const absolute = path.join(base,item.name)
        const stat = fs.lstatSync(absolute,{bigint:true})
        need(entries.length < 150000,'工作区超过 15 万个目录项，请使用更小的工作区')
        if (stat.isDirectory() && !stat.isSymbolicLink()) {
          entries.push([name+'/',String(stat.ino)])
          walk(absolute,name + '/',depth + 1)
        } else entries.push([name,String(stat.size),String(stat.mtimeNs),String(stat.ctimeNs),String(stat.ino),String(stat.nlink)])
      }
    }
    walk(this.fs.root,'',0)
    const sha = createHash('sha256')
    for (const row of entries.sort((a,b) => a[0] < b[0] ? -1 : 1)) sha.update(JSON.stringify(row))
    return { sha256:sha.digest('hex'), count:entries.length, exclusions }
  }
}

export function checkOutput(data, spec) {
  need(data.length > 0,'空成果 ' + spec.path)
  if (spec.format !== 'binary') {
    const text = decoder.decode(data)
    need(text.trim(), '文件没有有效内容 ' + spec.path)
    if (spec.format === 'json') {
      try { JSON.parse(text) } catch { throw new Error('无效 JSON ' + spec.path) }
    }
    for (const literal of spec.contains) need(text.includes(literal),'成果缺少指定内容 “' + literal + '”')
  }
  return { path:spec.path, size:data.length, sha256:digest(data), format:spec.format,
    checks:['非空', ...(spec.format === 'binary' ? [] : ['UTF-8']),
      ...(spec.format === 'json' ? ['JSON 解析'] : []), ...spec.contains.map(x=>'包含 ' + x)] }
}

// A stopped worker may have left a subset of its declared outputs. Surface each
// one independently; never trust a self-reported list or import an extra file.
export function checkpointFiles(p,run,a) {
  if (!a.task || !confirmedExit(a.exit) || a.status!=='failed') return []
  frozenCheckpoint(run,a)
  const task=run.plan.tasks.find(t=>t.id===a.task)
  return task.files.flatMap(spec=>{
    const file=a.folder+'/out/'+spec.path
    if (!p.fs.exists(file)) return []
    const bytes=p.fs.read(file)
    let check
    try { check=checkOutput(bytes,spec) } catch { return [] }
    const previous=a.checkpoint?.files?.find(x=>x.path===spec.path && x.sha256===check.sha256)
    const author=previous?.author || {action:a.id,bot:a.bot,agent:a.agent,model:a.model,session:a.session}
    return [{path:spec.path,sha256:check.sha256,bytes:check.size,author}]
  })
}
function frozenCheckpoint(run,a) {
  need(run.approval && a.run===run.id && a.scope===run.scope && a.round===run.round &&
    canExecute(run,run.plan.tasks.find(t=>t.id===a.task),a.role,a.checkpoint),'交接范围与已批任务不一致')
}
export function saveCheckpoint(p,run,a,selections) {
  const items=uniq(list(selections,'保留的实物',16).map(x=>str(x,'实物摘要',250)),'保留的实物')
  if(!items.length) return []
  const files=checkpointFiles(p,run,a)
  return items.map(key=>{
    const f=files.find(x=>x.path+'|'+x.sha256===key)
    need(f,'交接文件已变化或不在批准范围内')
    const data=p.fs.checked({...f,file:a.folder+'/out/'+f.path})
    return {...f,...p.put(run,'objects/'+f.sha256,data)}
  })
}

// A partially written file is useful context but must not be counted as completed.
// Drafts travel under in/progress, never in the result set or review proof.
export function retainDrafts(p,run,a,files) {
  if (!a.task || !confirmedExit(a.exit) || a.status!=='failed') return []
  frozenCheckpoint(run,a)
  const task=run.plan.tasks.find(t=>t.id===a.task)
  let total=0
  return task.files.flatMap(spec=>{
    if(files.some(f=>f.path===spec.path)) return []
    const file=a.folder+'/out/'+spec.path
    const prior=a.checkpoint?.drafts?.find(f=>f.path===spec.path)
    if(!p.fs.exists(file)) return prior?[prior]:[]
    const bytes=p.fs.read(file)
    if(!bytes.length) return prior?[prior]:[]
    need((total+=bytes.length)<=64*MiB,'交接草稿总量超限')
    const sum=digest(bytes)
    if(prior?.sha256===sum) return [prior]
    const carry=a.checkpoint?.files?.find(f=>f.path===spec.path && f.sha256===sum)
    const author=carry?.author||{action:a.id,bot:a.bot,agent:a.agent,model:a.model,session:a.session}
    return [{path:spec.path,author,...p.put(run,'objects/'+sum,bytes)}]
  })
}

export function collect(project, run, a, report) {
  const spec = run.plan.tasks.find(t => t.id === a.task)
  const folder = a.folder + '/out'
  const files = project.fs.tree(folder)
  need(hash(files) === hash(spec.files.map(f=>f.path).sort()),'产物缺失、大小写不符或出现未授权文件')
  let total = 0
  const outputs = spec.files.map(f => {
    const data = project.fs.read(folder + '/' + f.path)
    need((total += data.length) <= 64 * MiB, '单项成果总量超过 64 MiB')
    const checked = checkOutput(data,f)
    const carry=a.checkpoint?.files?.find(x=>x.path===f.path)
    need(!carry || carry.sha256===checked.sha256, '前任已封存文件发生变动，需重新核对 ' + f.path)
    const stored = project.put(run,'objects/' + checked.sha256, data)
    return { ...checked, ...stored, ...(carry?{inherited:carry.author}:{}) }
  })
  // The same verified response can be replayed after the process stops between
  // writing a proof and saving its ledger pointer. Keep the timestamp stable.
  const proof = { task:a.task, role:a.role, attempt:a.id, outputs, report, started:a.at }
  return { ...proof, record:project.put(run,'checks/' + a.id + '.json',pretty(proof)) }
}

export function verifyResult(project, run, taskId) {
  const result = run.results.find(r => r.task === taskId)
  const task = run.plan.tasks.find(t=>t.id === taskId)
  const action=run.attempts.find(x=>x.id===result?.attempt)
  need(task && result && action && action.role===result.role && action.status==='done' &&
    canExecute(run,task,result.role,action.checkpoint), '缺少上游产物 ' + taskId)
  const {record, ...body} = result
  need(hash(JSON.parse(project.fs.checked(record))) === hash(body), '检查记录与任务不一致')
  need(result.outputs.length === task.files.length,'文件数量发生变动')
  for (const [i,f] of result.outputs.entries()) {
    need(f.path === task.files[i].path, '成果路径与批准版本不一致')
    checkOutput(project.fs.checked(f),task.files[i])
  }
  return result
}

export function snapshot(project, run) {
  const files = []
  for (const t of run.plan.tasks) {
    const result = verifyResult(project,run,t.id)
    files.push(...result.outputs.map(o => ({ path:o.path, bytes:o.bytes, sha256:o.sha256, task:t.id, checks:o.checks,
      ...(o.inherited ? {inherited:o.inherited} : {}) })))
  }
  const manifest = { schema:1, project:run.scope, run:run.id, mode:run.mode, approval:run.approval.hash,
    round:run.round, selected:run.selected, inputs:run.inputs.map(({path,bytes,sha256})=>({path,bytes,sha256})),
    ...(run.governance?{governance:run.governance,approvedBy:run.approval.actor}:{}),
    ...(run.topology?{topology:run.topology,topologyHash:run.topologyHash}:{}),
    ...(run.knowledge?{citation:run.knowledge}:{}),
    plan:run.plan, files, evidence:run.results.map(r=>({task:r.task,sha256:r.record.sha256,report:r.report})) }
  const record = project.put(run,'sealed/' + run.round + '/manifest.json',pretty(manifest))
  return { round:run.round, record, files, at:now() }
}

export function checkSnapshot(project,run) {
  const snap = run.snapshots.at(-1)
  need(snap && snap.round === run.round,'没有本轮的冻结证据')
  project.fs.checked(snap.record)
  need(snapshot(project,run).record.sha256 === snap.record.sha256,'冻结包不一致')
  for (const file of run.inputs) project.fs.checked(file)
  return snap
}

export function deliver(project,run,decision) {
  const snap = checkSnapshot(project,run)
  const {at,...choice}=decision
  const dest = project.dir(run) + '/delivery/' + snap.record.sha256.slice(0,12)+'-'+hash(choice).slice(0,10)
  for (const result of run.results) for (const output of result.outputs)
    project.copy(output, dest + '/files/' + output.path)
  need(hash(project.fs.tree(dest + '/files', 1600)) === hash(snap.files.map(f=>f.path).sort()),'交付文件集合有异')
  project.copy(snap.record,dest + '/manifest.json')
  const record = decisionRecord(project,dest+'/decision.json','decision',{ decision, approval:run.approval,
    ...(run.topology?{topologyHash:run.topologyHash,interventions:run.passed}:{}),
    reviews:run.reviews, issues:run.issues, snapshot:snap.record.sha256 })
  const summary = project.fs.put(dest+'/交付说明.txt',deliverySummary(run,snap,decision))
  return { dest, record, summary, snapshot:snap.record.sha256 }
}

function deliverySummary(run,snap,decision) {
  const lines=['天枢  /  '+run.title,'',
    (run.mode==='practice'?'沙盘演练 · 模拟回执':'原生任务')+'  |  '+decision.actor+'  |  '+decision.at,
    '案卷  '+run.id,'工作区  '+run.scope,'立项  '+run.approval.hash,'快照  '+snap.record.sha256,
    ...(run.topology?['机构链路  '+describe(run.topology,run.governance),
      ...run.passed.map(g=>'用户介入  '+g.where+' · '+g.at+'  '+g.note)]:[]),
    '完整清单见 manifest.json，裁定与各轮独立意见见 decision.json。','',
    '一  需求',run.goal,
    ...(run.knowledge?['引用  '+run.knowledge.title+' · '+run.knowledge.source+' · 第 '+run.knowledge.line+' 行']:[]),
    '', '二  成果与检查',
    '下列文件均在 files 目录中。程序复核文件集合、内容摘要与声明的断言。岗位自报的测试单独列出。']
  for(const task of run.plan.tasks) {
    const r=run.results.find(x=>x.task===task.id)
    lines.push('',task.id+'  /  '+r.role,task.job,'验收条件  '+task.accept)
    for(const f of r.outputs) {
      lines.push('  '+f.path+'  ·  '+f.bytes+' B','  SHA-256  '+f.sha256,'  已检查  '+f.checks.join('、'))
      if(f.inherited) lines.push('  沿用前任  '+f.inherited.action+' · '+f.inherited.bot)
    }
    for(const t of r.report.tests) lines.push('岗位记录  '+t.result+' · '+t.method)
    for(const item of r.report.sources) lines.push('出处  '+item)
    for(const item of r.report.limitations) lines.push('限制  '+item)
  }
  const count=run.reviews.filter(x=>x.round===run.round).length
  lines.push('',count===2?'三  双审与裁定':'三  审查与裁定')
  if(!count) lines.push('本案未启用独立审查。')
  for(const item of run.reviews.filter(x=>x.round===run.round))
    lines.push(item.role+'  /  '+item.report.summary)
  if(count && !run.issues.length) lines.push((count===2?'双审':'单席审查')+'没有列出编号问题。')
  for(const item of run.issues) lines.push(item.id+'  '+(item.open?'未解决':'已通过')+' · '+item.text+
    '  /  整改 '+item.rounds+' 轮', '依据  '+item.evidence)
  if(decision.acceptLimits) lines.push('本次交付记录了对上述限制的接受。')
  if(decision.note) lines.push('裁定说明  '+decision.note)
  if(run.assistant && run.optional) lines.push('','四  成果摘要',
    ...(run.summaryTarget?['本案设置  '+summaryLabel(run.summaryTarget)]:[]),
    run.assistant.skipped ? run.assistant.reason : run.assistant.summary)
  return lines.join('\r\n')+'\r\n'
}

// A crash can leave an immutable file before the host storage pointer is saved.
// Only reuse an identical decision, including its actor, scope and input digest.
export function decisionRecord(p,file,key,doc) {
  if (p.fs.exists(file)) {
    const prior = p.fs.json(file,16*MiB)
    const stamp=prior[key]?.at
    need(Number.isFinite(Date.parse(stamp)) && new Date(stamp).toISOString()===stamp,'裁定时间异常')
    need(hash(prior)===hash({...doc,[key]:{...doc[key],at:stamp}}),'已存裁定与本次不一致')
    doc[key].at=stamp
  }
  return p.fs.put(file,pretty(doc))
}

export function verifyRecords(p,run) {
  verifyRoute(run)
  for (const f of run.inputs) p.fs.checked(f)
  if (run.original) {
    const path=p.dir(run)+'/plan/original.json'
    need(hash(p.fs.json(path))===hash(run.original),'原案与原始记录不一致')
  }
  if (run.approval) {
    frozen(run)
    const signed=JSON.parse(p.fs.checked(run.planRecord))
    p.fs.checked(signed.spec)
    need(signed.approval.hash===run.approval.hash && hash(signed.plan)===hash(run.plan),'立项记录不一致')
    if(run.topology) need(hash(signed.topology)===run.topologyHash,'立项时的机构链路不一致')
    if(run.summaryTarget) need(hash(signed.summaryTarget)===hash(run.summaryTarget),'立项时的摘要岗位不一致')
  }
  for (const a of run.attempts) {
    if (a.status!=='done') continue
    p.fs.checked(a.prompt)
    p.fs.checked(a.request)
    p.fs.checked(a.response)
    if(a.kind==='summary') {
      const index=[run.assistant,...(run.pastIndexes||[])].find(x=>x?.attempt===a.id)
      const source=p.fs.json(a.request.file).material.index
      const report=p.fs.json(a.response.file)
      need(index && hash(source)===index.sourceHash && report.result.summary===index.summary &&
        hash(report.binding)===hash(a.binding),'摘要与原始回执不一致')
    }
    if (a.proof) p.fs.checked(a.proof)
  }
  for (const item of run.reviews) {
    const response=JSON.parse(new TextDecoder().decode(p.fs.checked(item.record)))
    need(hash(response.result)===item.rawHash,'原始审查与封存记录不一致')
  }
}
