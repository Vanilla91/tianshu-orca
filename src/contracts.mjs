import { createHash, randomUUID } from 'node:crypto'
import { summaryLabel } from './identity.mjs'

import { offices, ARCH, COUNSEL, ENG, RESEARCH, SPECIAL, ASSIST, INSPECT, AUDIT, workers, occupant, canRelay, describe } from './topology.mjs'
export { offices, ARCH, COUNSEL, ENG, RESEARCH, SPECIAL, ASSIST, INSPECT, AUDIT, workers }
export const constructionRelay = [SPECIAL,RESEARCH,ENG]
export const confirmedExit = value=>['success','failure','cancellation','cancelled'].includes(value)
export const quotaExit = a=>a.reason==='quota' &&
  (a.exit==='success' || a.exit==='failure' && a.quotaSource==='host')
export const roleName = id => offices.find(x => x.role === id)?.title
export const uid = () => randomUUID().replaceAll('-', '').slice(0, 20)
export const now = () => new Date().toISOString()
export const digest = data => createHash('sha256').update(data).digest('hex')
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  }
  const text = JSON.stringify(value)
  need(text !== undefined && !(typeof value === 'number' && !Number.isFinite(value)), '记录中有无效值')
  return text
}
export const hash = value => digest(canonical(value))
export const pretty = value => JSON.stringify(value, null, 2) + '\n'

export function need(condition, message) {
  if (!condition) throw new Error(message)
}
export function str(v, name, max = 2000) {
  need(typeof v === 'string' && v.trim().length > 0 && v.length <= max && !v.includes('\0'),
       name + '须为 1–' + max + ' 个字符')
  return v
}
export function list(v, name, max = 20, min = 0) {
  need(Array.isArray(v) && v.length >= min && v.length <= max, name + '须有 ' + min + '–' + max + ' 项')
  return v
}
export function uniq(a, name) {
  need(a.length === new Set(a).size, name + '存在重复')
  return a
}
export function integer(v, desc, min, max) {
  need(Number.isSafeInteger(v) && v >= min && v <= max, desc + '须为 ' + min + '–' + max + ' 的整数')
  return v
}
export function exact(obj, keys, label = '请求') {
  need(obj && typeof obj === 'object' && !Array.isArray(obj), label + '格式错误')
  for (const key of Object.keys(obj)) need(keys.includes(key), label + '不接受字段 ' + key)
  return obj
}
export function one(v, choices, label) {
  need(choices.includes(v), label + '不在允许范围内')
  return v
}
export function token(v, label) {
  need(typeof v === 'string' && /^[a-zA-Z0-9][\w-]{0,39}$/.test(v) &&
    !['constructor', 'prototype'].includes(v), label + '须以字母或数字开头，允许横线、下划线，最多 40 位')
  return v
}
export function relative(v) {
  str(v, '路径', 800)
  need(v === v.normalize('NFC') && !/[\\:<>"|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(v), '路径含不可用字符，请使用 / 分隔')
  for (const segment of v.split('/')) {
    need(segment && segment.trim() === segment && !segment.endsWith('.') &&
      !/^(con(in\$|out\$)?|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i.test(segment), '不安全的路径 ' + v)
  }
  return v
}
export function publicPath(v) {
  str(v, '相对路径', 180)
  relative(v)
  need(v.split('/').length<=12,'请将输入或成果路径控制在 12 层以内')
  need(!v.split('/').some(part => part.startsWith('.') ||
    /^(?:node_modules|credentials?|secrets?|private[_-]?key|id_rsa|id_ed25519)(\.|$)/i.test(part)) &&
    !/\.(?:pem|key|pfx|p12|kdbx|jks|env|lnk|url|scf|desktop)$/i.test(v), '不接收隐藏目录、凭据或快捷方式')
  return v
}

export function planOf(doc,withAdvice=false) {
  exact(doc, ['tasks', 'parallel', 'budget'], '任务书（只认岗位）')
  const parallel = integer(doc.parallel ?? 2, '并发上限', 1, 4)
  const budget = integer(doc.budget ?? 12, '执行次数上限', 1, 60)
  const tasks = list(doc.tasks, '任务', 20, 1).map(t => {
    exact(t, ['id', 'role', 'job', 'deps', 'files', 'accept', 'difficulty'], '任务（只认岗位）')
    const id = token(t.id, '任务 ID')
    const files = list(t.files, '预期成果', 16, 1).map(file => {
      const f = typeof file === 'string' ? { path: file } : file
      exact(f, ['path', 'format', 'contains'], '文件')
      const path = publicPath(f.path)
      const format = one(f.format ?? (/\.json$/i.test(path) ? 'json' : 'text'),
        ['text','json','binary'], '文件格式')
      const contains = list(f.contains ?? [], '必含文本', 10).map(x => str(x, '必含文本', 150))
      need(format !== 'binary' || !contains.length, '二进制文件不能声明文本断言')
      return { path, format, contains }
    })
    return { id, role: one(t.role, workers, '执行岗位'), job: str(t.job,'职责',1800),
      deps: uniq(list(t.deps, '依赖').map(x => token(x, '依赖 ID')), '依赖'), files,
      accept: str(t.accept,'验收条件',withAdvice?8500:1000), difficulty: one(t.difficulty ?? '常规',['基础','常规','攻坚'],'难度') }
  })
  uniq(tasks.map(t => t.id.toLowerCase()), '任务 ID')
  need(budget >= tasks.length, '执行次数不足以完成首轮')
  const paths = tasks.flatMap(t => t.files.map(f => f.path.toLowerCase()))
  need(paths.length <= 80, '单案最多 80 个成果文件')
  uniq(paths, '写入范围')
  for (const p of paths) need(!paths.some(q => q.startsWith(p + '/')), '文件和目录范围冲突 ' + p)
  const seen = new Set()
  for (const t of tasks) for (const dep of t.deps)
    need(tasks.some(x => x.id === dep), '找不到依赖 ' + dep)
  while (seen.size < tasks.length) {
    const ready = tasks.filter(t => !seen.has(t.id) && t.deps.every(d => seen.has(d)))
    need(ready.length, '任务依赖存在环，请检查 ' + tasks.filter(t => !seen.has(t.id)).map(t => t.id).join('、'))
    ready.forEach(t => seen.add(t.id))
  }
  return { parallel, budget, tasks }
}

export function adviceOf(v, plan) {
  exact(v, ['summary', 'items'], '轻审意见')
  const items = list(v.items, '轻审意见').map((x, i) => {
    exact(x, ['task', 'reason', 'add'], '轻审建议')
    need(plan.tasks.some(t => t.id === x.task), '建议引用了未知任务')
    return { id: 'LR-' + String(i + 1).padStart(2, '0'), task:x.task,
      reason:str(x.reason,'理由',500), add:str(x.add,'补充验收条件',350) }
  })
  return { summary:str(v.summary,'轻审结论',1400), items }
}
export function revise(run, selected) {
  const plan = structuredClone(run.original)
  for (const id of uniq(list(selected, '采纳项'), '采纳项')) {
    const item = run.advice.items.find(x => x.id === id)
    need(item, '未知轻审意见')
    const t = plan.tasks.find(t => t.id === item.task)
    t.accept += '\n' + item.id + ' ' + item.add
  }
  return planOf(plan,true)
}

export function reviewOf(v, run, role, duty=role) {
  exact(v, ['summary', 'findings', 'rechecked'], '独立审查')
  const prefix = duty === INSPECT ? 'INS-' : 'AUD-'
  const existing = run.issues.filter(x => x.id.startsWith(prefix)).length
  const findings = list(v.findings, '意见', 20).map((x, i) => {
    exact(x, ['task', 'severity', 'text', 'evidence'], '编号意见')
    need(run.plan.tasks.some(t => t.id === x.task), '意见未指向本案任务')
    return { id:prefix + String(existing + i + 1).padStart(2, '0'), task:x.task,
      severity:one(x.severity,['一般','重大','阻断'],'严重程度'),
      text:str(x.text,'问题',700), evidence:str(x.evidence,'依据',700), role, rounds:0, open:true }
  })
  uniq(findings.map(f => f.task + ':' + f.text.trim()),'意见内容')
  const rechecked = list(v.rechecked ?? [],'复验',40).map(x => {
    exact(x, ['id','pass','evidence'], '复验意见')
    need(typeof x.pass === 'boolean', '缺少复验结果')
    return { id:str(x.id,'意见号',20), pass:x.pass, evidence:str(x.evidence,'复验依据',700) }
  })
  uniq(rechecked.map(x => x.id),'复验项')
  need(hash(rechecked.map(x => x.id).sort()) === hash([...run.selected].sort()), '需逐条复验本轮所选意见')
  return { summary:str(v.summary,'审查结论',3000), findings, rechecked }
}

export function roster(raw, pins = {}, holds = {}) {
  return offices.map(office => {
    const rows = raw.filter(x => x.name === office.role)
    const r = rows[0]
    const id = r?.id || null
    const remote = r && (r.on || r.onClient || r.remote || r.server || r.client || r.environment && r.environment !== 'local' ||
      r.hostId && r.hostId !== 'local')
    const status = !r ? '空缺' : rows.length !== 1 ? '重名' : remote ? '非本机' :
      !id || !/^[a-zA-Z0-9-]{1,80}$/.test(id) || raw.filter(x => x.id === id).length !== 1 ? '身份不明' :
      pins[office.role] && pins[office.role] !== id ? '身份变更' :
      r.paused !== false ? '已暂停' : holds[office.role] ? '本项目停任' : '在任'
    return { ...office, status, id, agent:r?.agent || null, model:r?.model || null, effort:r?.effort || null,
      pinned:pins[office.role] || null, available:status === '在任' }
  })
}
export function event(db, run, type, detail) {
  const row = { at:now(), type, detail, run:run?.id ?? null, previous:db.events.at(-1)?.hash ?? null }
  db.events.push({ ...row, hash:hash(row) })
}
export function verifyLog(events) {
  let previous = null
  for (const {hash: expected, ...e} of events) {
    need(previous === e.previous && hash(e) === expected, '日志链不完整')
    previous = expected
  }
}
export function approvalFor(run) {
  return hash({ schema:1, scope:run.scope, run:run.id, goal:run.goal, mode:run.mode,
    inputs:run.inputs, original:run.original, advice:run.advice, selected:run.accepted,
    ...(run.knowledge ? {knowledge:run.knowledge} : {}),
    ...(run.redesign ? {redesign:run.redesign} : {}),
    ...(run.governance ? {governance:run.governance,mandate:run.mandate ?? null} : {}),
    ...(run.topology ? {topology:run.topology} : {}),
    ...(run.relay?.length ? {relay:run.relay,order:constructionRelay} : {}),
    ...(run.summaryTarget ? {summaryTarget:run.summaryTarget} : {}),
    plan:planOf(run.plan,true), version:run.version, optional:run.optional })
}
export function canExecute(run,task,role,via=null) {
  if(!task || !workers.includes(task.role) || run.topology?.off.includes(role)) return false
  if(occupant(run.topology,task.role)===role) return true
  if(!canRelay(run.topology) || !workers.includes(role)) return false
  if(task.role!==SPECIAL || !run.relay?.includes(task.id) || !via) return false
  const prior=run.attempts.find(x=>x.id===via.previous)
  return !!(prior && prior.task===task.id && prior.status==='handoff' && prior.handoff?.nextRole===role &&
    (prior.role===role || (quotaExit(prior) &&
      constructionRelay[constructionRelay.indexOf(prior.role)+1]===role)))
}
export function frozen(run) {
  need(run.approval && run.approval.hash === approvalFor(run) &&
    run.approval.actor === actorFor(run,run.approval.delegated), '批准版本缺失或已变动')
}
export function actorFor(run,automatic=false) {
  if (automatic) {
    need(run.mandate && (run.governance==='foolish'||run.topology && run.mandate.auto?.length),'本案未委托自动处理')
    return run.mode==='practice' ? '沙盘自动规则' : '本案委托规则'
  }
  return run.mode==='practice' ? '演练' : '面板用户'
}
export function specification(run) {
  const plan = run.plan
  return ['# ' + run.title, '',run.goal,'','版本 ' + run.version + ' · 并发 ' + plan.parallel + ' · 执行上限 ' + plan.budget,
    '运行方式　'+({wise:run.topology?'明君 · 按图介入':'明君 · 两道裁定',foolish:'昏君 · 本案委托',sage:'圣人 · 逐项允行'}[run.governance||'wise']),
    ...(run.topology?['机构链路　'+describe(run.topology,run.governance)]:[]),
    ...(run.summaryTarget?['成果摘要　'+run.summaryTarget.role+' · '+summaryLabel(run.summaryTarget)]:[]),
    '立项人　'+run.approval.actor,
    ...(run.relay?.length?['建设接力　'+run.relay.join('、')+' · 仅订阅耗尽且核准退出时，攻坚 → 考据 → 工程']:[]),
    ...(run.accepted.length ? ['','## 选批差异',...run.advice.items.filter(x=>run.accepted.includes(x.id))
      .map(x=>'- '+x.id+' · '+x.task+' 追加验收条件　'+x.add)] : []),
    ...plan.tasks.flatMap(t => ['', '## ' + t.id + ' · ' + occupant(run.topology,t.role), t.job, '',
      '依赖　' + (t.deps.join('、') || '无'), '成果　' + t.files.map(x=>x.path).join('、'), '验收　' + t.accept]),
    '', '## 依赖图', '', '```mermaid', 'flowchart TD',
    ...plan.tasks.map((t,i) => '  N' + i + '["' + t.id + ' · ' + roleName(occupant(run.topology,t.role)) + '"]'),
    ...plan.tasks.flatMap((t,i) => t.deps.map(d => '  N' + plan.tasks.findIndex(x=>x.id===d) + ' --> N' + i)),
    '```', ''].join('\n')
}
