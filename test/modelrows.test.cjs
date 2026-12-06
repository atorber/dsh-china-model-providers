const test=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs'),path=require('node:path');

// Render the actual AddCard with isolated hook state. Nothing touches a DSH profile.
function fixture(overrides={}, creating=false){
  let i=0,renderCard,submitted,discovery,closed=false;
  const cells=[];
  const react={Fragment:Symbol(),createElement:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity)}),
    useState(initial){const at=i++;if(!(at in cells))cells[at]=typeof initial==='function'?initial():initial;return [cells[at],next=>cells[at]=typeof next==='function'?next(cells[at]):next];},
    useRef(initial){return this.useState(()=>({current:initial}))[0];},useId(){return this.useState('unique')[0];},useEffect(){}};
  const source=fs.readFileSync(path.join(__dirname,'../lib/client.js'),'utf8');
  const capture=source.replace('function ConfigurationsPage(props)', 'expose(AddCard); function ConfigurationsPage(props)');
  vm.runInNewContext(capture,{window:{__ModuleLoader__:{load:m=>m.factory(()=>react)}},expose:c=>renderCard=c,fetch:async(url,init)=>{submitted=JSON.parse(init.body);return {ok:true,json:async()=>({ok:true})}}});
  const t=Object.assign(k=>({save:'保存',cancel:'取消',displayName:'显示名称',fetchModels:'获取可用模型',key:'API 密钥'}[k]||k),{lang:'zh'});
  const original={id:'one',name:'one',contextWindow:128000,input:['text','image'],reasoningEfforts:{off:null,high:'high'}};
  const props={t,routes:[],props:{writable:true,store:{load:async()=>{},discover:async request=>{discovery={...request};return [{id:'two',name:'Two',contextWindow:64000}]}},onCancel:()=>closed=true},editing:creating?undefined:{row:{route:'vendor',displayName:'Vendor',baseURL:'https://example.invalid/v1',api:'openai-completions',models:[original],keyConfigured:true,...overrides},revision:1}};
  const walk=n=>n&&typeof n==='object'?[n,...n.children.flatMap(walk)]:[];
  const nodes=()=>{i=0;return walk(renderCard(props));};
  const text=s=>nodes().find(n=>n.children.includes(s));
  const by=(k,v)=>nodes().find(n=>n.props[k]===v);
  return {nodes,by,text,original,write:(label,value)=>by('aria-label',label).props.onChange({target:{value}}),result:()=>submitted,discovery:()=>discovery,closed:()=>closed};
}
test('model fields retain source identity and metadata; empty optional fields are explicitly cleared',async()=>{
  const f=fixture();assert.equal(f.by('className','cn-model-summary-name').children[0],'one');
  f.by('className','cn-model-summary').props.onClick();f.write('模型 ID 1','renamed');f.write('显示名称 1','');f.write('上下文窗口 1','1M');
  f.text('保存').props.onClick();await new Promise(setImmediate);
  assert.deepEqual(f.result().models,[{...f.original,originalId:'one',id:'renamed',name:null,contextWindow:1000000}]);
});
test('manual draft opens, selection preserves draft, invalid submit blocked, cancel is local',async()=>{
  const f=fixture();f.text('＋ 添加模型').props.onClick();assert.equal(f.by('aria-label','模型 ID 2').props.value,'');
  f.text('保存').props.onClick();assert.equal(f.by('role','alert').children[0],'请输入模型 ID。');
  f.text('获取可用模型').props.onClick();await new Promise(setImmediate);
  const picker=f.nodes().find(n=>n.type?.name==='ModelPicker');picker.props.apply(['one','two']);
  assert.equal(f.by('aria-label','模型 ID 2').props.value,'');f.write('模型 ID 2','one');
  f.text('保存').props.onClick();assert.equal(f.by('role','alert').children[0],'模型 ID 不能重复。');
  f.text('取消').props.onClick();assert.ok(f.closed());assert.equal(f.result(),undefined);
});
test('StepFun uses the OpenAI model listing base without changing the saved inference base',async()=>{
  for (const [api,path] of [
    ['openai-completions','/step_plan/v1'],['anthropic-messages','/step_plan'],
    ['openai-completions','/v1'],['openai-responses','/v1'],['anthropic-messages',''],
  ]) {
    const baseURL=`https://api.stepfun.com${path}`;
    const f=fixture({api,baseURL,route:'stepfun-work'});
    f.text('获取可用模型').props.onClick();await new Promise(setImmediate);
    assert.deepEqual(f.discovery(),{baseURL:'https://api.stepfun.com/v1',api:'openai-completions',provider:'stepfun-work'});
    f.nodes().find(n=>n.type?.name==='ModelPicker').props.close();
    f.text('保存').props.onClick();await new Promise(setImmediate);
    assert.equal(f.result().baseURL,baseURL);
  }
});
test('new provider can fetch with a draft key before route or models pass save validation',async()=>{
  const f=fixture({},true);
  f.by('key','stepfun').props.onClick();
  f.write('Provider ID','');
  f.write('API 密钥','   ');
  assert.equal(f.text('获取可用模型').props.disabled,true);
  f.write('API 密钥','  temporary-test-key  ');
  assert.equal(f.text('获取可用模型').props.disabled,false);
  f.text('获取可用模型').props.onClick();await new Promise(setImmediate);
  assert.deepEqual(f.discovery(),{baseURL:'https://api.stepfun.com/v1',api:'openai-completions',apiKey:'temporary-test-key'});
  assert.ok(f.nodes().some(n=>n.type?.name==='ModelPicker'));
  assert.equal(f.result(),undefined);
});

test('tokenhub metered preset uses the /v1 base for OpenAI completions',async()=>{
  const f=fixture({},true);
  f.nodes().find(n=>n.type==='button'&&JSON.stringify(n.children).includes('腾讯云 TokenHub')).props.onClick();
  assert.ok(f.nodes().some(n=>n.type==='input'&&n.props.value==='https://tokenhub.tencentmaas.com/v1'));
  f.write('API 密钥','fixture-key');
  f.text('获取可用模型').props.onClick();await new Promise(setImmediate);
  assert.deepEqual(f.discovery(),{baseURL:'https://tokenhub.tencentmaas.com/v1',api:'openai-completions',apiKey:'fixture-key'});
});

test('Mobile Cloud plans select the correct base and restrict protocol options',()=>{
  const f=fixture({},true);
  f.by('key','mobile-cloud').props.onClick();
  const hasInput=value=>f.nodes().some(n=>n.type==='input'&&n.props.value===value);
  const billing=value=>f.nodes().find(n=>n.props.type==='radio'&&n.props.value===value).props.onChange();
  assert.ok(hasInput('https://moma.cmecloud.cn/v1'));
  billing('team');
  assert.ok(hasInput('https://zhenze-huhehaote.cmecloud.cn/tokenplan/v1'));
  assert.equal(f.by('aria-label','API 协议'),undefined);
  assert.equal(f.by('aria-label','资源池'),undefined);
  billing('coding');
  assert.ok(hasInput('https://zhenze-huhehaote.cmecloud.cn/api/coding/v1'));
  assert.ok(f.nodes().some(n=>n.children.includes('MiniMax-M2.5')));
  assert.ok(f.nodes().some(n=>n.children.includes('cm-code-latest')));
  for (const pool of ['huhehaote','guangzhou8','wuhan','zhengzhou']) {
    f.write('API 协议','openai-completions');
    f.write('API 密钥','fixture-key');
    f.write('资源池',pool);
    assert.ok(hasInput(`https://zhenze-${pool}.cmecloud.cn/api/coding/v1`));
    assert.equal(f.by('aria-label','API 密钥').props.value,'');
    f.write('API 协议','anthropic-messages');
    assert.ok(hasInput(`https://zhenze-${pool}.cmecloud.cn/api/coding`));
  }
});

test('editing prefers the draft key to a saved provider route',async()=>{
  const f=fixture();
  f.write('API 密钥','replacement-test-key');
  f.text('获取可用模型').props.onClick();await new Promise(setImmediate);
  assert.deepEqual(f.discovery(),{baseURL:'https://example.invalid/v1',api:'openai-completions',apiKey:'replacement-test-key'});
  assert.equal(f.result(),undefined);
});

test('editing can discover at the original address even when no separate key is reported',async()=>{
  const f=fixture({keyConfigured:false});
  assert.equal(f.text('获取可用模型').props.disabled,false);
  f.text('获取可用模型').props.onClick();await new Promise(setImmediate);
  assert.deepEqual(f.discovery(),{baseURL:'https://example.invalid/v1',api:'openai-completions',provider:'vendor'});
  assert.ok(f.nodes().some(n=>n.type?.name==='ModelPicker'));
  assert.equal(f.result(),undefined);
});

test('editing a different address does not reuse the original route credentials',async()=>{
  const f=fixture();
  const endpoint=f.by('value','https://example.invalid/v1');
  endpoint.props.onChange({target:{value:'https://other.invalid/v1'}});
  assert.equal(f.text('获取可用模型').props.disabled,true);
  assert.ok(f.text('API 地址已修改。请输入新地址对应的 API 密钥，或恢复原地址后重试。'));
  f.write('API 密钥','fixture-key');
  f.text('获取可用模型').props.onClick();await new Promise(setImmediate);
  assert.deepEqual(f.discovery(),{baseURL:'https://other.invalid/v1',api:'openai-completions',apiKey:'fixture-key'});
});
