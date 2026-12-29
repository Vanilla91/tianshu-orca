import { html, btn, flag, date, select, icon } from './ui.mjs'
import { portraits, identity, avatarSize, validAvatar, modelName, effortName, effortOptions, summaryModel } from './identity.mjs'

const localOnly=s=>s.role==='TIANSHU-Dispatcher'
const visibleModel=s=>localOnly(s)?summaryModel.id:s.model || s.defaultModel || ''
const caption=s=>modelName(visibleModel(s)) || s.agent || '未设置'
const depth=s=>s.effort ? '思考 '+effortName(s.effort) : s.source?'默认深度':''
export function portrait(seat,override=seat.avatar,preview=false) {
  const custom=validAvatar(override)
  const face=custom?override:identity({agent:seat.agent,model:visibleModel(seat)})
  return html`<span class="portrait ${custom?'custom':''}" title="${custom?'自定义头像':'跟随模型'}">
    ${face.pixels ? html`<canvas width="${avatarSize}" height="${avatarSize}" data-avatar="${preview?'preview':seat.role}"></canvas>` :
      face.portrait ? html`<img alt="" src="../assets/${face.portrait}.png">` :
        html`<span class="monogram color${face.color}">${face.initials}</span>`}
  </span>`
}

export function seatRow(s,i) {
  const sub=localOnly(s)?s.summaryEffort?'思考 '+effortName(s.summaryEffort):'本机网关':
    s.model||s.effort?depth(s):s.defaultModel?'目录默认':depth(s)
  return html`<button class="item person" data-act="seat" data-id="${i}">
    ${portrait(s)}
    <span class="grow"><strong>${s.office} · ${s.title}</strong>
      <small title="${caption(s)}"><span>${caption(s)}</span>${sub && html`<span> · ${sub}</span>`}</small></span>
    ${flag(s.available && s.source==='project'?'项目 Bot':s.status,s.available?'good':'warn')}${icon('right',14)}
  </button>`
}
export function seatDetail(s) {
  const pinned=s.pinned && s.pinned===s.id
  return html`<section class="seat-card">
    ${portrait(s)}
    <div class="grow"><strong>${caption(s)}</strong>
      <small>${s.avatar?'自定义头像':'头像跟随模型'}</small>
    </div>${btn('avatarEditor','更换头像','link')}
    </section>
    <div class="line"><b>${s.role}</b>${flag(s.status,s.available?'good':'warn')}</div>
    ${localOnly(s) ? html`<p>本地摘要直接使用 Qwen 网关。思考深度为${s.summaryEffort?effortName(s.summaryEffort):'网关默认'}。</p>
      ${s.available && btn('summarySettings','设置本地摘要思考深度','primary wide','people')}` :
      html`${s.status!=='空缺' && html`<dl class="settings-list">
        <dt>接入方式</dt><dd>${s.agent||'未设置'}</dd>
        <dt>型号</dt><dd>${modelName(s.model)|| (s.defaultModel?'目录默认 · '+modelName(s.defaultModel):s.source?'跟随默认':'宿主未提供')}</dd>
        <dt>思考深度</dt><dd>${s.effort?effortName(s.effort)+' · '+s.effort:s.source?'跟随模型默认':'宿主未提供'}</dd>
      </dl>`}
      ${s.source==='receipt' && html`<small>最近一次 Orca 任命回执 · ${date(s.confirmed)}。在 Bot 原生设置中改过型号时，请在此重新选定。</small>`}
      ${!s.source && s.agent && html`<small>Orca 名册未返回个人设置。头像参考模型目录或接入方式。</small>`}
      ${s.available && html`<div class="buttons">${btn(pinned?'appointment':'pinConfigure',
        pinned?'设置模型与思考深度':'绑定并设置模型与思考深度','primary wide','people')}</div>`}`}
    ${s.status==='身份变更'&&html`<p class="alert">同名岗位的原生 ID 已变化，重新绑定只影响新任务。</p>`}
    ${s.status==='空缺' && html`<section class="registration">
      <h3>注册项目 Bot</h3>
      <p>${localOnly(s)?'固定使用本机 Qwen 网关，仅生成成果索引。':'首次保存模型即自动注册。派工时在本工作区新建独立 Orca 聊天。'}不会创建全局 Bot。</p>
      ${s.pinned && html`<p class="warn-text">原绑定已空缺。注册后将用新身份接收后续派工。</p>`}
      ${localOnly(s)?btn('registerSummary','注册本机摘要岗','primary wide','plus'):
        btn('appointment','选择模型并注册','primary wide','plus')}
      <small>如已在 Orca 手动创建同名 Bot，请刷新后绑定。</small>
    </section>`}
    ${s.source==='project' && html`<p>项目 Bot · 仅本工作区可见，${localOnly(s)?'使用本地摘要网关。':'派工使用独立 Orca 聊天。'}</p>
      ${s.available && s.candidate && html`<p>已发现同名原生 Bot · ${s.candidate.agent}。切换后沿用它的默认设置。</p>
        ${btn('adopt','后续派工改用原生 Bot','wide','pin')}`}`}
    ${s.status==='已暂停' && html`<p>请先在 Orca 恢复此 Bot，再核对名册。</p>`}
    ${(s.id || s.pinned) && html`<div class="lower">
      <small>${s.source==='project'?'项目 Bot ID':'本机原生 ID'}</small><code>${s.id||'暂无'}</code>
      <small>当前项目绑定</small><code>${s.pinned || '未绑定，首次派工会核对身份'}</code>
      <div class="buttons">
        ${(s.available || s.status==='身份变更') && !pinned && btn('pin',s.pinned?'绑定新身份':'仅绑定身份','','pin')}
        ${s.available && btn('hold','本项目停任','','pause')}
        ${s.status==='本项目停任' && btn('reinstate','本项目复任','primary','play')}
      </div>
      ${s.available && html`<small>停任仅影响本项目后续派工。</small>`}
    </div>`}`
}

export function avatarForm(seat,choice) {
  const name=portraits.find(p=>p.id===choice?.portrait)?.name
  return html`<section class="seat-card">
      ${portrait(seat,choice,true)}
      <div class="grow"><strong>${choice?name||'本地图片':'跟随模型'}</strong>
        <small>${seat.title} · ${caption(seat)}</small></div>
    </section>
    <button class="follow wide" type="button" data-act="followModel" aria-pressed="${String(!choice)}">
      ${portrait(seat,null)}<span class="grow">跟随模型<small>更换任职者时自动更新</small></span>
      ${!choice && icon('check')}</button>
    <h3>内置立绘</h3>
    <div class="gallery">${portraits.map(p=>html`<button type="button" data-act="choosePortrait" data-id="${p.id}"
      title="${p.name}" aria-label="${p.name}" aria-pressed="${String(choice?.portrait===p.id)}">
      ${portrait(seat,{portrait:p.id})}<span>${p.name.split(' · ').at(-1)}</span></button>`)}
    </div>
    <label class="field">选择本地图片<input type="file" id="avatarFile" accept="image/png,image/jpeg,image/webp"></label>
    <small>PNG、JPEG 或 WebP，最多 5 MiB。自动居中裁切，仅在本机保存本项目此岗的缩略图。自定义后换模型仍保留。</small>
    <div class="buttons seat-actions">${btn('backToSeat','返回','','back')}${btn('saveAvatar','保存头像','primary grow','check')}</div>`
}

function effortPicker(model,seat,changed) {
  const options=effortOptions(model)
  if(!options.length) {
    return html`<h3>思考深度</h3><p class="muted">${model?'该型号未提供可选深度。':'Orca 未提供可核对的档位，请选择有目录的型号。'}</p>
      ${seat.effort && !changed && html`<label class="choice"><input type="checkbox" name="depth" value="default">恢复模型默认深度</label>`}`
  }
  return html`<fieldset class="efforts"><legend>思考深度</legend>
    <div class="depth-options">${options.map((item,i)=>i===0 && (seat.status==='空缺'||seat.source==='project'&&changed)?'':html`<label class="level ${i<2?'regular':''}">
      <input type="radio" name="depth" value="${item.id}" ${item.id===(changed?'default':'')?'checked':''}>
      <span>${i<2 ? (i===0 && changed?'由 Orca 兼容处理':seat.status==='空缺'?item.name.replace('恢复',''):item.name) : effortName(item.id,model.efforts[i-2].label)}
        ${i>=2 && html`<small>${item.id}</small>`}</span>
    </label>`)}</div></fieldset>`
}
export function summaryForm(seat) {
  return html`<section class="seat-card">${portrait(seat)}<div class="grow"><strong>${summaryModel.id}</strong>
    <small>当前深度 · ${seat.summaryEffort?effortName(seat.summaryEffort):'网关默认'}</small></div></section>
    ${effortPicker(summaryModel,seat,false)}
    <p class="muted">仅对本项目下次启用的本机摘要生效。使用固定 Qwen 网关，不改动原生 Bot 或其他项目。</p>
    <div class="buttons seat-actions">${btn('backToSeat','返回','','back')}${btn('saveSummaryEffort','保存本项目设置','primary grow','check')}</div>`
}
export function appointForm(seat,agent,agents,models,choice='',error='') {
  const registering=seat.status==='空缺'
  const workspace=registering||seat.source==='project'
  const same=agent===seat.agent
  const current=same?models.find(m=>m.id===seat.model):null
  const base=models.find(m=>m.isDefault)
  const selected=choice==='default'?base:choice?models.find(m=>m.id===choice):current || (!seat.model && same ? base:null)
  const target={...seat,agent,model:selected?.id||(!choice&&same?seat.model:null),defaultModel:null}
  const active=seat.effort?effortName(seat.effort)+' · '+seat.effort:seat.source?'模型默认':'未回报'
  const keep={id:'',name:same?'保持当前型号'+(current||seat.model||base?' · '+(current?.name||modelName(seat.model)||base.name):''):'选择型号'}
  const changed=!same || !!choice && (choice==='default'||choice!==seat.model)
  const hint=registering?'':!same && !choice?'先选定新型号或使用默认型号。':
    changed?'换型号时默认重置深度，可选其他档位。':selected?.efforts.length?'只调整深度时可保持当前型号。':''
  const counts=new Map()
  for(const m of models) counts.set(m.name,(counts.get(m.name)||0)+1)
  return html`<section class="seat-card">
      ${portrait(target)}
      <div class="grow"><strong>${seat.title} · ${selected?.name||caption(target)}</strong>
      <small>${seat.avatar?'保留自定义头像':'头像跟随模型'} · ${registering?'首次注册':'原深度 '+active}</small></div>
    </section>
    ${select('agentSelect','接入方式',agents,agent)}
    ${select('modelSelect','AI 模型',[keep,{id:'default',name:'使用接入方式默认型号'+(base?' · '+base.name:'')},
      ...models.map(m=>({id:m.id,name:counts.get(m.name)>1?m.name+' · '+m.id:m.name}))],choice)}
    ${error && html`<p class="muted">${error}</p>`}
    ${effortPicker(selected,seat,changed)}
    <p class="muted">${hint}${workspace?registering?'保存即在当前工作区注册 Bot。派工使用 Orca 聊天，可能消耗所选模型额度。':'仅更新本项目 Bot 的后续派工。':'保存会更改此 Bot 的原生默认值，其他项目和使用默认值的会话也会受影响。'}</p>
    <div class="buttons seat-actions">${btn('backToSeat','返回','','back')}${btn('appoint',registering?'保存并注册 Bot':workspace?'保存项目 Bot':'保存到原生 Bot','primary grow','check')}</div>`
}
