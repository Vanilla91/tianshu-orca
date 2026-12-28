import fs from 'node:fs'
import path from 'node:path'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {SPECIAL, RESEARCH, ENG, ARCH, AUDIT, digest, pretty} from '../src/contracts.mjs'
import { Engine, overdue } from '../src/engine.mjs'

const plan={parallel:1,budget:6,tasks:[
  {id:'guide',role:SPECIAL,job:'汇总测试成果',deps:[],
    files:[{path:'part1.json',contains:['first']},{path:'part2.json',contains:['second']},'guide.md'],accept:'三份实物一致'}
]}
async function start(t,relay=['guide']) {
  const f=await fixture(t,{plan})
  const s=await f.gate()
  await f.op('approve',{original:s.run.originalHash,selected:[],relay})
  return f
}
test('建设接力：首发攻坚，核实额度与退出后按考据、工程递进，已验文件永久保留首任归属',async t=>{
  const f=await start(t)
  const first=f.sends.at(-1)
  assert.equal(first.role,SPECIAL)
  const one=pretty({first:'one'}), two=pretty({second:'two'})
  fs.writeFileSync(path.join(first.dir,'out','part1.json'),one)
  f.finish(first,{failure:'quota'})
  await f.op('advance')
  const second=f.sends.at(-1)
  assert.equal(second.role,RESEARCH)
  assert.equal(second.req.checkpoint.previous,first.action)
  assert.equal(fs.readFileSync(path.join(second.dir,'out','part1.json'),'utf8'),one)
  fs.writeFileSync(path.join(second.dir,'out','part2.json'),two)
  f.finish(second,{failure:'quota'})
  f.reload()
  await f.op('advance')
  const third=f.sends.at(-1)
  assert.equal(third.role,ENG)
  assert.equal(third.req.material.inherited.length,2)
  assert.equal(third.req.checkpoint.previous,second.action)
  assert.ok(third.req.checkpoint.remaining.includes('guide.md'))
  assert.ok(!third.req.checkpoint.remaining.includes('part1.json'))
  f.finish(third)
  fs.writeFileSync(path.join(third.dir,'out','part1.json'),one)
  fs.writeFileSync(path.join(third.dir,'out','part2.json'),two)
  const review=await f.op('advance')
  assert.equal(review.run.phase,'review')
  const [x,y,z]=review.run.results[0].outputs
  assert.equal(x.inherited.action,first.action)
  assert.equal(y.inherited.action,second.action)
  assert.equal(z.inherited,undefined)
  assert.equal(x.sha256,digest(one))
  assert.equal(y.sha256,digest(two))
  const finished=await f.tick()
  assert.equal(finished.run.phase,'decision')
  assert.equal(finished.run.attempts.filter(a=>a.task==='guide').length,3)
  await f.decide('deliver')
  const v=await f.op('verify')
  assert.equal(v.files,3)
})
test('未选建设接力、普通限流、网络中断均不自动转交',async t=>{
  for(const [selected,reason] of [[false,'quota'],[true,'limit'],[true,'network']]) {
    const f=await start(t,selected?['guide']:[])
    f.finish(f.sends.at(-1),{failure:reason})
    const s=await f.op('advance')
    assert.equal(s.run.attempts.at(-1).reason,reason)
    assert.equal(f.sends.filter(x=>x.task).length,1)
  }
})
test('不能为审计、拟案和普通执行岗指定建设顺位；审查岗耗尽保持原岗', async t=>{
  const f=await fixture(t)
  const g=await f.gate()
  await assert.rejects(f.op('approve',{original:g.run.originalHash,selected:[],relay:['code']}))
  assert.equal(f.sends.length,2)
  await f.approve();await f.tick();await f.tick()
  f.finish(f.sends.find(x=>x.role===AUDIT),{failure:'quota'})
  const s=await f.tick()
  assert.equal(s.run.phase,'review')
  assert.equal(s.run.attempts.at(-1).role,AUDIT)
  assert.equal(f.sends.length,7)
  const other=await fixture(t)
  await other.init()
  other.finish(other.sends[0],{failure:'quota'})
  await other.op('advance')
  assert.equal(other.sends[0].role,ARCH)
  assert.equal(other.sends.length,1)
})
test('已退出的前任可手动选择沿用文件。选取后若原件变化则停止',async t=>{
  const f=await start(t,[])
  const a=f.sends.at(-1)
  const file=path.join(a.dir,'out','part1.json')
  fs.writeFileSync(file,'{"first":1}')
  f.finish(a,{failure:'quota'})
  await f.op('advance')
  const {files}=await f.op('checkpoint',{attempt:a.action})
  assert.equal(files.length,1)
  const item={attempt:a.action,note:'完成剩余文件',keep:[files[0].path+'|'+files[0].sha256]}
  fs.writeFileSync(file,'{"first":2}')
  await assert.rejects(f.op('handoff',item),/变化/)
  assert.equal(f.sends.length,3)
  fs.writeFileSync(file,'{"first":1}')
  await f.op('handoff',item)
  const b=f.sends.at(-1)
  assert.equal(b.req.material.inherited.length,1)
  f.finish(b)
  fs.writeFileSync(path.join(b.dir,'out','part1.json'),'{"first":"changed"}')
  const stopped=await f.op('advance')
  assert.equal(stopped.run.attempts.at(-1).status,'failed')
  assert.match(stopped.run.attempts.at(-1).detail,/前任/)
})
test('整改限期命中时不追加新派工，展期后按原意见继续',async t=>{
  const f=await fixture(t)
  const s=await f.through()
  await assert.rejects(f.op('repair',{ids:['INS-01'],snapshot:s.run.latest.sha256,due:'2001-12-31T00:00:00Z'}))
  const who={role:ENG,bot:f.rows.find(x=>x.name===ENG).id}
  await f.op('hold',who)
  const x=await f.op('repair',{ids:['INS-01'],snapshot:s.run.latest.sha256,due:new Date(Date.now()+86400000).toISOString()})
  assert.equal(x.run.blocked[0].role,ENG)
  const p=await f.project()
  p.db.runs[0].due='2001-01-01T00:00:00Z'
  assert.ok(overdue(p.db.runs[0]));await p.save()
  await f.op('reinstate',who)
  const before=f.sends.length
  await f.op('advance')
  assert.equal(f.sends.length,before)
  await f.op('extend',{due:new Date(Date.now()+86400000).toISOString()})
  assert.equal(f.sends.length,before+1)
  assert.equal(f.sends.at(-1).task,'guide')
})
test('接力传递非空草稿并保留原版，不能把无断言的半成品直接作交付物',async t=>{
  const f=await start(t)
  const a=f.sends.at(-1)
  fs.writeFileSync(path.join(a.dir,'out','guide.md'),'尚未写完')
  fs.writeFileSync(path.join(a.dir,'out','part1.json'),'{"first":')
  f.finish(a,{failure:'quota'})
  await f.op('advance')
  const b=f.sends.at(-1)
  assert.equal(b.req.material.drafts.length,2)
  assert.equal(fs.existsSync(path.join(b.dir,'out','guide.md')),false)
  assert.equal(fs.readFileSync(path.join(b.dir,'in','progress','guide.md'),'utf8'),'尚未写完')
  f.finish(b,{failure:'quota'})
  await f.op('advance')
  assert.equal(f.sends.at(-1).req.material.drafts.length,2)
  assert.equal(fs.readFileSync(path.join(f.sends.at(-1).dir,'in','progress','part1.json'),'utf8'),'{"first":')
})
test('越界额外文件、污染前任已封存文件均会阻断自动接力',async t=>{
  for(const which of ['extra','protected']){
    const f=await start(t)
    const a=f.sends.at(-1)
    fs.writeFileSync(path.join(a.dir,'out','part1.json'),'{"first":1}')
    f.finish(a,{failure:'quota'})
    if(which==='extra') fs.writeFileSync(path.join(a.dir,'out','unknown.md'),'extra')
    else {
      await f.op('advance')
      const b=f.sends.at(-1)
      fs.writeFileSync(path.join(b.dir,'out','part1.json'),'{"first":2}')
      f.finish(b,{failure:'quota'})
    }
    const n=f.sends.length
    const s=await f.op('advance')
    assert.equal(f.sends.length,n)
    assert.ok(s.run.attempts.at(-1).relayError)
  }
})
test('宿主只在明确返回 subscription_exhausted 时触发故障接力，普通服务失败和限流不转岗',async t=>{
  for(const code of ['subscription_exhausted','rate_limit','other']) {
    const f=await start(t)
    const a=f.sends.at(-1)
    f.finish(a,{failure:'quota'})
    const call=f.native.call
    f.native.call=async args=>{
      const result=await call(args)
      if(args[0]==='bot'&&args[1]==='chats') for(const c of result.chats)
        if(c.id===a.id) c.lastTurn={...c.lastTurn,outcome:'failure',error:{code}}
      return result
    }
    const s=await f.op('advance')
    assert.equal(s.run.attempts.at(-1).role,code==='subscription_exhausted'?RESEARCH:SPECIAL)
  }
})
