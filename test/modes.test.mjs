import fs from 'node:fs'
import path from 'node:path'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {Queue} from '../src/queue.mjs'
import {runView,home,encode} from '../src/ui.mjs'

const delegated={governance:'foolish',mode:'native',delegate:true,goal:'实现带来源的求和工具',maxWork:10}
const practice={mode:'practice'}

test('三等治道同一沙盘，明君选批、昏君托管、圣人逐项，所有流程零模型调用',async t=>{
  const f=await fixture(t)
  const base=await f.read()
  const markup=encode(home(base,{}))
  for(const name of ['明君','圣人','昏君']) assert.ok(markup.includes(name))
  const wise=await f.op('new',practice)
  assert.equal(wise.run.phase,'approval')
  const trust=await f.op('new',{...practice,governance:'foolish'})
  assert.equal(trust.run.phase,'delivered')
  assert.equal(trust.run.round,1)
  assert.equal(trust.run.decisions.at(-1).actor,'沙盘自动规则')
  assert.equal(trust.run.attempts.length,10)
  assert.equal((await f.op('verify')).verified,10)
  assert.ok(encode(runView(trust)).includes('沙盘自动规则'))
  assert.equal(trust.archive.length,0)
  let s=await f.op('new',{...practice,governance:'sage'})
  assert.equal(s.run.attempts.length,0)
  assert.equal(s.run.tickets[0].kind,'plan')
  for(let i=0;i<7;i++) {
    if(s.run.phase==='approval') s=await f.op('approve',{original:s.run.originalHash,selected:[]})
    const old=s.run.tickets[0]
    assert.ok(encode(runView(s)).includes('允行此项'))
    s=await f.op('permit',{ticket:old.id})
    assert.equal(s.run.attempts.length,i+1)
    await assert.rejects(f.op('permit',{ticket:old.id}))
  }
  assert.equal(s.run.phase,'decision')
  assert.equal(s.run.reviews.length,2)
  assert.equal(f.commands.length,0)
})
test('本案委托需要明确意图。预算超出转本人，任务不能借用其他案的委托',async t=>{
  const f=await fixture(t)
  await assert.rejects(f.op('new',{...delegated,delegate:false}))
  await assert.rejects(f.op('new',{...delegated,maxWork:999}))
  await assert.rejects(f.op('new',{...delegated,governance:'invalid'}))
  assert.equal(f.sends.length,0)
  await f.op('new',{...delegated,maxWork:4})
  assert.equal(f.sends[0].req.material.limits.budget,4)
  await f.tick()
  const s=await f.tick()
  assert.equal(s.run.phase,'approval')
  assert.match(s.run.manualReason,/超出/)
  assert.equal(f.sends.length,2)
  const manual=await f.approve()
  assert.equal(manual.run.approval.actor,'面板用户')
  const next=await f.gate()
  assert.equal(next.run.phase,'approval')
  assert.equal(next.run.governance,'wise')
  assert.equal(f.sends.at(-1).req.material.limits,undefined)
})
test('委托可跨重启自动采纳、双审、按意见修复和交付。自动决定不能伪装为本人',async t=>{
  const f=await fixture(t)
  let s=await f.op('new',delegated)
  for(let i=0;i<7;i++) {
    f.reload()
    s=await f.tick()
  }
  assert.equal(s.run.phase,'delivered')
  assert.equal(s.run.round,1)
  assert.equal(s.run.approval.actor,'本案委托规则')
  assert.equal(s.run.decisions[0].action,'repair')
  assert.ok(s.run.decisions.every(d=>d.actor==='本案委托规则'&&d.delegated))
  assert.deepEqual(s.run.accepted,['LR-01'])
  assert.equal(s.runs[0].background,false)
  assert.equal(f.sends.length,10)
  assert.equal(s.archive.length,0)
  assert.equal((await f.op('verify')).files,3)
})
test('委托遇到未测成果和二轮仍未通过均需本人处理，不自动放宽限制',async t=>{
  for(const unresolved of [true,false]){
    const f=await fixture(t,{unresolved})
    let s=await f.op('new',delegated)
    for(let i=0;i<10;i++) {
      if(!unresolved && i===2) f.finish(f.sends.find(x=>x.task==='code'),{result:{summary:'部分确认',
        tests:[{method:'真实运行',result:'未测',log:'缺少环境'}]}})
      s=await f.tick()
    }
    assert.equal(s.run.phase,'decision')
    assert.equal(s.run.delivery,null)
    assert.equal(s.run.round,unresolved?2:1)
    assert.match(s.run.manualReason,unresolved?/委托边界/:/未测/)
    assert.equal(s.runs[0].background,false)
  }
})
test('委托可撤回。暂停与终止不会新派工，转回明君后仍由本人立项和裁定',async t=>{
  const f=await fixture(t)
  await f.op('new',delegated)
  await f.op('pause')
  assert.equal((await f.tick()).runs[0].background,false)
  await f.op('takeControl')
  await f.op('resume')
  const gate=await f.tick()
  assert.equal(gate.run.phase,'approval')
  const next=await f.approve()
  assert.equal(next.run.approval.actor,'面板用户')
  await f.tick();await f.tick()
  const s=await f.tick()
  assert.equal(s.run.phase,'decision')
  assert.equal(s.run.delivery,null)
})
test('圣人模式每次只允行一岗，身份变化原请求失效，两支互不代签',async t=>{
  const f=await fixture(t)
  let s=await f.op('new',{mode:'native',governance:'sage',goal:'有出处的求和工具'})
  const old=s.run.tickets[0].id
  assert.equal(f.sends.length,0)
  f.rows[0].model='changed'
  s=await f.op('permit',{ticket:old})
  assert.equal(f.sends.length,0)
  assert.notEqual(s.run.tickets[0].id,old)
  for (let i=0;i<2;i++) {
    await f.op('permit',{ticket:s.run.tickets[0].id})
    f.reload()
    s=await f.tick()
  }
  s=await f.approve()
  assert.equal(s.run.tickets.length,2)
  const chosen=s.run.tickets[1]
  await f.op('permit',{ticket:chosen.id})
  assert.equal(f.sends.at(-1).task,chosen.task)
  const before=f.sends.length
  await f.tick();await f.tick()
  assert.equal(f.sends.length,before)
  await assert.rejects(f.op('permit',{ticket:chosen.id}))
})
test('后台按工作区与版本串行推进，切走或停用后旧定时器不再投递',async t=>{
  const f=await fixture(t)
  let s=await f.op('new',delegated)
  const jobs=[]
  const queue=new Queue(f.app,()=>assert.fail('对账失败'),fn=>{jobs.push(fn);return {}})
  queue.arm(s);queue.arm(s)
  assert.equal(jobs.length,1)
  f.finishAll()
  await jobs.shift()()
  assert.equal(f.sends.length,2)
  const original=f.context.id
  f.context.id='new-project'
  await jobs.shift()()
  assert.equal(f.sends.length,2)
  assert.equal(jobs.length,0)
  f.context.id=original
  await queue.start()
  f.finishAll()
  queue.stop()
  await jobs.shift()()
  assert.equal(f.sends.length,2)
})
test('不可用会话只冻结一支，恢复静默对账。即便重试也不重复派工',async t=>{
  const f=await fixture(t)
  await f.gate();await f.approve()
  const observe=f.native.observe.bind(f.native)
  f.native.observe=async a=>{ if(a.task==='source') throw Error('无法连接'); return observe(a) }
  const partial=await f.tick()
  assert.equal(partial.run.results[0].task,'code')
  assert.equal(partial.run.attempts.at(-1).observationError,'无法连接')
  const n=f.sends.length
  await f.tick()
  assert.equal(f.sends.length,n)
  f.native.observe=observe
  const rejoined=await f.tick()
  assert.equal(rejoined.run.results.length,2)
  assert.equal(f.sends.length,n+1)
})
test('投递前拒绝可重新核对，未确认会话退出不能按失败交接',async t=>{
  const f=await fixture(t)
  const call=f.native.call
  let reads=0
  f.native.call=async args=>{
    if(args[0]==='bot'&&args[1]==='list'&&++reads===2) throw Error('名册读取中断')
    return call(args)
  }
  const s=await f.init()
  const a=s.run.attempts[0]
  assert.equal(a.notSent,true)
  assert.equal(f.sends.length,0)
  await f.op('handoff',{attempt:a.id,note:'重试拟案'})
  assert.equal(f.sends.length,1)
  f.native.observe=async item=>({session:'unknown',bot:item.bot,state:'failed',reason:'service',outcome:'unknown',detail:'中止状态不明'})
  const stopped=await f.op('advance')
  await assert.rejects(f.op('handoff',{attempt:stopped.run.attempts.at(-1).id,note:'不可重派'}),/退出/)
  assert.equal(f.sends.length,1)
})
test('立项和交付重新核对方案、审查回执和任务书，拒绝静默替换',async t=>{
  const f=await fixture(t)
  const g=await f.gate()
  const original=path.join(f.root,g.home,'runs',g.run.id,'plan','original.json')
  const copy=fs.readFileSync(original)
  fs.writeFileSync(original,'{}')
  await assert.rejects(f.approve(),/原案/)
  fs.writeFileSync(original,copy)
  await f.approve();await f.tick();await f.tick();await f.tick()
  const p=await f.project()
  const r=p.db.runs[0]
  for(const file of [r.reviews[0].record.file,p.fs.json(r.planRecord.file).spec.file]) {
    const dest=path.join(f.root,file)
    const bytes=fs.readFileSync(dest)
    fs.writeFileSync(dest,'tampered')
    await assert.rejects(f.decide('deliver'),/摘要|文件/)
    fs.writeFileSync(dest,bytes)
  }
  assert.equal((await f.read()).run.phase,'decision')
})
