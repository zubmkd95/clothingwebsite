(() => {
  'use strict'
  const roomOpen=()=>document.body?.classList.contains('fitting')
  const byId = id=>document.getElementById(id)
  const all = selector=>document.querySelectorAll(selector)
  const film=byId('film'), video=film.querySelector('video')
  const zoom=byId('zoom'), media=zoom.querySelector('img')
  const study=document.querySelector('.study')
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)')
  const tall=window.matchMedia('(max-aspect-ratio: 4/5)')
  const hero=byId('background-film')
  const toggle=document.querySelector('.loop-toggle')
  const poster=document.querySelector('.hero-art img')
  const stage=document.querySelector('.hero') || byId('top')
  const dataSaver=Boolean(navigator.connection?.saveData)
  let requested=!reduce.matches && !dataSaver
  let inside=stage.getBoundingClientRect().bottom>0
  let src=''
  let activePlay=0
  const source=()=>tall.matches && hero.dataset.tall ? hero.dataset.tall : hero.dataset.wide
  function updateToggle(){
    const playing=!hero.paused && !hero.ended
    toggle.classList.toggle('running',playing)
    toggle.setAttribute('aria-label',playing?'Pause background film':'Play background film')
  }
  function syncFilm(){
    const ticket=++activePlay
    if(!requested || roomOpen() || document.hidden || !inside || stage.style.visibility==='hidden' || document.querySelector('dialog[open]')){
      hero.autoplay=false
      hero.pause()
      updateToggle()
      return
    }
    if(src!==source()){
      hero.classList.remove('visible')
      src=source()
      hero.src=src
    }
    hero.defaultMuted=hero.muted=true
    hero.play().catch(error=>{
      if(ticket!==activePlay || error.name==='AbortError')return
      requested=false
      updateToggle()
    })
  }
  hero.addEventListener('playing',()=>{
    hero.classList.add('visible')
    updateToggle()
  })
  hero.addEventListener('pause',updateToggle)
  hero.addEventListener('timeupdate',()=>{
    if(hero.duration)toggle.style.setProperty('--remaining',100*(1-hero.currentTime/hero.duration))
  })
  hero.addEventListener('error',()=>{
    if(src!==hero.dataset.wide && src){
      hero.dataset.tall=''
      syncFilm()
    }else{
      hero.classList.remove('visible')
      toggle.hidden=true
    }
  })
  toggle.hidden=false
  toggle.addEventListener('click',()=>{
    requested=hero.paused
    syncFilm()
  })
  if('IntersectionObserver' in window){
    new IntersectionObserver(([entry])=>{
      if(inside!==entry.isIntersecting){
        inside=entry.isIntersecting
        syncFilm()
      }
    }).observe(stage)
  }
  document.addEventListener('visibilitychange',syncFilm)
  window.addEventListener('roomchange',()=>{
    if(roomOpen()){
      video.pause()
      all('dialog[open]').forEach(dialog=>dialog.close())
    }
    inside=!roomOpen() && stage.getBoundingClientRect().bottom>0
    syncFilm()
  })
  stage.addEventListener('cutvisibility',syncFilm)
  window.addEventListener('pageshow',syncFilm)
  tall.addEventListener('change',()=>{
    if(src!==source()){
      hero.classList.remove('visible')
      syncFilm()
    }
  })
  reduce.addEventListener('change',()=>{
    requested=!reduce.matches && !dataSaver
    syncFilm()
  })
  // Let the first paint and responsive poster take priority over the clip.
  if(poster.complete)requestAnimationFrame(syncFilm)
  else {
    poster.addEventListener('load',syncFilm,{once:true})
    poster.addEventListener('error',syncFilm,{once:true})
  }
  // Play the rooftop scene once, only when someone reaches the closing photograph.
  const walk=byId('walk')
  if(walk?.dataset.src){
    const button=document.querySelector('.walk-toggle')
    let seen=false, inView=false, wanted=false
    const state=()=>{
      const playing=!walk.paused && !walk.ended
      button.classList.toggle('running',playing)
      button.setAttribute('aria-label',playing?'Pause rooftop scene':walk.ended?'Replay rooftop scene':'Play rooftop scene')
    }
    function showWalk(){
      if(!wanted || !inView || roomOpen() || document.hidden || document.querySelector('dialog[open]')){
        walk.pause()
        return
      }
      if(!walk.hasAttribute('src'))walk.src=walk.dataset.src
      walk.muted=true
      walk.play().catch(error=>{
        if(error.name!=='AbortError'){wanted=false;state()}
      })
    }
    button.hidden=false
    button.addEventListener('click',()=>{
      seen=true
      inView=true
      wanted=walk.paused || walk.ended
      if(walk.ended)walk.currentTime=0
      showWalk()
    })
    walk.addEventListener('playing',()=>{walk.classList.add('visible');state()})
    walk.addEventListener('pause',state)
    walk.addEventListener('ended',()=>{wanted=false;state()})
    walk.addEventListener('error',()=>{wanted=false;button.hidden=true;walk.classList.remove('visible')})
    if('IntersectionObserver' in window){
      new IntersectionObserver(([entry])=>{
        inView=entry.isIntersecting && entry.intersectionRatio>=.25
        if(inView && !seen){
          seen=true
          wanted=requested && !reduce.matches && !dataSaver
        }
        showWalk()
      },{threshold:[0,.25]}).observe(walk)
    }
    document.addEventListener('visibilitychange',showWalk)
    window.addEventListener('roomchange',showWalk)
    reduce.addEventListener('change',()=>{if(reduce.matches){wanted=false;showWalk()}})
  }
  all('[data-open]').forEach(button=>button.addEventListener('click',()=>{
    const box=byId(button.dataset.open)
    box.showModal()
    syncFilm()
    if (box===film) {
      if (!video.hasAttribute('src')) video.src=hero.dataset.wide
      video.muted=true
      if (video.ended) video.currentTime=0
      video.play().catch(()=>{ /* The player remains available with native controls. */ })
    }
  }))
  video.addEventListener('error',()=>{film.querySelector('.video-error').hidden=false})
  video.addEventListener('playing',()=>{film.querySelector('.video-error').hidden=true})
  film.addEventListener('close',()=>video.pause())
  all('dialog').forEach(dialog=>{
    dialog.addEventListener('close',syncFilm)
    dialog.addEventListener('click',event=>{
      if(event.target.closest('[data-close],a[href^="#"]')) dialog.close()
      if(event.target!==dialog)return
      const {top,bottom,left,right}=dialog.getBoundingClientRect()
      if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)dialog.close()
    })
  })
  all('[data-view]').forEach(button=>button.addEventListener('click',()=>{
    const original=button.querySelector('img')
    media.src=original.currentSrc || original.src
    media.alt=original.alt
    zoom.querySelector('figcaption').textContent=original.alt
    zoom.showModal()
    syncFilm()
  }))
  const buttons=[...all('button[data-mode]')]
  function change(button){
    const view=button.dataset.mode
    study.dataset.mode=view
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
    all('[data-look]').forEach(item=>{
      const active=item.dataset.look===view
      item.setAttribute('aria-hidden',String(!active))
      if(active)byId('view-status').textContent=item.querySelector('img').alt
    })
  }
  buttons.forEach((button,i)=>{
    button.addEventListener('click',()=>change(button))
    button.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return
      e.preventDefault()
      const next=buttons[(i+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length]
      next.focus()
      change(next)
    })
  })
  if(!reduce.matches && 'IntersectionObserver' in window){
    const io=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting){
        if(!reduce.matches) entry.target.classList.add('arriving')
        io.unobserve(entry.target)
      }
    },{threshold:.06})
    all('.hands,.copy h2,.designer-copy h2,.outro h2').forEach(e=>io.observe(e))
  }
})();
