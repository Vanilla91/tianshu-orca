import { hash, digest, need, str, event, pretty, publicPath, frozen, integer } from './contracts.mjs'
import { checkSnapshot } from './vault.mjs'

export function archive(p,run,body) {
  need(run.phase === 'delivered' && run.delivery, '只能归档已交付的案件')
  frozen(run)
  const snap = checkSnapshot(p,run)
  need(body.snapshot === snap.record.sha256 && run.delivery.snapshot === body.snapshot, '归档版本已变化')
  const id = hash([run.scope,run.id,body.snapshot])
  const existing = p.db.archive.find(x=>x.id===id)
  if (existing) { verifyArticle(p,existing); return existing }
  const decision = JSON.parse(p.fs.checked(run.delivery.record))
  const base = p.home + '/library/' + id.slice(0,20)
  const files = []
  for (const spec of snap.files) {
    const source = {...spec, file:run.delivery.dest + '/files/' + spec.path}
    const record = p.copy(source,base + '/files/' + spec.path)
    files.push({...record,path:spec.path,format:run.plan.tasks.find(t=>t.id===spec.task).files.find(f=>f.path===spec.path).format})
  }
  const metadata = { id, scope:p.scope,run:run.id,title:run.title,mode:run.mode,
    snapshot:body.snapshot, goal:run.goal,decision:decision.decision,files }
  const record = p.fs.put(base + '/entry.json',pretty(metadata))
  const item = {id,run:run.id,mode:run.mode,title:run.title,source:'裁定交付',record,at:decision.decision.at}
  verifyArticle(p,item)
  p.db.archive.unshift(item)
  event(p.db,run,'授权归档',id)
  return item
}

export function addReference(p,body) {
  const title = str(body.title,'题名',120)
  const source = str(body.source,'资料出处',260)
  const data = Buffer.from(str(body.text,'资料正文',64000))
  const id = hash([p.scope,title,source,digest(data)])
  const existing = p.db.archive.find(x=>x.id===id)
  if (existing) { verifyArticle(p,existing); return existing }
  const base = p.home + '/library/' + id.slice(0,20)
  const file = {...p.fs.put(base + '/files/reference.md',data),path:'reference.md',format:'text'}
  const record = p.fs.put(base + '/entry.json',pretty({id,scope:p.scope,title,source,files:[file]}))
  const item = {id,title,source,mode:'reference',record,at:new Date().toISOString()}
  verifyArticle(p,item)
  p.db.archive.unshift(item)
  event(p.db,null,'收录指定资料',source + ' · ' + id)
  return item
}

export function verifyArticle(p,item) {
  const article = JSON.parse(p.fs.checked(item.record))
  need(article.scope===p.scope && article.id===item.id, '知识出处与本项目不符')
  for (const f of article.files) p.fs.checked(f)
  return article
}
function excerpt(item,f,text,offset) {
  const start = Math.max(0,offset-75)
  const line = text.slice(0,offset).split('\n').length
  return {id:item.id,title:item.title,source:item.source,path:f.path,sha256:f.sha256,
    offset,line,excerpt:text.slice(start,start+320),mode:item.mode}
}
export function search(p,query,includePractice=false) {
  const term = str(query,'检索词',100).trim().toLowerCase()
  const results = []
  for (const item of p.db.archive) {
    if (item.mode==='practice' && !includePractice) continue
    const article = JSON.parse(p.fs.checked(item.record))
    need(article.scope===p.scope && article.id===item.id,'知识条目项目不符')
    for (const file of article.files) {
      if (file.format === 'binary' || file.bytes > 4*1024*1024) continue
      const text = p.fs.checked(file).toString('utf8')
      const offset = text.toLowerCase().indexOf(term)
      if (offset >= 0 || (item.title+' '+item.source+' '+file.path).toLowerCase().includes(term))
        results.push(excerpt(item,file,text,Math.max(offset,0)))
      if (results.length === 24) return results
    }
  }
  return results
}
export function citation(p,ref) {
  if (!ref) return null
  const item = p.db.archive.find(x=>x.id===ref.id && x.mode!=='practice')
  need(item,'没有本项目可用的正式出处')
  const f = verifyArticle(p,item).files.find(x=>x.path === publicPath(ref.path))
  need(f && f.format !== 'binary' && f.sha256 === ref.sha256 && f.bytes <= 4*1024*1024,'资料版本不符')
  const text = p.fs.checked(f).toString('utf8')
  return excerpt(item,f,text,integer(ref.offset,'引用位置',0,text.length))
}
