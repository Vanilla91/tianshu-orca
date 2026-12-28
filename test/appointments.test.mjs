import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fixture, seatRows, document, tasks } from './fixtures.mjs'
import { ENG, RESEARCH, ARCH, INSPECT, AUDIT, roster, approvalFor, planOf, hash } from '../src/contracts.mjs'
import { Engine } from '../src/engine.mjs'

test('A01 / A07 新任务跟新任，已派回执仍归原身份，签批不变',async t=>{
  const f=await fixture(t)
  await f.gate()
  const s=await f.approve()
  const signature=s.run.approval.hash
  const row=f.rows.find(x=>x.name===ENG)
  row.model='model-updated'
  const n=await f.tick()
  const old=n.run.attempts.find(a=>a.task==='code')
  const next=n.run.attempts.find(a=>a.task==='guide')
  assert.equal(old.model,'model-2')
  assert.equal(old.status,'done')
  assert.equal(next.model,'model-updated')
  assert.equal(n.run.approval.hash,signature)
  assert.equal(approvalFor((await f.project()).db.runs[0]),signature)
  assert.notEqual(next.session,old.session)
  assert.ok(!JSON.stringify(n.run.plan).includes('model-'))
})
test('A02 拒绝任何层级的模型、Agent、推理档位覆盖和不属于执行岗的任务',async t=>{
  for(const key of ['model','agent','effort','model_id','provider']) {
    assert.throws(()=>planOf({...document,[key]:'x'}))
    assert.throws(()=>planOf({tasks:[{...tasks[0],[key]:'x'}]}))
    assert.throws(()=>planOf({tasks:[{...tasks[0],files:[{path:'a',[key]:'x'}]}]}))
  }
  assert.throws(()=>planOf({tasks:[{...tasks[0],role:AUDIT}]}))
  const f=await fixture(t)
  await assert.rejects(f.op('new',{mode:'native',goal:'hello',model:'override'}))
  assert.equal(f.sends.length,0)
})
test('A03 / A04 停任局部等待，复任后去重，依赖完成才继续', async t=>{
  const f=await fixture(t);await f.gate()
  const who={role:ENG,bot:f.rows.find(x=>x.name===ENG).id}
  await f.op('hold',who)
  let s=await f.approve()
  assert.deepEqual(s.run.blocked.map(x=>x.task),['code'])
  assert.deepEqual(f.sends.filter(x=>x.task).map(x=>x.task),['source'])
  s=await f.tick()
  assert.equal(s.run.results[0].task,'source')
  await f.op('reinstate',who)
  await f.op('advance');await f.op('advance')
  assert.deepEqual(f.sends.filter(x=>x.task).map(x=>x.task),['source','code'])
  await f.tick();await f.op('advance')
  assert.deepEqual(f.sends.filter(x=>x.task).map(x=>x.task),['source','code','guide'])
})
test('A05 远程同名、同名重建、重名、错误身份及未知暂停状态都不能冒名',()=>{
  const base=seatRows(), r=base[0]
  const disabled=rows=>assert.equal(roster(rows,{[r.name]:r.id})[0].available,false)
  disabled([...base,r])
  for(const fields of [{id:'recreated'},{id:null},{id:'--bot'},{hostId:'ssh:other'},{paused:null},{paused:true},{onClient:'other'},{remote:true}])
    disabled([{...r,...fields},...base.slice(1)])
  disabled([r,{...base[1],id:r.id}])
  assert.ok(roster(base)[0].available)
})
test('A06 名册型号不可见时记录未知，仍发给唯一原生 ID',async t=>{
  const f=await fixture(t)
  f.rows.forEach(x=>delete x.model)
  const s=await f.init()
  assert.equal(s.run.attempts[0].model,null)
  assert.equal(f.sends[0].bot,f.rows[0].id)
})
test('A08 发送后记账前断开，重启并对账，未知状态零重投',async t=>{
  const opts={lost:ARCH}
  const f=await fixture(t,opts)
  const a=await f.init()
  assert.equal(a.run.attempts[0].status,'uncertain')
  assert.equal(a.run.attempts[0].messageId,null)
  f.sends[0].hidden=true
  f.reload()
  await f.op('advance');await f.op('advance')
  assert.equal(f.sends.length,1)
  opts.recoverReceipt=true
  const b=await f.op('advance')
  assert.equal(b.run.attempts[0].messageId,f.sends[0].messageId)
  assert.equal(b.run.phase,'plan')
  f.sends[0].hidden=false
  const s=await f.tick()
  assert.equal(s.run.phase,'advice')
  assert.equal(f.sends.filter(x=>x.role===ARCH).length,1)
})
test('A09 回执中的项目、任务、版本、身份、内容摘要必须与请求一致',async t=>{
  const f=await fixture(t)
  for(const patch of [{binding:{project:'wrong'}},{binding:{task:'other'}},{binding:{bot:'other'}},
    {binding:{input:'other'}},{binding:{run:'other'}},{binding:{round:8}},{digest:'f'.repeat(64)},{extra:true}]) {
    await f.init()
    f.finish(f.sends.at(-1),patch)
    const s=await f.op('advance')
    assert.equal(s.run.attempts.at(-1).status,'failed')
    assert.equal(s.run.phase,'plan')
    assert.equal(s.run.plan,null)
  }
})
test('A10 两席同时拿到同版材料，单份意见对面板不可见',async t=>{
  const f=await fixture(t)
  await f.gate();await f.approve();await f.tick();await f.tick()
  const inspect=f.sends.find(x=>x.role===INSPECT),audit=f.sends.find(x=>x.role===AUDIT)
  assert.notEqual(inspect.id,audit.id)
  assert.equal(inspect.req.binding.snapshot,audit.req.binding.snapshot)
  assert.equal(inspect.req.binding.input,audit.req.binding.input)
  assert.deepEqual(inspect.req.material,audit.req.material)
  assert.ok(!JSON.stringify(inspect.req.material).includes('findings'))
  assert.notEqual(inspect.dir,audit.dir)
  const half=await f.tick(x=>x===inspect)
  assert.deepEqual(half.run.reviews,[])
  assert.deepEqual((await f.op('history')).reviews,[])
  assert.equal(half.run.phase,'review')
  const full=await f.tick()
  assert.equal(full.run.reviews.length,2)
  assert.equal(full.run.phase,'decision')
})
test('A10 相同会话或复制同份回执不能完成双审',async t=>{
  const f=await fixture(t);await f.gate();await f.approve();await f.tick();await f.tick()
  const i=f.sends.find(x=>x.role===INSPECT),a=f.sends.find(x=>x.role===AUDIT)
  a.id=i.id
  const copied={summary:'复制的答复',findings:[],rechecked:[]}
  f.finish(i,{result:copied});f.finish(a,{result:copied})
  await assert.rejects(f.op('advance'),/会话/)
  a.id='unique-chat'
  const s=await f.op('advance')
  assert.equal(s.run.phase,'review')
  assert.equal(s.run.attempts.at(-1).status,'failed')
  assert.equal(s.run.reviews.length,0)
})
test('A11 冻结记录原样复读，新入口不继承旧型号限制',async t=>{
  const f=await fixture(t)
  const done=await f.through()
  const file=(await f.project()).db.runs[0].planRecord
  const before=fs.readFileSync(path.join(f.root,file.file))
  f.reload(); f.rows[2].model='another'
  const next=await f.gate()
  assert.deepEqual(done.run.plan.tasks.map(t=>t.role),next.run.plan.tasks.map(t=>t.role))
  assert.deepEqual(before,fs.readFileSync(path.join(f.root,file.file)))
  assert.equal((await f.op('verify',{run:done.run.id})).files,3)
  assert.notEqual(done.run.id,next.run.id)
})
test('A12 明确额度耗尽才标为额度，保留检查点，先验前任退出再交接',async t=>{
  const f=await fixture(t);await f.gate();await f.approve()
  const x=f.sends.find(x=>x.task==='code')
  f.finish(x,{failure:'quota'})
  const a=await f.tick()
  assert.equal(a.run.results[0].task,'source')
  const failed=a.run.attempts.find(a=>a.task==='code')
  assert.equal(failed.reason,'quota')
  await f.op('advance')
  assert.equal(f.sends.filter(x=>x.task==='code').length,1)
  const remaining={attempt:failed.id,note:'只继续求和函数'}
  x.status='pending'
  await assert.rejects(f.op('handoff',remaining),/前任/)
  x.status='settled'
  await f.op('handoff',remaining)
  assert.equal(f.sends.at(-1).role,ENG)
  assert.equal(f.sends.at(-1).req.checkpoint.remaining,remaining.note)
  assert.equal(f.sends.at(-1).req.checkpoint.previous,failed.id)
  assert.equal(f.sends.filter(x=>x.task==='source').length,1)
})
test('同一状态并发提交只创建一个任务，演练与原生记录分开',async t=>{
  const f=await fixture(t)
  const s=await f.read()
  const args={op:'new',scope:s.scope,revision:s.revision,mode:'native',goal:'并发测试'}
  const r=await Promise.allSettled([f.app.call(args),f.app.call(args)])
  assert.equal(r.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(f.sends.length,1)
  assert.equal((await f.read()).runs.length,1)
})
test('伪造批准或修改已批准计划后禁止后继派工',async t=>{
  const f=await fixture(t);await f.gate()
  await assert.rejects(f.op('approve',{original:hash({}),selected:[]}))
  assert.equal(f.sends.length,2)
  await f.approve();f.finishAll()
  const p=await f.project(), run=p.db.runs[0]
  run.plan.tasks[0].job='篡改'
  const e=new Engine(p,f.native)
  await e.advance(run)
  assert.equal(f.sends.length,4)
  assert.equal(run.results.length,0)
})
test('任免需显式意图、目录合法型号、本机身份匹配；候补不自动替换',async t=>{
  const f=await fixture(t)
  const row=f.rows.find(x=>x.name===ENG)
  const body={role:ENG,bot:row.id,agent:'codex',model:'candidate'}
  await f.op('pin',{role:ENG,bot:row.id})
  await assert.rejects(f.op('appoint',body),/默认配置/)
  await assert.rejects(f.op('appoint',{...body,applyNative:true,model:'auto'}))
  await f.op('appoint',{...body,applyNative:true})
  assert.equal(row.model,'candidate')
  assert.equal(f.commands.filter(c=>c[1]==='set').length,1)
})
test('原生任免回执缺失只停该岗，重启和重试不会静默再次写设置',async t=>{
  const f=await fixture(t)
  const row=f.rows.find(x=>x.name===ENG)
  const body={role:ENG,bot:row.id,agent:'codex',model:'candidate',applyNative:true}
  await f.op('pin',{role:ENG,bot:row.id})
  const call=f.native.call
  f.native.call=async args=>{
    const value=await call(args)
    return args[0]==='bot'&&args[1]==='set'?{}:value
  }
  await assert.rejects(f.op('appoint',body),/勿重复/)
  f.reload()
  await assert.rejects(f.op('appoint',body))
  assert.equal(f.commands.filter(c=>c[1]==='set').length,1)
  const roster=await f.op('roster')
  assert.equal(roster.seats.filter(s=>s.available).length,7)
  assert.equal(roster.history[0].source,'intent')
  await f.op('reinstate',{role:ENG,bot:row.id})
  assert.equal((await f.op('roster')).seats.filter(s=>s.available).length,8)
})
