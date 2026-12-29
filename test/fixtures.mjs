import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { Project } from '../src/vault.mjs'
import { Service } from '../src/service.mjs'
import { Native } from '../src/orca.mjs'
import { uid, digest, pretty, offices, ENG, RESEARCH, INSPECT, AUDIT, ARCH, COUNSEL } from '../src/contracts.mjs'

export const tasks = [
  {id:'code',role:ENG,job:'输出求和函数',deps:[],files:[{path:'lib/sum.js',contains:['reduce']}],accept:'支持空列表'},
  {id:'source',role:RESEARCH,job:'说明样本来源',deps:[],files:['source.json'],accept:'注明数据来源'},
  {id:'guide',role:ENG,job:'编制说明',deps:['code','source'],files:['guide.md'],accept:'注明输入限制'}
]
export const document = { tasks, parallel:2,budget:10 }

export function temp(t, label='ts-orca-') {
  const root = fs.realpathSync.native(os.tmpdir())
  const dir = fs.mkdtempSync(path.join(root,label))
  if (t) t.after(()=>{
    const real = fs.realpathSync.native(dir)
    assert.equal(path.dirname(real),root)
    assert.equal(real,dir)
    assert.ok(path.basename(real).startsWith(label))
    fs.rmSync(real,{recursive:true,force:false,maxRetries:3})
  })
  return dir
}
export function seatRows() {
  return offices.map((x,i)=>({id:'native-'+i,name:x.role,agent:'agent-'+i,model:'model-'+i,paused:false}))
}

function answer(req,opts) {
  const {role,task,round}=req.binding
  if(req.material.index) return {summary:'本轮成果 '+round+' · '+req.material.index.flatMap(t=>t.files).join('、')}
  if(role===ARCH) return opts.plan || document
  if(role===COUNSEL) return {summary:'说明需标明来源', items:[{task:'guide',reason:'可追溯性',add:'补充来源行'}]}
  if(role===AUDIT || role===INSPECT) {
    return {summary:role===INSPECT?'逐项核验通过，详见问题':'已核对函数输入',
      findings:!round && role===INSPECT?[{task:'guide',text:'补充资料行号',severity:'一般',evidence:'guide.md:1'}]:[],
      rechecked:req.material.recheck.map(x=>({id:x.id,pass:!opts.unresolved,evidence:'重新读取 guide.md 第 1 行'}))}
  }
  return {summary:task+' 已输出',tests:[{method:'检查文件头',result:'通过',log:'OK'}],
    sources:[],limitations:[],usage:{tokens:210,cost:0.3,unit:'CNY'}}
}
export function scripted(root,opts={}) {
  const rows=seatRows(), sends=[],commands=[]
  const transport=async(args)=>{
    commands.push(args)
    const prefix=args.slice(0,2).join(' ')
    const at=key=>args[args.indexOf(key)+1]
    if(prefix==='bot list') return {bots:structuredClone(rows)}
    if(prefix==='terminal create') return {terminal:{worktreeId:at('--worktree').slice(3),handle:'term_test'}}
    if(prefix==='terminal list') return {terminals:[{worktreeId:at('--worktree').slice(3),handle:'term_test'}]}
    if(prefix==='agent installed') return {agents:opts.agents||[{id:'codex',name:'Codex'}]}
    if(prefix==='agent models') return {models:opts.catalog?.[at('--agent')]||[{id:'candidate'},{id:'auto'}]}
    if(prefix==='bot set') {
      const row = rows.find(x=>x.id===at('--bot'))
      if(args.includes('--agent') && row.agent!==at('--agent')) {
        row.agent=at('--agent'); row.model=null; row.effort=null
      }
      if(args.includes('--model')) {
        row.model=at('--model')==='default'?null:at('--model')
        if(!row.model) row.effort=null
      }
      if(args.includes('--effort')) row.effort=at('--effort')==='default'?null:at('--effort')
      const {id,name,agent,model,effort}=row
      return {bot:{id,name,agent,...(model||effort?{launch:{...(model?{model}:{}),...(effort?{options:{effort}}:{})}}:{})}}
    }
    if(prefix==='orchestration send') {
      assert.equal(at('--chat'),'new')
      assert.equal(at('--type'),'handoff')
      assert.equal(at('--from'),'term_test')
      assert.ok(!args.includes('--model') && !args.includes('--effort') && !args.includes('--agent'))
      const dir=path.dirname(at('--body-file'))
      assert.ok(dir.startsWith(root+path.sep))
      const req=JSON.parse(fs.readFileSync(path.join(dir,'request.json'),'utf8'))
      const {role,bot,action,task}=req.binding
      assert.equal(at('--to'),'bot:'+bot)
      const x={id:uid(),bot,role,task,dir,req,title:at('--subject'),action,at:Date.now(),status:'pending',
        messageId:'msg_'+uid(),requestId:uid()}
      sends.push(x)
      if(opts.onSend) await opts.onSend(x)
      if(opts.lost && opts.lost===role) throw Object.assign(new Error('模拟落账前中断'),{requestId:x.requestId})
      return {message:{id:x.messageId},mutation:{requestId:x.requestId}}
    }
    if(prefix==='orchestration request-show') {
      const x=sends.find(t=>t.requestId===at('--request'))
      return x && opts.recoverReceipt?{status:'completed',result:{messageId:x.messageId,mutation:{requestId:x.requestId}}}:{status:'pending'}
    }
    if(prefix==='orchestration inbox') return {messages:[]}
    if(prefix==='bot chats') {
      const row=rows.find(r=>r.id===at('--bot'))
      return {bot:row?.name,chats:sends.filter(x=>x.bot===at('--bot') && !x.hidden).map(x=>({
        id:x.id,home:false,title:x.title,lastAsked:'',lastSaid:x.said || '',
        lastTurn:{state:x.status==='pending'?'working':'settled',at:Date.now(),outcome:'success'}
      }))}
    }
    throw new Error('Unexpected call '+prefix)
  }
  function finish(x,patch={}) {
    if(x.status!=='pending') return
    x.status='settled'
    if (patch.failure) {
      x.said='TSFAIL '+x.action+' '+patch.failure+' service interruption'
      return
    }
    const response = { binding:{...x.req.binding,...patch.binding}, result:patch.result||answer(x.req,opts) }
    if(x.task) for(const spec of x.req.material.task.files) {
      if (patch.missing) continue
      const dest=path.join(x.dir,'out',spec.path)
      fs.mkdirSync(path.dirname(dest),{recursive:true})
      const data=spec.path.endsWith('.js')?'export const sum = a => a.reduce((s,n)=>s+n,0)\n':
        spec.path.endsWith('.json')?'{"source":"fixture"}\n':'# 示例说明\n来源 source.json 第 1 行\n'
      fs.writeFileSync(dest,patch.data??data)
    }
    if(patch.extra) fs.writeFileSync(path.join(x.dir,'surprise.txt'),'unapproved')
    const bytes=pretty(response)
    fs.writeFileSync(path.join(x.dir,'result.json'),bytes)
    x.said='TSOK '+x.action+' '+(patch.digest || digest(bytes))
  }
  return {rows,sends,commands,finish, native:new Native(transport),opts,
    finishAll(filter=()=>true){for(const x of sends.filter(filter)) finish(x)}}
}
export async function fixture(t,opts={},storage=new Map()) {
  const root=temp(t)
  const host={storage}
  const context={id:'workspace:'+uid(),name:'本机测试',path:root}
  const local = scripted(root,opts)
  const f = { root,host,context,...local, reload(){this.app=new Service(host,local.native,async()=>context)},
    async project(){return new Project(host,context).load()},
    async read() {return this.app.call({op:'state'})},
    async op(op,body={}) {
      const s=await this.read()
      const p={op,scope:s.scope,revision:s.revision,...body}
      if (!['new','exam','reference','state','register','topology'].includes(op) && !p.run) p.run=s.run?.id
      if (['submit','grade','reserve'].includes(op)) p.exam=s.exam.id
      return this.app.call(p)
    },
    async init() {return this.op('new',{mode:'native',goal:'实现带来源的求和工具'})},
    async tick(filter){this.finishAll(filter);return this.op('advance')},
    async gate() {await this.init();await this.tick();return this.tick()},
    async approve() {
      const s=await this.read()
      return this.op('approve',{original:s.run.originalHash,selected:['LR-01']})
    },
    async through() {await this.gate();await this.approve();await this.tick();await this.tick();return this.tick()},
    async decide(op,ids=['INS-01']) {
      const s=await this.read()
      return this.op(op,{ids,snapshot:s.run.latest.sha256,acceptLimits:true})
    }
  }
  f.reload()
  return f
}
