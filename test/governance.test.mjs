import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hash, verifyLog, planOf, ENG, RESEARCH, AUDIT, INSPECT, publicPath, digest } from '../src/contracts.mjs'
import { checkOutput, Files, Project } from '../src/vault.mjs'
import { tasks, fixture, temp } from './fixtures.mjs'
import { qwenPolicy, receipt, settled } from '../src/orca.mjs'
import { performance } from '../src/personnel.mjs'
import { encode, html, runView } from '../src/ui.mjs'
import { context } from '../src/service.mjs'

test('原生投递与业务完成分离。未批准时无执行岗，原文和编号采纳内容同源',async t=>{
  const f=await fixture(t)
  const goal='  <a>原始目标\n保留换行和空白  '
  const first=await f.op('new',{mode:'native',goal})
  assert.equal(first.run.phase,'plan')
  assert.equal(f.sends[0].req.material.goal,goal)
  assert.equal(first.run.attempts[0].status,'sent')
  assert.equal(first.run.attempts[0].ended,undefined)
  await f.tick();const gate=await f.tick()
  await f.op('advance')
  assert.equal(gate.run.phase,'approval')
  assert.equal(f.sends.filter(x=>x.task).length,0)
  await assert.rejects(f.op('approve',{original:gate.run.originalHash,selected:['LR-99']}))
  const signed=await f.approve()
  assert.equal(signed.run.version,2)
  assert.ok(signed.run.plan.tasks[2].accept.includes('LR-01'))
  const history=await f.op('history')
  assert.match(history.spec,/N0 --> N2/)
  assert.match(history.spec,/LR-01/)
  await assert.rejects(f.approve())
})
test('工作区一致性、远程和 UNC 路径拒绝',async()=>{
  const base={id:'A',path:process.cwd(),name:'app',hostId:'local'}
  const host=row=>({host:{call:async method=>method==='workspace.readContext'?{workspaceId:'A'}:{workspaces:[row]}}})
  assert.deepEqual(await context(host(base)),base)
  await assert.rejects(context(host({...base,id:'B'})))
  await assert.rejects(context(host({...base,hostId:'ssh:remote'})))
  await assert.rejects(context(host({...base,path:'\\\\server\\share'})))
})
test('计划拒绝依赖环、缺失上游、文件冲突、预算和非法目录',()=>{
  const badDoc = ts=>assert.throws(()=>planOf({tasks:ts}))
  badDoc([{...tasks[0],deps:['missing']}])
  badDoc([{...tasks[0],deps:['source']},{...tasks[1],deps:['code']}])
  badDoc([tasks[0],{...tasks[1],id:'CODE'}])
  badDoc([tasks[0],{...tasks[1],files:['LIB/Sum.js']}])
  badDoc([tasks[0],{...tasks[1],files:['lib']}])
  assert.throws(()=>planOf({tasks,budget:2}))
  assert.throws(()=>planOf({tasks,parallel:5}))
  for (const bad of ['.','../escape','con.txt','dir/aux','a/..','/abs','C:\\Users','a//b','a/dir.','a /b',
    'nul','x:y','./secret','.git/config','id_rsa','secret.key','node_modules/code','foo\nbar','\\unc','x.lnk'])
    assert.throws(()=>publicPath(bad),bad)
})
test('不执行成果代码，独立验证空文件、内容断言和 JSON',()=>{
  for (const [data,format,contains] of [['','binary',[]],[' ','text',[]],['{','json',[]],['有正文','text',['缺失']]])
    assert.throws(()=>checkOutput(Buffer.from(data),{path:'x',format,contains}))
  const d=Buffer.from('{"test":true}')
  assert.equal(checkOutput(d,{path:'x',format:'json',contains:['true']}).sha256,digest(d))
})
test('目录联接及硬链接不可当作交付物或读取源，目标文件不变',t=>{
  const root=temp(t), outside=temp(t)
  const vault=new Files(root)
  const original=path.join(outside,'data.txt')
  fs.writeFileSync(original,'retained')
  fs.symlinkSync(outside,path.join(root,'junction'),process.platform==='win32'?'junction':'dir')
  fs.linkSync(original,path.join(root,'alias.txt'))
  assert.throws(()=>vault.read('junction/data.txt'))
  assert.throws(()=>vault.read('alias.txt'))
  assert.throws(()=>vault.put('junction/new.txt','bad'))
  assert.equal(fs.readFileSync(original,'utf8'),'retained')
  assert.equal(fs.readdirSync(outside).length,1)
})
test('旧文件不覆盖，结果在下游派发和交付前再次核验',async t=>{
  const f=await fixture(t)
  await f.gate();await f.approve()
  const s=await f.tick(x=>x.task==='code')
  const p=await f.project()
  const record=p.db.runs[0].results[0].outputs[0]
  assert.throws(()=>p.fs.put(record.file,'other'))
  assert.equal(s.run.results.length,1)
  fs.writeFileSync(path.join(f.root,record.file),'tampered')
  await assert.rejects(f.tick(),/摘要|文件|变动/)
  assert.equal(f.sends.filter(x=>x.task==='guide').length,0)
})
test('目录出现意外变更时保留现场，后继任务停下', async t=>{
  const f=await fixture(t)
  await f.gate();await f.approve()
  fs.writeFileSync(path.join(f.root,'unexpected.txt'),'preserved')
  const s=await f.tick()
  assert.equal(s.run.results.length,0)
  assert.match(s.run.attempts.at(-1).detail,/变动/)
  assert.equal(fs.readFileSync(path.join(f.root,'unexpected.txt'),'utf8'),'preserved')
})
test('投递成功但未生成成果或测试失败不得验收',async t=>{
  const f=await fixture(t)
  await f.gate();await f.approve()
  f.finish(f.sends.find(x=>x.task==='code'),{missing:true})
  f.finish(f.sends.find(x=>x.task==='source'),{result:{summary:'自报完成',tests:[{method:'测试',result:'失败',log:'fail'}]}})
  const s=await f.op('advance')
  assert.equal(s.run.results.length,0)
  assert.equal(s.run.attempts.filter(x=>x.status==='failed').length,2)
  assert.equal(s.run.phase,'work')
})
test('暂停只对账。恢复后核验；终止后迟到回执不改变交付',async t=>{
  const f=await fixture(t)
  await f.init();await f.op('pause')
  let s=await f.tick()
  assert.equal(s.run.phase,'plan')
  assert.equal(s.run.attempts[0].late.state,'ready')
  assert.equal(f.sends.length,1)
  s=await f.op('resume')
  assert.equal(s.run.phase,'advice')
  assert.equal(f.sends.length,2)
  await f.op('stop');s=await f.tick()
  assert.equal(s.run.phase,'stopped')
  assert.equal(s.run.attempts.at(-1).late.state,'ready')
  await assert.rejects(f.op('resume'))
})
test('专项复查不执行整改；只改被选 ID，最多两轮且每版各自封存',async t=>{
  const f=await fixture(t,{unresolved:true})
  const original=await f.through()
  await assert.rejects(f.decide('repair',['INS-02']))
  await assert.rejects(f.decide('repair',['INS-01','INS-01']))
  await assert.rejects(f.op('deliver',{snapshot:original.run.latest.sha256}))
  await f.decide('recheck')
  let s=await f.tick()
  assert.equal(s.run.issues[0].rounds,0)
  assert.equal(f.sends.filter(x=>x.task).length,3)
  for (let n=1;n<=2;n++) {
    await f.decide('repair'); await f.tick(); s=await f.tick()
    assert.equal(s.run.issues[0].rounds,n)
    assert.equal(s.run.phase,'decision')
  }
  assert.equal(s.run.escalated,true)
  await assert.rejects(f.decide('repair'),/上限/)
  assert.equal(f.sends.filter(x=>x.task==='guide').length,3)
  assert.equal(f.sends.filter(x=>x.task==='code').length,1)
  await assert.rejects(f.op('deliver',{snapshot:original.run.latest.sha256,acceptLimits:true}),/过期/)
  const output=await f.decide('deliver')
  assert.equal(output.run.phase,'delivered')
  const proof=await f.op('verify')
  assert.equal(proof.snapshots,4)
})
test('复验意见分歧并列保留，不能把单席通过当结案',async t=>{
  const f=await fixture(t)
  await f.through();await f.decide('repair');await f.tick()
  const x=f.sends.at(-1)
  f.finish(x,{result:{summary:'未达到要求',findings:[],rechecked:[{id:'INS-01',pass:false,evidence:'原文仍缺日期'}]}})
  const s=await f.tick()
  assert.equal(s.run.issues[0].disputed,true)
  assert.equal(s.run.issues[0].open,true)
  assert.equal(s.run.reviews.length,4)
})
test('批准版本变化不得交付，交付后归档与出处检索可重放',async t=>{
  const f=await fixture(t)
  await f.through();await f.decide('repair');await f.tick();await f.tick()
  const delivered=await f.decide('deliver')
  const req={snapshot:delivered.run.latest.sha256}
  await f.op('archive',req)
  const s=await f.op('archive',req)
  assert.equal(s.archive.length,1)
  const hits=(await f.op('search',{query:'来源 source'})).hits
  assert.equal(hits[0].line,2)
  assert.equal(hits[0].path,'guide.md')
  const evidence=await f.op('verify')
  assert.equal(evidence.files,3)
  const file=path.join(f.root,delivered.run.delivery.dest,'files','guide.md')
  fs.appendFileSync(file,'changed')
  await assert.rejects(f.op('verify'))
  assert.equal((await f.op('search',{query:'来源 source'})).hits[0].sha256,hits[0].sha256)
})
test('授权参考资料可引用；演练档案和另一个工作区不能串入原生任务',async t=>{
  const store=new Map(), a=await fixture(t,{},store),b=await fixture(t,{},store)
  const source={title:'检索条目',source:'示例文件第 2 页',text:'第一行\n标记 secret-fixture'}
  await a.op('reference',source);await a.op('reference',source)
  assert.equal((await a.read()).archive.length,1)
  assert.equal((await b.op('search',{query:'标记'})).hits.length,0)
  const ref=(await a.op('search',{query:'标记'})).hits[0]
  const other=await b.read()
  await assert.rejects(a.app.call({op:'advance',scope:other.scope,revision:other.revision}),/切换/)
  await assert.rejects(b.op('new',{goal:'跨项目',mode:'native',ref}))
  await a.op('new',{goal:'引用',mode:'native',ref:{...ref,excerpt:'伪造'}})
  assert.ok(a.sends[0].req.material.knowledge.excerpt.includes('标记'))
  assert.equal(a.sends[0].req.material.knowledge.line,2)
  assert.ok(!a.sends[0].req.material.knowledge.excerpt.includes('伪造'))
  await a.op('new',{mode:'practice'})
  await a.approve()
  const r=await a.decide('deliver')
  await a.op('archive',{snapshot:r.run.latest.sha256})
  assert.deepEqual((await a.op('search',{query:'沙盘桥图'})).hits,[])
  const mock=(await a.op('search',{query:'沙盘桥图',includePractice:true})).hits[0]
  await assert.rejects(a.op('new',{mode:'native',goal:'不引用演练',ref:mock}))
})
test('宿主存储指针绑定记录，检测篡改与过期提交',async t=>{
  const f=await fixture(t)
  const stale=await f.project()
  await f.init()
  await assert.rejects(stale.save())
  const p=await f.project()
  const events=structuredClone(p.db.events)
  events[0].detail='modified'
  assert.throws(()=>verifyLog(events))
  fs.appendFileSync(path.join(f.root,p.home,'ledger',p.anchor.sha+'.json'),' ')
  await assert.rejects(f.read(),/项目记录/)
})
test('Qwen 冷热阈值、600 秒策略、异常状态均有明确判断',()=>{
  const ok={loaded:false,service:true,loading:false,active:0,gpu_total_mib:16000,gpu_used_mib:3000,
    gpu_free_mib:12800,ram_avail_mib:8192,idle_unload_sec:600}
  assert.equal(qwenPolicy(ok),null)
  for(const change of [{active:1},{active:-1},{idle_unload_sec:30},{loading:true},{service:false},
    {gpu_free_mib:12799},{gpu_used_mib:15300},{ram_avail_mib:2000},{active:true},{loaded:true}])
    assert.ok(qwenPolicy({...ok,...change}))
  assert.equal(qwenPolicy({...ok,loaded:true,active_model_id:'qwen4-iq4xs-1m',gpu_free_mib:256,ram_avail_mib:2048}),null)
  assert.ok(qwenPolicy(null))
})
test('原生回执只接受本次编号与匹配摘要；只有明确标签才认为订阅耗尽',()=>{
  const a={id:'a'.repeat(20)}
  assert.throws(()=>receipt({ok:true}))
  for (const reason of ['quota','auth','limit','network','other']) {
    assert.equal(settled(a,{},'success','TSFAIL '+a.id+' '+reason+' detail').reason,reason)
  }
  assert.equal(settled(a,{},'success','network maybe quota').reason,'receipt')
  assert.equal(settled(a,{},'failure','TSOK '+a.id+' '+'a'.repeat(64)).reason,'service')
})
test('模版安全转义和可见状态，拒绝模型注入可执行 DOM',async t=>{
  const f=await fixture(t)
  const title='<img src=x onerror="oops()">'
  const s=await f.op('new',{mode:'native',goal:title})
  const doc=encode(runView(s))
  assert.ok(doc.includes('&lt;img'))
  assert.ok(!doc.includes('<img src=x'))
  assert.equal(encode(html`<b>${["'&<>"]}</b>`),'<b>&#39;&amp;&lt;&gt;</b>')
})
