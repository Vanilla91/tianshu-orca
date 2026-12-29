import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture,document} from './fixtures.mjs'
import {hash,uid} from '../src/contracts.mjs'
import {standard,toggle,move,validateTopology,sequence,automaticPhases,location,occupant,readyLayout,
  ARCH,COUNSEL,ENG,RESEARCH,SPECIAL,INSPECT,AUDIT,ASSIST,people,roles} from '../src/topology.mjs'
import {routedPlan,verifyRoute} from '../src/routing.mjs'
import {caseView,background} from '../src/service.mjs'
import {bridgePlan} from '../src/packets.mjs'
import {institutionView,nodeForm} from '../src/institution.mjs'
import {encode,home,runView} from '../src/ui.mjs'
import {nextSteps} from '../src/engine.mjs'
import {activeReviews} from '../src/routing.mjs'

const [first,final]=people
const demo=(f,governance='wise')=>f.op('new',{mode:'practice',governance})
const update=async(f,topology)=>f.op('topology',{topology,previous:(await f.read()).topologyHash})
const off=(...ids)=>ids.reduce(toggle,standard())
const at=(tree,slot)=>tree.rows.findIndex(row=>row.includes(slot))
const before=(tree,slot,destination)=>move(tree,slot,'insert',at(tree,destination))
const after=(tree,slot,destination)=>move(tree,slot,'insert',at(tree,destination)+1)
const pass=(f,run,note='')=>f.op('passGate',{gate:run.gate.id,note,run:run.id})
const approve=(f,run)=>f.op('approve',{selected:[],original:run.originalHash,run:run.id})

test('默认链路和原版一致，双分支可拆分、倒序、合并，跨阶段换岗跟随身份启停',()=>{
  const t=standard()
  assert.deepEqual(validateTopology(t),t)
  assert.deepEqual(automaticPhases(t,'wise'),[])
  assert.deepEqual(automaticPhases(t,'foolish'),['approval','decision'])
  const step=before(t,RESEARCH,ENG)
  assert.deepEqual(sequence(step).teams,[[RESEARCH],[ENG,SPECIAL]])
  assert.deepEqual(sequence(move(step,RESEARCH,'join',at(step,ENG))).teams,[[ENG,SPECIAL,RESEARCH]])
  const order=before(t,AUDIT,INSPECT)
  assert.deepEqual(sequence(order).reviewers,[AUDIT,INSPECT])
  const switched=move(toggle(t,COUNSEL),COUNSEL,'swap',AUDIT)
  assert.equal(occupant(switched,COUNSEL),AUDIT)
  assert.equal(sequence(switched).adviser,AUDIT)
  assert.deepEqual(sequence(switched).reviewers,[INSPECT])
  assert.equal(location(before(t,first,ARCH),first),'拟案前')
  assert.equal(location(after(step,final,RESEARCH),final),'工程、攻坚前')
  assert.deepEqual(t,standard())
})

test('拒绝重复、越权、混层、缺岗、逆序、摘要提前和全停执行，旧窗口不能覆盖新配置',async t=>{
  const f=await fixture(t)
  const tree=standard(), {topologyHash}=await f.read()
  for(const invalid of [
    {...tree,run:'x'},{...tree,off:['unknown']},{...tree,off:[first,first]},
    {...tree,bots:tree.bots.map(()=>ARCH)},{...tree,rows:tree.rows.slice(1)},
    {...tree,rows:tree.rows.toReversed()},off(ENG,RESEARCH,SPECIAL)
  ]) await assert.rejects(update(f,invalid))
  assert.equal(occupant(move(tree,ASSIST,'swap',ARCH),ARCH),ASSIST)
  assert.throws(()=>before(tree,ASSIST,ENG),/摘要/)
  assert.throws(()=>move(tree,ENG,'join',at(tree,AUDIT)),/并行/)
  assert.throws(()=>before(tree,INSPECT,ARCH),/顺序/)
  assert.equal((await f.read()).revision,0)
  await update(f,toggle(tree,AUDIT))
  await assert.rejects(f.op('topology',{previous:topologyHash,topology:tree}),/其他窗口/)
  const one=await f.read()
  f.reload()
  assert.deepEqual((await f.read()).topology,one.topology)
  assert.equal((await update(f,one.topology)).revision,one.revision)
  const id=f.context.id
  f.context.id=uid()
  assert.deepEqual((await f.read()).topology,tree)
  f.context.id=id
  assert.equal((await update(f,tree)).topologyHash,topologyHash)
})

test('插入和移动用户节点，后台推进、切换配置、重启不能穿过未确认的介入点',async t=>{
  const f=await fixture(t)
  let tree=before(standard(),first,ARCH)
  tree=after(before(tree,RESEARCH,ENG),final,RESEARCH)
  await update(f,tree)
  const a=await demo(f)
  assert.equal(a.run.gate.slot,first)
  assert.equal(a.run.attempts.length,0)
  assert.equal((await f.op('advance')).run.gate.id,a.run.gate.id)
  assert.equal(a.run.governance,'wise')
  assert.deepEqual(a.run.mandate.auto,['approval','decision'])
  assert.equal(background({...(await f.project()).db.runs[0],mode:'native'}),false)
  await assert.rejects(f.op('passGate',{gate:uid()}),/过期/)
  await f.op('pause')
  await assert.rejects(pass(f,a.run),/过期/)
  await f.op('resume')
  await update(f,standard())
  f.reload()
  const b=await pass(f,a.run,'查看目标')
  assert.equal(b.run.phase,'work')
  assert.equal(b.run.gate.slot,final)
  assert.equal(b.run.passed[0].note,'查看目标')
  assert.equal(b.run.approval.delegated,true)
  assert.deepEqual(b.run.attempts.map(x=>x.role),[ARCH,COUNSEL,RESEARCH])
  assert.deepEqual(b.run.plan.tasks.find(x=>x.id==='stock').deps,['river'])
  assert.deepEqual(b.run.topology,tree)
  assert.deepEqual(b.topology,standard())
  await assert.rejects(pass(f,a.run),/过期/)
  let c=await pass(f,b.run,'已看到坐标')
  assert.equal(c.run.phase,'repair')
  assert.equal(c.run.gate.slot,final)
  assert.notEqual(c.run.gate.id,b.run.gate.id)
  c=await pass(f,c.run)
  assert.equal(c.run.phase,'delivered')
  assert.equal(c.run.passed.length,3)
  assert.equal((await f.op('verify')).files,3)
  const p=await f.project()
  const run=p.db.runs[0]
  assert.equal(p.fs.json(run.delivery.record.file).interventions.length,3)
  assert.equal(p.fs.json(run.delivery.dest+'/manifest.json').topologyHash,hash(tree))
  assert.match((await f.op('summary')).text,/已看到坐标/)
  run.topology.off=[ARCH]
  assert.throws(()=>verifyRoute(run),/变化/)
  assert.throws(()=>caseView(run),/变化/)
  assert.equal((await demo(f)).run.phase,'approval')
})

test('跨机构交换职责，派工按实际 Bot 计，验收编号和复查按职责计',async t=>{
  const f=await fixture(t)
  let tree=move(standard(),ARCH,'swap',INSPECT)
  tree=move(tree,ENG,'swap',AUDIT)
  await update(f,tree)
  const a=await demo(f)
  assert.equal(a.run.attempts[0].role,INSPECT)
  const {run}=await approve(f,a.run)
  assert.equal(run.phase,'decision')
  assert.equal(run.attempts.find(x=>x.task==='stock').role,AUDIT)
  assert.deepEqual(run.reviews.map(x=>x.role),[ARCH,ENG])
  assert.equal(run.issues[0].id,'INS-01')
  assert.equal(run.issues[0].role,ARCH)
  const b=await f.decide('repair')
  assert.equal(b.run.issues[0].open,false)
  await f.decide('deliver')
  assert.equal((await f.op('verify')).files,3)
})

test('关闭拟案、轻审、两席审查和介入点，单岗也能交付且不会声称已经双审',async t=>{
  const f=await fixture(t)
  const tree=off(first,final,...roles.filter(x=>x!==ENG))
  await update(f,tree)
  const {run}=await demo(f)
  assert.equal(run.phase,'delivered')
  assert.equal(run.attempts.length,4)
  assert.ok(run.attempts.every(x=>x.role===ENG))
  assert.equal(run.reviews.length,0)
  assert.equal(run.advice.items.length,0)
  assert.equal(run.approval.delegated,true)
  assert.equal(run.decisions[0].delegated,true)
  const result=await f.op('summary')
  assert.match(result.text,/未启用独立审查/)
  assert.doesNotMatch(result.text,/双审/)
  assert.equal((await f.op('verify')).files,3)
})

test('单审仍可整改和复验，关闭的 Bot 既不派工也不进入接力',async t=>{
  const f=await fixture(t)
  await update(f,off(COUNSEL,RESEARCH,AUDIT,ASSIST))
  const a=await demo(f)
  assert.equal(a.run.phase,'approval')
  assert.deepEqual(a.run.attempts.map(x=>x.role),[ARCH])
  await assert.rejects(f.op('approve',{selected:[],original:a.run.originalHash,relay:['bridge']}),/建设接力/)
  const b=await approve(f,a.run)
  assert.equal(b.run.reviews.length,1)
  assert.equal(b.run.reviews[0].role,INSPECT)
  const c=await f.decide('repair')
  assert.equal(c.run.issues[0].open,false)
  assert.ok(c.run.attempts.every(a=>!c.run.topology.off.includes(a.role)))
  assert.equal((await f.decide('deliver')).run.phase,'delivered')
})

test('真实通道按工程链和逆序双审依次派发，中间介入时不揭示前席意见',async t=>{
  const f=await fixture(t)
  let tree=before(standard(),RESEARCH,ENG)
  tree=before(tree,AUDIT,INSPECT)
  tree=before(tree,final,INSPECT)
  await update(f,tree)
  await assert.rejects(f.init(),/委托范围/)
  await f.op('new',{mode:'native',goal:'验证串行',delegate:true,maxWork:10})
  const plan=f.sends[0].req.material.routing
  assert.deepEqual(plan.teams,[[RESEARCH],[ENG,SPECIAL]])
  await f.tick()
  assert.equal((await f.tick()).run.phase,'approval')
  await f.approve()
  assert.deepEqual(f.sends.map(x=>x.role),[ARCH,COUNSEL,RESEARCH])
  await f.tick()
  const code=f.sends.at(-1)
  assert.equal(code.task,'code')
  assert.ok(code.req.material.inputs.some(x=>x.path==='in/files/source.json'))
  await f.tick()
  assert.equal(f.sends.at(-1).task,'guide')
  await f.tick()
  assert.equal(f.sends.at(-1).role,AUDIT)
  assert.equal(f.sends.length,6)
  const b=await f.tick()
  assert.equal(b.run.gate.slot,final)
  assert.equal(b.run.phase,'review')
  assert.equal(b.run.reviews.length,0)
  assert.equal(b.runs[0].background,false)
  await f.op('advance')
  assert.equal(f.sends.length,6)
  await pass(f,b.run)
  assert.equal(f.sends[6].role,INSPECT)
  assert.deepEqual(f.sends[5].req.material,f.sends[6].req.material)
  await f.op('takeControl')
  const reveal=await f.tick()
  assert.equal(reveal.run.phase,'decision')
  assert.equal(reveal.run.reviews.length,2)
  await f.decide('deliver')
  assert.equal((await f.op('verify')).files,3)
})

test('激活顺序不得覆盖任务本身依赖，拒绝反向依赖和给停用岗位派工',()=>{
  assert.throws(()=>routedPlan(bridgePlan,{mode:'native',topology:before(standard(),SPECIAL,ENG)}),/反向依赖/)
  assert.throws(()=>routedPlan(bridgePlan,{mode:'native',topology:off(ENG)}),/未激活/)
  assert.deepEqual(routedPlan(document,{mode:'native',topology:before(standard(),RESEARCH,ENG)}).tasks[0].deps,['source'])
  assert.throws(()=>routedPlan(document,{mode:'native',topology:after(standard(),SPECIAL,ENG)}),/缺少机构图/)
})

test('昏君仍可全托管，圣人逐项允行不会代替介入点，超出范围自动转人工',async t=>{
  const f=await fixture(t)
  const tree=before(standard(),first,COUNSEL)
  await update(f,tree)
  const a=await demo(f,'foolish')
  assert.equal(a.run.phase,'delivered')
  assert.equal(a.run.passed.length,0)
  const b=await demo(f,'sage')
  assert.equal(b.run.tickets[0].role,ARCH)
  const c=await f.op('permit',{ticket:b.run.tickets[0].id})
  assert.equal(c.run.gate.slot,first)
  assert.equal(c.run.tickets.length,0)
  const d=await pass(f,c.run)
  assert.equal(d.run.tickets[0].role,COUNSEL)
  await f.op('stop')
  await update(f,off(first))
  await f.op('new',{mode:'native',goal:'验收限制',delegate:true,maxWork:2})
  await f.tick()
  const limited=await f.tick()
  assert.equal(limited.run.phase,'approval')
  assert.match(limited.run.manualReason,/超出/)
  assert.equal(limited.runs[0].background,false)
})

test('仅用在任岗能让任意一名在任 Bot 独立工作，保留介入配置，不把停用者重新启用',async t=>{
  const f=await fixture(t)
  const original=off(final)
  for(const role of roles) {
    const tree=readyLayout(original,[{role,available:true}])
    assert.equal(sequence(tree).planner,role)
    assert.equal(sequence(tree).reviewers.length,0)
    assert.deepEqual(sequence(tree).teams.flat().map(x=>occupant(tree,x)),[role])
    assert.deepEqual(automaticPhases(tree,'wise'),['decision'])
  }
  assert.throws(()=>readyLayout(off(ENG),[{role:ENG,available:true},{role:ASSIST,available:true,gatewayOnly:true}]),/激活/)
  const ready=readyLayout(original,[{role:ARCH,available:true}])
  await update(f,ready)
  const a=await demo(f)
  const b=await approve(f,a.run)
  assert.equal(b.run.phase,'delivered')
  assert.ok(b.run.attempts.every(x=>x.role===ARCH))
  assert.equal((await f.op('verify')).files,3)
})

test('侧栏按实际配置展示节点、位置和委托说明，转义可变型号，未放行不显示逐项或裁定按钮',async t=>{
  const f=await fixture(t)
  const tree=before(off(SPECIAL),first,COUNSEL)
  const view=await update(f,tree)
  const seats=(await f.op('roster')).seats
  seats[0].model='<img onerror=evil>'
  const html=encode(institutionView(view,{seats}))
  assert.equal(html.match(/data-org="/g).length,10)
  assert.match(html,/轻审前/)
  assert.match(html,/&lt;img onerror=evil&gt;/)
  assert.doesNotMatch(html,/<img onerror/)
  assert.match(html,/data-org="TIANSHU-Specialist"[^>]+aria-pressed="false"/)
  const options=encode(nodeForm(tree,first,seats))
  assert.match(options,/插入到交付之前/)
  assert.match(options,/停用此节点/)
  assert.match(encode(home(view,{governance:'wise'})),/自动处理立项/)
  const r=encode(runView(await demo(f)))
  assert.match(r,/放行并继续/)
  assert.doesNotMatch(r,/data-act="(?:approve|deliver|permit)"/)
})

test('遍历 1024 组启停设置和跨岗绑定，停用者永不入队，演练路径覆盖每个活动串行组',()=>{
  let base=before(standard(),SPECIAL,ENG)
  base=before(base,RESEARCH,ENG)
  base=before(base,AUDIT,INSPECT)
  base=move(move(base,ARCH,'swap',ENG),COUNSEL,'swap',INSPECT)
  const all=[...roles,...people]
  let valid=0
  for(let mask=0;mask<1<<all.length;mask++) {
    const tree={...base,off:all.filter((_,i)=>(1<<i)&mask)}
    if(!sequence(tree).teams.length) {
      assert.throws(()=>validateTopology(tree))
      continue
    }
    valid++
    const run={topology:validateTopology(tree),mode:'practice',governance:'wise',attempts:[],issues:[],selected:[],round:0,version:1}
    run.plan=routedPlan(bridgePlan,run)
    run.reviewRoles=activeReviews(run)
    for(const phase of ['plan','advice','work','review']) {
      const steps=nextSteps({...run,phase})
      assert.ok(steps.every(x=>roles.includes(x.role)&&!tree.off.includes(x.role)))
      if(phase==='work') assert.equal(steps.length,3)
    }
  }
  assert.equal(valid,896)
})
