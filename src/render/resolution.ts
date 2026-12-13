/**
 * Change the size of the optical passes only after sustained pressure.
 * The CSS layout, lens, animal poses and fixed simulation step do not
 * depend on this scale. Leave a stable, capped 30 Hz display alone.
 */
export function resolution() {
  const scale=[1,.85,.7,.58]
  let level=0, elapsed=0, frames=0, capped=0, slow=0, recovery=0, wait=0, trial=0
  function restart(){
    elapsed=frames=capped=slow=recovery=0
  }
  function sample(dt:number) {
    if(dt<=0||dt>.2)return false
    elapsed+=Math.min(.1,dt)
    frames++
    if(Math.abs(dt-1/30)<.001)capped++
    if(elapsed<.72)return false
    const fps=frames/elapsed, locked=capped>frames*.91
    wait=Math.max(0,wait-elapsed)
    trial=Math.max(0,trial-elapsed)
    const previous=level
    slow=fps<42&&!locked?slow+elapsed:Math.max(0,slow-elapsed*1.52)
    if(slow>2.12&&level<scale.length-1){
      level++
      if(trial>0)wait=42
      slow=0
      recovery=0
    }else if(level>0&&fps>56&&wait===0){
      recovery+=elapsed
      if(recovery>6.36){
        level--
        // A more expensive resolution might put us straight back over
        // budget. Delay the next attempt to avoid a visible oscillation.
        trial=6
        recovery=0
      }
    }else recovery=0
    elapsed=frames=capped=0
    return previous!==level
  }
  return {sample,restart,get scale(){return scale[level]}}
}
