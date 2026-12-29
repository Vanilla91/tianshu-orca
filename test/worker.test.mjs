import { test, assert, mountWorker, mockHost } from 'orca/testing'
import * as worker from '../src/worker.mjs'
import { temp } from './fixtures.mjs'

test('Orca 桥接：工作区身份、演练、重载和过期请求拒绝',async t=>{
  const path=temp(t)
  const active={id:'ws-7',kind:'folder',name:'材料夹',hostId:'local',path,branch:null}
  const host=mockHost({results:{
    'workspace.readContext':{workspaceId:active.id,displayName:'测试',branch:'',terminals:[]},
    'workspace.list':{workspaces:[active],truncated:false}
  }})
  let mounted=await mountWorker(worker,{host})
  const state=await mounted.request('tianshu',{op:'state'})
  assert.equal(state.ok,true)
  assert.equal(state.data.root,path)
  const newCase={op:'new',mode:'practice',scope:state.data.scope,revision:0}
  const res=await mounted.request('tianshu',newCase)
  assert.equal(res.ok,true)
  assert.equal(res.data.run.phase,'approval')
  assert.equal(mounted.refusals.length,0)
  await mounted.deactivate()
  mounted=await mountWorker(worker,{host})
  const resumed=await mounted.request('tianshu',{op:'state'})
  assert.equal(resumed.data.run.id,res.data.run.id)
  assert.equal((await mounted.request('tianshu',newCase)).ok,false)
  await mounted.deactivate()
})

test('Orca 桥接在重新加载后按机构链路等待本人，过期介入请求不重复放行',async t=>{
  const path=temp(t)
  const active={id:'ws-5',kind:'folder',name:'工程',hostId:'local',path,branch:null}
  const host=mockHost({results:{
    'workspace.readContext':{workspaceId:active.id,displayName:'测试',branch:'',terminals:[]},
    'workspace.list':{workspaces:[active],truncated:false}
  }})
  let mounted=await mountWorker(worker,{host})
  const rpc=async body=>mounted.request('tianshu',body)
  const {data}=await rpc({op:'state'})
  const {scope,topology,topologyHash}=data
  topology.rows.unshift(...topology.rows.splice(2,1))
  const edited=await rpc({op:'topology',scope,revision:0,previous:topologyHash,topology})
  assert.equal(edited.ok,true)
  const started=await rpc({op:'new',scope,revision:edited.data.revision,mode:'practice'})
  assert.equal(started.data.run.gate.slot,'user-1')
  assert.equal(started.data.run.attempts.length,0)
  await mounted.deactivate()
  mounted=await mountWorker(worker,{host})
  const resumed=await rpc({op:'state'})
  assert.equal(resumed.data.run.gate.id,started.data.run.gate.id)
  const confirm={op:'passGate',scope,revision:resumed.data.revision,run:resumed.data.run.id,gate:resumed.data.run.gate.id}
  const next=await rpc(confirm)
  assert.equal(next.data.run.phase,'decision')
  assert.equal(next.data.run.passed.length,1)
  assert.equal((await rpc(confirm)).ok,false)
  assert.equal(mounted.refusals.length,0)
  await mounted.deactivate()
})
