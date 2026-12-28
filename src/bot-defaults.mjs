import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { offices } from './contracts.mjs'

// Orca 1.4.324 omits launch from "bot list". Read only the current local
// profile's Bot defaults, never the conversation store, a workspace-supplied
// path, or a different profile. The CLI's current identity is a prerequisite.
// If this optional format is not available, use the CLI receipt instead.
function profileRoot() {
  if(process.env.ORCA_USER_DATA_PATH) return process.env.ORCA_USER_DATA_PATH
  if(process.platform==='win32') return process.env.APPDATA && path.join(process.env.APPDATA,'orca')
  if(process.platform==='darwin') return path.join(os.homedir(),'Library','Application Support','orca')
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(),'.config'),'orca')
}
const query=`
  WITH wanted AS (
    SELECT value ->> '$.id' AS id, value ->> '$.role' AS role, value ->> '$.agent' AS agent
    FROM json_each(?)
  )
  SELECT w.id,
    b.value ->> '$.launch.model' AS model,
    b.value ->> '$.launch.options.effort' AS effort,
    b.value ->> '$.updatedAt' AS updatedAt
  FROM profile_state_documents AS d, json_each(d.payload) AS b
  JOIN wanted AS w ON b.value ->> '$.id'=w.id AND b.value ->> '$.name'=w.role
    AND b.value ->> '$.agent'=w.agent
  WHERE d.domain IN ('bots','botsNewerAgents') AND b.value ->> '$.hostId'='local'
`
export function readDefaults(seats,root=profileRoot()) {
  const result=new Map()
  const wanted=seats.filter(s=>s.id && s.agent && offices.some(o=>s.role===o.role) &&
    ['在任','已暂停','本项目停任'].includes(s.status)).map(({id,role,agent})=>({id,role,agent}))
  if(!wanted.length || !root || !path.isAbsolute(root) || /^[/\\]{2}/.test(root)) return result
  let db
  try {
    let file=root
    for(const sub of ['profiles','local-default','profile-state.db']) {
      file=path.join(file,sub)
      if(fs.lstatSync(file).isSymbolicLink()) return result
    }
    if(!fs.statSync(file).isFile()) return result
    const sqlite=process.getBuiltinModule?.('node:sqlite')
    if(!sqlite?.DatabaseSync) return result
    db=new sqlite.DatabaseSync(file,{readOnly:true,allowExtension:false})
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=60')
    const rows=db.prepare(query).all(JSON.stringify(wanted))
    for(const {id,model,effort,updatedAt} of rows) {
      if(rows.filter(x=>x.id===id).length!==1 ||
         ![model,effort].every(v=>v===null || typeof v==='string' && v.length<=512 && !/[\0-\x1f]/.test(v))) continue
      result.set(id,{model,effort,updatedAt})
    }
  } catch { /* A missing, busy or newer store is not a reason to block a task. */ }
  finally { db?.close() }
  return result
}
