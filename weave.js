// The weave is an inert layer below the content. The page always owns scroll and touch.
(() => {
  'use strict'
  const surface = document.querySelector('.textile')
  const canvas = document.getElementById('weave')
  const texture = surface.querySelector('img')
  const still = window.matchMedia('(prefers-reduced-motion: reduce)')
  if (navigator.connection?.saveData) return

  const vertex = `
    precision highp float;
    attribute vec2 aGrid;
    uniform vec2 uPage;
    uniform vec2 uPointer;
    uniform vec2 uDrift;
    uniform float uForce;
    uniform vec3 uTap;
    uniform float uScroll;
    varying vec2 vCloth;
    varying float vShade;
    varying float vLift;

    // All distances are CSS pixels, so the fold under a fingertip stays local.
    float heightAt(vec2 p){
      float along = p.y+uScroll;
      float bias = p.x + 20.*sin(along*.006) + .24*along;
      float h = 6.5*sin(bias*.014) + 3.2*sin(.025*bias - .004*along);
      h += 1.1*sin(.047*bias+.008*along);
      vec2 d = p-uPointer;
      float falloff = exp(-dot(d,d)/28500.);
      h += uForce*falloff*(15.*cos((d.x-.42*d.y)*.028)-5.);
      float r = length(p-uTap.xy);
      float crest = (r-285.*uTap.z)/43.;
      h += 14.*exp(-crest*crest)*max(0.,1.-uTap.z/1.18);
      return h;
    }
    void main(){
      vec2 pos=aGrid*uPage;
      float z=heightAt(pos);
      vec3 n=normalize(vec3((z-heightAt(pos+vec2(2.,0.)))*.5,(z-heightAt(pos+vec2(0.,2.)))*.5,1.));
      vec3 light=normalize(vec3(-.63,-.48,1.));
      float incidence=dot(n,light);
      float weight=exp(-dot(pos-uPointer,pos-uPointer)/33000.)*uForce;
      vShade=clamp(1.+.37*(incidence-.78)+z*.0018,.76,1.10);
      vLift=weight;
      // Low perspective and a slight tangential pull make the yarn flex as it rises.
      vec2 q=pos + vec2(.26,-.18)*z + uDrift*weight;
      float perspective=1.-z/1550.;
      gl_Position=vec4(2.*q.x/uPage.x-1.,1.-2.*q.y/uPage.y,0.,perspective);
      vCloth=aGrid;
    }`
  const fragment = `
    precision highp float;
    varying vec2 vCloth;
    varying float vShade;
    varying float vLift;
    uniform vec2 uPage;
    uniform float uScroll;
    uniform sampler2D uTexture;
    void main(){
      vec2 uv=(vCloth-.5)*uPage/vec2(1140.,760.)+.5;
      uv.y+=uScroll/760.;
      uv=1.-abs(mod(uv,2.)-1.);
      vec3 fibre=texture2D(uTexture,uv).rgb;
      vec3 cloth=mix(vec3(.984,.967,.927),fibre,.44+.32*vLift);
      // A fine double selvedge line follows the exact same mesh as the yarn.
      float x=(vCloth.x-.019)*uPage.x;
      float thin=1.-smoothstep(.18,1.1,abs(x-4.5));
      float thick=1.-smoothstep(1.,2.,abs(x));
      float dye=clamp(.41*thin+.68*thick,0.,1.);
      cloth=mix(cloth,vec3(.65,.125,.067)*fibre,dye);
      gl_FragColor=vec4(cloth*vShade,1.);
    }`
  function renderer(){
    const gl=canvas.getContext('webgl',{antialias:false,alpha:false,depth:false,powerPreference:'low-power'})
    if (!gl) return null
    const program=gl.createProgram()
    function attach(type,code){
      const s=gl.createShader(type)
      gl.shaderSource(s,code)
      gl.compileShader(s)
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
      gl.attachShader(program,s)
      gl.deleteShader(s)
    }
    attach(gl.VERTEX_SHADER,vertex)
    attach(gl.FRAGMENT_SHADER,fragment)
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    const loc=name=>gl.getUniformLocation(program,name)
    const page=loc('uPage'),pointer=loc('uPointer'),drift=loc('uDrift'),force=loc('uForce'),tap=loc('uTap'),scroll=loc('uScroll')
    const verts=[],triangles=[],nx=100,ny=84
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      verts.push(i/nx*1.16-.08,j/ny*1.16-.08)
      const a=j*(nx+1)+i,b=a+nx+1
      if(i<nx && j<ny)triangles.push(a,a+1,b,b,a+1,b+1)
    }
    const buffer=(kind,values)=>{
      gl.bindBuffer(kind,gl.createBuffer())
      gl.bufferData(kind,values,gl.STATIC_DRAW)
    }
    buffer(gl.ARRAY_BUFFER,new Float32Array(verts))
    buffer(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(triangles))
    const grid=gl.getAttribLocation(program,'aGrid')
    gl.enableVertexAttribArray(grid)
    gl.vertexAttribPointer(grid,2,gl.FLOAT,false,0,0)
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,texture)
    return (w,h,x,y,dx,dy,f,tx,ty,time,offset)=>{
      const density=Math.min(devicePixelRatio || 1,1.6,Math.sqrt(1700000/(w*h)))
      const width=Math.round(w*density),height=Math.round(h*density)
      if(width!==canvas.width || height!==canvas.height){
        canvas.width=width; canvas.height=height
        gl.viewport(0,0,width,height)
      }
      gl.uniform2f(page,w,h)
      gl.uniform2f(pointer,x,y)
      gl.uniform2f(drift,dx,dy)
      gl.uniform1f(force,f)
      gl.uniform3f(tap,tx,ty,time)
      gl.uniform1f(scroll,offset)
      gl.drawElements(gl.TRIANGLES,triangles.length,gl.UNSIGNED_SHORT,0)
      surface.classList.add('active')
    }
  }
  let draw,ready=false,frame=0
  let aimX=0,aimY=0,x=0,y=0,pressure=0,lastInput=-9000
  let tx=0,ty=0,hit=-9000,lastFrame=0,shift=0
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
  const schedule=()=>{
    if(!ready || frame || document.hidden || still.matches) return
    frame=requestAnimationFrame(animate)
  }
  function animate(now){
    frame=0
    if(still.matches || document.hidden)return
    const w=surface.clientWidth,h=surface.clientHeight
    if(!w || !h) return
    const dt=clamp(now-lastFrame,10,50)
    lastFrame=now
    const amount=1-Math.exp(-dt/85)
    const target=now-lastInput<110 ? 1 : 0
    pressure+=(target-pressure)*(target?amount:amount*.44)
    x+=(aimX-x)*amount; y+=(aimY-y)*amount
    const age=clamp((now-hit)/1000,0,1.25)
    const scroll=window.scrollY*.085
    shift+=(scroll-shift)*amount
    if(draw){
      draw(w,h,x,y,clamp((aimX-x)*.14,-12,12),clamp((aimY-y)*.14,-10,10),pressure,tx,ty,age,shift)
    }else{
      texture.style.transform='scale(1.07) translate('+((x/w-.5)*16*pressure)+'px,'+((y/h-.5)*16*pressure)+'px)'
    }
    if(pressure>.003 || age<1.21 || Math.abs(scroll-shift)>.15)schedule()
  }
  function point(e){
    if(still.matches || !e.isPrimary || document.querySelector('dialog[open]'))return
    if(pressure<.002){x=e.clientX;y=e.clientY}
    aimX=e.clientX;aimY=e.clientY
    lastInput=performance.now()
    if(e.type==='pointerdown'){tx=aimX;ty=aimY;hit=lastInput}
    schedule()
  }
  function prepare(){
    if(!texture.naturalWidth || still.matches)return
    if(!ready){
      try{draw=renderer()}catch{draw=null}
      ready=true
    }
    schedule()
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    draw=null;ready=false
    surface.classList.remove('active')
  })
  canvas.addEventListener('webglcontextrestored',prepare)
  still.addEventListener('change',()=>{
    if(still.matches){
      surface.classList.remove('active')
      texture.style.transform=''
    }else prepare()
  })
  window.addEventListener('pointermove',point,{passive:true})
  window.addEventListener('pointerdown',point,{passive:true})
  window.addEventListener('scroll',schedule,{passive:true})
  window.addEventListener('resize',schedule,{passive:true})
  document.addEventListener('visibilitychange',schedule)
  if(texture.complete) prepare()
  else texture.addEventListener('load',prepare,{once:true})
})();

