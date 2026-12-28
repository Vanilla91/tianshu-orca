import { Service } from './service.mjs'
import { Queue } from './queue.mjs'

let queue
// Keep all reads and mutations serialized. A stale panel cannot mutate a newly focused workspace.
export default function activate(orca) {
  const app = new Service(orca)
  queue=new Queue(app,message=>orca.log(message))
  void queue.start()
  orca.panels.handle('tianshu', async input=>{
    try {
      const data = await app.call(input)
      queue.arm(data)
      return {ok:true, data:JSON.parse(JSON.stringify(data))}
    } catch (error) {
      return {ok:false, error:String(error.message || '处理失败').slice(0,600)}
    }
  })
}

export function deactivate() { queue?.stop() }
