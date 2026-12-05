const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../lib/client.js'), 'utf8');
const rules = src.slice(src.indexOf('    function initialSelection('), src.indexOf('    function ModelPicker('));
const {initialSelection, filterSelection, changeSelection, updatedSelection} = vm.runInThisContext(`(function(){${rules};return {initialSelection,filterSelection,changeSelection,updatedSelection}})()`);
const candidates=[{id:'a',name:'GLM One'}, {id:'glm-two'}, {id:'v4'}];

test('filter on model ID or name; select visible only; cancel leaves draft unchanged',()=>{
  const draft=['v4','manual'];
  const initial=initialSelection(candidates,draft), matches=filterSelection(candidates,' GlM ');
  assert.deepEqual(matches.map(m=>m.id),['a','glm-two']);
  const all=changeSelection(initial,matches,true);
  assert.deepEqual(updatedSelection(candidates,draft,all),['v4','manual','a','glm-two']);
  assert.deepEqual(updatedSelection(candidates,draft,changeSelection(all,matches,false)),draft);
  assert.deepEqual([...initial],['v4']); assert.deepEqual(draft,['v4','manual']);
});

test('empty catalog defaults to all; preserve unlisted draft and deduplicate candidates',()=>{
  const found=[...candidates,candidates[1]];
  assert.deepEqual(updatedSelection(found,[],initialSelection(found,[])),['a','glm-two','v4']);
  assert.deepEqual(updatedSelection(found,[''],initialSelection(found,[''])),['','a','glm-two','v4']);
});
