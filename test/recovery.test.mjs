import fs from 'node:fs'
import path from 'node:path'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture,tasks} from './fixtures.mjs'
import {Engine} from '../src/engine.mjs'
import {dependencyMap,encode} from '../src/ui.mjs'
import {planOf,revise,ASSIST} from '../src/contracts.mjs'
import {gatewayModel,gatewayAgent,summaryTarget} from '../src/identity.mjs'

// Fail exactly before the host stores the next content digest. The bytes of
// the original approval, proof or release must survive an interrupted commit.
async function interruptSave(f,fn) {
  const store=f.host.storage
  const original=store.set.bind(store)
  store.set=(key,value)=>{
    if(key.startsWith('tianshu.v1.')) throw Error('存储指针写入中断')
    return original(key,value)
  }
  try {await assert.rejects(fn(),/存储指针写入中断/)}
  finally {delete store.set;f.reload()}
}
test('立项写盘后宿主中断，同一决定可恢复，既有文件未覆盖且只派发一次',async t=>{
  const f=await fixture(t)
  await f.gate()
  await interruptSave(f,()=>f.approve())
  assert.equal((await f.read()).run.phase,'approval')
  const p=await f.project()
  const plan=path.join(f.root,p.dir(p.db.runs[0]),'plan')
  const saved=fs.readdirSync(plan,{withFileTypes:true}).find(x=>x.isDirectory())
  const at=JSON.parse(fs.readFileSync(path.join(plan,saved.name,'approved.json'))).approval.at
  const s=await f.approve()
  assert.equal(s.run.approval.at,at)
  assert.equal(f.sends.filter(x=>x.task).length,2)
})
test('已写出检查记录后中断，对账重放不会重复投递已完成的两个节点',async t=>{
  const f=await fixture(t)
  await f.gate()
  await f.approve()
  f.finishAll()
  await interruptSave(f,()=>f.op('advance'))
  const s=await f.op('advance')
  assert.equal(s.run.results.length,2)
  assert.equal(f.sends.filter(x=>x.task==='code').length,1)
  assert.equal(f.sends.filter(x=>x.task==='source').length,1)
  assert.equal(f.sends.filter(x=>x.task==='guide').length,1)
})
test('交付说明、决定与实物一致。交付写盘后中断可重读，不接收面板另传的目录路径',async t=>{
  const f=await fixture(t)
  await f.through()
  await interruptSave(f,()=>f.decide('deliver'))
  const s=await f.decide('deliver')
  const report=await f.op('summary')
  assert.match(report.text,/面板用户/)
  assert.ok(report.text.includes(s.run.latest.sha256))
  assert.match(report.text,/INS-01.*未解决/)
  assert.ok(s.run.results.every(x=>x.outputs.every(o=>report.text.includes(o.sha256))))
  f.native.openFolder=async name=>({name})
  const pathResult=await f.op('folder',{path:'C:/not-this'})
  assert.equal(pathResult.name,path.join(f.root,s.run.delivery.dest))
  const target=path.join(f.root,s.run.delivery.summary.file)
  fs.appendFileSync(target,'额外内容')
  await assert.rejects(f.op('verify'),/摘要|文件/)
  await assert.rejects(f.op('archive',{snapshot:s.run.latest.sha256}))
  await assert.rejects(f.op('folder'))
})
test('原生会话只能由本案已绑定的记录打开，双审未揭示前禁止跳转',async t=>{
  const f=await fixture(t)
  await f.gate();await f.approve();await f.tick();await f.tick()
  const half=await f.tick(x=>x.role.endsWith('Inspector'))
  const a=half.run.attempts.find(x=>x.kind==='inspect')
  await assert.rejects(f.op('reveal',{attempt:a.id}),/双审/)
  await f.tick()
  const call=f.native.call
  let args
  f.native.call=async cmd=>{
    if(cmd[2]==='open'){args=cmd;return {}}
    return call(cmd)
  }
  await f.op('reveal',{attempt:a.id,session:'wrong'})
  assert.equal(args[3],a.session)
  assert.ok(args.includes(a.bot))
  await f.op('new',{mode:'practice'})
  await assert.rejects(f.op('reveal',{attempt:a.id}))
})
test('可选摘要失败后仍进入双审，修复版按新实物重新生成摘要',async t=>{
  const f=await fixture(t)
  f.rows.splice(f.rows.findIndex(r=>r.name===ASSIST),1)
  await f.op('register',{role:ASSIST,bot:null,agent:gatewayAgent.id,model:gatewayModel.id})
  const target=summaryTarget((await f.op('roster')).seats.find(s=>s.role===ASSIST))
  await f.op('new',{mode:'native',goal:'独立测试',optional:true,summaryTarget:target})
  await f.tick();await f.tick();await f.approve();await f.tick()
  const decideWithFake=async callback=>{
    f.finishAll()
    const p=await f.project()
    const engine=new Engine(p,f.native,callback)
    await engine.advance(p.db.runs[0])
    return (await f.read()).run
  }
  const first=await decideWithFake(async()=>{throw Error('不可达')})
  assert.equal(first.phase,'review')
  assert.equal(first.assistant.skipped,true)
  await f.tick()
  await f.decide('repair')
  const second=await decideWithFake(async()=>({skipped:false,summary:'修订版',sourceHash:'test'}))
  assert.equal(second.assistant.summary,'修订版')
  assert.equal(second.phase,'review')
})
test('审批与行令图都直接使用同一依赖，不按任务行顺序推断，能够容纳多条建议',async t=>{
  const plan=planOf({tasks:[tasks[2],tasks[0],tasks[1]]})
  const r={plan,steps:[],results:[]}
  const graphic=encode(dependencyMap(r))
  assert.ok(graphic.includes('code → guide')&&graphic.includes('source → guide'))
  assert.ok(!graphic.includes('guide → code'))
  const items=Array.from({length:20},(_,i)=>({id:'LR-'+i,task:'guide',add:'加'.repeat(350)}))
  const result=revise({original:plan,advice:{items}},items.map(x=>x.id))
  assert.equal(result.tasks[0].accept.split('\n').length,21)
  assert.equal(plan.tasks[0].accept,tasks[2].accept)
})
test('宿主指针丢失不自动接管本地账本。同工作区凭恢复码复核并暂停，禁止跨区或覆盖',async t=>{
  const f=await fixture(t)
  const closed=await f.op('new',{mode:'practice',governance:'foolish'})
  await f.op('archive',{snapshot:closed.run.latest.sha256})
  const live=await f.init()
  const code=live.recovery
  const p=await f.project()
  const sent=f.sends.length
  await assert.rejects(f.op('recover',{code}),/覆盖/)
  f.host.storage.delete(p.key)
  f.reload()
  assert.equal((await f.read()).runs.length,0)
  await assert.rejects(f.op('recover',{code:code.replace(live.scope,'0'.repeat(20))}),/其他工作区/)
  const result=await f.op('recover',{code})
  assert.equal(result.runs.length,2)
  assert.equal(result.archive.length,1)
  assert.equal(result.run.paused,true)
  assert.equal(result.runs[0].background,false)
  assert.equal((await f.op('verify',{run:closed.run.id})).files,3)
  assert.equal(f.sends.length,sent)
  await assert.rejects(f.op('recover',{code}))
})
