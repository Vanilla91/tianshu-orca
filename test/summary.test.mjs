import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fixture} from './fixtures.mjs'
import {ASSIST, ENG, INSPECT, AUDIT, ARCH, SPECIAL, standard, toggle, move, occupant} from '../src/topology.mjs'
import {hash} from '../src/contracts.mjs'
import {Native} from '../src/orca.mjs'
import {summaryTarget, gatewayAgent, gatewayModel} from '../src/identity.mjs'
import {encode, home, runView, summaryChoice} from '../src/ui.mjs'
import {seatDetail, seatRow, appointForm} from '../src/seats.mjs'
import {rolesView, historyView} from '../src/views.mjs'
import {institutionView} from '../src/institution.mjs'

const from='["demo-local","qwen4-iq4xs-1m"]'
const to='["ds","deepseek-v4-flash"]'
const options={
  agents:[{id:'dsh',name:'DSH'},{id:'codex',name:'Codex'}],
  catalog:{dsh:[{id:from},{id:to,efforts:['low','high'],isDefault:true}],
    codex:[{id:'gpt-astra',isDefault:true,efforts:['high','max']}]}
}
const seat=async (f,role=ASSIST)=>(await f.op('roster')).seats.find(s=>s.role===role)
const target=async f=>summaryTarget(await seat(f,occupant((await f.read()).topology,ASSIST)))
const enable=async(f,params={})=>f.op('new',{mode:'native',optional:true,goal:'目标只提供给执行与审查岗位',summaryTarget:await target(f),...params})
const update=async(f,tree)=>f.op('topology',{topology:tree,previous:(await f.read()).topologyHash})
const indexes=f=>f.sends.filter(x=>x.req.material.index)
const untilWork=async f=>{await f.tick();await f.tick();await f.approve();await f.tick()}
const finish=async f=>{await f.tick();await f.tick();return f.decide('deliver')}
async function configured(t) {
  const f=await fixture(t,options)
  const current=f.rows.find(x=>x.name===ASSIST)
  Object.assign(current,{agent:'dsh',model:from,effort:null})
  await f.op('pin',{role:ASSIST,bot:current.id})
  const assign=async(agent,model,effort)=>f.op('appoint',{role:ASSIST,bot:current.id,agent,model,effort,
    expected:await seat(f),applyNative:true})
  return {f,current,assign}
}
test('摘要岗在八岗、机构与任务表单显示所选模型和头像，切换接入后可调深度和恢复默认',async t=>{
  const {f,current,assign}=await configured(t)
  assert.match(encode(seatDetail(await seat(f))),/设置模型与思考深度/)
  await assign('dsh',to,'high')
  const first=await seat(f)
  assert.equal(first.model,to)
  assert.equal(first.effort,'high')
  assert.match(encode(seatRow(first,5)),/deepseek_victory/)
  assert.ok(f.commands.find(a=>a[1]==='set').includes(to))
  await assign('codex','gpt-astra','max')
  f.reload()
  const s=await seat(f)
  assert.equal(s.id,current.id)
  assert.equal(s.model,'gpt-astra')
  assert.equal(s.effort,'max')
  const ui=await f.op('roster'), state=await f.read()
  assert.deepEqual(summaryChoice(state,ui),summaryTarget(s))
  for(const view of [seatRow(s,5),seatDetail(s),rolesView(ui),institutionView(state,ui),home(state,ui)]) {
    assert.match(encode(view),/gpt-astra/)
    assert.doesNotMatch(encode(view),/检测 Qwen|固定使用本机|启用本机 Qwen|本地摘要/)
  }
  assert.match(encode(seatRow(s,5)),/gpt_astra_draft/)
  assert.match(encode(home(state,ui)),/本案启用 · gpt-astra · 思考 最高/)
  assert.doesNotMatch(encode(home(state,ui)),/name="optional"[^>]+checked/)
  const custom={portrait:'kimi_ledger'}
  await f.op('avatar',{role:ASSIST,previous:hash(null),avatar:custom})
  await assign('codex','','high')
  assert.match(encode(seatRow(await seat(f),5)),/kimi_ledger/)
  await assign('codex','','default')
  assert.equal((await seat(f)).effort,null)
  assert.equal(f.sends.length,0)
  await assert.rejects(f.op('gateway'),/没有启用/)
})

test('空岗和旧摘要岗都可选普通模型，未注册、未启用和离线演练均不调用摘要',async t=>{
  const f=await fixture(t,options)
  f.rows.splice(f.rows.findIndex(x=>x.name===ASSIST),1)
  const empty=await seat(f)
  assert.match(encode(seatDetail(empty)),/选择模型并注册/)
  assert.match(encode(appointForm(empty,'codex',options.agents,options.catalog.codex,'gpt-astra')),/保存并注册 Bot/)
  assert.doesNotMatch(encode(home(await f.read(),await f.op('roster'))),/name="optional"/)
  await f.op('register',{role:ASSIST,bot:null,agent:'dsh',model:to,effort:'low'})
  assert.equal((await seat(f)).model,to)
  assert.equal((await seat(f)).effort,'low')
  await f.op('new',{mode:'practice',governance:'foolish',optional:true,summaryTarget:await target(f)})
  assert.equal(f.sends.length,0)
  await f.through()
  assert.equal(indexes(f).length,0)
  assert.ok(!(await f.read()).run.summaryTarget)
  await update(f,toggle(standard(),ASSIST))
  await enable(f)
  await untilWork(f)
  await f.tick()
  assert.equal(indexes(f).length,0)
  assert.equal((await f.read()).run.assistant.skipped,true)
})

test('原生摘要只收到任务编号、文件名和工作摘要，重启不重发，独立核验与考课记录绑定原模型',async t=>{
  const {f,assign}=await configured(t)
  await assign('dsh',to,'low')
  fs.writeFileSync(path.join(f.root,'input.txt'),'源材料不提供给摘要')
  await enable(f,{inputs:['input.txt']})
  await untilWork(f)
  const pending=await f.tick()
  assert.equal(indexes(f).length,1)
  const x=indexes(f)[0]
  assert.equal(x.role,ASSIST)
  assert.deepEqual(fs.readdirSync(path.join(x.dir,'in')),[])
  const m=x.req.material
  assert.equal(m.index.length,3)
  assert.deepEqual(m.inputs,[])
  assert.ok(m.index.every(item=>Object.keys(item).sort().join(',')==='files,note,task'))
  assert.doesNotMatch(JSON.stringify(x.req),/目标只提供|源材料|input\.txt|qwen|knowledge|findings|rechecked|report\.tests/)
  assert.ok(pending.run.summaryPending)
  assert.equal(pending.run.summaryPending,x.action)
  assert.equal(pending.run.attempts.at(-1).model,to)
  assert.equal(pending.run.attempts.at(-1).effort,'low')
  assert.match(encode(runView(pending)),/跳过本轮摘要/)
  f.reload()
  assert.equal((await f.op('advance')).run.summaryPending,x.action)
  assert.equal(indexes(f).length,1)
  const {run}=await finish(f)
  assert.equal(run.assistant.attempt,x.action)
  assert.equal(run.assistant.sourceHash,hash(m.index))
  assert.equal((await f.op('verify')).verified,8)
  assert.match((await f.op('summary')).text,/deepseek-v4-flash · 思考 低/)
  assert.match(encode(historyView(await f.op('history'))),/成果摘要/)
  assert.equal((await f.op('stats')).rows.find(r=>r.kind==='summary').model,to)
  const p=await f.project()
  p.db.runs[0].assistant.summary='被替换的索引'
  await p.save()
  await assert.rejects(f.op('verify'),/摘要与原始回执/)
})

test('摘要授权绑定身份与设置，旧版勾选或伪造目标不能把材料发给新模型',async t=>{
  const {f,assign}=await configured(t)
  const old=await target(f)
  await assign('dsh',to,'high')
  for(const bad of [null,old,{...await target(f),route:'gateway'},{...await target(f),effort:'low'}])
    await assert.rejects(enable(f,{summaryTarget:bad}),/核对摘要模型/)
  assert.equal(f.sends.length,0)
  await enable(f)
  await untilWork(f)
  await assign('codex','gpt-astra','max')
  const review=(await f.tick()).run
  assert.ok(review.assistant.skipped)
  assert.match(review.assistant.reason,/变化/)
  assert.equal(indexes(f).length,0)
  assert.equal((await f.tick()).run.phase,'decision')
  assert.equal((await f.decide('deliver')).run.phase,'delivered')
})

test('摘要回执不合格时无自动重试和人工交接，保留失败证据并可交付',async t=>{
  const f=await fixture(t)
  await enable(f)
  await untilWork(f)
  const s=await f.tick()
  f.finish(indexes(f)[0],{result:{summary:'有额外字段',role:ARCH}})
  const v=await f.op('advance')
  assert.ok(v.run.assistant.skipped)
  assert.equal(v.run.attempts.find(a=>a.kind==='summary').status,'failed')
  await assert.rejects(f.op('handoff',{attempt:s.run.summaryPending,note:'不应改派'}),/不会重新派工/)
  assert.doesNotMatch(encode(runView(v)),/核对后交接/)
  assert.equal((await f.tick()).run.phase,'decision')
  assert.equal((await f.decide('deliver')).run.phase,'delivered')
  assert.equal(indexes(f).length,1)
})

test('等待中的摘要可按轮跳过，迟到的内容不进交付，整改仅为新一轮建索引',async t=>{
  const f=await fixture(t)
  await enable(f)
  await untilWork(f)
  const first=(await f.tick()).run
  await assert.rejects(f.op('skipSummary',{token:'old'}))
  await f.op('skipSummary',{token:first.summaryPending})
  f.finish(indexes(f)[0],{result:{summary:'迟到索引'}})
  const phase=await f.tick()
  assert.equal(phase.run.phase,'decision')
  assert.equal(phase.run.assistant.skipped,true)
  assert.equal(phase.run.attempts.find(a=>a.kind==='summary').status,'skipped')
  await f.decide('repair')
  const second=(await f.tick()).run
  assert.notEqual(first.summaryPending,second.summaryPending)
  await assert.rejects(f.op('skipSummary',{token:first.summaryPending}))
  assert.equal(indexes(f).length,2)
  await finish(f)
  const doc=(await f.op('summary')).text
  assert.doesNotMatch(doc,/迟到索引/)
  assert.match(doc,/本轮成果 1/)
})

test('圣人逐项允行含摘要，未许可前不发，切换模型令旧票失效',async t=>{
  const {f,assign}=await configured(t)
  await assign('dsh',to,'low')
  let v=await enable(f,{governance:'sage'})
  for(let i=0;i<8 && !v.run.summaryPending;i++) {
    if(v.run.phase==='approval') v=await f.approve()
    const ticket=v.run.tickets[0]
    await f.op('permit',{ticket:ticket.id})
    v=await f.tick()
  }
  const ticket=v.run.tickets[0]
  assert.equal(ticket.kind,'summary')
  assert.equal(v.run.summaryPending,ticket.id)
  assert.equal(v.runs[0].background,false)
  assert.equal(indexes(f).length,0)
  await assign('dsh','','high')
  const next=await f.op('permit',{ticket:ticket.id})
  assert.equal(indexes(f).length,0)
  assert.equal(next.run.assistant.skipped,true)
  assert.ok(next.run.tickets.every(t=>['inspect','audit'].includes(t.kind)))
  await assert.rejects(f.op('permit',{ticket:ticket.id}))
})

test('摘要岗支持跨岗换职，插在审查之间看不到先前意见，普通原生 Bot 不走网关',async t=>{
  const f=await fixture(t)
  let tree=move(standard(),ASSIST,'swap',SPECIAL)
  tree=move(tree,INSPECT,'insert',4)
  await update(f,tree)
  const v=await enable(f)
  assert.equal(v.run.summaryTarget.role,SPECIAL)
  await untilWork(f)
  await f.tick()
  assert.equal(f.sends.at(-1).role,INSPECT)
  const hidden=await f.tick()
  assert.equal(hidden.run.reviews.length,0)
  const x=indexes(f)[0]
  assert.equal(x.role,SPECIAL)
  assert.ok(!JSON.stringify(x.req).includes('资料行号'))
  await f.tick()
  assert.equal(f.sends.at(-1).role,AUDIT)
  assert.equal((await f.tick()).run.phase,'decision')
  assert.equal((await f.decide('deliver')).run.phase,'delivered')
})

test('仅本机网关限制跨职，旧项目换成普通 Bot 后可转任工程',async t=>{
  const f=await fixture(t,options)
  f.rows.splice(f.rows.findIndex(x=>x.name===ASSIST),1)
  await f.op('register',{role:ASSIST,bot:null,agent:gatewayAgent.id,model:gatewayModel.id})
  const tree=move(standard(),ASSIST,'swap',ENG)
  await assert.rejects(update(f,tree),/网关/)
  const before=await seat(f)
  await f.op('register',{role:ASSIST,bot:before.id,previousPin:before.id,agent:'codex',model:'gpt-astra',expected:before})
  await update(f,tree)
  const changed=await seat(f)
  assert.equal(changed.id,before.id)
  await assert.rejects(f.op('register',{role:ASSIST,bot:before.id,previousPin:before.id,agent:gatewayAgent.id,
    model:gatewayModel.id,expected:changed}),/本机网关/)
  assert.equal((await target(f)).role,ENG)
})

test('精简名册也返回当前摘要承办 Bot 的真实设置，未指定型号才使用目录提示',async()=>{
  const raw=[{name:ASSIST,id:'s',agent:'dsh',paused:false},{name:ENG,id:'e',agent:'codex',paused:false}]
  const db={pins:{},holds:{},topology:move(standard(),ASSIST,'swap',ENG)}
  const native=new Native(async a=>{
    if(a[1]==='list')return {bots:raw}
    if(a[1]==='installed')return {agents:options.agents}
    return {models:options.catalog[a.at(-1)]}
  },null,rows=>new Map(rows.filter(r=>r.id==='e').map(r=>[r.id,{model:'gpt-astra',effort:'max'}])))
  const rows=await native.roster(db,true)
  assert.equal(rows.find(r=>r.role===ENG).effort,'max')
  assert.equal((await native.defaults(db)).find(a=>a.agent==='dsh').model,to)
})

test('托管模式的摘要按轮归档，重新核验两轮回执，摘要记录不能覆盖执行和审查结果',async t=>{
  const f=await fixture(t)
  let state=await enable(f,{governance:'foolish',delegate:true,maxWork:12})
  for(let i=0;i<15 && state.run.phase!=='delivered';i++) state=await f.tick()
  assert.equal(state.run.phase,'delivered')
  assert.equal(indexes(f).length,2)
  const run=(await f.project()).db.runs[0]
  assert.equal(run.pastIndexes[0].attempt,indexes(f)[0].action)
  assert.equal(run.assistant.attempt,indexes(f)[1].action)
  assert.match(run.pastIndexes[0].summary,/本轮成果 0/)
  assert.equal(run.reviews.length,4)
  assert.equal((await f.op('verify')).verified,12)
  const text=(await f.op('summary')).text
  assert.doesNotMatch(text,/本轮成果 0/)
  assert.match(text,/本轮成果 1/)
})

test('圣人允许一份摘要后仍须分别批准审查，单纯复审不重复摘要',async t=>{
  const f=await fixture(t)
  let state=await enable(f,{governance:'sage'})
  let n=0
  for(let i=0;i<12 && state.run.phase!=='decision';i++) {
    if(state.run.phase==='approval') state=await f.approve()
    const ticket=state.run.tickets[0]
    const sent=await f.op('permit',{ticket:ticket.id})
    if(ticket.kind==='summary') {
      n++
      assert.equal(sent.run.summaryPending,indexes(f)[0].action)
      assert.notEqual(sent.run.summaryPending,ticket.id)
      assert.equal(sent.runs[0].summaryPending,true)
      await assert.rejects(f.op('skipSummary',{token:ticket.id}))
    }
    state=await f.tick()
    if(ticket.kind==='summary') {
      assert.equal(state.run.tickets.length,2)
      assert.equal(state.run.tickets.filter(x=>x.kind==='audit'||x.kind==='inspect').length,2)
    }
  }
  assert.equal(n,1)
  assert.equal(state.run.phase,'decision')
  const next=await f.decide('recheck')
  assert.equal(next.run.assistant.attempt,state.run.assistant.attempt)
  assert.ok(next.run.tickets.every(x=>['audit','inspect'].includes(x.kind)))
  assert.equal(indexes(f).length,1)
})

test('摘要投递瞬间改模会被拦截，后续双审仍继续，并保持原目标可追溯',async t=>{
  const {f,current,assign}=await configured(t)
  await assign('dsh',to,'low')
  const original=f.native.send.bind(f.native)
  f.native.send=async(p,a)=>{
    if(a.kind==='summary') current.model=from
    return original(p,a)
  }
  await enable(f)
  await untilWork(f)
  const {run}=await f.tick()
  assert.equal(indexes(f).length,0)
  assert.equal(run.summaryTarget.model,to)
  assert.equal(run.assistant.skipped,true)
  assert.equal(run.attempts.filter(x=>x.kind==='summary' && x.notSent).length,1)
  assert.equal(run.attempts.filter(x=>x.kind==='audit'||x.kind==='inspect').length,2)
  assert.equal((await f.tick()).run.phase,'decision')
})

test('摘要未完成时重启、暂停、恢复和迟到回执不导致重复投递',async t=>{
  const f=await fixture(t,{lost:ASSIST,recoverReceipt:true})
  await enable(f)
  await untilWork(f)
  const pending=(await f.tick()).run
  assert.equal(pending.attempts.at(-1).status,'uncertain')
  assert.ok(pending.summaryPending)
  f.reload()
  await f.op('pause')
  await assert.rejects(f.op('skipSummary',{token:pending.summaryPending}))
  const late=(await f.tick()).run
  assert.equal(late.assistant,null)
  assert.ok(late.attempts.at(-1).late)
  const next=(await f.op('resume')).run
  assert.equal(next.assistant.attempt,pending.summaryPending)
  assert.equal(indexes(f).length,1)
  assert.equal(next.reviews.length,0)
  assert.equal((await f.tick()).run.phase,'decision')
})
