// All traffic stays on loopback. The provider is always replaced, even when a key is present locally.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createSite } from '../server.mjs'

const file = path => readFileSync(new URL('../' + path, import.meta.url))
const garment = JSON.parse(file('collection.json'))[0]
const photo = 'data:image/jpeg;base64,' + file('dist/media/share.jpg').toString('base64')
const payload = { photo, garment:garment.id, consent:true }
const on = { TRYON_ENABLED:'true', FASHN_API_KEY:'mock-key-only' }
const job = 'test-job-1'
const done = { id:job, status:'completed', output:[photo] }

async function host(t, env = on, upstream = () => { throw new Error('Unexpected provider call') }, extras = {}) {
  const calls = []
  const request = async (path, init) => {
    calls.push({ path, init })
    return upstream(calls.length, init)
  }
  const server = createSite({ env, request, pollMs:1, ...extras })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const address = 'http://127.0.0.1:' + server.address().port
  const get = (path = '/api/try-on', options) => fetch(address + path, options)
  const post = (data = payload, headers = {}) => get('/api/try-on', {
    method:'POST', headers:{ Origin:env.PUBLIC_ORIGIN || address, 'Content-Type':'application/json', ...headers },
    body: typeof data === 'string' ? data : JSON.stringify(data)
  })
  return { get, post, calls }
}
test('both opt-in and server key are required, zero daily budget also disables', async t => {
  for (const env of [{}, { FASHN_API_KEY:'dummy' }, { TRYON_ENABLED:'true' }, { ...on, TRYON_DAILY_LIMIT:'0' }]) {
    const { get, post, calls } = await host(t, env)
    assert.deepEqual(await (await get()).json(), { enabled:false })
    assert.equal((await post()).status, 503)
    assert.equal(calls.length, 0)
  }
})
test('public files and video byte ranges work, source and secrets stay private', async t => {
  const { get } = await host(t, {})
  assert.equal((await get('/')).status, 200)
  assert.equal((await get('/' + garment.image, { method:'HEAD' })).headers.get('content-type'), 'image/webp')
  for (const path of ['/.env','/brand.json','/server.mjs','/collection.json','/media/%2F.env','/media/.private.jpg','/media/../../README.md']) {
    assert.equal((await get(path)).status, 404, path)
  }
  const movie = file('dist/media/motion.mp4')
  const range = value => get('/media/motion.mp4', { headers:{ Range:value } })
  for (const [spec, expected] of [['bytes=0-19',movie.subarray(0,20)],['bytes=-20',movie.subarray(-20)]]) {
    const slice = await range(spec)
    assert.equal(slice.status, 206)
    assert.deepEqual(Buffer.from(await slice.arrayBuffer()), expected)
  }
  assert.equal((await range('bytes=500-20')).status, 416)
})
test('refuses invalid origin, missing consent, bad images and unknown garments locally', async t => {
  const { post, calls } = await host(t)
  assert.equal((await post(payload,{ Origin:'https://unrelated.example' })).status, 403)
  assert.equal((await post(payload,{ 'Content-Type':'text/plain' })).status, 415)
  for (const data of ['{', null, { ...payload, consent:'yes' }, { ...payload, garment:'https://other.example' },
    { ...payload, photo:'file:///photo.jpg' }, { ...payload, photo:'data:image/jpeg;base64,AAAA' }]) {
    assert.equal((await post(data)).status, 400)
  }
  assert.equal((await post('x'.repeat(6 * 1024 * 1024))).status, 413)
  assert.equal(calls.length, 0)
})
test('sends only the authorized catalog image and photo, then polls an existing job', async t => {
  const queue = [{ id:job, error:null }, ...['starting','in_queue','processing'].map(status => ({ id:job,status })), done]
  const { get, post, calls } = await host(t, { ...on, PUBLIC_ORIGIN:'https://studio.example' }, () => Response.json(queue.shift()))
  assert.deepEqual(await (await get()).json(), { enabled:true })
  const response = await post({ ...payload, num_samples:40, garment_image:'forged' })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal((await response.json()).image === photo, true)
  assert.equal(calls.length, 5)
  assert.equal(calls[0].path, 'https://api.fashn.ai/v1/run')
  const { model_name, inputs } = JSON.parse(calls[0].init.body)
  assert.equal(model_name, 'tryon-v1.6')
  assert.equal(inputs.model_image === photo, true)
  assert.equal(inputs.garment_image === 'data:image/webp;base64,' + file('dist/' + garment.image).toString('base64'), true)
  assert.equal(inputs.category, garment.category)
  assert.equal(inputs.return_base64, true)
  assert.equal(inputs.num_samples, 1)
  assert.equal(inputs.moderation_level, 'conservative')
  assert.equal(inputs.output_format, 'jpeg')
  for (const {path,init} of calls.slice(1)) {
    assert.equal(path, 'https://api.fashn.ai/v1/status/' + job)
    assert.equal(init.method, 'GET')
    assert.equal(init.headers.Authorization, 'Bearer mock-key-only')
    assert.equal(init.redirect, 'error')
  }
})
test('no keys, storage links or provider details escape, no automatic retries', async t => {
  const failure = { id:job, status:'failed', error:{ name:'PoseError', message:'sensitive diagnostic' } }
  for (const [status, outcome] of [[422,failure],[502,{ ...done, output:['https://example.com/output.jpg'] }],[502,{ ...done, id:'other-job' }]]) {
    const { post, calls } = await host(t, on, n => Response.json(n === 1 ? { id:job } : outcome))
    const response = await post()
    assert.equal(response.status, status)
    assert.doesNotMatch(await response.text(), /mock-key|sensitive|https:|base64|test-job/)
    assert.equal(calls.length, 2)
  }
  const { post, calls } = await host(t, on, () => new Response('mock-key-only', {status:429}))
  const response = await post()
  assert.equal(response.status, 503)
  assert.doesNotMatch(await response.text(), /mock-key/)
  assert.equal(calls.length, 1)
})
test('timeouts stop polling without submitting a second job', async t => {
  const { post, calls } = await host(t, on, () => Response.json({ id:job, status:'processing' }), { timeoutMs:80, pollMs:50 })
  assert.equal((await post()).status, 504)
  assert.equal(calls.filter(c => c.init.method === 'POST').length, 1)
})
test('daily budget and per-address limit block additional predictions', async t => {
  for (const [budget, capped] of [[1,1],[30,4]]) {
    const { post, calls } = await host(t, { ...on, TRYON_DAILY_LIMIT:String(budget) }, n => Response.json(n % 2 ? { id:job } : done))
    for (let i=0; i<capped; i++) assert.equal((await post()).status, 200)
    assert.equal((await post()).status, 429)
    assert.equal(calls.length, 2 * capped)
  }
})
test('two parallel jobs block a third, then release both slots', { timeout:3000 }, async t => {
  const gates = [Promise.withResolvers(), Promise.withResolvers()]
  const started = Promise.withResolvers()
  const { post, calls } = await host(t, on, async (n, options) => {
    if (n === 2) started.resolve()
    if (n <= 2) await gates[n - 1].promise
    return Response.json(options.method === 'POST' ? { id:job } : done)
  })
  const first = post(), second = post()
  await started.promise
  try {
    assert.equal((await post()).status, 429)
    assert.equal(calls.length, 2)
  } finally {
    for (const gate of gates) gate.resolve()
  }
  for (const response of await Promise.all([first, second])) assert.equal(response.status, 200)
  assert.equal((await post()).status, 200)
})
