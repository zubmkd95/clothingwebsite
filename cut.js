(() => {
  'use strict'
  const pick=s=>document.querySelector(s)
  const passage=pick('.passage'), stage=pick('.cut-stage'), head=pick('.hero')
  const remaining=pick('.remnant'), lower=pick('.remnant canvas')
  const film=pick('#background-film'), still=pick('.hero-art img')
  const tools=pick('.cut-tools'), scissors=pick('.shears')
  const upperBlade=pick('.blade-upper'), lowerBlade=pick('.blade-lower')
  const intro=pick('.introduction'), story=pick('#story')
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  if(!CSS.supports('clip-path','polygon(0 0,100% 0,0 100%)') || !CSS.supports('height','100svh'))return
  const context=lower.getContext('2d',{alpha:false})
  if(!context)return
  const clamp=v=>Math.min(1,Math.max(0,v))
  const ramp=(a,b,v)=>clamp((v-a)/(b-a))
  const smooth=(a,b,v)=>{const t=ramp(a,b,v);return t*t*(3-2*t)}
  const px=v=>Math.round(v*10)/10+'px'
  const point=(x,y)=>Math.round(x*10)/10+' '+Math.round(y*10)/10
  const lines=['.edge-shadow','.fringe','.cotton'].map(pick)
  let w,h,travel,size,start,raf=0,scrub=0,last=-1,active=false,rendering=false,mirrorId=0
  // Copy a decoded frame only while the film is separating. There is one video decoder.
  function mirror(){
    mirrorId=0
    if(!rendering || document.hidden)return
    const picture=film.readyState>=2 && film.classList.contains('visible')?film:still
    const iw=picture.videoWidth||picture.naturalWidth,ih=picture.videoHeight||picture.naturalHeight
    if(iw && ih){
      if(lower.width!==iw||lower.height!==ih){lower.width=iw;lower.height=ih}
      context.drawImage(picture,0,0,iw,ih)
    }
    if(!film.paused && film.requestVideoFrameCallback)mirrorId=film.requestVideoFrameCallback(mirror)
  }
  function refresh(){if(rendering&&!mirrorId)mirror()}
  film.addEventListener('playing',refresh)
  film.addEventListener('loadeddata',refresh)
  if(!film.requestVideoFrameCallback)film.addEventListener('timeupdate',refresh)
  still.addEventListener('load',refresh)
  document.addEventListener('visibilitychange',refresh)
  function pieces(on){
    if(on===rendering)return
    rendering=on
    remaining.hidden=tools.hidden=!on
    if(on)mirror()
    else{
      if(mirrorId)film.cancelVideoFrameCallback?.(mirrorId)
      mirrorId=0
      lower.width=lower.height=1
      head.style.clipPath=remaining.style.clipPath=''
      head.style.transform=remaining.style.transform=''
    }
  }
  function draw(p){
    const sweep=ramp(.065,.777,p), width=size, scale=width/1536
    const gap=Math.min(w*.165,h*.16)
    const span=h+width*1.03
    const strokes=Math.max(5,Math.round(span/(width*.42)))
    // Move the hinge forward while the blades are open, then cut as the handles close.
    const phase=2*Math.PI*strokes*sweep
    const open=.5-.5*Math.cos(phase)
    const advance=span*(sweep-.126*Math.sin(phase)/strokes)-.425*width
    const cut=span*(sweep+.12*Math.cos(phase)/strokes)-.335*width
    const exit=smooth(.734,.996,p)
    const guide=y=>w*.5+Math.min(w*.014,9)*Math.sin(5.5*y/h+.2)+1.4*Math.sin(14*y/h)
    const y=h-cut,toolY=h-advance,x=guide(toolY)
    const heading=-90+Math.atan2(guide(toolY-5)-guide(toolY+5),10)*180/Math.PI
    const pivot=733,axle=536
    const closure=(1-open)*10.8
    scissors.style.transform='translate('+px(x)+','+px(toolY)+') rotate('+heading+'deg) translate('+px(-scale*(pivot+224))+','+px(-scale*axle)+')'
    upperBlade.setAttribute('transform','rotate('+(closure+.55)+' 733 536)')
    lowerBlade.setAttribute('transform','rotate('+(-closure+.55)+' 733 536)')
    const left=-exit*w*.648,right=exit*w*.648
    const edge=(yy,side)=>{
      const free=clamp((yy-y)/h)
      const lift=clamp(free*11)
      const pull=gap*Math.pow(free,1.23)
      const ripple=lift*(Math.min(6,w*.009)*Math.sin(yy/h*12+sweep*4+side*.4))
      const thread=lift*(.71*Math.sin(yy*1.63)+.81*Math.sin(yy*.78+side))
      return guide(yy)+side*(2*lift+pull+ripple+thread)
    }
    const mark=Math.max(0,Math.min(h,y)), n=Math.max(48,Math.ceil(h/9))
    const l=[],r=[]
    let selvedge='',fibres=''
    for(let i=0;i<=n;i++){
      const yy=i*h/n
      l.push(px(edge(yy,-1)+.5)+' '+px(yy))
      r.push(px(edge(yy,1)-.5)+' '+px(yy))
    }
    if(mark<h)for(const side of [-1,1]){
      const dx=side<0?left:right
      const at=yy=>edge(yy,side)+dx
      selvedge+='M'+point(at(mark),mark)
      for(let j=1;j<=n;j++){
        const yy=mark+(h-mark)*j/n
        selvedge+='L'+point(at(yy),yy)
      }
      for(let yy=h-1;yy>mark+4;yy-=3.4){
        const length=1+5.3*Math.pow(.5+.5*Math.sin(yy*41.75+side),4)
        fibres+='M'+point(at(yy),yy)+'l'+point(-side*length,Math.sin(yy)*2)
      }
    }
    ;[selvedge,selvedge,fibres].forEach((d,i)=>lines[i].setAttribute('d',d))
    head.style.clipPath='polygon(0 0,'+l.join(',')+',0 100%)'
    remaining.style.clipPath='polygon(100% 0,'+r.join(',')+',100% 100%)'
    head.style.transform='translate3d('+px(left)+',0,0)'
    remaining.style.transform='translate3d('+px(right)+',0,0)'
    tools.style.opacity=smooth(.06,.13,p)*(1-smooth(.888,.994,p))
  }


  function paint(){
    raf=0
    if(!active)return
    const offset=Math.max(0,scrollY-start)
    const p=clamp(offset/travel)
    if(p===last)return
    last=p
    const split=p>.094 && p<.999
    head.inert=p>.09
    const finished=p>=.999
    if((head.style.visibility==='hidden')!==finished){
      head.style.visibility=finished?'hidden':''
      head.dispatchEvent(new Event('cutvisibility'))
    }
    stage.style.setProperty('--words',1-smooth(.01,.094,p))
    stage.style.setProperty('--weft',smooth(.015,.21,p)*.5)
    intro.style.opacity=String(smooth(.682,.882,p))
    intro.style.transform=p>=1?'':'translateY('+px((p-1)*travel)+')'
    intro.inert=p<.84
    pieces(split)
    if(split)draw(p)
  }
  function request(){if(active&&!raf)raf=requestAnimationFrame(paint)}
  function resize(){
    if(!active)return
    w=stage.clientWidth;h=stage.clientHeight
    size=Math.min(270,Math.max(168,h*.274))
    scissors.style.width=px(size)
    travel=passage.offsetHeight-h
    start=passage.getBoundingClientRect().top+scrollY
    story.style.setProperty('--frame-from-cut',px(h))
    last=-1
    paint()
  }
  function cancel(){cancelAnimationFrame(scrub);scrub=0}
  function setup(){
    cancel()
    active=!document.body.classList.contains('fitting') && !reduce.matches && innerHeight>=320 && innerWidth>=300
    passage.classList.toggle('stitched',active)
    if(active){
      stage.style.setProperty('--grain','url("'+pick('.textile img').src+'")')
      resize()
    }else{
      pieces(false)
      head.inert=intro.inert=false
      head.style.visibility=intro.style.opacity=intro.style.transform=''
      stage.style.removeProperty('--words')
      stage.style.removeProperty('--weft')
      story.style.removeProperty('--frame-from-cut')
    }
  }
  window.addEventListener('scroll',request,{passive:true})
  window.addEventListener('resize',()=>{
    // A phone's address bar may slide out mid-cut without resizing the small viewport.
    if(!active || w!==stage.clientWidth || h!==stage.clientHeight)setup()
  })
  window.addEventListener('pageshow',setup)
  window.addEventListener('roomchange',setup)
  reduce.addEventListener('change',setup)
  // Only animate the explicit link. Gestures and keyboard scrolling stay native.
  for(const e of ['pointerdown','wheel','keydown','touchstart'])window.addEventListener(e,cancel,{passive:true})
  pick('.start').addEventListener('click',e=>{
    if(!active||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button>0)return
    e.preventDefault()
    cancel()
    const begin=performance.now(),from=scrollY,to=start+travel
    function tick(now){
      const t=clamp((now-begin)/2760)
      const ease=t<.1?t*t/.18:t>.9?1-(1-t)*(1-t)/.18:(t-.05)/.9
      scrollTo({top:from+(to-from)*ease,behavior:'instant'})
      if(t<1)scrub=requestAnimationFrame(tick)
      else{
        scrub=0
        pick('#cloth').focus({preventScroll:true})
        try{history.replaceState(null,'','#cloth')}catch{}
      }
    }
    scrub=requestAnimationFrame(tick)
  })
  setup()
})();
