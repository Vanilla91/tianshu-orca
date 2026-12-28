import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {performance, weights} from '../src/personnel.mjs'
import {ENG} from '../src/contracts.mjs'
import fs from 'node:fs'
import path from 'node:path'

const exam={title:'工程材料核验',role:ENG,ready:true,candidates:['丙号 2.0','甲号 1.0','乙号 [3.0]'],
  prompts:['基础题','岗位题','实战题'],budget:'仅使用现有答卷，三位无共享额度'}
test('三试封名、淘汰、匿名阅卷、复读及备官铨选均不触发 Bot 更换',async t=>{
  const f=await fixture(t)
  let s=await f.op('exam',exam)
  for(let stage=0;stage<3;stage++) {
    const e=s.exam
    assert.equal(e.stage,stage)
    assert.equal(e.phase,'collect')
    assert.equal(e.candidates.length,stage===0?3:2)
    const answers=e.candidates.map((c,i)=>({id:c.id,answer:c.name+' 我的答卷 · '+i}))
    s=await f.op('submit',{papers:answers})
    assert.equal(s.exam.phase,'grade')
    const visible=JSON.stringify(s)
    for(const name of exam.candidates) assert.ok(!visible.includes(name))
    for(const c of e.candidates) assert.ok(!visible.includes(c.id))
    f.reload()
    assert.deepEqual((await f.read()).exam,s.exam)
    const rows=s.exam.papers.map((p,i)=>({serial:p.serial,value:stage===0&&i===0?48:91,reason:'逐项检验'}))
    await assert.rejects(f.op('grade',{rows:rows.slice(1)}))
    s=await f.op('grade',{rows})
  }
  assert.equal(s.exam.phase,'finished')
  const selected=s.exam.candidates.filter(c=>c.eligible)
  assert.equal(selected.length,2)
  assert.equal(selected[0].results[2].score,91)
  await assert.rejects(f.op('reserve',{candidate:s.exam.candidates.find(c=>!c.eligible).id,status:'备官',reason:'无'}))
  const final=await f.op('reserve',{candidate:selected[0].id,status:'备官',reason:'工具、额度已核对'})
  assert.equal(final.exam.candidates.find(c=>c.id===selected[0].id).decisions[0].status,'备官')
  assert.equal(f.commands.length,0)
})
test('试前接入条件、三轮分数线和答卷人数校验',async t=>{
  const f=await fixture(t)
  for(const bad of [{ready:false},{marks:[60,101,70]},{candidates:['同一人','同一人']},{budget:''},{prompts:['test']}])
    await assert.rejects(f.op('exam',{...exam,...bad}))
  await f.op('exam',exam)
  await assert.rejects(f.op('submit',{papers:[]}))
  await assert.rejects(f.op('submit',{papers:[{id:'1'},{id:'1'},{id:'1'}]}))
})
test('一张空卷不会锁死其他答卷，备官榜跨场查询且原件变化时停止铨选',async t=>{
  const f=await fixture(t)
  let s=await f.op('exam',exam)
  const incomplete=s.exam.candidates.map((c,i)=>({id:c.id,answer:i===1?'':'修改之前'}))
  await assert.rejects(f.op('submit',{papers:incomplete}))
  for(let stage=0;stage<3;stage++){
    const papers=s.exam.candidates.map((c,i)=>({id:c.id,answer:'修改之后 '+i}))
    s=await f.op('submit',{papers})
    assert.deepEqual((await f.op('registry')).items,[])
    s=await f.op('grade',{rows:s.exam.papers.map((x,i)=>({serial:x.serial,value:90+i,reason:'说明'}))})
  }
  const board=(await f.op('registry')).items
  assert.equal(board.length,3)
  assert.equal(board[0].scores[2],92)
  assert.equal(board[0].status,'待铨选')
  const c=s.exam.candidates.find(x=>x.name===board[0].candidate)
  const body={candidate:c.id,status:'备官',reason:'三轮符合要求'}
  await f.op('reserve',body)
  assert.equal((await f.op('registry')).items[0].status,'备官')
  const p=await f.project()
  fs.writeFileSync(path.join(f.root,p.db.exams[0].rounds[0].papers[0].original.file),'改动')
  await assert.rejects(f.op('reserve',body))
  assert.ok((await f.op('registry')).items.every(x=>x.status==='待核原件'))
  await f.op('exam',{...exam,title:'另一场'})
  assert.equal((await f.op('registry')).items.length,3)
})
test('日常履历量化与门槛，演练不计，未见账单不折算，样本按岗和难度分开',async t=>{
  const f=await fixture(t)
  await f.op('new',{mode:'practice'});await f.approve();await f.decide('deliver')
  assert.equal((await f.op('stats')).rows.length,0)
  await f.through();await f.decide('deliver')
  let stats=await f.op('stats')
  assert.equal(stats.unknown,7)
  assert.equal(stats.rows.filter(x=>x.role===ENG).length,2)
  assert.equal(stats.rows.find(x=>x.task==='code').reported.cost,0.3)
  assert.ok(stats.groups.every(g=>g.total===null))
  const row=stats.rows.find(r=>r.task==='code')
  await f.op('assess',{run:row.run,attempt:row.attempt,model:'已核对版本',cost:0.7,unit:'CNY',
    scores:[100,90,90,95,94,98,100],evidence:'测试底稿 01'})
  stats=await f.op('stats')
  assert.equal(stats.unknown,6)
  assert.equal(stats.money[0].total,0.7)
  assert.equal(stats.groups.find(g=>g.model==='已核对版本').complete,1)
  assert.equal(weights.reduce((a,b)=>a+b),100)
  const db=(await f.project()).db
  for(let i=0;i<6;i++) {
    const r=structuredClone(db.runs[0])
    const a=r.attempts.find(x=>x.task==='code')
    a.id='action'+i; a.model='isolated-version'
    r.attempts=[a]
    db.runs.push(r)
    db.ledger.push({attempt:a.id,scores:[100,90,80,90,100,70,100]})
  }
  const full=performance(db).groups.find(g=>g.model==='isolated-version')
  assert.equal(full.total,91.5)
  assert.equal(full.stats[0].trend,0)
})
test('历史出题只可针对同岗位、已交付的任务',async t=>{
  const f=await fixture(t)
  await f.through()
  assert.deepEqual((await f.op('bank',{role:ENG})).items,[])
  await f.decide('deliver')
  const bank=await f.op('bank',{role:ENG})
  assert.equal(bank.items.length,2)
  const first=bank.items[0]
  await assert.rejects(f.op('exam',{...exam,source:{run:first.run,task:'source'}}))
  await f.op('exam',{...exam,source:{run:first.run,task:first.task}})
})
