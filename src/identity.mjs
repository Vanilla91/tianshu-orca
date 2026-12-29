// Shared between the worker and the frame. A model id is never an image URL.
export const portraits = [
  ['gpt_astra_draft','Astra · 拟案'],['gpt_astra_audit','Astra · 核对'],
  ['gemini_carbon_veto','Carbon · 审议'],['gemini_carbon_inspect','Carbon · 巡检'],
  ['gemini_neon_usurp','Neon · 攻坚'],['deepseek_victory','DeepSeek'],
  ['kimi_ledger','Kimi'],['qwen_stipend','Qwen']
].map(([id,name])=>({id,name}))

export const avatarSize = 96
// Compatibility for projects that explicitly registered the loopback gateway.
// A normal Orca model (including a Qwen served by an Agent) is never this route.
export const gatewayAgent = {id:'qwen-local',name:'本机 Qwen 网关 · 仅摘要'}
export const gatewayModel = {
  id:'qwen4-iq4xs-1m',name:'Qwen 4 · IQ4_XS · 1M',isDefault:true,
  efforts:['off','low','high','xhigh'].map(value=>({value}))
}
export const isGateway = s=>s?.source==='project' && s.agent===gatewayAgent.id && s.model===gatewayModel.id
export function summaryTarget(seat) {
  if(!seat?.available || !seat.id || !seat.agent) return null
  return {role:seat.role,bot:seat.id,agent:seat.agent,model:seat.model||null,effort:seat.effort||null,
    route:isGateway(seat)?'gateway':seat.source==='project'?'project':'native'}
}
export const summaryLabel = t=>(t.route==='gateway'?'本机 Qwen 网关':modelName(t.model)||t.agent+' 默认型号')+
  (t.effort?' · 思考 '+effortName(t.effort):'')
export const pixelLength = avatarSize * avatarSize * 4 / 3 * 4
export function validAvatar(value) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 1) return false
  return portraits.some(p=>p.id===value.portrait) ||
    (typeof value.pixels==='string' && value.pixels.length===pixelLength && /^[A-Za-z0-9+/]+$/.test(value.pixels))
}

// Some providers encode [account/routing id, model id]. Keep the original for
// bot.set, but never use the account name to infer which model is in the seat.
export function modelName(id) {
  if (typeof id !== 'string') return ''
  if (id.startsWith('[')) {
    try {
      const parts=JSON.parse(id)
      if (Array.isArray(parts) && typeof parts.at(-1)==='string') return parts.at(-1)
    } catch { return '' }
  }
  return id
}
export function identity({model,agent}) {
  const name = modelName(model) || agent || ''
  const key = name.toLowerCase().split('/').at(-1)
  const match = [
    [/deep[-_ ]?seek|深度求索/,'deepseek_victory'],
    [/qwen|tongyi|通义|千问/,'qwen_stipend'],
    [/kimi|moonshot|月之暗面|^k[23](?:[.-]|$)/,'kimi_ledger'],
    [/neon/,'gemini_neon_usurp'],
    [/gemini|carbon|antigravity/,'gemini_carbon_inspect'],
    [/gpt|codex|astra|^o[1-9](?:$|-)/,'gpt_astra_draft']
  ].find(([pattern])=>pattern.test(key))
  if(match) return {portrait:match[1]}
  // A stable monogram for providers that have no art in the bundled set.
  let color=0
  for(const ch of key) color=(color*31 + ch.codePointAt(0))>>>0
  const initials=Array.from(key.replace(/[^\p{L}\p{N}]/gu,'')).slice(0,2).join('').toUpperCase()
  return {initials:initials||'空',color:color%6}
}

const efforts = new Map(Object.entries({
  off:'关闭',none:'关闭',minimal:'最低',low:'低',medium:'中',high:'高',xhigh:'极高',max:'最高',
  ultra:'超高',persistent:'持续思考',default:'模型默认'
}))
export const effortName = (value,label) => efforts.get(value) || label || value || '默认'
export function effortOptions(model) {
  const supported = model?.efforts || []
  if(!supported.length) return []
  return [{id:'',name:'保留现有设置'}, {id:'default',name:'恢复模型默认'+
    (model.defaultEffort?' · '+effortName(model.defaultEffort):'')},
    ...supported.map(({value,label})=>({id:value,name:effortName(value,label)+' · '+value}))]
}
