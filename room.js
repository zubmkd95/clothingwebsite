(() => {
  'use strict'
  const inRoom=()=>document.body.classList.contains('fitting')
  const el = name => document.getElementById('room-' + name)
  const pieces = JSON.parse(document.getElementById('collection').textContent)
  const views = [...el('views').querySelectorAll('button')]
  const file = el('file'), consent = el('consent'), save = el('save')
  const api = '/api/try-on'
  const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
  const secure = location.protocol==='https:' || (local && location.protocol==='http:')
  const options = {credentials:'omit',mode:'same-origin',referrerPolicy:'same-origin',cache:'no-store',redirect:'error'}
  let enabled=false, photo='', result='', choice=pieces[0], view='item', busy='', pending=null, revision=0
  let active=false, session=0, tiles, localUrl=''
  const offline=el('service').textContent
  function makeTile(piece){
    const button=document.createElement('button'), image=document.createElement('img')
    image.src=piece.image
    image.alt=''
    button.append(image,document.createTextNode(piece.name))
    el('pieces').append(button)
    button.addEventListener('click',()=>{
      if (busy) return
      if (piece!==choice) {
        choice=piece
        resetResult()
      }
      view='item'
      show()
    })
    return button
  }
  function resetResult(){
    consent.checked=false
    result=''
    save.removeAttribute('href')
    el('status').textContent=''
    el('alert').textContent=''
  }
  function show(){
    const ready=Boolean(photo && enabled && !result)
    const image=el('image')
    const original=view==='original', preview=view==='result'
    const src=preview?result:original?photo:choice.image
    if (image.getAttribute('src')!==src) image.src=src
    image.alt=preview?'AI try-on of '+choice.name:original?'Your original photo':choice.name
    el('caption').textContent=preview?choice.name+' · AI try-on':original?'Your photo':choice.name
    tiles.forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(pieces[i]===choice))
      b.disabled=Boolean(busy)
    })
    el('views').hidden=!photo
    views.forEach(b=>{
      b.hidden=b.dataset.roomView==='result' && !result
      b.setAttribute('aria-pressed',String(b.dataset.roomView===view))
    })
    el('add').querySelector('span').textContent=photo?'Replace photo':'Choose your photo'
    el('remove').hidden=!photo
    el('guide').hidden=Boolean(photo)
    file.disabled=el('add').disabled=el('remove').disabled=Boolean(busy)
    el('ready').hidden=!ready
    el('service').hidden=enabled
    consent.disabled=!ready || Boolean(busy)
    el('progress').hidden=busy!=='render'
    el('make').textContent=busy==='render'?'Creating your try-on…':'Try it on'
    el('make').disabled=!ready || !consent.checked || Boolean(busy)
    save.hidden=!result
  }
  function reveal(){
    const figure=el('portrait')
    if (figure.getBoundingClientRect().top < -10) figure.scrollIntoView({block:'start'})
  }
  views.forEach(b=>b.addEventListener('click',()=>{view=b.dataset.roomView;show()}))
  consent.addEventListener('change',show)
  el('add').addEventListener('click',()=>file.click())
  el('remove').addEventListener('click',()=>{
    photo=''
    view='item'
    resetResult()
    show()
    el('add').focus()
  })
  // The browser decodes and re-encodes locally. No filename or camera metadata is needed.
  const decode = url => new Promise((resolve,reject)=>{
    const img=new Image()
    img.onload=()=>resolve(img)
    img.onerror=()=>reject(new Error('decode'))
    img.src=url
  })
  async function prepare(selected){
    if (!/^image\/(jpeg|png|webp)$/i.test(selected.type)) throw Error('format')
    const url=URL.createObjectURL(selected)
    localUrl=url
    try {
      const img=await decode(url)
      const w=img.naturalWidth,h=img.naturalHeight
      const scale=Math.min(1,1640/Math.max(w,h))
      const canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round(scale*w))
      canvas.height=Math.max(1,Math.round(scale*h))
      const ctx=canvas.getContext('2d',{alpha:false})
      ctx.fillStyle='#fff'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(img,0,0,canvas.width,canvas.height)
      for(const quality of [.91,.82,.72,.6]){
        const jpeg=canvas.toDataURL('image/jpeg',quality)
        if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length<=4000000) return jpeg
      }
      throw Error('size')
    } finally {
      URL.revokeObjectURL(url)
      if(localUrl===url)localUrl=''
    }
  }
  file.addEventListener('change',async()=>{
    const selected=file.files[0]
    file.value=''
    if (!active || !selected || busy) return
    const token=++revision
    busy='prepare'
    consent.checked=false
    el('status').textContent='Preparing your photo on this device…'
    el('alert').textContent=''
    show()
    try {
      const next=await prepare(selected)
      if(token!==revision) return
      resetResult()
      photo=next
      view='original'
      el('status').textContent='Your photo is on this device. Nothing has been sent.'
      reveal()
    } catch(error) {
      if (token!==revision) return
      el('status').textContent=''
      el('alert').textContent=error.message==='size'?'Please choose a smaller photo.':'We couldn’t open that photo. Try a JPG, PNG or WebP.'
    } finally {
      if(token===revision){busy='';show()}
    }
  })
  async function request(init,timeout){
    const controller=new AbortController()
    pending=controller
    const timer=setTimeout(()=>controller.abort(),timeout)
    try {
      const res=await fetch(api,{...options,...init,signal:controller.signal})
      if (!res.ok) throw Error(String(res.status))
      return await res.json()
    } finally {
      clearTimeout(timer)
      if(pending===controller) pending=null
    }
  }
  el('make').addEventListener('click',async()=>{
    if (!active || !secure || !enabled || !photo || !consent.checked || busy || result) return
    const token=++revision
    busy='render'
    el('status').textContent='Creating your try-on. This can take up to 90 seconds.'
    el('alert').textContent=''
    show()
    try {
      const data=await request({
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({photo,garment:choice.id,consent:true})
      },90000)
      if(token!==revision) return
      const match=typeof data?.image==='string' && data.image.match(/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/]+=*$/i)
      if (!match) throw Error('image')
      await decode(data.image)
      if(token!==revision) return
      result=data.image
      view='result'
      save.href=result
      save.download='try-on-'+choice.id+'.'+match[1].replace('jpeg','jpg')
      el('status').textContent='Your AI try-on is ready. Switch views to compare it with your photo.'
      reveal()
    } catch(error) {
      if(token!==revision) return
      el('status').textContent=''
      el('alert').textContent=error.name==='AbortError'?'The service took too long to respond. You can try again.':
        error.message==='429'?'The fitting room is busy. Please try again later.':
        ['400','413','422'].includes(error.message)?'Try another photo with just you in the frame, facing the camera.':
        'We couldn’t create a try-on. Please try again later.'
    } finally {
      if(token===revision){busy='';consent.checked=false;show()}
    }
  })
  function leave(){
    if(!active)return
    active=false
    enabled=false
    ++session
    ++revision
    pending?.abort()
    if(localUrl)URL.revokeObjectURL(localUrl)
    localUrl=''
    busy=''
    view='item'
    file.value=''
    photo=''
    resetResult()
    show()
  }
  function enter(){
    if(active)return
    active=true
    const token=++session
    if(!tiles)tiles=pieces.map(makeTile)
    resetResult()
    el('service').textContent=offline
    show()
    document.getElementById('try-on').setAttribute('data-interactive','')
    if(!secure)return
    el('service').textContent='Checking AI try-on availability…'
    request({method:'GET'},6000).then(data=>{
      if(token!==session)return
      if (data?.enabled!==true) throw Error('offline')
      enabled=true
      show()
    }).catch(()=>{
      if(token===session)el('service').textContent=offline
    })
  }
  const sync=()=>inRoom()?enter():leave()
  window.addEventListener('roomchange',sync)
  window.addEventListener('pagehide',leave)
  window.addEventListener('pageshow',sync)
  sync()
})()
