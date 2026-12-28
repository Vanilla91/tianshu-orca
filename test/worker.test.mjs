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
