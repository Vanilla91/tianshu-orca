// Shared by the sidebar and the worker. Positions are duties. Occupants are
// Bot identities, so swapping two cards never rewrites either Bot's defaults.
export const offices = [
  ['Architect', '中书省', '拟案'],
  ['Counselor', '门下省', '轻审'],
  ['Engineer', '尚书省', '工程'],
  ['Researcher', '尚书省', '考据'],
  ['Specialist', '尚书省', '攻坚'],
  ['Dispatcher', '尚书省', '本地摘要'],
  ['Inspector', '御史台', '全面验收'],
  ['Auditor', '御史台', '重点审计']
].map(([role, office, title]) => ({role:'TIANSHU-'+role,office,title}))
export const roles=offices.map(o=>o.role)
export const [ARCH,COUNSEL,ENG,RESEARCH,SPECIAL,ASSIST,INSPECT,AUDIT]=roles
export const workers=[ENG,RESEARCH,SPECIAL]
export const checks=[INSPECT,AUDIT]
export const people=['user-1','user-2']
const every=[...roles,...people]
export const isUser=id=>people.includes(id)
export const titleOf=id=>isUser(id)?'用户介入 '+(people.indexOf(id)+1):offices.find(x=>x.role===id)?.title
export const groupOf=slot=>workers.includes(slot)?'work':checks.includes(slot)?'review':
  slot===ARCH?'plan':slot===COUNSEL?'advice':slot===ASSIST?'summary':isUser(slot)?'person':null
export const stages={plan:'拟案',advice:'轻审',work:'执行',review:'审查',summary:'本地摘要',person:'介入'}
export function standard() {
  return {version:1,rows:[[ARCH],[COUNSEL],[people[0]],[...workers],[ASSIST],[...checks],[people[1]]],
    bots:[...roles],off:[]}
}
export const occupant=(tree,slot)=>!tree||isUser(slot)?slot:tree.bots[roles.indexOf(slot)]
export const on=(tree,slot)=>!tree?.off.includes(occupant(tree,slot))
export const isDefault=tree=>!tree || JSON.stringify(tree)===JSON.stringify(standard())
export const canRelay=tree=>workers.every(s=>occupant(tree,s)===s && on(tree,s))
const assert=(ok,why)=>{if(!ok) throw new Error(why)}
const sameSet=(values,all)=>Array.isArray(values) && values.length===all.length && all.every(x=>values.includes(x))
export function validateTopology(input,editing=false) {
  assert(input?.version===1 && Object.keys(input).every(k=>['version','rows','bots','off'].includes(k)),'机构配置版本或字段无效')
  const {rows,bots,off}=input
  assert(sameSet(bots,roles) && occupant(input,ASSIST)===ASSIST,'每个 Bot 只能出现一次。本地摘要固定使用本机网关')
  assert(Array.isArray(off) && off.length<=every.length && off.every(x=>every.includes(x)) &&
    new Set(off).size===off.length,'启停设置包含未知或重复节点')
  assert(Array.isArray(rows) && rows.length<=every.length && rows.every(r=>Array.isArray(r) && r.length>=1 && r.length<=3) &&
    sameSet(rows.flat(),every),'每个岗位和介入点都须在图中恰好出现一次')
  const order=['plan','advice','work','review']
  let last=-1
  for(const row of rows) {
    const kind=groupOf(row[0])
    assert(row.every(s=>groupOf(s)===kind) && (row.length===1 || ['work','review'].includes(kind)),
      '执行岗之间或审查岗之间可以并行')
    if(kind==='summary') {
      assert(last>=2,'本地摘要需要已完成的成果，请放在执行后')
      continue
    }
    if(kind==='person') continue
    const rank=order.indexOf(kind)
    assert(rank>=last,'拟案、轻审、执行、审查须按顺序进行。跨阶段请将 Bot 拖到目标卡片上互换职责')
    last=rank
  }
  const line=rows.flat()
  assert(workers.every(w=>line.indexOf(w)<line.indexOf(ASSIST)),'请将本地摘要放在全部执行岗之后')
  if(!editing) assert(workers.some(slot=>on(input,slot)),'请至少激活一个执行岗，才能保存并交付成果')
  return {version:1,rows:rows.map(row=>[...row]),bots:[...bots],off:every.filter(x=>off.includes(x))}
}
export function toggle(tree,slot) {
  const id=occupant(tree,slot)
  return validateTopology({...tree,off:on(tree,slot)?[...tree.off,id]:tree.off.filter(x=>x!==id)},true)
}
export function readyLayout(tree,seats) {
  const ready=roles.filter(id=>!tree.off.includes(id) && seats?.some(s=>s.available && s.role===id))
  const first=ready.find(id=>id!==ASSIST)
  assert(first,'请先在八岗注册或激活至少一个支持派工的 Bot')
  let next={...tree,off:every.filter(id=>isUser(id)?tree.off.includes(id):!ready.includes(id))}
  // Keep a working path even if the only registered model was assigned to
  // the planning seat. Do not give an executor its own review.
  if(!workers.some(slot=>on(next,slot))) next=move(next,roles[next.bots.indexOf(first)],'swap',ENG)
  return validateTopology(next)
}
// A gap is numbered against the original diagram, before removing the source.
// Joining a row makes a fork. Swapping exchanges occupants only.
export function move(tree,slot,action,to) {
  assert(every.includes(slot),'找不到要移动的节点')
  const next=structuredClone(tree)
  const from=next.rows.findIndex(r=>r.includes(slot))
  if(action==='swap') {
    assert(roles.includes(slot) && roles.includes(to) && ![slot,to].includes(ASSIST),'请把介入点或本地摘要拖到两层之间的连线上')
    const a=roles.indexOf(slot),b=roles.indexOf(to)
    ;[next.bots[a],next.bots[b]]=[next.bots[b],next.bots[a]]
  } else {
    assert(Number.isInteger(to) && to>=0 && to<=next.rows.length,'请选择图中的连线')
    next.rows[from]=next.rows[from].filter(v=>v!==slot)
    if(action==='join') {
      assert(next.rows[to] && ['work','review'].includes(groupOf(slot)),'请选择同一阶段的并行分支')
      next.rows[to].push(slot)
    } else {
      assert(action==='insert','不支持此移动方式')
      next.rows.splice(to,0,[slot])
    }
    next.rows=next.rows.filter(r=>r.length)
  }
  return validateTopology(next,true)
}
export function sequence(tree,governance='wise') {
  const t=tree||standard()
  const a=t.rows.map(row=>groupOf(row[0]))
  const start=a.indexOf('work'), end=a.lastIndexOf('work')
  const last=Math.max(a.lastIndexOf('review'),a.indexOf('summary'))
  const enabled=slot=>on(t,slot) && (governance!=='foolish'||!isUser(slot))
  const range=(from,to)=>t.rows.slice(from,to).map(row=>row.filter(enabled)).filter(r=>r.length)
  const work=range(start,end+1)
  const first=work.flat().find(s=>workers.includes(s))
  const plan=on(t,ARCH)?ARCH:first
  const inspection=range(end+1,last+1)
  return {
    plan:[...range(0,a.indexOf('plan')),[plan]],
    advice:range(a.indexOf('plan')+1,a.indexOf('advice')+1),
    approval:range(a.indexOf('advice')+1,start).flat(),
    work,repair:work,review:inspection,decision:range(last+1).flat(),
    planner:occupant(t,plan),adviser:on(t,COUNSEL)?occupant(t,COUNSEL):null,
    teams:work.filter(r=>workers.includes(r[0])),
    reviewers:inspection.flat().filter(s=>checks.includes(s))
  }
}
export function automaticPhases(tree,mode) {
  const flow=sequence(tree,mode)
  return ['approval','decision'].filter(key=>!flow[key].length)
}
export function location(tree,id) {
  const flow=sequence(tree?.off.includes(id)?toggle(tree,id):tree)
  if(flow.approval.includes(id)) return '选批立项'
  if(flow.decision.includes(id)) return '裁定交付'
  const line=(tree||standard()).rows
  const after=line.slice(line.findIndex(r=>r.includes(id))+1).find(row=>!isUser(row[0]))
  if(!after) return '交付前'
  const labels=after.map(titleOf).join('、')
  return labels+'前'
}
export function describe(tree,governance='wise') {
  const t=tree||standard()
  return t.rows.map(row=>row.filter(s=>(s===ARCH||on(t,s)) && !(governance==='foolish' && isUser(s))).map(slot=>{
    if(slot===ARCH && !on(t,ARCH)) return titleOf(sequence(t).planner)+'岗兼拟案'
    const actual=occupant(t,slot)
    if(isUser(slot)) {
      const point=location(t,slot)
      return point.endsWith('前')?point+'介入':point
    }
    return (slot===ASSIST?'可选摘要':titleOf(slot))+(actual===slot?'':'（'+titleOf(actual)+'岗承办）')
  }).join(' + ')).filter(Boolean).join(' → ')
}
