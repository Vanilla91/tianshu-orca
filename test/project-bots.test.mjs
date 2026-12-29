import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fixture} from './fixtures.mjs'
import {ARCH,ENG,ASSIST,offices,uid} from '../src/contracts.mjs'
import {summaryTarget} from '../src/identity.mjs'
import {encode} from '../src/ui.mjs'
import {seatDetail,appointForm} from '../src/seats.mjs'
import {observeProject} from '../src/project-bots.mjs'

const catalog={codex:[{id:'c1',isDefault:true,efforts:['medium','high']},{id:'c2'}]}
const save=(f,role=ARCH,extra={})=>f.op('register',{role,bot:null,previousPin:null,agent:'codex',model:'c1',effort:'high',...extra})
const seat=async(f,role=ARCH)=>(await f.op('roster')).seats.find(x=>x.role===role)
function chatHost(f,flags={}) {
  const native=f.native.call, actions=[],chats=new Map()
  f.native.call=async args=>{
    actions.push(args)
    const key=args.slice(0,2).join(' ')
    const at=k=>args[args.indexOf(k)+1]
    if(key==='agent launch') {
      assert.equal(at('--worktree'),'id:'+f.context.id)
      assert.equal(at('--surface'),'chat')
      assert.equal(at('--environment'),'local')
      assert.equal(at('--agent'),'codex')
      assert.equal(at('--model'),'c1')
      assert.equal(at('--effort'),'high')
      assert.ok(!args.includes('--prompt'))
      const sessionId=uid()
      chats.set(sessionId,{id:sessionId})
      return {outcome:{kind:flags.terminal?'terminal':'structured',sessionId},worktreeId:f.context.id}
    }
    if(key==='agent send') {
      const id=args[2].split(':')[1], text=at('--text')
      const dir=text.match(/工作目录 ([^\n]+)/)[1]
      assert.ok(dir.startsWith(f.root+path.sep))
      assert.ok(!text.includes('回复来信'))
      const req=JSON.parse(fs.readFileSync(path.join(dir,'request.json'),'utf8'))
      const {role,action,task,bot}=req.binding
      const item=chats.get(id)
      Object.assign(item,{role,action,task,bot,dir,req,requestId:uid(),status:'pending'})
      f.sends.push(item)
      return {status:'accepted',receipt:{kind:'chat',orcaSessionId:id,requestId:item.requestId,chat:{sessionId:id,operationId:uid()}}}
    }
    if(key==='agent wait') {
      const item=[...chats.values()].find(x=>x.requestId===args[2])
      return {requestId:item.requestId,orcaSessionId:item.id,status:item.status==='settled'?'done':'timed_out',
        outcome:'success',turn:flags.shared?'shared':'own'}
    }
    if(key==='agent read') {
      const item=chats.get(args[2].split(':')[1])
      return {kind:'chat',source:'chat',agent:'codex',orcaSessionId:item.id,state:'done',
        entries:[{role:'assistant',kind:'message',text:item.said}]}
    }
    return native(args)
  }
  return actions
}

test('空岗首次保存模型自动注册，重启、换型号和深度仍为同一个 Bot',async t=>{
  const f=await fixture(t,{catalog})
  f.rows.shift()
  const vacant=await seat(f)
  assert.match(encode(seatDetail(vacant)),/选择模型并注册/)
  assert.match(encode(appointForm(vacant,'codex',[{id:'codex',name:'Codex'}],[])),/保存并注册 Bot/)
  await save(f)
  f.reload()
  const s=await seat(f)
  assert.match(s.id,/^ts-[a-f0-9]{20}$/)
  assert.equal(s.pinned,s.id)
  assert.equal(s.source,'project')
  assert.equal(s.model,'c1')
  assert.equal(s.effort,'high')
  assert.equal(s.available,true)
  await assert.rejects(save(f),/变化/)
  const context={bot:s.id,previousPin:s.id,expected:s}
  await save(f,ARCH,{...context,model:'',effort:'medium'})
  assert.equal((await seat(f)).effort,'medium')
  await assert.rejects(save(f,ARCH,context),/设置已变化/)
  await save(f,ARCH,{...context,expected:await seat(f),model:'c2',effort:'default'})
  const next=await seat(f)
  assert.equal(next.id,s.id)
  assert.equal(next.effort,null)
  assert.equal(next.model,'c2')
  await f.op('hold',{role:ARCH,bot:s.id})
  assert.equal((await seat(f)).available,false)
  await f.op('reinstate',{role:ARCH,bot:s.id})
  assert.equal((await seat(f)).available,true)
  assert.ok(!f.commands.some(a=>['bot set','agent launch','bot create'].includes(a.slice(0,2).join(' '))))
})

test('优先原生身份，重名、暂停、非法模型和深度均不会生成替身',async t=>{
  const f=await fixture(t,{catalog})
  await assert.rejects(save(f),/身份已变化/)
  f.rows[0].paused=true
  await assert.rejects(save(f),/身份已变化/)
  f.rows.push({...f.rows[0],id:uid()})
  await assert.rejects(save(f),/身份已变化/)
  f.rows.splice(0)
  for(const extra of [{agent:'unknown'},{model:'invalid'},{effort:'other'},{model:'--auto'},{model:'',effort:'high'}])
    await assert.rejects(save(f,ARCH,extra))
  assert.equal((await seat(f)).status,'空缺')
  assert.equal((await f.read()).revision,0)
})

test('同一岗位并发注册只成功一次，原生 Bot 后来出现时必须明确切换',async t=>{
  const f=await fixture(t,{catalog})
  const native=f.rows.shift()
  const both=await Promise.allSettled([save(f),save(f)])
  assert.equal(both.filter(x=>x.status==='fulfilled').length,1)
  f.rows.unshift(native)
  const managed=await seat(f)
  assert.equal(managed.source,'project')
  assert.equal(managed.candidate.id,native.id)
  await assert.rejects(f.op('adopt',{role:ARCH,bot:managed.id,candidate:uid()}),/变化/)
  await f.op('adopt',{role:ARCH,bot:managed.id,candidate:native.id})
  const bound=await seat(f)
  assert.equal(bound.id,native.id)
  assert.equal(bound.pinned,native.id)
  assert.equal(bound.source,'host')
  assert.equal(bound.model,native.model)
})

test('空名册可完成整案，逐次用模型和深度开新聊天，保留真实回执并复核交付',async t=>{
  const f=await fixture(t,{catalog})
  const actions=chatHost(f)
  f.rows.splice(0)
  for(const {role} of offices) await save(f,role)
  assert.equal((await seat(f,ASSIST)).available,true)
  assert.equal((await f.op('roster',{compact:true})).seats.filter(s=>s.available).length,8)
  await f.op('new',{mode:'native',goal:'测试八岗',optional:true,summaryTarget:summaryTarget(await seat(f,ASSIST))})
  await f.op('advance')
  assert.equal(f.sends.length,1)
  f.reload()
  await f.tick()
  assert.equal((await f.tick()).run.phase,'approval')
  await f.approve()
  await f.tick()
  const index=(await f.tick()).run
  assert.equal(index.attempts.at(-1).kind,'summary')
  assert.equal(index.attempts.at(-1).role,ASSIST)
  assert.ok(index.summaryPending)
  await f.tick()
  assert.equal((await f.tick()).run.phase,'decision')
  const {run}=await f.decide('deliver')
  assert.equal(run.phase,'delivered')
  assert.equal(run.attempts.length,8)
  assert.equal(new Set(run.attempts.map(x=>x.session)).size,8)
  assert.match(run.assistant.summary,/guide.md/)
  assert.ok(run.attempts.every(x=>x.transport==='project' && x.status==='done' && x.effort==='high'))
  assert.equal(actions.filter(x=>x[1]==='send').length,8)
  assert.equal(actions.filter(x=>x[0]==='terminal'||x[0]==='orchestration').length,0)
  assert.equal((await f.op('verify')).files,3)
})

test('终端降级不发送任务，混合回合或会话不一致不予验收',async t=>{
  const f=await fixture(t,{catalog})
  const flags={terminal:true}
  chatHost(f,flags)
  f.rows.shift()
  await save(f)
  const {run}=await f.init()
  assert.equal(run.attempts[0].notSent,true)
  assert.equal(f.sends.length,0)
  const a={session:'session',bot:ENG,requestId:'request'}
  for(const verdict of [{turn:'shared'},{orcaSessionId:'bad'},{requestId:'bad'}])
    await assert.rejects(observeProject(async()=>({status:'done',turn:'own',orcaSessionId:'session',
      requestId:'request',outcome:'success',...verdict}),a,assert.fail))
})
