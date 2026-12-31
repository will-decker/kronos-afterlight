// Record the actual inspector, shore renderer, controls, and print dialog
// on the same frame clock. Only the loopback recording harness imports this.
export const liveMarks = [
  0, 26, 66, 96, 100, 120, 150, 193, 244, 287, 304, 318, 339, 361, 389, 426, 468, 498, 514, 552, 568, 585,
  606, 638, 676, 711, 725, 800, 801, 858, 874, 875, 895, 959,
]

export const journeyMarks = [
  ...liveMarks,
  10,
  11,
  12,
  15,
  35,
  166,
  303,
  344,
  393,
  394,
  395,
  396,
  435,
  947,
  966,
  978,
  990,
  1011,
  1023,
  1039,
  1050,
  1076,
  1084,
  1113,
  1153,
  1197,
  1222,
  1248,
  1267,
  1318,
  1342,
  1397,
  1419,
  1448,
  1470,
  1508,
  1528,
  1558,
  1578,
  1599,
  1610,
  1630,
  1650,
  1669,
  1690,
  1705,
  1734,
  1750,
  1779,
  1799,
]

export function editLive(code, id, edit) {
  if (id.endsWith('/src/main.ts')) {
    code = edit(code, '...hero.hold()', '...(directedPose ?? hero.hold())')
    return edit(code, 'let target = progress()', 'let target = window.takePosition ?? progress()')
  }
  if (!id.endsWith('/src/examine.ts') && !id.endsWith('/src/shore/controller.ts')) return
  code = edit(code, /performance\.now\(\)/g, '(window.takeMillis ?? performance.now())')
  if (id.endsWith('/src/examine.ts'))
    return edit(code, 'opening = smooth(opening', 'azimuth = window.takeAngle ?? 0; opening = smooth(opening')
  return edit(
    code,
    'quality.size(stage.clientWidth || 1, stage.clientHeight || 1, study?.samples ?? 0)',
    '[Math.round(stage.clientWidth*devicePixelRatio), Math.round(stage.clientHeight*devicePixelRatio), 4]'
  )
}

export const liveTake = `
window.take = async ([i]) => {
  const t = i/60
  window.takeTime = t
  const now = window.takeMillis = 10000 + t*1000
  for(const wave of window.motionBars) wave.currentTime = t*1000
  if(i===0) await shore.switchBackend('webgpu')
  const turn = ramp(.18,1.61,t)*(1-ramp(5.97,6.57,t))
  directedPose = turn>0 ? {yaw:-1.30*turn, tilt:.17*turn + .075*Math.sin(turn*Math.PI)} : undefined
  stage.classList.toggle('holding',turn>0 && turn<1)
  stage.classList.toggle('turned',!!turn)
  if(fullJourney) {
    const text=byId('orbit-home').querySelector('span')
    const label=turn>0?'Reset view':'Drag to orbit'
    if(text.textContent!==label) text.textContent=label
  }
  window.takeAngle = .345*Math.sin(Math.PI*ramp(2.62,5.02,t))
  if(i===100) {
    await document.querySelector('.inspect').onclick()
    bench.dialog.querySelector('.close').blur()
    if(!bench.dialog.classList.contains('loaded')) throw Error('Lens assembly missing')
  }
  const assembly = bench.dialog.querySelector('.bench-controls')
  if(bench.dialog.open) assembly.style.opacity=String(ramp(1.82,2.15,t)*(1-ramp(4.88,5.065,t)))
  if(i===304) await new Promise(resolve=>{
    bench.dialog.addEventListener('close',resolve,{once:true})
    bench.dialog.close()
  })
  // The print is a real dialog. Close it on the same clock as the lake,
  // then keep the live water running until the iris occludes it.
  if(fullJourney && i===978) {
    if(!print.open) throw Error('Print closed early')
    await new Promise(resolve=>{
      print.addEventListener('close',resolve,{once:true})
      byId('retake').click()
    })
    print.style.removeProperty('opacity')
    document.documentElement.style.removeProperty('--print-shade')
  }
  let p = destinations[2]*ramp(6.58,10.35,t)
  if(fullJourney && t>=16.35) {
    const pull = 17.05
    if(t<pull) {
      p = mix(destinations[2],sampleTour(21).position,ramp(16.35,pull,t))
    } else {
      // Reuse the six-chapter tour's physical camera moves. Keep manual
      // scroll mode, including the live lake and its tracked reflection.
      const shot = sampleTour(21+(t-pull)*15/(29.85-pull))
      p = shot.position
      ring = shot.open>0 ? 2.514*(1-shot.open) : undefined
      extension = shot.rack>0 ? 6.18-5.94*shot.rack : undefined
      yaw = .56*shot.orbit
      pitch = .06*shot.orbit
      // Let the optical path fade on both sides of the cutaway.
      const local=cameraPath(p)
      setRays(local>=.51 && local<.75)
    }
  }
  position = window.takePosition = p
  place(p)
  const f = baseFrame(p)
  if(f>0 && cameraPath(p)<.48 && (byId('waterline')?.dataset.blend!=='1' || cameraPath(p)>0)) {
    const until=performance.now()+9500
    while(true) {
      const exposure=reel.show(f,false,false)
      if(exposure?.frame===f && !exposure.strip && (f!==524 || exposure.fan)) break
      if(performance.now()>until) throw Error('No exposure at '+f)
      await new Promise(resolve=>requestAnimationFrame(resolve))
    }
  }
  if(t>=9.8 && t<14.6) {
    const a = (t-9.8)*1.345
    stage.dispatchEvent(new PointerEvent('pointermove',{
      pointerType:'mouse', isPrimary:true, bubbles:true,
      clientX:stage.clientWidth*(.5+.407*Math.sin(a)),
      clientY:stage.clientHeight*(.5+.282*Math.sin(a*.73))
    }))
  }
  if([638,711,801].includes(i)) byId('ripple').click()
  draw(now)
  if(i===875) {
    await shutter.onclick()
    print.querySelector('.close').blur()
    if(!print.open || !negative.naturalWidth) throw Error('Missing print')
  }
  if(print.open) {
    const alpha=ramp(14.57,14.73,t)*(fullJourney?1-ramp(15.94,16.29,t):1)
    print.style.opacity = String(alpha)
    document.documentElement.style.setProperty('--print-shade',String(alpha))
  }
  const {mode,frame}=canvas.dataset
  if(mode==='poster' || mode==='strip') throw Error('Unresolved exposure '+f+' at '+t)
  if(t>10.24 && t<17.05 && !['webgpu','webgl'].includes(mode)) throw Error('Still lake at '+t+' using '+mode)
  if(i>=100 && i<304 && mode!=='bench') throw Error('Lens left the stand at '+t)
  if(fullJourney) {
    if(i>978 && print.open) throw Error('Print not dismissed')
    if(t>17.06 && mode!=='three') throw Error('Lost camera on return at '+t)
    if(Math.abs(p-position)>.00001) throw Error('Missed scroll position at '+t)
    if(i===1799 && (current!==5 || p!==1 || Math.abs(yaw)>.001)) throw Error('Camera did not settle')
  }
  if(i===874){
    const data=byId('waterline').dataset
    if(data.taps!=='3' || data.driver!=='blood') throw Error('Missing water interaction: '+data.taps+' '+data.driver)
    console.log('Water',mode,data.driver,data.taps)
  }
  return [current,mode,frame,window.visualViewport?.pageTop??scrollY]
}`
