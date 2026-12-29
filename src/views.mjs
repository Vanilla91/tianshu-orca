import { html, btn, ib, flag, date, short, checked, input, area, select, empty, header, section, digest,
  roleOpts, kindLabel, role, taskState, icon } from './ui.mjs'
import { seatRow } from './seats.mjs'
import { effortName, modelName, isGateway } from './identity.mjs'

export function rolesView(ui) {
  const seats = ui.seats||[]
  return html`${header('八岗名册','新派工跟随岗位，旧记录保留当时身份。',ib('refreshSeats','重新核对岗位','refresh'))}
  ${ui.rosterError && html`<p class="alert">${ui.rosterError}</p>`}
  <div class="box list">${seats.map(seatRow)}</div>
  <p class="muted">空岗首次保存模型会自动注册项目 Bot。已有同名 Orca Bot 可直接绑定。点选岗位可调整思考深度和头像。</p>
  <div class="buttons">${btn('registry','查看备官榜','','exam')}</div>
  ${seats.some(isGateway) && html`${section('本机资源',btn('gateway','检测 Qwen','link','refresh'))}
  <div class="box"><strong>${ui.gateway ? ui.gateway.reason||'本机摘要网关可用':'仅在启用后请求摘要'}</strong>
    <p>${ui.gateway?.gpu_free_mib!=null?'显存余量 '+ui.gateway.gpu_free_mib+' MiB · 内存余量 '+ui.gateway.ram_avail_mib+' MiB':'不启动服务，不切换云端模型。'}</p>
    ${ui.gateway?.at && html`<small>${date(ui.gateway.at)} · 空闲卸载 ${ui.gateway.idle_unload_sec ?? '未知'} 秒</small>`}
    ${typeof ui.gateway?.loaded==='boolean' && html`<small>共享网关 · ${ui.gateway.loaded?'已加载':'未加载'} · ${ui.gateway.active} 个请求
      ${ui.gateway.idle_s!=null?' · 空闲 '+Math.floor(ui.gateway.idle_s)+' 秒':''}</small>`}
  </div>`}
  ${ui.history?.length>0&&html`${section('任免记录')}<div class="box">${ui.history.map(x=>html`<p>${role(x.role)} · ${({pin:'绑定',hold:'停任',reinstate:'复任',intent:'拟任记录',rejected:'原生校验未通过','bot.set':'任命已核对','project.create':'自动注册项目 Bot','project.set':'更新项目 Bot',adopt:'改用原生 Bot'})[x.source]}　${modelName(x.model)}${x.effort?' · 思考 '+effortName(x.effort):x.source==='bot.set'?' · 默认深度':''}<small>${date(x.at)} · ${x.id}</small></p>`)}</div>`}`
}

const reasons = {quota:'订阅耗尽',auth:'认证失败',limit:'限流',network:'网络',service:'服务中断',receipt:'回执异常',
  validation:'核验失败',transport:'投递异常'}
export function statsView(ui) {
  const stats=ui.stats
  if(!stats) return empty('正在读取履历','按岗位统计已结束的原生动作。','chart')
  const {rows,groups,money,unknown}=stats
  return html`${header('任职考课','按岗位、接入方式、型号、思考深度、难度与任务类型分组。')}
    <div class="box totals"><div><strong>${money.some(m=>m.n)?money.filter(m=>m.n).map(m=>m.total+' '+m.unit).join(' / '):'未知'}</strong><small>已登记费用</small></div>
    <div><strong>${unknown}</strong><small>无账单记录</small></div></div>
    ${section('七维考课',btn('rubric','评分口径','link','help'))}
    ${!groups.length && empty('还没有原生履历','完成原生任务后，在此核对工时、返工、额度与表现。演练不参与定级。','chart')}
    ${groups.map(g=>html`<details class="box"><summary>${role(g.role)} · ${modelName(g.model)||'型号未知'}　${flag(g.total==null?'暂不定级':g.total+' 分',g.total==null?'':'good')}
      <small>${g.agent}${g.effort?' · 思考 '+effortName(g.effort):''} · ${kindLabel[g.kind]} · ${g.difficulty} · ${g.n} 次</small></summary>
      <p>共 ${g.seconds} 秒 · 中断 ${g.interrupted} 次 · 完整样本 ${g.complete} 个</p>
      ${g.stats.map(x=>html`<div class="metric"><span>${x.name}</span><meter min="0" max="100" value="${x.value||0}"></meter>
        <strong>${x.value??'—'}</strong><small>${x.n} 项${x.trend==null?'':(x.trend>=0?' +':' ')+x.trend}</small></div>`)}</details>`)}
    ${rows.length>0&&html`${section('逐项履历')}<div class="box list">${rows.map((x,i)=>html`<button class="item" data-act="assess" data-id="${i}">
        <div class="grow"><strong>${role(x.role)} · ${x.task||kindLabel[x.kind]} ${x.rework?' · 整改':''}</strong>
        <small>${x.title} · ${x.elapsed} 秒 · ${date(x.at)}</small></div>${flag(reasons[x.status]||x.status,x.status==='完成'?'good':'warn')}${icon('right')}</button>`)}</div>`}`
}
export const rubric = stats=>html`<p>${stats.dimensions.map((x,i)=>x+' '+stats.weights[i]+'%').join('、')}。</p>
  <p>同岗同类、同难度、型号有据，至少三份七维完整样本才计算加权分。趋势比较最近三项与前三项。评分只作铨选参考。</p>
  <p>质量按交付、返工及未解意见计。效率按 5、15、30 分钟三个难度基准与耗时比计算，最高 100 分。稳定性统计有有效核验结论的任务，持续性记录订阅耗尽。履职规范参考实物和目录变化。</p>
  <p>经济性和协作由使用者根据账单、协作记录补充。未知项不折算为零，服务故障与资格耗尽分列。分数可按证据校正。</p>`
export function assessForm(stats,row) {
  return html`<p>${row.title} · ${role(row.role)} · ${row.elapsed} 秒</p><code>${row.attempt}</code>
    ${row.reported && html`<p>岗位自报　${JSON.stringify(row.reported)}</p>`}
    ${row.record&&digest('回执 SHA-256',row.record)}
    ${input('observedModel','有依据的型号','不可见时留空',row.model||'')}
    <div class="grid2">${input('cost','账单实付','未知请留空',row.cost??'','number')}
    ${select('unit','币种',[{id:'CNY',name:'人民币'},{id:'USD',name:'美元'}],row.unit||'CNY')}</div>
    <p>校正分数（0–100），留空沿用程序记录。</p>
    <div class="grid2">${stats.dimensions.map((d,i)=>input('score'+i,d,String(row.scores[i]??'未知'),row.manual?.scores[i]??'','number'))}</div>
    ${area('evidence','评价依据','填写可复核的证据位置',row.manual?.evidence||'')}
    ${btn('assessSave','保存此次评价','primary','check')}`
}
export function examsView(s,ui) {
  const e=s.exam
  return html`${header('科举与铨选','分科初试、岗位复试、匿名实战。',btn('startExam','开科','primary','plus'))}
    ${e?.phase!=='grade' && btn('registry','查看备官榜','link','exam')}
    ${!e?empty('从日常工作出题','可以选用历史任务，或自行拟定三轮题目。录入候选人的实际答卷后，由你匿名评分。','exam'):html`
      ${select('examSelect','场次',s.exams.map(x=>({id:x.id,name:x.title+' · '+role(x.role)})),e.id)}
      <section class="box">
        <div class="line"><strong>${role(e.role)} · ${e.title}</strong>${flag(e.phase==='finished'?'已结榜':e.stageTitle,'accent')}</div>
        <small>${e.budget} · 分数线 ${e.marks.join(' / ')}</small>
        ${e.phase!=='finished' && html`<p class="wrap paper">${e.prompt}</p>`}
      </section>
      ${e.phase==='collect' && html`${section('收卷',flag('第 '+(e.stage+1)+' 轮'))}
        <p>用同一份试题采集实际答卷。提交后会打乱卷号，隐去候选名。请先移除正文中其他身份线索。</p>
        ${e.candidates.map((c,i)=>html`<section class="box">
          ${area('answer'+i,c.name,'粘贴本轮实际答卷','',4)}
          <label class="field">从 UTF-8 文本导入（可选）<input type="file" id="paper${i}" accept=".txt,.md,.csv,.json"></label>
        </section>`)}
        ${btn('submitPapers','封名并打乱顺序','primary','shield')}`}
      ${e.phase==='grade' && html`${section('匿名阅卷',flag(e.marks[e.stage]+' 分合格'))}
        ${e.papers.map((x,i)=>html`<section class="box"><b>${x.serial}</b><pre>${x.blind}</pre>${input('mark'+i,'评分','0–100','','number')}
        ${area('markReason'+i,'依据','说明证据或扣分项','',2)}</section>`)}
        ${btn('grade','封存评分','primary','check')}`}
      ${e.phase==='finished' && html`${section('候补资格')}${e.candidates.map((c,i)=>html`<section class="box">
        <div class="line"><b>${c.name}</b>${flag(c.eligible?(c.decisions.at(-1)?.status||'可铨选'):'未入选',c.eligible?'good':'')}</div>
        ${c.results.map((x,i)=>x && html`<p>${['初试','复试','实战'][i]}　${x.score} 分 · ${x.reason}</p>`)}
        ${c.decisions.map(x=>html`<small>${date(x.at)} · ${x.status} · ${x.reason}</small>`)}
        ${c.eligible && btn('reserveForm','记录铨选决定','link','people',i)}</section>`)}
        ${digest('封榜 SHA-256',e.proof)}
        <p>备官名册不改变任何任职设置。任命请前往八岗。</p>${btn('tab','查看八岗','', 'people','roles')}`}
    `}`
}
export function examForm(ui) {
  return html`${input('examTitle','科目','如 资料溯源')}
    ${select('examRole','目标岗位',roleOpts(ui.seats||[]),'TIANSHU-Engineer')}
    ${area('candidates','候选名称，每行一位（2–8 位）','填写可区分的版本名称')}
    <div id="bank"></div>
    ${['分科初试','岗位复试','匿名实战'].map((n,i)=>html`${area('q'+i,n+'题目','写明输入和评判标准','',2)}
      ${input('pass'+i,'分数线','',[60,70,80][i],'number')}`)}
    ${area('examBudget','预估消耗、接入与配额','如 现成答卷，不新增调用，配额不共用','',2)}
    ${checked('examReady','yes','已核对工具、接入、共享额度和利益回避')}
    <p>采用外部收卷，插件不会自动调用候选模型。</p>
    ${btn('examSave','建立考试','primary','check')}`
}
export function registryView(rows) {
  if(!rows.length) return empty('暂无候补','完成三轮考试并达到分数线后，候补人会按岗位列在这里。','exam')
  return html`<p>同岗按实战得分排序，分列每场考试与决定。任命由你在八岗中办理。</p>
    ${rows.map((x,i)=>html`<section class="box">
      <div class="line"><strong>${role(x.role)} · ${x.candidate}</strong>${flag(x.status,x.status==='备官'?'good':'warn')}</div>
      <p>${x.title} · 初试 ${x.scores[0]} · 复试 ${x.scores[1]} · 实战 ${x.scores[2]}</p>
      <small>${x.budget}</small>
      ${x.reason&&html`<p>${x.reason}</p>`}
      ${x.verified?digest('封榜证据',x.proof):html`<p class="warn-text">答卷或评分记录有变化，请核实原件。</p>`}
      ${btn('openExam','查看此场','link','right',x.exam)}
    </section>`)}`
}
export function libraryView(s,ui) {
  return html`${header('项目典藏','查找本案可引用的旧成果与来源。',btn('reference','收录','', 'plus'))}
    <div class="searchbox"><input id="query" type="search" aria-label="检索词" placeholder="按标题、正文或文件名检索" value="${ui.query||''}">${btn('search','检索','primary','search')}</div>
    ${checked('includePractice','yes','包含演练资料','',ui.includePractice)}
    ${ui.hits?html`${section('检索结果',flag(ui.hits.length+' 条'))}
      ${ui.hits.map((x,i)=>html`<section class="box"><strong>${x.title}</strong><small>${x.source} · ${x.path} · 第 ${x.line} 行</small>
        <p class="wrap">${x.excerpt}</p>${digest('原文摘要',x.sha256)}
        ${x.mode!=='practice' && btn('cite','引用到新任务','link','pin',i)}</section>`)}
      ${!ui.hits.length && empty('没有匹配结果','可换用短一些的检索词。','search')}`:''}
    ${section('已收录',flag(s.archive.length+' 项'))}
    ${s.archive.length?html`<div class="box list">${s.archive.map(x=>html`<button class="item" data-act="${x.run?'open':'searchTitle'}" data-id="${x.run||x.title}"><div class="grow"><strong>${x.title}</strong><small>${x.source} · ${date(x.at)}</small></div>${x.mode==='practice'&&flag('演练')}${icon('right')}</button>`)}</div>`:
      empty('本项目尚无藏本','交付后可将文件和裁定一同入藏。也可单独收录一份参考资料。','library')}
    <p class="hint">按当前工作区隔离。检索不改写来源，演练内容不会传入原生任务。</p>`
}
export const sourceForm = ()=>html`<p>从个人知识库选取一份文本，或粘贴有出处的材料。仅保存到当前项目，不回写来源。</p>
  <label class="field">选取 UTF-8 文件（可选）<input id="importFile" type="file" accept=".txt,.md,.csv,.json"></label>
  ${input('refTitle','题名','如 调研摘录')}${input('refSource','出处','如 文档名称、页码或原文地址')}
  ${area('refBody','正文','最多 64,000 字符','',7)}${btn('saveReference','授权收录','primary','library')}`
export function historyView(data) {
  return html`<h3>派工与回执</h3>${data.attempts.map(a=>html`<details class="box"><summary>${role(a.role)} · ${a.task||kindLabel[a.kind]} · ${taskState(a.status)}</summary>
  <small>${date(a.at)} · ${a.agent} · ${modelName(a.model)||'型号未知'}${a.effort?' · 思考 '+effortName(a.effort):''}</small>
  <p>动作　${a.id}<br>Bot　${a.bot}<br>会话　${a.session||'未确认'}<br>请求　${a.requestId||'—'}<br>消息　${a.messageId||'—'}</p>
  ${a.detail && html`<p class="wrap">${a.detail}</p>`}${a.checkpoint && html`<p>交接　${a.checkpoint.remaining}</p>
    <small>沿用 ${a.checkpoint.files?.length||0} 项 · 草稿 ${a.checkpoint.drafts?.length||0} 份</small>`}
  ${a.transport==='project' && html`<small>项目 Bot · 当前工作区的独立 Orca 聊天</small>`}
  ${data.native && a.transport!=='project' && a.session && (!['inspect','audit'].includes(a.kind) || ['decision','delivered'].includes(data.phase)) &&
    btn('reveal','打开原生会话','link','arrow',a.id)}</details>`)}
  ${data.spec && html`<details class="box"><summary>任务书与 Mermaid 依赖图</summary><pre>${data.spec}</pre></details>`}
  ${data.snapshots.map(x=>digest('快照 '+x.round,x.hash))}
  ${data.reviews.map(x=>html`<details class="box"><summary>第 ${x.round} 轮 · ${role(x.role)}</summary><pre>${JSON.stringify(x.report,null,2)}</pre></details>`)}
  ${section('操作记录')}${data.history.map(x=>html`<p class="log"><small>${date(x.at)} · ${x.type}</small>${x.detail}</p>`)}`
}
