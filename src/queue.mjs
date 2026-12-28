// One short-lived timer for in-flight work. It lives only inside this Orca worker.
// Scope and revision are checked again when dequeuing, just like a panel action.
export class Queue {
  constructor(service,report=()=>{},schedule=setTimeout) {
    this.app=service
    this.report=report
    this.schedule=schedule
    this.cursor=0
    this.delay=0
    this.timer=null
    this.stopped=false
  }
  arm(state) {
    if(this.stopped || this.timer || !state.runs?.some(r=>r.background)) return
    const scope=state.scope
    this.timer=this.schedule(()=>this.tick(scope),[6500,10000,16000,24000,35000][this.delay])
    this.timer?.unref?.()
  }
  async start() {
    try { this.arm(await this.app.call({op:'state'})) } catch { /* No focused local workspace. */ }
  }
  async tick(scope) {
    if(this.stopped) return
    let state
    try {
      state=await this.app.call({op:'state'})
      if(state.scope!==scope || this.stopped) return
      const active=state.runs.filter(r=>r.background)
      if(!active.length) return
      const run=active[this.cursor++%active.length]
      const next=await this.app.call({op:'advance',scope,revision:state.revision,run:run.id})
      this.delay=state.revision===next.revision?Math.min(4,this.delay+1):0
      state=next
    } catch {
      this.delay=4
      this.report('后台对账暂缓，请打开案卷核对进度。')
    } finally {
      this.timer=null
      if(state) this.arm(state)
      else if(!this.stopped) void this.start()
    }
  }
  stop() {
    this.stopped=true
    clearTimeout(this.timer)
    this.timer=null
  }
}
