import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {apply} from '../lib/index.js'

test('pause and resume one provider through the host routes without touching credentials',async()=>{
  const profile={displayName:'Test',apiKeyEnv:'WORK_KEY',headers:{Authorization:'Bearer fixture-only'},models:[{id:'one',contextWindow:32000}]}
  const value={providers:{work:profile,other:{models:[]}}}
  const live={ns:'llm-pi-ai',revision:0,user:value,value,base:{}}
  const archive={ns:'dsh-china-model-providers',revision:0,value:{parked:{}}}
  const routes=new Map(),descriptors=[live,archive]
  apply({get:()=>undefined,settings:{describe:()=>descriptors,mutate:async(ns,[op],rev)=>{
    const d=descriptors.find(x=>x.ns===ns);assert.equal(d.revision,rev);d.revision++
    const [field,key]=op.path;if(op.op==='set')d.value[field][key]=op.value;else delete d.value[field][key]
  }},inject:(_,f)=>f({effect:g=>g(),webServer:{register:r=>routes.set(r.path.split('/').pop(),r.handler)}})})
  async function call(path,body){ const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);req.method=body?'POST':'GET';req.headers={host:'localhost'};let payload;await routes.get(path)(req,{writeHead(){},end(s){payload=JSON.parse(s)}});return payload }
  assert.equal((await call('toggle',{route:'work',enabled:false,revision:0})).ok,true)
  assert.deepEqual(Object.keys(value.providers),['other'])
  const paused=(await call('state')).providers.find(x=>x.route==='work')
  assert.equal(paused.enabled,false)
  assert.equal(Object.hasOwn(paused,'headers'),false)
  assert.equal((await call('toggle',{route:'work',enabled:true,revision:0})).ok,false)
  assert.equal((await call('toggle',{route:'work',enabled:true,revision:1})).ok,true)
  assert.deepEqual(value.providers.work,profile);assert.deepEqual(archive.value.parked,{})
  assert.equal((await call('toggle',{route:'work',enabled:false,revision:2})).ok,true)
  assert.equal((await call('remove',{route:'work'})).removed,true)
  assert.deepEqual(archive.value.parked,{});assert.deepEqual(Object.keys(value.providers),['other'])
})
