const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

// Render the registered section with isolated hook state. No live profile writes.
test('edit is inline and cancel preserves the search and sibling configurations', () => {
  const slots = {}, frames = new Map(); let cells, i;
  const React = { Fragment: Symbol(), createElement: (type, props, ...children) => ({type, props:props || {}, children:children.flat(Infinity)}),
    useState(initial) { const frame=cells, index=i++; if (!(index in frame)) frame[index]=typeof initial==='function'?initial():initial;
      return [frame[index], next => frame[index]=typeof next==='function'?next(frame[index]):next]; },
    useMemo:f=>f(), useEffect(){}, useSyncExternalStore:(subscribe,read)=>read() };
  const ctx={slots:{inject:(_,f)=>f(),register:(o,c)=>slots[o.name]=c},locale:{getSnapshot:()=>({active:'zh'})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../lib/client.js'),'utf8'),{window:{__ModuleLoader__:{load:m=>m.factory(()=>React).apply(ctx)}}});
  const providers=['work','home','other'].map(route=>({route,displayName:route==='other'?'Other':`Test ${route}`,models:[{id:'one'}],baseURL:'https://example.invalid/v1'}));
  const props={ctx,store:{getSnapshot:()=>({status:'ready',writable:true,revision:7,providers})}};
  function render(c,p,key){i=0;if(!frames.has(key))frames.set(key,[]);cells=frames.get(key);return c(p)}
  function walk(n){return n && typeof n==='object'?[n,...n.children.flatMap(walk)]:[]}
  const page=()=>walk(render(slots['settings.section'],props,'page'));
  const search=()=>page().find(n=>n.props.type==='search');
  const rows=()=>page().filter(n=>n.type?.name==='ProviderRow');
  const row=()=>{const r=rows()[0];return walk(render(r.type,r.props,'row'));};
  search().props.onChange({target:{value:'Test'}});
  assert.equal(rows().length,2);
  row().find(n=>n.children.includes('编辑')).props.onClick();
  assert.equal(rows().length,2);
  const editor=row().find(n=>n.type?.name==='AddCard');
  assert.equal(editor.props.editing.row.route,'work');
  assert.equal(editor.props.editing.revision,7);
  editor.props.props.onCancel();
  assert.equal(search().props.value,'Test');
  assert.equal(row().some(n=>n.type?.name==='AddCard'),false);
  providers[0].enabled=true;
  const actions=row().filter(n=>n.type==='button').map(n=>n.children[0]);
  assert.deepEqual(actions,['编辑','停用','删除']);
  row().find(n=>n.children.includes('删除')).props.onClick();
  assert.ok(row().find(n=>n.children.includes('确认删除')));
  row().find(n=>n.children.includes('取消')).props.onClick();
  providers[0].enabled=false;
  assert.equal(row().find(n=>n.children.includes('编辑')).props.disabled,true);
  assert.equal(row().find(n=>n.children.includes('启用')).props.disabled,false);
});
