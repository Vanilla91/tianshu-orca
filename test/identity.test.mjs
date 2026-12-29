import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fixture } from './fixtures.mjs'
import { identity, portraits, validAvatar, modelName, pixelLength, avatarSize } from '../src/identity.mjs'
import { checkImage } from '../src/avatar.mjs'
import { ARCH, ENG, ASSIST, hash, offices } from '../src/contracts.mjs'
import { encode } from '../src/ui.mjs'
import { avatarForm, portrait, seatDetail, seatRow } from '../src/seats.mjs'

test('模型优先于接入方式，同型号跨岗位共用形象，复合 ID 不按账户名匹配',()=>{
  for(const [model,art] of [
    ['gpt-6.3-astra','gpt_astra_draft'],['openai/gpt-5','gpt_astra_draft'],
    ['gemini-4-neon','gemini_neon_usurp'],['gemini-4-carbon','gemini_carbon_inspect'],
    ['["qwen-gateway","deepseek-flash"]','deepseek_victory'],['["deepseek-proxy","qwen4"]','qwen_stipend'],
    ['kimi-code/k3.1-pro','kimi_ledger'],['moonshot/kimi-k2','kimi_ledger']
  ]) {
    const a=identity({role:ARCH,agent:'codex',model})
    assert.equal(a.portrait||null,art)
    assert.deepEqual(identity({role:ENG,agent:'dsh',model}),a)
  }
  assert.equal(modelName('["private-routing-name","qwen4"]'),'qwen4')
  assert.equal(identity({agent:'kimi'}).portrait,'kimi_ledger')
  assert.equal(identity({agent:'antigravity',model:'claude-sonnet-5'}).initials,'CL')
  assert.equal(identity({}).initials,'空')
  assert.equal(new Set(portraits.map(x=>x.id)).size,8)
  for(const art of portraits) assert.ok(fs.existsSync(new URL('../assets/'+art.id+'.png',import.meta.url)))
})
test('头像默认跟随模型、设置后保持、恢复后立即显示新模型，无需原生写入',async t=>{
  const f=await fixture(t), read=async()=> (await f.op('roster')).seats[0]
  f.rows[0].model='gpt-6.3-astra'
  let seat=await read()
  assert.equal(seat.avatar,null)
  assert.match(encode(portrait(seat)),/gpt_astra_draft\.png/)
  const previous=seat.avatarRevision, avatar={portrait:'kimi_ledger'}
  await f.op('avatar',{role:ARCH,previous,avatar})
  f.reload()
  f.rows[0].model='gemini-4-neon'
  seat=await read()
  assert.deepEqual(seat.avatar,avatar)
  assert.match(encode(portrait(seat)),/kimi_ledger/)
  assert.match(encode(avatarForm(seat,avatar)),/gemini_neon_usurp/)
  await assert.rejects(f.op('avatar',{role:ARCH,previous,avatar:null}),/其他窗口/)
  await f.op('avatar',{role:ARCH,previous:seat.avatarRevision,avatar:null})
  assert.match(encode(portrait(await read())),/gemini_neon_usurp/)
  assert.ok(f.commands.every(c=>c[1]==='list'))
  assert.equal((await f.read()).revision,0)
})
test('上传仅接受定长像素，空缺岗也能自定义，图片仅在宿主存储，跨工作区与其他岗位隔离',async t=>{
  const f=await fixture(t)
  const avatar={pixels:Buffer.alloc(avatarSize**2*4,233).toString('base64')}
  assert.equal(avatar.pixels.length,pixelLength)
  assert.ok(validAvatar(avatar))
  f.rows.splice(0,1)
  const old=f.context.id
  const save=async role=>f.op('avatar',{role,avatar,previous:hash(null)})
  await save(ARCH)
  f.reload()
  const rows=(await f.op('roster')).seats
  assert.equal(rows[0].status,'空缺')
  assert.deepEqual(rows[0].avatar,avatar)
  assert.equal(rows[1].avatar,null)
  assert.match(encode(portrait(rows[0])),/canvas/)
  assert.ok(!encode(seatDetail(rows[0])).includes(avatar.pixels))
  assert.ok(!encode(seatRow(rows[0],0)).includes('data:image'))
  assert.deepEqual(fs.readdirSync(f.root),[])
  f.context.id='another-workspace'
  assert.equal((await f.op('roster')).seats[0].avatar,null)
  await assert.rejects(f.op('avatar',{scope:old,role:ARCH,avatar,previous:hash(null)}),/切换/)
  f.context.id=old
  for(const x of offices.slice(1)) await save(x.role)
  const all=await f.op('roster')
  assert.equal(all.seats.filter(x=>x.avatar?.pixels===avatar.pixels).length,8)
  assert.ok(JSON.stringify(all).length<450000)
  assert.ok(!(await f.op('roster',{compact:true})).seats.some(s=>s.avatar))
  await f.op('new',{mode:'practice'})
  assert.ok(!JSON.stringify((await f.project()).db).includes(avatar.pixels.slice(0,150)))
})
test('拒绝图片路径、URL、SVG、损坏像素、无关字段与非岗位写入',async t=>{
  const f=await fixture(t)
  const args={role:ENG,previous:hash(null)}
  for(const avatar of ['../secret',{}, {portrait:'../assets/kimi_ledger'}, {portrait:'https://test.invalid/icon'},
    {portrait:'kimi_ledger',extra:'x'},{pixels:'A'.repeat(pixelLength+1)},{pixels:'A'.repeat(pixelLength-1)+'='},
    {pixels:'<svg onload="void(0)"/>'}]) {
    assert.ok(!validAvatar(avatar))
    await assert.rejects(f.op('avatar',{...args,avatar}),/头像/)
  }
  await assert.rejects(f.op('avatar',{...args,role:'__proto__',avatar:null}),/岗位/)
  assert.equal(f.host.storage.size,0)
  const forged={role:ENG,model:'"><script>alert(1)</script>',avatar:{portrait:'../../other'}}
  const view=encode(seatRow(forged,1))
  assert.doesNotMatch(view,/<script>|other\.png/)
  assert.match(view,/&lt;script&gt;/)
  assert.match(encode(portrait({role:ASSIST,model:'gemini-4-neon'})),/gemini_neon_usurp/)
})
test('图片读取前检查 PNG、JPEG 与 WebP 尺寸，限制空文件、体积及分辨率',()=>{
  const png=fs.readFileSync(new URL('../assets/kimi_ledger.png',import.meta.url))
  assert.ok(checkImage(png).w>100)
  const jpg=Buffer.from('ffd8ffc00011080014001e03012200021101031101ffd9','hex')
  assert.deepEqual(checkImage(jpg),{w:30,h:20})
  const webp=Buffer.from('524946461600000057454250565038580a000000000000001d0000130000','hex')
  assert.deepEqual(checkImage(webp),{w:30,h:20})
  const big=Buffer.from(png)
  big.writeUInt32BE(10001,16)
  assert.throws(()=>checkImage(big),/过高/)
  for(const v of [Buffer.from('<svg/>'),Buffer.alloc(0),Buffer.alloc(5*1024*1024+1),jpg.subarray(0,8),webp.subarray(0,12)])
    assert.throws(()=>checkImage(v))
})
