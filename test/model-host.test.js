import assert from 'node:assert/strict'
import test from 'node:test'
import {Readable} from 'node:stream'
import {apply} from '../lib/index.js'

// Isolated HTTP handler contract: never load the user's profile or contact a model.
function fixture(){
  const live={ns:'llm-pi-ai',value:{providers:{}},revision:0}
  const handlers=new Map(), headers={host:'localhost'}
  apply({get:()=>undefined,settings:{describe:()=>[live],async mutate(ns,[op],rev){
    assert.equal(ns,live.ns);assert.equal(rev,live.revision);const [field,id]=op.path
    live.value[field][id]=op.value;live.revision++
  }},inject:(_,f)=>f({effect:g=>g(),webServer:{register:r=>handlers.set(r.path.split('/').pop(),r.handler)}})})
  async function call(path,body){ const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);req.method=body?'POST':'GET';req.headers=headers;let data,status;await handlers.get(path)(req,{writeHead(n){status=n},end(s){data=JSON.parse(s)}});return {status,...data} }
  return {live,call}
}
const profile={route:'rows',displayName:'Rows',baseURL:'https://example.invalid/v1'}
test('model fields survive creation, rename, reordering and legacy string updates',async()=>{
  const {live,call}=fixture()
  const original={id:'a',name:'Display A',contextWindow:128000,maxTokens:4000,input:['text','image'],reasoningEfforts:{off:null,low:'LOW'}}
  assert.equal((await call('add',{...profile,models:[original,{id:'b'}]})).ok,true)
  live.value.providers.rows.models[0].compat={maxTokensField:'max_tokens'}
  const state=await call('state');assert.deepEqual(state.providers[0].models,[original,{id:'b'}])
  assert.equal((await call('update',{...profile,revision:1,models:[{id:'b',originalId:'b'},{id:'a2',originalId:'a',name:'Renamed',maxTokens:null}]})).ok,true)
  const [b,a]=live.value.providers.rows.models
  assert.deepEqual(b,{id:'b'}); const expected={...original,id:'a2',name:'Renamed',compat:{maxTokensField:'max_tokens'}};delete expected.maxTokens;assert.deepEqual(a,expected)
  await call('update',{...profile,revision:2,models:['a2','b']});assert.deepEqual(live.value.providers.rows.models,[expected,b])
})
test('invalid model and stale revisions cannot mutate an existing profile',async()=>{
  const {call,live}=fixture(); await call('add',{...profile,models:['a']})
  for(const rows of [[{id:' '}],[{id:'a',maxTokens:1.2}],[{id:'a',input:[]}],[{id:'a',input:['audio']}],[{id:'a',reasoningEfforts:{off:null}}],[{id:'a',reasoningEfforts:{low:null}}],[{id:'a'},{id:' a '}],[{id:'b',originalId:'missing'}]]){
    assert.equal((await call('update',{...profile,revision:1,models:rows})).status,400)
    assert.equal(live.revision,1);assert.deepEqual(live.value.providers.rows.models,[{id:'a'}])
  }
  assert.equal((await call('update',{...profile,revision:0,models:['b']})).status,409)
})
