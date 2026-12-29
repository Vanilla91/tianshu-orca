import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fixture, temp } from './fixtures.mjs'
import { ARCH, ENG, ASSIST } from '../src/contracts.mjs'
import { Native, readCatalog, settingsOf, summaryBody } from '../src/orca.mjs'
import { readDefaults } from '../src/bot-defaults.mjs'
import { Engine } from '../src/engine.mjs'
import { effortOptions, gatewayAgent, gatewayModel, summaryTarget } from '../src/identity.mjs'
import { encode } from '../src/ui.mjs'
import { appointForm } from '../src/seats.mjs'

const agents=[{id:'codex',name:'Codex'},{id:'other',name:'备用'}]
const catalog={
  codex:[
    {id:'gpt-astra',label:'Astra',isDefault:true,efforts:[{value:'low',label:'Low'},{value:'high'}],defaultEffort:'high'},
    {id:'gpt-pro',efforts:['high','max']},{id:'gpt-fixed',efforts:[]}
  ],
  other:[{id:'["local","deepseek-flash"]',label:'Flash',efforts:['off','high']}]
}
const actual=s=>({agent:s.agent,model:s.model,effort:s.effort})
async function bound(t) {
  const f=await fixture(t,{agents,catalog})
  const row=f.rows[0]
  Object.assign(row,{agent:'codex',model:'gpt-astra',effort:'low'})
  const who={role:ARCH,bot:row.id}
  await f.op('pin',who)
  const seat=async()=> (await f.op('roster')).seats[0]
  const set=(options)=>f.op('appoint',{...who,agent:'codex',applyNative:true,...options})
  const writes=()=>f.commands.filter(x=>x[1]==='set')
  return {f,row,seat,set,writes}
}
test('目录采用 Orca 返回值，过滤自动路由、重复档位、保留字与未确认档位',()=>{
  const models=readCatalog([null,{id:'auto'},{id:'--auto'},{id:'default'},
    {id:'a',label:'模型 A',isDefault:true,efforts:['off','off','hidden-level','default',null,'--bad'],declaredDefaultEffort:'off'},
    {id:'b',name:'B',efforts:['low'],effortsKnown:false},{id:'c',efforts:[],defaultEffort:'other'}])
  assert.equal(models.length,3)
  assert.deepEqual(models.map(m=>m.name),['模型 A','B','c'])
  assert.deepEqual(effortOptions(models[0]).map(x=>x.id),['','default','off','hidden-level'])
  assert.deepEqual(effortOptions(models[1]),[])
  assert.equal(models[0].defaultEffort,'off')
  assert.equal(models[2].defaultEffort,null)
  assert.deepEqual(settingsOf({launch:{model:'saved',options:{effort:'high'}},model:'discard'}),{model:'saved',effort:'high'})
  assert.deepEqual(settingsOf({}),{model:null,effort:null})
})
test('仅调深度与恢复默认只传 --effort，回执从 launch.options.effort 复读',async t=>{
  const {f,row,seat,set,writes}=await bound(t)
  const before=await seat()
  await set({effort:'high',expected:actual(before)})
  assert.deepEqual(writes()[0].slice(-2),['--effort','high'])
  assert.ok(!writes()[0].includes('--model') && !writes()[0].includes('--agent'))
  assert.equal((await seat()).effort,'high')
  await assert.rejects(set({effort:'low',expected:actual(before)}),/原生设置已变化/)
  f.reload()
  await set({effort:'default'})
  assert.deepEqual(writes()[1].slice(-2),['--effort','default'])
  assert.equal(row.model,'gpt-astra')
  assert.equal(row.effort,null)
  const {history}=await f.op('roster')
  assert.equal(history[0].previousEffort,'high')
  assert.equal(history[0].effort,null)
  assert.equal(history[0].source,'bot.set')
})
test('切换接入方式使用完整复合 ID，保存前重新验证可选深度，不能强行注入型号或参数',async t=>{
  const {row,set,writes,seat}=await bound(t)
  const model=catalog.other[0].id
  for(const change of [{},{model:'gpt-pro',effort:'low'},{effort:'off'},{effort:'--bad'},
    {agent:'other',effort:'high'},{agent:'other',model,effort:'max'},
    {model:'gpt-fixed',effort:'low'},{model:'auto'},{model:'--help'},{effort:['high']},
    {model:'gpt-pro',applyNative:false},{agent:'unknown',model:'default'}])
    await assert.rejects(set(change))
  assert.equal(writes().length,0)
  assert.equal((await seat()).available,true)
  await set({agent:'other',model,effort:'off'})
  assert.deepEqual(writes()[0].slice(-6),['--agent','other','--model',model,'--effort','off'])
  assert.deepEqual(actual(row),{agent:'other',model,effort:'off'})
  await set({agent:'other',model:'default'})
  assert.equal(row.effort,null)
  assert.equal(row.model,null)
})
test('宿主未报型号时只允许目录默认型号支持的档位，不把目录提示写成实际履历',async t=>{
  const {row,set,seat,f}=await bound(t)
  delete row.model;delete row.effort
  const hints=await f.op('defaults')
  assert.equal(hints.defaults[0].model,'gpt-astra')
  assert.equal((await seat()).model,null)
  await assert.rejects(set({effort:'max'}))
  await set({effort:'high'})
  delete row.effort
  f.reload()
  const s=await seat()
  assert.equal(s.source,'receipt')
  assert.equal(s.effort,'high')
  assert.equal(s.model,null)
  row.agent='other'
  assert.equal((await seat()).effort,null)
  row.agent='codex'; row.id='different'
  assert.equal((await seat()).effort,null)
})
test('读不到档位时仍可切换接入方式，切模型清除旧选择，支持默认深度',async t=>{
  const {f,seat}=await bound(t)
  const s=await seat()
  const initial=encode(appointForm(s,'codex',agents,readCatalog(catalog.codex)))
  assert.match(initial,/name="depth" value="low"/)
  const next=encode(appointForm(s,'codex',agents,readCatalog(catalog.codex),'gpt-pro'))
  assert.doesNotMatch(next,/name="depth" value="low"/)
  assert.match(next,/name="depth" value="default" checked/)
  assert.match(next,/name="depth" value="max"/)
  const unsupported=encode(appointForm(s,'other',agents,[]))
  assert.match(unsupported,/id="agentSelect"/)
  assert.match(unsupported,/未提供可核对的档位/)
  assert.doesNotMatch(unsupported,/name="depth"/)
  f.native.catalog=async()=>{throw Object.assign(Error('no models'),{code:'capability_unsupported'})}
  assert.deepEqual(await f.op('catalog',{agent:'other'}),{models:[],unavailable:true})
})
test('明确拒绝保留上次任职设置和可用状态，通信中断时保守停任',async t=>{
  const {f,set,writes,seat,row}=await bound(t)
  await set({effort:'high'})
  delete row.model;delete row.effort
  const call=f.native.call
  let code='invalid_argument'
  f.native.call=async args=>{
    if(args[1]==='set')throw Object.assign(new Error('catalog changed'),{code})
    return call(args)
  }
  await assert.rejects(set({effort:'low'}),/未接受设置/)
  f.reload()
  assert.equal((await seat()).effort,'high')
  assert.equal((await seat()).available,true)
  assert.equal((await f.op('roster')).history[0].source,'rejected')
  code='runtime_unavailable'
  await assert.rejects(set({effort:'low'}),/勿重复/)
  assert.equal((await seat()).available,false)
  assert.equal(writes().length,1)
})
test('设置写入后缺失或错误的深度回执不会冒充成功，目标停任且不重发',async t=>{
  const {f,set,writes,seat}=await bound(t)
  const call=f.native.call
  f.native.call=async args=>{
    const result=await call(args)
    if(args[1]==='set') result.bot.launch.options.effort='low'
    return result
  }
  await assert.rejects(set({effort:'high'}),/勿重复/)
  f.reload()
  assert.equal((await seat()).status,'本项目停任')
  await assert.rejects(set({effort:'high'}))
  assert.equal(writes().length,1)
})
test('逐项允行绑定思考深度，变更后原许可失效。新投递不带任何覆写，历史回执不改写',async t=>{
  const {f,row}=await bound(t)
  const first=await f.op('new',{mode:'native',governance:'sage',goal:'产生计划'})
  const old=first.run.tickets[0]
  assert.equal(old.effort,'low')
  row.effort='high'
  const next=await f.op('permit',{ticket:old.id})
  assert.equal(f.sends.length,0)
  assert.notEqual(next.run.tickets[0].id,old.id)
  await f.op('permit',{ticket:next.run.tickets[0].id})
  assert.equal(f.sends.length,1)
  assert.ok(!f.commands.find(x=>x[1]==='send').includes('--effort'))
  row.effort='low'
  assert.equal((await f.op('history')).attempts[0].effort,'high')
})
test('投递瞬间深度变化，即使 Bot 和模型相同也禁止发送',async t=>{
  const {f,row}=await bound(t)
  const s=await f.init()
  const a=s.run.attempts[0]
  row.effort='high'
  await assert.rejects(f.native.send(await f.project(),a),e=>e.notSent && /名册变化/.test(e.message))
  assert.equal(f.sends.length,1)
})
test('保留可选本机网关的深度设置，旧项目可切换接入方式，其他岗位不可冒用网关',async t=>{
  const f=await fixture(t)
  f.rows.splice(f.rows.findIndex(r=>r.name===ASSIST),1)
  const who={role:ASSIST,agent:gatewayAgent.id,model:gatewayModel.id,bot:null}
  const seat=async()=>(await f.op('roster')).seats.find(x=>x.role===ASSIST)
  const change=async(effort,settings={})=>{
    const current=await seat()
    return f.op('register',{...who,bot:current.id,previousPin:current.id,expected:current,effort,...settings})
  }
  await assert.rejects(f.op('register',{...who,role:ENG}),/摘要/)
  await f.op('register',who)
  const old=await f.project()
  old.db.summaryEffort='high'
  await old.save()
  f.reload()
  assert.equal((await seat()).effort,'high')
  await assert.rejects(change('max'))
  for(const v of ['low','high','xhigh','off']) {
    await change(v)
    const body=summaryBody([],v)
    assert.equal(body.reasoning_effort,v)
    assert.equal(body.model,'qwen4-iq4xs-1m')
  }
  assert.throws(()=>summaryBody([],'arbitrary'))
  assert.ok(!Object.hasOwn(summaryBody([],null),'reasoning_effort'))
  f.reload()
  const s=await seat()
  assert.equal(s.effort,'off')
  assert.match(encode(appointForm(s,gatewayAgent.id,[gatewayAgent],[gatewayModel])),/关闭/)
  assert.ok(!f.commands.some(a=>a[1]==='set'))
  await f.op('new',{mode:'native',goal:'摘要',optional:true,summaryTarget:summaryTarget(s)})
  await f.tick();await f.tick();await f.approve();await f.tick()
  f.finishAll()
  const p=await f.project()
  const calls=[]
  const engine=new Engine(p,f.native,async(run,value)=>{
    calls.push(value)
    return {skipped:true,reason:'测试'}
  })
  await engine.advance(p.db.runs[0])
  assert.deepEqual(calls,['off'])
  await change('default')
  assert.equal((await seat()).effort,null)
  await change('',{agent:'codex',model:'candidate'})
  assert.equal((await seat()).id,s.id)
  assert.equal((await seat()).model,'candidate')
  assert.equal((await seat()).gatewayOnly,undefined)
})
test('只读设置跟随原生更改，核对同 ID、岗位名、Agent 和本机归属，旧版数据库安全降级',async t=>{
  const sqlite=process.getBuiltinModule?.('node:sqlite')
  if(!sqlite?.DatabaseSync) return t.skip('当前 Node 不包含可选只读适配器')
  const root=temp(t)
  const base=path.join(root,'profiles','local-default')
  const file=path.join(base,'profile-state.db')
  fs.mkdirSync(base,{recursive:true})
  const row={id:'test-a',agent:'codex',name:ARCH,paused:false}
  const native=new Native(async()=>({bots:[row]}),new Map(),seats=>readDefaults(seats,root))
  const seat=async()=> (await native.roster({}))[0]
  assert.equal((await seat()).source,undefined)
  assert.ok(!fs.existsSync(file))
  const db=new sqlite.DatabaseSync(file)
  t.after(()=>{try{db.close()}catch{}})
  db.exec('CREATE TABLE profile_state_documents (domain TEXT PRIMARY KEY, payload TEXT)')
  const seed=(changes={},domain='bots')=>{
    db.exec('DELETE FROM profile_state_documents')
    const value={...row,hostId:'local',launch:{model:'gpt-astra',options:{effort:'high'}},...changes}
    db.prepare('INSERT INTO profile_state_documents VALUES (?,?)').run(domain,JSON.stringify([value]))
  }
  seed()
  assert.equal((await seat()).effort,'high')
  seed({launch:{model:'gemini-4-neon',options:{effort:'medium'}}},'botsNewerAgents')
  const latest=await seat()
  assert.equal(latest.source,'profile')
  assert.equal(latest.effort,'medium')
  assert.equal(latest.model,'gemini-4-neon')
  for(const change of [{id:'old'},{name:ENG},{agent:'other'},{hostId:'other'}]){
    seed(change)
    assert.equal((await seat()).model,null)
  }
  seed({},'other')
  assert.equal((await seat()).model,null)
  db.close()
  const bytes=fs.readFileSync(file)
  await seat()
  assert.deepEqual(fs.readFileSync(file),bytes)
})
