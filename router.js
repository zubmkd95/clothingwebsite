(() => {
  'use strict'
  const link=document.querySelector('.try-clothes')
  const back=document.querySelector('.room-nav a')
  const title=document.title, theme=document.querySelector('meta[name="theme-color"]')
  const storyColour=theme.content
  const roomTitle=document.getElementById('room-title')
  let inRoom=false

  function display(room){
    if(room===inRoom)return
    inRoom=room
    document.body.classList.toggle('fitting',room)
    document.title=room?'The fitting room — '+title:title
    theme.content=room?'#f5f0e5':storyColour
    window.scrollTo({top:0,behavior:'instant'})
    window.dispatchEvent(new Event('roomchange'))
    const destination=room?roomTitle:link
    destination.focus({preventScroll:true})
  }

  function navigate(room){
    // Display immediately even in embedded previews with restricted history.
    display(room)
    const hash=room?'#try-on':'#top'
    if(location.hash===hash)return
    try {
      if(room)history.pushState(null,'',hash)
      else history.replaceState(null,'',hash)
    } catch {
      if(/^(https?|file):$/.test(location.protocol)){
        try{location.hash=hash}catch{ /* The in-page controls continue to work. */ }
      }
    }
  }
  function bind(anchor,room){
    anchor.addEventListener('click',event=>{
      if(event.button>0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return
      event.preventDefault()
      navigate(room)
    })
  }
  bind(link,true)
  bind(back,false)
  window.addEventListener('keydown',event=>{
    if(inRoom && event.key==='Escape' && !event.defaultPrevented)navigate(false)
  })
  const sync=()=>display(location.hash==='#try-on')
  window.addEventListener('popstate',sync)
  window.addEventListener('hashchange',sync)
  document.body.classList.add('room-routed')
  sync()
})();
