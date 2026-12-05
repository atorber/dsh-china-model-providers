/**
 * dsh-china-model-providers · 客户端半。
 *
 * 主视图 = 已添加的模型配置列表（与「设置 → 模型」同一份数据：`llm-pi-ai` 的 providers）。
 * 添加流程 = 两步：① 从目录选厂商（带分类筛选与搜索）→ ② 填写配置（配置 ID / 地址 / 密钥 / 模型）。
 * 选定厂商后目录收起，只留一条「已选厂商 · 更换」的摘要条，表单不被目录挤到视口外。
 * 同一家厂商可以添加多次（每次是一条独立的 route，例如 `zhipu-work`、`zhipu-personal`）。
 *
 * 写入的仍然是一份普通 pi-ai provider profile，所以接入后在「设置 → 模型」里是一张普通卡片。
 */
window.__ModuleLoader__.load({
  id: 'dsh-china-model-providers',
  factory(require) {
    const React = require('react');
    const { createElement: h, Fragment, useCallback, useEffect, useMemo, useState, useSyncExternalStore } = React;

    const PLUGIN_ID = 'dsh-china-model-providers';
    const BASE = `/plugins/${PLUGIN_ID}`;
    const ROUTE_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;

    //#region 目录（只作为「添加」时的模板；真正生效的是已添加列表）
    const CATALOG = [
      { id: 'dashscope', name: '阿里云百炼', org: '阿里云', category: 'cloud', api: 'openai-completions', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: ['qwen-plus', 'qwen-max', 'qwen3-coder-plus', 'qwen-vl-max'], imageModels: ['qwen-vl-max'] },
      { id: 'ark', name: '火山方舟', org: '火山引擎', category: 'cloud', api: 'openai-completions', baseURL: 'https://ark.cn-beijing.volces.com/api/v3', models: ['doubao-seed-1-6-250615', 'doubao-1-5-pro-32k-250115'], imageModels: ['doubao-seed-1-6-250615'], note: '模型 ID 也可以填方舟控制台创建的推理接入点（ep-…）。' },
      { id: 'qianfan', name: '百度千帆', org: '百度智能云', category: 'cloud', api: 'openai-completions', baseURL: 'https://qianfan.baidubce.com/v2', models: ['ernie-4.5-turbo-128k', 'deepseek-v3.1'] },
      { id: 'tokenhub', name: '腾讯云 TokenHub', org: '腾讯云', category: 'cloud', api: 'openai-completions', baseURL: 'https://api.lkeap.cloud.tencent.com/v1', models: ['deepseek-v3.1', 'hunyuan-turbos-latest'] },
      { id: 'modelarts', name: '华为云 ModelArts', org: '华为云', category: 'cloud', api: 'openai-completions', baseURL: 'https://api.modelarts-maas.com/v1', models: ['deepseek-v3', 'qwen3-32b'], note: '不同区域的主机名不同，请核对控制台给出的地址。' },
      { id: 'zhipu', name: '智谱 BigModel', org: '智谱 AI', category: 'vendor', api: 'openai-completions', baseURL: 'https://open.bigmodel.cn/api/paas/v4', models: ['glm-4.6', 'glm-4.5-air', 'glm-4.5v'], imageModels: ['glm-4.5v'] },
      { id: 'moonshot', name: '月之暗面 Kimi', org: 'Moonshot AI', category: 'vendor', api: 'openai-completions', baseURL: 'https://api.moonshot.cn/v1', models: ['kimi-k2-0905-preview', 'kimi-k2-turbo-preview', 'moonshot-v1-128k'] },
      { id: 'deepseek', name: 'DeepSeek 开放平台', org: '深度求索', category: 'vendor', api: 'openai-completions', baseURL: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-reasoner'] },
      { id: 'minimax', name: 'MiniMax', org: '稀宇科技', category: 'vendor', api: 'openai-completions', baseURL: 'https://api.minimaxi.com/v1', models: ['MiniMax-M2', 'abab6.5s-chat'], note: '老账号的网关可能是 api.minimax.chat。' },
      { id: 'stepfun', name: '阶跃星辰', org: 'StepFun', category: 'vendor', api: 'openai-completions', baseURL: 'https://api.stepfun.com/v1', models: ['step-3', 'step-2-16k'] },
      { id: 'siliconflow', name: '硅基流动', org: 'SiliconFlow', category: 'aggregator', api: 'openai-completions', baseURL: 'https://api.siliconflow.cn/v1', models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen3-32B', 'Qwen/Qwen2.5-VL-72B-Instruct'], imageModels: ['Qwen/Qwen2.5-VL-72B-Instruct'] },
      { id: 'gongji', name: '共绩算力', org: '共绩', category: 'aggregator', api: 'openai-completions', baseURL: '', models: [], note: '网关地址按控制台提供的 OpenAI 兼容地址填写。' },
      { id: 'qiniu', name: '七牛云 AI', org: '七牛云', category: 'aggregator', api: 'openai-completions', baseURL: '', models: ['deepseek-v3'] },
      { id: 'ctyun', name: '天翼云', org: '中国电信', category: 'carrier', api: 'openai-completions', baseURL: 'https://ai.ctaigw.cn/v1', models: ['deepseek-v3.1', 'qwen3-32b'], note: '不同资源池的网关可能不同，以控制台为准。' },
      { id: 'yuanjing', name: '联通元景', org: '中国联通', category: 'carrier', api: 'openai-completions', baseURL: '', models: ['yuanjing-70b-chat'] },
      { id: 'mobile-cloud', name: '移动云', org: '中国移动', category: 'carrier', api: 'openai-completions', baseURL: '', models: [] },
      { id: 'spark', name: '讯飞星火', org: '科大讯飞', category: 'industry', api: 'openai-completions', baseURL: 'https://spark-api-open.xf-yun.com/v1', models: ['4.0Ultra', 'generalv3.5', 'lite'], note: '「API Key」填星火控制台的 APIPassword。' },
      { id: 'ciyuan', name: '词元无忧 API', org: '第三方中转', category: 'relay', api: 'openai-completions', baseURL: '', models: [] },
      { id: 'custom', name: '自定义（OpenAI 兼容）', org: '手动填写', category: 'custom', api: 'openai-completions', baseURL: '', models: [] },
    ];
    const CATEGORY_ORDER = ['cloud', 'vendor', 'aggregator', 'carrier', 'industry', 'relay', 'custom'];
    //#endregion

    //#region 文案
    const COPY = {
      zh: {
        nav: '中国模型提供商', title: '模型配置', subtitle: '把国内大模型提供商快速配置成可用的模型提供商。添加后即可在「设置 → 模型」里继续编辑，也可直接在对话里选用。',
        refresh: '刷新', refreshing: '刷新中…', add: '添加模型提供商',
        empty: '还没有添加任何模型配置。从目录里选一家提供商，地址与常用模型会自动带好。',
        loading: '正在读取…', loadFailed: '读取失败', writableOff: '当前设置为只读。',
        columnVendor: '提供商', columnRoute: 'Provider ID', columnModels: '模型', columnKey: 'API 密钥', columnActions: '操作',
        keyOn: '已配置', keyOff: '未配置', modelsCount: '{n} 个', moreModels: '另有 {n} 个',
        remove: '移除', removing: '移除中…', removeConfirm: '移除这条模型配置？同时会删除它派生的 API 密钥。',
        addTitle: '添加模型提供商', step1: '选择提供商', step2: '填写配置', all: '全部', changeVendor: '更换',
        pickVendorHint: '选择提供商以预填 API 地址和模型。',
        searchVendor: '搜索提供商', route: 'Provider ID', routePlaceholder: '例如 my-gateway',
        routeHint: '小写字母、数字、连字符；同一提供商添加多次时用它区分。',
        routeTaken: '这个Provider ID 已被占用。', routeInvalid: 'Provider ID 需以小写字母开头，只含小写字母、数字与连字符。',
        displayName: '显示名称', baseURL: 'API 地址', baseURLPlaceholder: 'https://gateway.example/v1', baseURLHint: 'OpenAI 兼容根地址，通常以 /v1 结尾。', baseURLRequired: '请填写 API 地址。',
        key: 'API 密钥', keyHint: '可留空，稍后在「设置 → 模型」里填写。', keyPlaceholder: '粘贴密钥（可留空）',
        modelsLabel: '模型', modelsHint: '至少保留一个模型；保存后仍可在「模型」页增删。', fetchModels: '获取可用模型', fetching: '获取中…',
        addModel: '添加', modelPlaceholder: '模型 ID，例如 qwen-plus', cancel: '取消', save: '保存', saving: '保存中…',
        conflict: '配置刚被其它地方修改，请刷新后重试。',
        footerTitle: '中国模型提供商', footerHint: '选择提供商以预填配置。', footerAdd: '从中国模型提供商添加',
      },
      en: {
        nav: 'China model providers', title: 'Model configurations', subtitle: 'Quickly turn Chinese model vendors into usable providers. After adding, edit them under Settings → Models or pick them in a conversation.',
        refresh: 'Refresh', refreshing: 'Refreshing…', add: 'Add model provider',
        empty: 'No configuration yet. Pick a vendor from the catalogue and its endpoint and common models are prefilled.',
        loading: 'Loading…', loadFailed: 'Failed to load', writableOff: 'This profile is read-only.',
        columnVendor: 'Vendor', columnRoute: 'Provider ID', columnModels: 'Models', columnKey: 'API key', columnActions: 'Actions',
        keyOn: 'set', keyOff: 'not set', modelsCount: '{n}', moreModels: '+{n} more',
        remove: 'Remove', removing: 'Removing…', removeConfirm: 'Remove this configuration? Its derived API key is deleted too.',
        addTitle: 'Add model provider', step1: 'Pick vendor', step2: 'Fill in', all: 'All', changeVendor: 'Change',
        pickVendorHint: 'The catalogue only prefills the endpoint and common models. Each save is an independent configuration; one vendor can be added several times.',
        searchVendor: 'Search vendors', route: 'Provider ID', routePlaceholder: 'e.g. my-gateway',
        routeHint: 'Lowercase letters, digits, hyphens; use it to tell apart multiple configurations of one vendor.',
        routeTaken: 'This ID is already taken.', routeInvalid: 'Must start with a lowercase letter; lowercase, digits and hyphens only.',
        displayName: 'Display name', baseURL: 'API endpoint', baseURLPlaceholder: 'https://gateway.example/v1', baseURLHint: 'OpenAI-compatible root URL, usually ending in /v1.', baseURLRequired: 'The endpoint is required.',
        key: 'API key', keyHint: 'Optional; fill it later under Settings → Models.', keyPlaceholder: 'Paste a key (optional)',
        modelsLabel: 'Models', modelsHint: 'Keep at least one; edit them later under Models.', fetchModels: 'Fetch available models', fetching: 'Fetching…',
        addModel: 'Add', modelPlaceholder: 'Model id, e.g. qwen-plus', cancel: 'Cancel', save: 'Save', saving: 'Saving…',
        conflict: 'The configuration changed elsewhere. Refresh and retry.',
        footerTitle: 'China model providers', footerHint: 'Pick a Chinese vendor and its endpoint plus common models are prefilled.', footerAdd: 'Add from China model providers',
      },
    };
    const CATEGORY_LABEL = { zh: { cloud: '云厂商', vendor: '模型厂商', aggregator: '聚合平台', carrier: '运营商', industry: '行业厂商', relay: '第三方中转', custom: '自定义' }, en: { cloud: 'Cloud', vendor: 'Model vendors', aggregator: 'Aggregators', carrier: 'Carriers', industry: 'Industry', relay: 'Relays', custom: 'Custom' } };

    function langOf(active) { return String(active ?? 'zh').toLowerCase().startsWith('zh') ? 'zh' : 'en'; }
    function makeT(active) {
      const lang = langOf(active);
      const dict = COPY[lang];
      const t = (key, params) => {
        const template = dict[key] ?? COPY.en[key] ?? key;
        return params ? template.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? '')) : template;
      };
      t.lang = lang;
      return t;
    }
    //#endregion

    //#region 数据层
    async function call(path, body) {
      const response = await fetch(`${BASE}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
        cache: 'no-store',
      });
      let data = {};
      try { data = await response.json(); } catch {}
      if (!response.ok || data.ok === false) {
        const error = new Error(data?.error ?? `HTTP ${response.status}`);
        error.code = data?.code;
        throw error;
      }
      return data;
    }

    function createStore() {
      let snapshot = { status: 'idle', writable: true, providers: [], error: undefined };
      const listeners = new Set();
      const publish = (next) => {
        snapshot = { ...snapshot, ...next };
        for (const listener of listeners) { try { listener(); } catch {} }
      };
      return {
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
        getSnapshot() { return snapshot; },
        async load() {
          publish({ status: snapshot.status === 'ready' ? 'ready' : 'loading', error: undefined });
          try {
            const data = await call('/state');
            publish({ status: 'ready', revision: data.revision, writable: data.writable !== false, providers: data.providers ?? [], error: undefined });
          } catch (error) {
            publish({ status: 'error', error: error?.message ?? String(error) });
          }
          return snapshot;
        },
        async add(input) { const result = await call('/add', input); await this.load(); return result; },
        async remove(route) { await call('/remove', { route }); await this.load(); },
        async discover(input) { return (await call('/discover', input)).models ?? []; },
      };
    }
    //#endregion

    //#region 样式（只用主题变量）
    const S = {
      providerCardOpen: { boxSizing:'border-box',minWidth:0,display:'flex',flexDirection:'column',gap:16,padding:'14px 16px',border:'0.5px solid transparent',background:'var(--dsw-alias-bg-module-platform)',borderRadius:'var(--dsw-radius-xl)' },
      providerCard: { boxSizing:'border-box', minWidth:0, display:'flex',flexDirection:'column',gap:16,padding:'12px 14px',border:'0.5px solid var(--dsw-alias-settings-card-stroke)',background:'var(--dsw-alias-settings-card-fill)',borderRadius:'var(--dsw-radius-xl)' },
      page: { display:'flex',flexDirection:'column',gap:24,maxWidth:720,minWidth:0,width:'100%',boxSizing:'border-box',color:'var(--dsw-alias-label-primary)' },
      head: { display:'flex',alignItems:'center',gap:10,flexWrap:'wrap' },
      title: { margin:0,fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--dsw-alias-label-primary)' },
      subtitle: { margin:0,fontSize:14,lineHeight:'22px',color:'var(--dsw-alias-label-tertiary)',flexBasis:'100%' },
      primary: { appearance:'none',boxSizing:'border-box',display:'inline-flex',alignItems:'center',justifyContent:'center',gap:4,height:36,padding:'0 14px',borderRadius:'var(--dsw-radius-md)',font:'inherit',fontSize:14,lineHeight:'22px',cursor:'pointer',flexShrink:0,border:'none',background:'var(--dsw-alias-button-primary-fill)',color:'var(--dsw-alias-label-primary-foreground)' },
      ghost: { appearance:'none',boxSizing:'border-box',display:'inline-flex',alignItems:'center',justifyContent:'center',gap:4,height:36,padding:'0 14px',borderRadius:'var(--dsw-radius-md)',font:'inherit',fontSize:14,lineHeight:'22px',cursor:'pointer',flexShrink:0,border:'0.5px solid var(--dsw-alias-border-l3)',background:'transparent',color:'var(--dsw-alias-label-primary)' },
      link: { appearance: 'none', border: 0, background: 'transparent', cursor: 'pointer', font: 'inherit', fontSize: 12, lineHeight: '18px', padding: 0, color: 'var(--dsw-alias-label-primary)' },
      danger: { appearance:'none',boxSizing:'border-box',display:'inline-flex',alignItems:'center',justifyContent:'center',gap:4,height:36,padding:'0 14px',borderRadius:'var(--dsw-radius-md)',font:'inherit',fontSize:14,lineHeight:'22px',cursor:'pointer',flexShrink:0,border:'0.5px solid var(--dsw-alias-border-l3)',background:'transparent',color:'var(--dsw-alias-state-error-primary)' },
      buttonDisabled: { opacity: 0.5, cursor: 'default' },
      list: { display:'flex',flexDirection:'column',gap:12 },
      row: { display: 'grid', gridTemplateColumns: 'minmax(150px, 1.2fr) minmax(110px, 1fr) minmax(160px, 1.6fr) 92px auto', alignItems: 'center', gap: 10, background: 'var(--dsw-alias-settings-card-fill)', borderRadius: 'var(--dsw-radius-xl)', padding: '12px 14px', border: '0.5px solid var(--dsw-alias-border-l3)' },
      rowHead: { display:'flex',alignItems:'center',minHeight:28,gap:10,flexWrap:'wrap' },
      vendorCell: { display: 'flex', flexDirection: 'column', minWidth: 0, gap: 2 },
      name: { fontSize:14,lineHeight:'22px',fontWeight:500,color:'var(--dsw-alias-label-primary)',overflowWrap:'anywhere' },
      mono: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' },
      dim: { fontSize: 12, lineHeight: '16px', color: 'var(--dsw-alias-label-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      models: { display: 'flex', flexWrap: 'wrap', gap: 4 },
      tag: { fontSize: 12, lineHeight: '16px', padding: '0 6px', borderRadius: 'var(--dsw-radius-xs)', background: 'var(--dsw-alias-interactive-bg-hover)', color: 'var(--dsw-alias-label-secondary)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      badge: { justifySelf: 'start', fontSize: 12, lineHeight: '16px', padding: '0 7px', borderRadius: 'var(--dsw-radius-xs)', background: 'var(--dsw-alias-interactive-bg-hover)', color: 'var(--dsw-alias-label-secondary)' },
      badgeOn: { background: 'var(--dsw-alias-interactive-bg-hover)', color: 'var(--dsw-alias-label-primary)', fontWeight: 500 },
      actions: { display: 'flex', gap: 6, justifyContent: 'flex-end' },
      empty: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '28px 16px', textAlign: 'center', fontSize: 12, color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-layer-1)', borderRadius: 10, border: '0.5px solid var(--dsw-alias-border-l3)' },

      // 添加卡片
      card: { display:'flex',flexDirection:'column',gap:16,minWidth:0,padding:'14px 16px',borderRadius:'var(--dsw-radius-xl)',background:'var(--dsw-alias-bg-module-platform)' },
      cardHead: { display: 'flex', alignItems: 'center', gap: 10 },
      cardTitle: { fontSize: 13, fontWeight: 500, color: 'var(--dsw-alias-label-primary)', margin: 0 },
      steps: { display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' },
      step: { display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--dsw-alias-label-tertiary)' },
      stepOn: { color: 'var(--dsw-alias-label-primary)', fontWeight: 500 },
      stepNum: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 16, height: 16, borderRadius: 'var(--dsw-radius-xs)', fontSize: 12, background: 'var(--dsw-alias-interactive-bg-hover)' },
      stepArrow: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 12 },
      searchRow: { display: 'flex', gap: 8 },
      tabs: { display:'flex',flexWrap:'wrap',gap:2,padding:3,borderRadius:'var(--dsw-radius-md)',background:'var(--dsw-alias-interactive-bg-hover)' },
      tab: { appearance: 'none', cursor: 'pointer', font: 'inherit', fontSize: 12, lineHeight: '20px', padding: '0 9px', borderRadius: 'var(--dsw-radius-xs)', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', border: '1px solid transparent' },
      tabOn: { background:'var(--dsw-alias-bg-layer-1)',borderColor:'var(--dsw-alias-border-l3)',color:'var(--dsw-alias-label-primary)',fontWeight:500 },
      vendorGrid: { display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(150px,100%),1fr))',gap:8 },
      vendorChip: { font:'inherit',fontSize:14,lineHeight:'22px',display:'flex',flexDirection:'column',minWidth:0,textAlign:'start',padding:'8px 10px',border:'0.5px solid var(--dsw-alias-border-l3)',borderRadius:'var(--dsw-radius-md)',color:'var(--dsw-alias-label-primary)',background:'var(--dsw-alias-bg-layer-1)',cursor:'pointer' },
      vendorChipName: { fontWeight: 500, color: 'var(--dsw-alias-label-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      vendorChipOrg: { fontSize: 12, color: 'var(--dsw-alias-label-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      groupLabel: { fontSize: 12, fontWeight: 500, color: 'var(--dsw-alias-label-tertiary)', margin: '6px 0 0', gridColumn: '1 / -1', textTransform: 'uppercase', letterSpacing: 0.4 },
      vendorBar: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 8, background: 'transparent', border: '0.5px solid var(--dsw-alias-border-l3)' },
      vendorPill: { fontSize: 12, fontWeight: 500, color: 'var(--dsw-alias-label-primary)' },
      form: { display:'flex',flexDirection:'column',gap:12,minWidth:0 },
      twoCol: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,190px),1fr))', gap: 10 },
      field: { display:'flex',flexDirection:'column',gap:6,minWidth:0 },
      label: { fontSize:12,lineHeight:'18px',color:'var(--dsw-alias-label-secondary)' },
      input: { boxSizing:'border-box',width:'100%',minWidth:0,minHeight:32,padding:'4px 10px',border:'0.5px solid var(--dsw-alias-border-l4)',borderRadius:'var(--dsw-radius-md)',font:'inherit',fontSize:14,lineHeight:'22px',background:'var(--dsw-alias-bg-layer-1)',color:'var(--dsw-alias-label-primary)' },
      hint: { fontSize: 12, lineHeight: '16px', color: 'var(--dsw-alias-label-tertiary)', margin: 0 },
      error: { fontSize: 12, lineHeight: '16px', color: 'var(--dsw-alias-state-error-primary)', margin: 0 },
      modelHead: { display: 'flex', alignItems: 'center', gap: 8 },
      chips: { display: 'flex', flexWrap: 'wrap', gap: 4, maxHeight: 112, overflowY: 'auto', overflowWrap: 'anywhere' },
      chip: { display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, lineHeight: '18px', padding: '0 4px 0 8px', borderRadius: 'var(--dsw-radius-xs)', background: 'var(--dsw-alias-interactive-bg-hover)', color: 'var(--dsw-alias-label-secondary)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' },
      chipX: { appearance: 'none', border: 0, background: 'transparent', cursor: 'pointer', color: 'inherit', font: 'inherit', lineHeight: 1, padding: '0 2px', fontSize: 12 },
      inputRow: { display: 'flex', gap: 6 },
      footer: { maxWidth:720,display:'flex',flexDirection:'column',gap:12 },
      footerBar: { display:'flex',alignItems:'center',gap:8,flexWrap:'wrap' },
    };
    const merge = (...parts) => Object.assign({}, ...parts.filter(Boolean));
    //#endregion

    //#region 组件
    function useT(ctx) {
      const locale = useSyncExternalStore((l) => ctx.locale.subscribe(l), () => ctx.locale.getSnapshot(), () => ctx.locale.getSnapshot());
      return useMemo(() => makeT(locale.active), [locale.active]);
    }
    function useStore(store) {
      return useSyncExternalStore((l) => store.subscribe(l), () => store.getSnapshot(), () => store.getSnapshot());
    }
    function Field({ label, hint, error, children }) {
      return h('div', { style: S.field },
        h('label', { style: S.label }, label),
        children,
        error ? h('p', { style: S.error }, error) : hint ? h('p', { style: S.hint }, hint) : null,
      );
    }

    function Steps({ step, t }) {
      const item = (n, label) => h('span', { style: merge(S.step, step === n && S.stepOn) },
        h('span', { style: S.stepNum }, String(n)), label);
      return h('div', { style: S.steps }, item(1, t('step1')), h('span', { style: S.stepArrow }, '›'), item(2, t('step2')));
    }

    function ProviderRow({ props, row, t }) {
      const [busy, setBusy] = useState(false);
      const [failure, setFailure] = useState(undefined);
      const [confirming, setConfirming] = useState(false);
      const remove = async () => {
        setBusy(true); setFailure(undefined);
        try { await props.store.remove(row.route); props.close(); }
        catch (error) { setFailure(error?.code === 'conflict' ? t('conflict') : error?.message ?? String(error)); }
        finally { setBusy(false); }
      };
      const active = props.editing?.row.route === row.route;
      const finish = route => { setConfirming(false); setFailure(undefined); props.close(route); };
      return h('article', {style: merge(S.providerCard,active && S.providerCardOpen)},
        h('div',{style:S.head}, h('span',{style:S.name},row.displayName || row.route),
          h('code',{style:S.badge},row.route),
          h('span',{style:S.dim},`${row.models.length} ${t('modelsLabel')} · ${t('key')} ${row.keyConfigured?t('keyOn'):t('keyOff')}`),
          !active && h('button',{type:'button',style:merge(S.ghost,{marginLeft:'auto'}),disabled:!props.writable || !!props.editing,onClick:()=>props.onEdit(row)}, t.lang==='zh'?'编辑':'Edit')),
        props.saved === row.route && !active && h('span',{role:'status',style:S.hint},t.lang==='zh'?'已保存':'Saved'),
        active && h(AddCard,{key:row.route, props:{...props,writable:props.writable && !busy && !confirming,onBusyChange:props.setSaving,onDone:finish,onCancel:()=>finish()}, editing:props.editing,t,routes:[]}),
        active && h('div', { style: {...S.actions, flexWrap: 'wrap'} },
          confirming
            ? h(Fragment, null,
                h('span', { style: S.error }, `${row.route} — ${t('removeConfirm')}`),
                h('button', { style: merge(S.danger, busy && S.buttonDisabled), type: 'button', disabled: busy || !props.writable, onClick: () => { void remove(); } }, busy ? t('removing') : t('remove')),
                h('button', { style: S.ghost, type: 'button', disabled: busy, onClick: () => setConfirming(false) }, '×'))
            : h('button', { style: S.danger, type: 'button', disabled: !props.writable || props.saving, onClick: () => setConfirming(true) }, t('remove')),
          failure ? h('span', { style: S.error }, failure) : null),
      );
    }

    /** 两步添加：step 1 选厂商（目录），step 2 填配置（目录收起为一行摘要）。 */
    function AddCard({ props, t, routes, editing }) {
      const store = props.store;
      const row = editing?.row;
      const zh = t.lang === 'zh';
      const [pendingKeyRoute, setPendingKeyRoute] = useState(null);
      const [vendorId, setVendorId] = useState('');
      const [category, setCategory] = useState('all');
      const [search, setSearch] = useState('');
      const [route, setRoute] = useState(row?.route ?? '');
      const [displayName, setDisplayName] = useState(row?.displayName ?? '');
      const [baseURL, setBaseURL] = useState(row?.baseURL ?? '');
      const [apiKey, setApiKey] = useState('');
      const [models, setModels] = useState(() => row?.models.map(m => m.id) ?? []);
      const [manual, setManual] = useState('');
      const [busy, setBusy] = useState(false);
      const [fetching, setFetching] = useState(false);
      const [failure, setFailure] = useState(undefined);
      useEffect(() => { props.onBusyChange?.(busy || fetching); }, [busy, fetching, props.onBusyChange]);
      const vendor = row ? {name:row.displayName, api:row.api} : CATALOG.find((item) => item.id === vendorId);
      const step = vendor ? 2 : 1;

      const pick = (item) => {
        setVendorId(item.id);
        setBaseURL(item.baseURL ?? '');
        setModels(item.models.slice());
        setDisplayName(item.name);
        let suggested = item.id === 'custom' ? '' : item.id;
        for (let n = 2; suggested && routes.includes(suggested); n++) suggested = `${item.id}-${n}`;
        setRoute(suggested);
        setManual('');
        setApiKey('');
        setFailure(undefined);
      };
      const changeVendor = () => { setVendorId(''); setFailure(undefined); };

      const routeTaken = !row && !pendingKeyRoute && routes.includes(route.trim());
      const routeInvalid = !row && route.length > 0 && !ROUTE_PATTERN.test(route);
      const baseInvalid = baseURL.trim().length === 0 || !/^https?:\/\//i.test(baseURL.trim());
      const canSave = vendor !== undefined && route.length > 0 && !routeTaken && !routeInvalid && !baseInvalid && models.length > 0 && props.writable && !busy && !fetching && (!row || Boolean(displayName.trim()));

      const addModel = () => {
        const id = manual.trim();
        if (id.length === 0) return;
        setModels((current) => current.includes(id) ? current : current.concat(id));
        setManual('');
      };

      const fetchModels = async () => {
        setFetching(true); setFailure(undefined);
        try {
          const found = await store.discover({ baseURL: baseURL.trim(), api: vendor.api, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) });
          const ids = found.map((model) => model.id).filter((id) => typeof id === 'string' && id.length > 0);
          if (ids.length === 0) { setFailure(t('loadFailed')); return; }
          setModels(current => [...new Set([...current, ...ids])]);
        } catch (error) { setFailure(error?.message ?? String(error)); }
        finally { setFetching(false); }
      };

      const save = async () => {
        if (!canSave || pendingKeyRoute) return;
        setBusy(true); setFailure(undefined);
        try {
          if (row) {
            await call('/update',{route:row.route,revision:editing.revision,displayName:displayName.trim(),baseURL:baseURL.trim(),models,...(apiKey.trim()?{apiKey:apiKey.trim()}:{})});
            await store.load();
          } else {
            const result = await store.add({
            route: route.trim(),
            displayName: displayName.trim() || vendor.name,
            api: vendor.api,
            baseURL: baseURL.trim(),
            models: models.map((id) => ({ id, ...(vendor.imageModels?.includes(id) ? { input: ['text', 'image'] } : {}) })),
            ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          });
            if (result.keyError) { setPendingKeyRoute(route.trim()); return; }
          }
          setApiKey('');
          props.onDone?.(route.trim());
        } catch (error) {
          setFailure(error?.code === 'route-taken' ? t('routeTaken') : error?.code === 'conflict' ? t('conflict') : error?.message ?? String(error));
        } finally { setBusy(false); }
      };

      if (pendingKeyRoute) {
        const retryKey = async () => {
          if (busy || !apiKey.trim()) return;
          setBusy(true); setFailure(undefined);
          try {
            const ref = `${pendingKeyRoute.toUpperCase().replace(/[^A-Z0-9]+/g,'_')}_API_KEY`;
            const current = await store.load();
            const target = current.providers.find(p => p.route === pendingKeyRoute);
            if (current.status !== 'ready' || !current.writable || target?.keyRef !== ref || target.baseURL !== baseURL.trim() || current.providers.some(p=>p.route!==pendingKeyRoute && p.keyRef===ref)) throw new Error(zh?'配置已变化，请关闭后重新编辑。':'Configuration changed. Close and reopen the editor.');
            const result = await props.ctx.remote.credentials.set(ref,apiKey.trim());
            if (!result.ok) throw new Error(result.error.message);
            setApiKey(''); await store.load(); props.onDone?.(pendingKeyRoute);
          } catch (e) {setFailure(e.message);} finally {setBusy(false);}
        };
        return h('div',{style:S.card},h('p',{role:'alert',style:S.error},zh?'配置已保存，但密钥未写入。重试只写入密钥，不会重复创建配置。':'Configuration saved, but its API key was not stored. Retry writes only the key.'),
          h('input',{style:S.input,'aria-label':t('key'),type:'password',autoComplete:'new-password',value:apiKey,disabled:busy,onChange:e=>setApiKey(e.target.value)}),failure && h('p',{role:'alert',style:S.error},failure),
          h('div',{style:S.actions},h('button',{type:'button',style:S.ghost,disabled:busy,onClick:props.onCancel},zh?'稍后处理':'Close'),h('button',{type:'button',style:S.primary,disabled:busy||!apiKey.trim(),onClick:retryKey},zh?'重试写入密钥':'Retry key')));
      }

      //#region step 1：目录
      const needle = search.trim().toLowerCase();
      const matches = (item) => needle.length === 0 || `${item.name} ${item.org} ${item.id}`.toLowerCase().includes(needle);
      const groups = (category === 'all' ? CATEGORY_ORDER : [category])
        .map((key) => ({ key, items: CATALOG.filter((item) => item.category === key && matches(item)) }))
        .filter((group) => group.items.length > 0);
      const catalog = h(Fragment, null,
        h('p', { style: S.hint }, t('pickVendorHint')),
        h('div', { style: S.searchRow },
          h('input', { style: S.input, value: search, placeholder: t('searchVendor'), autoFocus: true, onChange: (event) => setSearch(event.target.value) })),
        h('div', { style: S.tabs }, ['all', ...CATEGORY_ORDER].map((key) => h('button', {
          key: key, type: 'button', style: merge(S.tab, category === key && S.tabOn), onClick: () => setCategory(key),
        }, key === 'all' ? t('all') : CATEGORY_LABEL[t.lang][key]))),
        h('div', { style: S.vendorGrid }, groups.length === 0
          ? h('p', { style: S.hint, role: 'status' }, t.lang === 'zh' ? '没有匹配的厂商，试试其他关键词或分类。' : 'No matches. Try another keyword or category.')
          : groups.map((group) => h(Fragment, { key: group.key },
              category === 'all' ? h('div', { style: S.groupLabel }, CATEGORY_LABEL[t.lang][group.key]) : null,
              group.items.map((item) => h('button', { key: item.id, type: 'button', style: S.vendorChip, onClick: () => pick(item) },
                h('span', { style: S.vendorChipName, title: item.name }, item.name),
                h('span', { style: S.vendorChipOrg, title: item.org }, item.org))),
            ))),
      );
      //#endregion

      //#region step 2：表单
      const form = vendor && h(Fragment, null,
        !row && h('div', { style: S.vendorBar },
          h('span', { style: S.vendorPill }, vendor.name),
          h('span', { style: S.dim }, vendor.org),
          h('button', { style: merge(S.link, { marginLeft: 'auto' }), type: 'button', disabled: busy || fetching, onClick: changeVendor }, t('changeVendor')),
        ),
        h('div', { style: S.form },
          h('div', { style: S.twoCol },
            h(Field, { label: 'Provider ID', error: routeTaken ? t('routeTaken') : routeInvalid ? t('routeInvalid') : undefined, hint: row || routeTaken || routeInvalid ? undefined : t('routeHint') },
              h('input', { style: { ...S.input, ...S.mono }, 'aria-label':'Provider ID', value: route, readOnly:!!row, spellCheck: false, placeholder: t('routePlaceholder'), autoFocus: !row, onChange: (event) => setRoute(event.target.value) })),
            h(Field, { label: t('displayName') },
              h('input', { style: S.input, value: displayName, placeholder: vendor.name, onChange: (event) => setDisplayName(event.target.value) })),
          ),
          h(Field, { label: t('baseURL'), error: baseInvalid ? t('baseURLRequired') : undefined, hint: baseInvalid ? undefined : (vendor.note ?? t('baseURLHint')) },
            h('input', { style: { ...S.input, ...S.mono }, value: baseURL, spellCheck: false, placeholder: t('baseURLPlaceholder'), onChange: (event) => setBaseURL(event.target.value) })),
          h(Field, { label: zh?'API 密钥':'API key', hint: row ? (zh?'留空保留现有密钥。':'Leave blank to keep the current key.') : t('keyHint') },
            h('input', { style: { ...S.input, ...S.mono }, value: apiKey, type: 'password', autoComplete: 'new-password', spellCheck: false, placeholder: t('keyPlaceholder'), onChange: (event) => setApiKey(event.target.value) })),
          h('div', { style: S.field },
            h('div', { style: S.modelHead },
              h('label', { style: S.label }, t('modelsLabel')),
              h('span', { style: S.dim }, t('modelsCount', { n: models.length })),
              h('button', { style: merge(S.ghost, { marginLeft: 'auto' }), type: 'button', disabled: fetching || busy || baseInvalid, onClick: () => { void fetchModels(); } }, fetching ? t('fetching') : (zh?'获取可用模型':'Fetch available models')),
            ),
            models.length > 0 ? h('div', { style: S.chips }, models.map((id) => h('span', { key: id, style: S.chip }, id,
              h('button', { style: S.chipX, type: 'button', title: t('remove'), onClick: () => setModels((current) => current.filter((each) => each !== id)) }, '×')))) : null,
            h('div', { style: S.inputRow },
              h('input', { style: { ...S.input, ...S.mono }, value: manual, spellCheck: false, placeholder: t('modelPlaceholder'), onChange: (event) => setManual(event.target.value), onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); addModel(); } } }),
              h('button', { style: S.ghost, type: 'button', disabled: manual.trim().length === 0, onClick: addModel }, t('addModel')),
            ),
            models.length === 0 ? h('p', { style: S.error }, t('modelsHint')) : null,
          ),
          failure ? h('p', { style: S.error }, failure) : null,
          h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
            h('button', { style: S.ghost, type: 'button', disabled: busy, onClick: () => props.onCancel?.() }, t('cancel')),
            h('button', { style: merge(S.primary, !canSave && S.buttonDisabled), type: 'button', disabled: !canSave, onClick: () => { void save(); } }, busy ? t('saving') : t('save')),
          ),
        ),
      );
      //#endregion

      return h('div', { style: row ? S.form : S.card },
        !row && h('div', { style: S.cardHead }, h('h3', { style: S.cardTitle }, step === 1 ? t('step1') : t('addTitle'))),
        step === 1 ? catalog : form,
        step === 1 ? h('button', { style: merge(S.ghost, { alignSelf: 'flex-end' }), type: 'button', onClick: props.onCancel }, t('cancel')) : null,
      );
    }

    function ConfigurationsPage(props) {
      const t = useT(props.ctx);
      const state = useStore(props.store);
      const [adding, setAdding] = useState(false);
      const [query, setQuery] = useState('');
      const [saved,setSaved] = useState(null);
      const [saving,setSaving] = useState(false);
      const [editing,setEditing] = useState(null);
      useEffect(() => { if (props.store.getSnapshot().status === 'idle') void props.store.load(); }, [props.store]);

      const routes = state.providers.map((row) => row.route);
      const visible = state.providers.filter(r => [r.route, r.displayName, r.baseURL, ...r.models.map(m => m.id)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
      props = { ...props, writable: state.writable && state.status === 'ready', editing,saved,saving,setSaving,close:route=>{setEditing(null);setSaving(false);setSaved(route);},onEdit:row=>{setSaved(null);setEditing({row,revision:state.revision});} };
      if (adding) return h(AddCard, { props: { ...props, onDone: route => {setSaved(route);setQuery(''); setAdding(false);}, onCancel: () => setAdding(false) }, t, routes });
      return h('div', { style: S.page },
        h('div', { style: S.head },
          h('h2', { style: S.title }, t('title')),
          !adding ? h('span', { style: S.dim }, t('modelsCount', { n: state.providers.length })) : null,
          h('button', { style: merge(S.ghost, { marginLeft: 'auto' }), type: 'button', disabled: state.status === 'loading', onClick: () => { void props.store.load(); } }, state.status === 'loading' ? t('refreshing') : t('refresh')),
          !adding ? h('button', { style: S.primary, type: 'button', disabled: !props.writable || !!editing, onClick: () => setAdding(true) }, t('add')) : null,
          state.status === 'error' ? h('p', { style: S.error }, `${t('loadFailed')}：${state.error}`) : null,
          !props.writable ? h('p', { style: S.hint }, t('writableOff')) : null,
        ),
        state.status === 'idle' || state.status === 'loading' ? h('p', {role:'status'}, t('loading')) : state.providers.length === 0
            ? state.status !== 'error' && h('div', { style: S.empty }, t('empty'))
            : h('div', { style: S.list },
                h('input', {type:'search', disabled:!!editing, style:S.input, value:query, 'aria-label': t.lang === 'zh' ? '搜索已添加配置' : 'Search configurations', placeholder: t.lang === 'zh' ? '搜索配置名称、ID、地址或模型' : 'Search name, ID, endpoint or model', onChange:e=>setQuery(e.target.value)}),
                visible.length ? visible.map((row) => h(ProviderRow, { key: row.route, props, row, t })) : h('div', {style:S.empty, role:'status'}, t.lang === 'zh' ? '没有匹配的配置' : 'No matching configurations', h('button', {style:S.link, type:'button', onClick:()=>setQuery('')}, t.lang === 'zh' ? '清除搜索' : 'Clear search')),
              ),
      );
    }

    function FooterEntry(props) {
      const t = useT(props.ctx);
      const state = useStore(props.store);
      const [open, setOpen] = useState(false);
      useEffect(() => { if (props.store.getSnapshot().status === 'idle') void props.store.load(); }, [props.store]);
      const routes = state.providers.map((row) => row.route);
      props = {...props, writable: state.writable && state.status === 'ready'};
      if (open) return h(AddCard, { props: { ...props, onDone: () => setOpen(false), onCancel: () => setOpen(false) }, t, routes });
      return h('div',{style:S.footer},h('button',{type:'button',style:{...S.ghost,alignSelf:'flex-start'},disabled:!props.writable,onClick:()=>setOpen(true)},t.lang==='zh'?'从中国模型提供商添加':'Add from China model providers'),
        state.status==='error' && h('button',{type:'button',style:S.link,onClick:()=>props.store.load()},t('refresh')));
    }

    function NavIcon() {
      return h('svg', { viewBox: '0 0 36 36', width: 20, height: 20, 'aria-hidden': true, style: { display: 'block' } },
        [0, 120, 240].map(angle => h('path', { key: angle, fill: 'currentColor', transform: `rotate(${angle} 18 18)`, d: 'M18 4 29.25 10.5 24 13.55 18 10.1 12 13.55 6.75 10.5Z' })));
    }
    //#endregion

    return {
      inject: ['slots', 'locale', 'remote', 'remote.credentials'],
      apply(ctx) {
        const store = createStore();
        const injected = () => ({ store, ctx, writable: store.getSnapshot().writable });
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: PLUGIN_ID, order: 11,
          label: () => makeT(ctx.locale.getSnapshot().active)('nav'),
          inject: injected,
        }, ConfigurationsPage));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: PLUGIN_ID }, NavIcon));
        ctx.slots.inject('settings.models.footer', () => ctx.slots.register({
          name: 'settings.models.footer', id: PLUGIN_ID, inject: injected,
        }, FooterEntry));
      },
    };
  },
});
