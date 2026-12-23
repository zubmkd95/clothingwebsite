// Run with Node 18 or newer. No package installation or network connection required.
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const read = f=>fs.readFileSync(f,'utf8')
const cfg = JSON.parse(read('brand.json'))
const collection = JSON.parse(read('collection.json'))
if(!collection.length)throw Error('Provide at least one garment in collection.json.')
for(const garment of collection){
 if(!/^media\/[a-z0-9_-]+\.(webp|jpg|png)$/i.test(garment.image)||!fs.existsSync('dist/'+garment.image))throw Error('Missing garment: '+garment.image)
}
const escape = s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const {name,bengali,meaning,designer,siteUrl,concept,followUrl,credit,place,textile,film,captions,duration}=cfg
if(!name.trim() || !designer.trim()) throw Error('Please set the name and designer in brand.json.')
const url = new URL(siteUrl)
if (!/^https?:$/.test(url.protocol)) throw Error('Use an absolute site URL')
if(followUrl && !/^(https:\/\/|mailto:)/.test(followUrl)) throw Error('Use a full HTTPS link or mailto: address')
for(const path of [film,cfg.portraitFilm,cfg.closingFilm,captions].filter(Boolean)) if(!fs.existsSync('dist/'+path)) throw Error('Missing media: '+path)
const title = name + (bengali?'  '+bengali:'')+' — by '+designer
const description = (meaning?name+' (“'+meaning+'”). ':'')+designer+' brings modern cuts to traditional Bengali clothing with handwoven cloth sourced in Bangladesh.'+(concept?' Illustrated with AI-generated concept imagery.':'')
const values={...cfg,title,description,shareImage:new URL('media/share.jpg',siteUrl.replace(/\/?$/, '/')).href,
  nameSize:Math.min(1,5.55 / Math.max(4,Array.from(name).length-.5)).toFixed(3),
  scriptName:bengali||name,credit:credit||'[Weaver’s name to be confirmed]',place:place||'[Location in Bangladesh to be confirmed]',textile:textile||'[Textile name to be confirmed]'}
const parts={
  roomFallback:collection.map(({name,image})=>'<figure><img alt="" loading="lazy" src="'+escape(image)+'"><figcaption>'+escape(name)+'</figcaption></figure>').join(''),
  filmLabel:concept?'AI concept film':'Watch the film',
  follow:followUrl?'<a class="contact" href="'+escape(followUrl)+'">Follow '+escape(name)+'</a>':'<p class="contact pending">[Follow link coming soon]</p>',
  note:concept?'<button class="note" data-open="about">AI concept imagery<span aria-hidden="true">i</span></button>':'',
  warning:concept?'AI-generated concept film':'',
  captions:captions?'<track default kind="captions" src="'+escape(captions)+'" srclang="en" label="English">':'',
  nameNote:meaning?escape(name)+(bengali?' <span lang="bn">'+escape(bengali)+'</span>':'')+' · '+escape(meaning):escape(name),
  robots:concept?'<meta name="robots" content="noindex,nofollow">':'',
  portraitFilm:escape(cfg.portraitFilm||''),
  closingFilm:escape(cfg.closingFilm||''),
  shears:read('shears.svg'),
  collection:JSON.stringify(collection).replaceAll('<','\\u003c'),
  conceptLabel:concept?'These garments are AI concepts. ':'',
  css:['style.css','cut.css','room.css'].map(read).join('\n'),
  js:['router.js','room.js','story.js','cut.js','weave.js'].map(read).join('\n;\n')
}
const html = read('page.html').replace('{{room}}',()=>read('room.html')).replace(/{{(\w+)}}/g,(_,k)=>{
 if(Object.hasOwn(parts,k))return parts[k]
 if(!Object.hasOwn(values,k))throw Error('Undefined token '+k)
 return escape(values[k])
})
fs.writeFileSync('dist/index.html',html)
console.log('Built '+title)

