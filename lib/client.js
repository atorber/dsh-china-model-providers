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
    const MINIMAX_URLS = {
      'openai-completions': 'https://api.minimax.cn/v1',
      'anthropic-messages': 'https://api.minimax.cn/anthropic',
    };
    const STEPFUN_PLAN_URLS = {
      'openai-completions': 'https://api.stepfun.com/step_plan/v1',
      'anthropic-messages': 'https://api.stepfun.com/step_plan',
    };
    // The adapter appends /models to this listing base, not the inference base.
    const STEPFUN_LIST_BASE = 'https://api.stepfun.com/v1';
    const STEPFUN_METERED_URLS = {
      'openai-completions': STEPFUN_LIST_BASE,
      'openai-responses': STEPFUN_LIST_BASE,
      'anthropic-messages': 'https://api.stepfun.com',
    };

    //#region 目录（只作为「添加」时的模板；真正生效的是已添加列表）
    const CATALOG = [
      { id: 'dashscope', name: '阿里云百炼', org: '阿里云', category: 'cloud', api: 'openai-completions', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: ['qwen-plus', 'qwen-max', 'qwen3-coder-plus', 'qwen-vl-max'], imageModels: ['qwen-vl-max'] },
      { id: 'ark', name: '火山方舟', org: '火山引擎', category: 'cloud', api: 'openai-completions', baseURL: 'https://ark.cn-beijing.volces.com/api/v3', models: ['doubao-seed-1-6-250615', 'doubao-1-5-pro-32k-250115'], imageModels: ['doubao-seed-1-6-250615'], note: '模型 ID 也可以填方舟控制台创建的推理接入点（ep-…）。' },
      { id: 'qianfan', name: '百度千帆', org: '百度智能云', category: 'cloud', api: 'openai-completions', baseURL: 'https://qianfan.baidubce.com/v2', models: ['ernie-4.5-turbo-128k', 'deepseek-v3.1'] },
      { id: 'tokenhub', name: '腾讯云 TokenHub', org: '腾讯云', category: 'cloud', api: 'openai-completions', baseURL: 'https://tokenhub.tencentmaas.com/v1', models: [] },
      { id: 'zhipu', name: '智谱 BigModel', org: '智谱 AI', category: 'vendor', api: 'openai-completions', baseURL: 'https://open.bigmodel.cn/api/paas/v4', models: ['glm-4.6', 'glm-4.5-air', 'glm-4.5v'], imageModels: ['glm-4.5v'] },
      { id: 'moonshot', name: '月之暗面 Kimi', org: 'Moonshot AI', category: 'vendor', api: 'openai-completions', baseURL: 'https://api.moonshot.cn/v1', models: ['kimi-k2-0905-preview', 'kimi-k2-turbo-preview', 'moonshot-v1-128k'] },
      { id: 'deepseek', name: 'DeepSeek 开放平台', org: '深度求索', category: 'vendor', api: 'openai-completions', baseURL: 'https://api.deepseek.com', models: ['deepseek-flash', 'deepseek-v4-pro'] },
      { id: 'minimax', name: 'MiniMax', org: '稀宇科技', category: 'vendor', api: 'openai-completions', baseURL: MINIMAX_URLS['openai-completions'], models: ['MiniMax-M2', 'abab6.5s-chat'] },
      { id: 'stepfun', name: '阶跃星辰', org: 'StepFun', category: 'vendor', api: 'openai-completions', baseURL: STEPFUN_METERED_URLS['openai-completions'], models: ['step-3', 'step-2-16k'] },
      { id: 'siliconflow', name: '硅基流动', org: 'SiliconFlow', category: 'aggregator', api: 'openai-completions', baseURL: 'https://api.siliconflow.cn/v1', models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen3-32B', 'Qwen/Qwen2.5-VL-72B-Instruct'], imageModels: ['Qwen/Qwen2.5-VL-72B-Instruct'] },
      { id: 'gongji', name: '共绩算力', org: '共绩', category: 'aggregator', api: 'openai-completions', baseURL: 'https://api.suanli.cn/v1', models: [] },
      { id: 'qiniu', name: '七牛云 AI', org: '七牛云', category: 'aggregator', api: 'openai-completions', baseURL: 'https://api.qnaigc.com/v1', models: ['deepseek-v3'] },
      { id: 'ctyun', name: '天翼云', org: '中国电信', category: 'carrier', api: 'openai-completions', baseURL: 'https://ai.ctaigw.cn/v1', models: ['deepseek-v3.1', 'qwen3-32b'], note: '不同资源池的网关可能不同，以控制台为准。' },
      { id: 'mobile-cloud', name: '移动云', org: '中国移动', category: 'carrier', api: 'openai-completions', baseURL: 'https://moma.cmecloud.cn/v1', models: [] },
      { id: 'ciyuan', name: '词元所', org: '第三方中转', category: 'relay', api: 'openai-completions', baseURL: 'https://api.cysuo.com/v1', models: [] },
      { id: 'custom', name: '自定义（OpenAI 兼容）', org: '手动填写', category: 'custom', api: 'openai-completions', baseURL: '', models: [] },
    ];
    const CATEGORY_ORDER = ['cloud', 'vendor', 'aggregator', 'carrier', 'relay', 'custom'];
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
    const CATEGORY_LABEL = { zh: { cloud: '云厂商', vendor: '模型厂商', aggregator: '聚合平台', carrier: '运营商', relay: '第三方中转', custom: '自定义' }, en: { cloud: 'Cloud', vendor: 'Model vendors', aggregator: 'Aggregators', carrier: 'Carriers', relay: 'Relays', custom: 'Custom' } };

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
      footer: { width:'100%',display:'flex',flexDirection:'column',gap:12 },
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
      const enabled=row.enabled!==false, zh=t.lang==='zh';
      const toggle=async()=>{
        setBusy(true);setFailure(undefined);
        try { await call('/toggle',{route:row.route,enabled:!enabled,revision:props.store.getSnapshot().revision});await props.store.load(); }
        catch(error){setFailure(error.message);}
        finally{setBusy(false);}
      };
      const finish = route => { setConfirming(false); setFailure(undefined); props.close(route); };
      return h('article', {style: merge(S.providerCard,active && S.providerCardOpen)},
        h('div',{style:S.head}, h('span',{style:S.name},row.displayName || row.route),
          h('code',{style:S.badge},row.route),
          h('span',{style:S.dim},`${row.models.length} ${t('modelsLabel')} · ${t('key')} ${row.keyConfigured?t('keyOn'):t('keyOff')}`),
          !active && h('button',{type:'button',style:merge(S.ghost,{marginLeft:'auto'}),disabled:confirming || busy || !enabled || !props.writable || !!props.editing,onClick:()=>props.onEdit(row)}, zh?'编辑':'Edit'),
          !active && h('button',{type:'button',style:enabled?S.danger:S.ghost,disabled:confirming || busy || !props.writable || !!props.editing || row.enabled===undefined,onClick:toggle},busy?'…':enabled?(zh?'停用':'Disable'):(zh?'启用':'Enable')),
          !active && h('button',{type:'button',style:S.danger,disabled:confirming || busy || !props.writable || !!props.editing,onClick:()=>setConfirming(true)},zh?'删除':'Delete')),
        !active && failure && h('span',{role:'alert',style:S.error},failure),
        props.saved === row.route && !active && h('span',{role:'status',style:S.hint},t.lang==='zh'?'已保存':'Saved'),
        active && h(AddCard,{key:row.route, props:{...props,writable:props.writable && !busy && !confirming,onBusyChange:props.setSaving,onDone:finish,onCancel:()=>finish()}, editing:props.editing,t,routes:[]}),
        !active && confirming && h('div', { style: {...S.actions, flexWrap: 'wrap'} },
                h('span', { style: S.error }, `${row.route} — ${t('removeConfirm')}`),
                h('button', { style: merge(S.danger, busy && S.buttonDisabled), type: 'button', disabled: busy || !props.writable || (!active && !!props.editing), onClick: () => { void remove(); } }, busy ? t('removing') : zh?'确认删除':'Confirm deletion'),
                h('button', { style: S.ghost, type: 'button', disabled: busy, onClick: () => setConfirming(false) }, t('cancel'))),
      );
    }

    /** 两步添加：step 1 选厂商（目录），step 2 填配置（目录收起为一行摘要）。 */
    function initialSelection(found, models) {
      const ids = new Set(models.filter(Boolean));
      return new Set(found.filter(m=>!ids.size || ids.has(m.id)).map(m=>m.id));
    }
    function filterSelection(found, query) {
      const needle = query.trim().toLowerCase();
      return found.filter(m=>`${m.id} ${m.name??''}`.toLowerCase().includes(needle));
    }
    function changeSelection(previous, items, on) {
      const next=new Set(previous); for(const m of items) on?next.add(m.id):next.delete(m.id); return next;
    }
    function updatedSelection(found, models, selected) {
      const listed=new Set(found.map(m=>m.id)), kept=models.filter(id=>!listed.has(id)||selected.has(id));
      const seen=new Set(kept); for(const m of found) if(selected.has(m.id)&&!seen.has(m.id)){kept.push(m.id);seen.add(m.id);} return kept;
    }
    function ModelPicker({found, models, close, apply, zh}) {
      const dialog=React.useRef(null);
      const [query,search]=useState('');
      const [selected,select]=useState(()=>initialSelection(found,models));
      useEffect(()=>{const el=dialog.current; el.showModal(); return ()=>el.close();},[]);
      const visible=filterSelection(found,query);
      const all=visible.length>0&&visible.every(m=>selected.has(m.id));
      const toggle=(items,on)=>select(previous=>changeSelection(previous,items,on));
      const next=updatedSelection(found,models,selected);
      const title=zh?'选择模型':'Select models';
      return h('dialog',{ref:dialog,'aria-label':title,onCancel:e=>{e.preventDefault();close();},style:{boxSizing:'border-box',margin:'auto',padding:'22px 24px 24px',width:'min(380px, calc(100vw - 48px))',maxHeight:'calc(100dvh - 48px)',overflowY:'auto',border:0,borderRadius:'var(--dsw-radius-panel)',boxShadow:'var(--dsw-elevation-prominent)',outline:'none','--dsh-scrollbar-thumb':'var(--dsw-alias-scrollbar-bg-l2)','--dsh-scrollbar-thumb-hover':'var(--dsw-alias-scrollbar-hover-l2)',color:'var(--dsw-alias-label-primary)',background:'var(--dsw-alias-bg-layer-2)'}},
        h('div',{style:{display:'flex',flexDirection:'column',gap:16}},h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between'}},h('h3',{style:S.title},title),h('button',{type:'button',style:{...S.link,width:28,height:28,display:'grid',placeItems:'center',color:'var(--dsw-alias-label-secondary)'},'aria-label':zh?'关闭':'Close',onClick:close},h('svg',{width:16,height:16,viewBox:'0 0 16 16','aria-hidden':true},h('path',{d:'m3.5 3.5 9 9m0-9-9 9',stroke:'currentColor',fill:'none'})))),h('p',{style:{margin:0,fontSize:14,lineHeight:'22px'}},zh?'以下是模型提供商的可用模型，勾选的模型即为模型列表。':'Select the available models to include in your list.'),
        h('div',null,h('div',{style:{display:'flex',alignItems:'center',gap:8,marginBottom:6}},h('input',{type:'search',autoFocus:true,style:{...S.input,height:32,minWidth:0,flex:1},value:query,'aria-label':zh?'搜索模型':'Search models',placeholder:zh?'搜索模型':'Search models',onChange:e=>search(e.target.value)}),h('button',{type:'button',style:{...S.link,flexShrink:0},disabled:!visible.length,onClick:()=>toggle(visible,!all)},all?(zh?'取消全选':'Deselect all'):(zh?'全选':'Select all'))),
        h('div',{style:{display:'flex',flexDirection:'column',gap:2,maxHeight:320,overflowY:'auto'}},visible.length?visible.map(m=>h('label',{key:m.id,style:{display:'flex',alignItems:'center',gap:8,padding:'6px 8px',cursor:'pointer'}},h('input',{type:'checkbox',checked:selected.has(m.id),onChange:e=>toggle([m],e.target.checked)}),h('span',{title:m.name||m.id,style:{fontFamily:'var(--ds-font-family-code)',fontSize:13,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},m.id))):h('p',{role:'status'},zh?'没有匹配的模型':'No matches'))),
        h('div',{style:S.actions},h('button',{type:'button',style:S.ghost,onClick:close},zh?'取消':'Cancel'),h('button',{type:'button',style:S.ghost,disabled:models.length>0&&!next.length,onClick:()=>apply(next)},zh?'更新列表':'Update list'))));
    }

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
      const [mode, setMode] = useState('api-key');
      const modeGroup = React.useId();
      const [protocol,setProtocol] = useState('openai-completions');
      const seq=React.useRef(0);
      const draft=(m,originalId)=>({key:++seq.current,id:m.id||'',name:m.name??'',originalId,contextWindow:m.contextWindow??'',maxTokens:m.maxTokens??'',input:m.input?.length?m.input:undefined,reasoningEfforts:m.reasoningEfforts});
      const [models, setModels] = useState(() => (row?.models??[]).map(m=>draft(m,m.id)));
      const [modelsOpen,setModelsOpen]=useState(true);
      const [expandedModel,setExpandedModel]=useState(null);
      const focusModel=React.useRef(null);
      const [refused,setRefused]=useState(false);
      const [busy, setBusy] = useState(false);
      const [fetching, setFetching] = useState(false);
      const [candidates,setCandidates]=useState(null);
      const [discoveryFailure,setDiscoveryFailure]=useState('');
      const [failure, setFailure] = useState(undefined);
      useEffect(() => { props.onBusyChange?.(busy || fetching); }, [busy, fetching, props.onBusyChange]);
      const vendor = row ? {name:row.displayName, api:row.api} : CATALOG.find((item) => item.id === vendorId);
      const step = vendor ? 2 : 1;

      // Keep plan endpoints separate from the metered API gateway. Empty means
      // the account's plan console must supply the URL; never fall back to PAYG.
      const ctPlan = {'openai-completions':'https://ai.ctaigw.cn/coding/v1', 'anthropic-messages':'https://ai.ctaigw.cn/coding'};
      const ali = !row && vendorId==='dashscope';
      const [domain,setDomain]=useState('shared'), [region,setRegion]=useState('cn-beijing'), [workspace,setWorkspace]=useState('');
      const shared={'cn-beijing':'dashscope.aliyuncs.com','ap-southeast-1':'dashscope-intl.aliyuncs.com','us-east-1':'dashscope-us.aliyuncs.com','cn-hongkong':'cn-hongkong.dashscope.aliyuncs.com'};
      const regions={shared:Object.keys(shared),workspace:[...Object.keys(shared),'ap-northeast-1','eu-central-1'],trial:['cn-beijing','ap-southeast-1','cn-hongkong']};
      const aliURL=(d,r,w,p)=>{
        if(!regions[d]?.includes(r) || (d==='workspace' && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(w))) return '';
        const host=d==='shared'?shared[r]:`${d==='trial'?'trial':w}.${r}.maas.aliyuncs.com`;
        return `https://${host}/${p==='anthropic-messages'?'apps/anthropic':'compatible-mode/v1'}`;
      };
      const changeAli=(d,r,w)=>{setDomain(d);setRegion(r);setWorkspace(w);setBaseURL(aliURL(d,r,w,protocol));setApiKey('');setFailure(undefined);};
      const mobileRegions = {huhehaote:['呼和浩特','Hohhot'],guangzhou8:['广州8','Guangzhou 8'],wuhan:['武汉','Wuhan'],zhengzhou:['郑州','Zhengzhou']};
      const mobileCodingURL = (pool, api) => `https://zhenze-${pool}.cmecloud.cn/api/coding${api==='anthropic-messages'?'':'/v1'}`;
      const planURLs = {
        minimax:{'m-plan':MINIMAX_URLS},
        stepfun:{'step-plan':STEPFUN_PLAN_URLS},
        zhipu:{coding:{'openai-completions':'https://open.bigmodel.cn/api/coding/paas/v4','anthropic-messages':'https://open.bigmodel.cn/api/anthropic','openai-responses':'https://open.bigmodel.cn/api/v1'}},
        tokenhub:{personal:{'openai-completions':'https://tokenhub.tencentmaas.com/plan/v3','anthropic-messages':'https://tokenhub.tencentmaas.com/plan/anthropic'},enterprise:{'openai-completions':'https://tokenhub.tencentmaas.com/plan/v3'}},
        ark:{'agent-personal':{base:'https://ark.cn-beijing.volces.com/api/plan'},'agent-enterprise':{base:'https://ark.cn-beijing.volces.com/api/plan/v3'},coding:{'openai-completions':'https://ark.cn-beijing.volces.com/api/coding/v3','anthropic-messages':'https://ark.cn-beijing.volces.com/api/coding'}},
        dashscope:{token:{'openai-completions':'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1','anthropic-messages':'https://token-plan.cn-beijing.maas.aliyuncs.com/apps/anthropic'},coding:{'openai-completions':'https://coding.dashscope.aliyuncs.com/v1','anthropic-messages':'https://coding.dashscope.aliyuncs.com/apps/anthropic'}},
        ctyun: {personal:ctPlan, enterprise:ctPlan},
        'mobile-cloud': {team:{'openai-completions':'https://zhenze-huhehaote.cmecloud.cn/tokenplan/v1'},coding:{
          'openai-completions':mobileCodingURL(region,'openai-completions'),
          'anthropic-messages':mobileCodingURL(region,'anthropic-messages'),
        }},
        qianfan: Object.fromEntries([['personal','personal'],['enterprise','team']].map(([type,path]) => [type, {
          'openai-completions':`https://qianfan.baidubce.com/v2/tokenplan/${path}`,
          'anthropic-messages':`https://qianfan.baidubce.com/anthropic/tokenplan/${path}`,
        }])),
      };
      const tokenPlan = !row && !!planURLs[vendorId]?.[mode];
      const planURL = (id,type,api) => planURLs[id]?.[type]?.[api] ?? planURLs[id]?.[type]?.base ?? '';
      const confirmProtocol = !!planURLs[vendorId]?.[mode]?.base;
      const meteredURLs = !row && mode==='api-key' ? {
        moonshot:{'openai-completions':'https://api.moonshot.cn/v1','openai-responses':'https://api.moonshot.cn/v1','anthropic-messages':'https://api.moonshot.cn/anthropic'},
        deepseek:{'openai-completions':'https://api.deepseek.com','anthropic-messages':'https://api.deepseek.com/anthropic'},
        minimax:MINIMAX_URLS,
        stepfun:STEPFUN_METERED_URLS,
      }[vendorId] : undefined;
      const api = tokenPlan || ali || meteredURLs ? protocol : vendor?.api;
      const modeLabel = id => id === 'api-key' ? (zh?'按量付费':'Pay as you go') : id==='m-plan'?'M Plan':id==='step-plan'?'Step Plan':id==='token'?'Token Plan':id==='team'?(zh?'Token Plan 团队版':'Token Plan Team'):id==='coding'?'Coding Plan':`${id.startsWith('agent-')?'Agent Plan':'Token Plan'} ${id.endsWith('personal') ? (zh?'个人版':'Personal') : (zh?'企业版':'Enterprise')}`;
      const pick = (item, type = 'api-key') => {
        setMode(type);
        const mobileCoding = item.id === 'mobile-cloud' && type === 'coding';
        setDomain('shared');setRegion(item.id==='tokenhub'?'guangzhou':item.id==='mobile-cloud'?'huhehaote':'cn-beijing');setWorkspace('');
        setProtocol(planURLs[item.id]?.[type]?.base ? '' : 'openai-completions');
        setVendorId(item.id);
        setExpandedModel(null);setRefused(false);
        setBaseURL(type === 'api-key' ? item.baseURL ?? '' : mobileCoding ? mobileCodingURL('huhehaote','openai-completions') : planURL(item.id,type,'openai-completions'));
        setModels(type === 'api-key' ? item.models.map(id=>draft({id,input:item.imageModels?.includes(id)?['text','image']:undefined})) : mobileCoding ? ['MiniMax-M2.5','cm-code-latest'].map(id=>draft({id})) : []);
        setDisplayName(type === 'api-key' ? item.name : `${item.name} · ${modeLabel(type)}`);
        const stem = item.id === 'custom' ? '' : type === 'api-key' ? item.id : `${item.id}-${type}`;
        let suggested = stem;
        for (let n = 2; suggested && routes.includes(suggested); n++) suggested = `${stem}-${n}`;
        setRoute(suggested);
        setApiKey('');
        setFailure(undefined);
        setDiscoveryFailure('');
      };
      const changeVendor = () => { setVendorId(''); setFailure(undefined); };

      const routeTaken = !row && !pendingKeyRoute && routes.includes(route.trim());
      const routeInvalid = !row && route.length > 0 && !ROUTE_PATTERN.test(route);
      const baseInvalid = baseURL.trim().length === 0 || !/^https?:\/\//i.test(baseURL.trim());
      const canSave = vendor !== undefined && !!api && route.length > 0 && !routeTaken && !routeInvalid && !baseInvalid && models.length > 0 && props.writable && !busy && !fetching && (!row || Boolean(displayName.trim()));
      const discoveryKey = apiKey.trim();
      // The adapter can use stored headers or a public listing even when no
      // separate API key is shown as configured. Never reuse auth for a draft URL.
      const savedDiscoveryRoute = row && row.baseURL.trim() === baseURL.trim() ? row.route : undefined;
      const canDiscover = Boolean(api && !baseInvalid && !busy && !fetching && (discoveryKey || savedDiscoveryRoute));
      const discoveryHint = row && !busy && !fetching && !canDiscover && !baseInvalid && !discoveryKey && !savedDiscoveryRoute
        ? (zh?'API 地址已修改。请输入新地址对应的 API 密钥，或恢复原地址后重试。':'The API address changed. Enter a key for the new address or restore the original address.') : '';

      const addModel=()=>{const m=draft({});setModels(current=>[...current,m]);setModelsOpen(true);setExpandedModel(m.key);};
      const updateModel=(key,patch)=>setModels(current=>current.map(m=>m.key===key?{...m,...patch}:m));
      const caps=['contextWindow','maxTokens'];
      const capacity=value=>{const match=/^(\d+(?:\.\d+)?)\s*([km]?)$/i.exec(String(value).trim());if(!match)return NaN;return Number(match[1])*({k:1000,m:1000000}[match[2].toLowerCase()]??1);};
      const levelsOnly=api==='google-generative-ai';
      const levels=levelsOnly?['minimal','low','medium','high']:['off','minimal','low','medium','high','xhigh','max'];
      const modelIssue=m=>{
        if(!m.id.trim())return zh?'请输入模型 ID。':'Enter a model ID.';
        if(models.some(x=>x.key!==m.key&&x.id.trim()===m.id.trim()))return zh?'模型 ID 不能重复。':'Model IDs must be unique.';
        if(caps.some(k=>String(m[k]).trim()&&(!Number.isSafeInteger(capacity(m[k]))||capacity(m[k])<=0)))return zh?'容量须为正整数，可使用 K 或 M。':'Enter a positive token count (K or M allowed).';
        if(m.reasoningEfforts && (!Object.keys(m.reasoningEfforts).some(k=>k!=='off')||Object.entries(m.reasoningEfforts).some(([k,v])=>levelsOnly&&(!levels.includes(k)||v!==k)||!(k==='off'&&v===null)&&!(typeof v==='string'&&v.trim()))))return zh?'请检查推理等级及对应的 API 值。':'Check reasoning levels and API values.';
        return '';
      };
      const wireModel=m=>{const result={id:m.id.trim()},original=m.originalId&&row?.models.find(o=>o.id===m.originalId);if(original)result.originalId=m.originalId;
        for(const [k,v] of Object.entries({name:m.name.trim()||undefined,...Object.fromEntries(caps.map(k=>[k,String(m[k]).trim()?capacity(m[k]):undefined])),input:m.input,reasoningEfforts:m.reasoningEfforts})){
          if(v!==undefined)result[k]=v;else if(original&&original[k]!=null)result[k]=null;
        }return result;};
      const modelIds=models.map(m=>m.id.trim()).filter(Boolean);
      const applyCandidates=ids=>{const chosen=new Set(ids);const keep=models.filter(m=>!m.id.trim()||chosen.has(m.id.trim()));const present=new Set(keep.map(m=>m.id.trim()));
        setModels([...keep,...candidates.filter(m=>chosen.has(m.id)&&!present.has(m.id)).map(m=>draft({...m,input:m.inputModalities??m.input}))]);setCandidates(null);};

      const fetchModels = async () => {
        if (!canDiscover) return;
        setFetching(true); setDiscoveryFailure('');
        try {
          const inferenceBase = baseURL.trim();
          const stepfun = [...Object.values(STEPFUN_PLAN_URLS), ...Object.values(STEPFUN_METERED_URLS)].includes(inferenceBase.replace(/\/+$/, ''));
          const found = await store.discover({
            baseURL: stepfun ? STEPFUN_LIST_BASE : inferenceBase,
            api: stepfun ? 'openai-completions' : api,
            ...(discoveryKey ? {apiKey: discoveryKey} : {provider: savedDiscoveryRoute}),
          });
          const unique=[...new Map(found.filter(m=>typeof m?.id==='string' && m.id.trim()).map(m=>[m.id,m])).values()];
          if (!unique.length) { setDiscoveryFailure(zh?'接口未返回可用模型，可手动添加模型 ID。':'No models returned. Add a model ID manually.'); return; }
          setCandidates(unique);
        } catch (error) { setDiscoveryFailure(error?.message ?? String(error)); }
        finally { setFetching(false); }
      };

      const save = async () => {
        if (!canSave || pendingKeyRoute) return;
        const invalid=models.find(m=>modelIssue(m));if(invalid){const invalidCap=caps.find(k=>String(invalid[k]).trim()&&!(Number.isSafeInteger(capacity(invalid[k]))&&capacity(invalid[k])>0));focusModel.current={key:invalid.key,field:invalidCap??'id'};setRefused(true);setModelsOpen(true);setExpandedModel(invalid.key);setModels(current=>[...current]);return;}
        setBusy(true); setFailure(undefined);
        try {
          if (row) {
            await call('/update',{route:row.route,revision:editing.revision,displayName:displayName.trim(),baseURL:baseURL.trim(),models:models.map(wireModel),...(apiKey.trim()?{apiKey:apiKey.trim()}:{})});
            await store.load();
          } else {
            const result = await store.add({
            route: route.trim(),
            displayName: displayName.trim() || vendor.name,
            api,
            baseURL: baseURL.trim(),
            models: models.map(wireModel),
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
          !row && h(Field, {label:zh?'计费类型':'Billing type', hint:mode==='api-key'?undefined:zh?'使用该套餐的专属地址、密钥和模型 ID。':'Use the endpoint, key and models for this plan.'},
            planURLs[vendor.id] ? h('div',{role:'radiogroup','aria-label':zh?'计费类型':'Billing type',style:{display:'inline-flex',alignSelf:'flex-start',flexWrap:'wrap',gap:2,padding:3,borderRadius:'var(--dsw-radius-md)',background:'var(--dsw-alias-bg-module-platform)',border:'1px solid var(--dsw-alias-settings-card-stroke)'}},
              ['api-key',...Object.keys(planURLs[vendor.id])].map(id=>h('label',{key:id,style:{...S.ghost,display:'inline-flex',alignItems:'center',gap:5,padding:'4px 10px',background:mode===id?'var(--dsw-alias-settings-card-fill)':'transparent',borderColor:mode===id?'var(--dsw-alias-settings-card-stroke)':'transparent',fontWeight:mode===id?600:400}},
                h('input',{type:'radio',name:modeGroup,value:id,checked:mode===id,disabled:busy||fetching,style:{margin:0,accentColor:'var(--dsw-alias-label-primary)'},onChange:()=>pick(vendor,id)}),modeLabel(id)))) : h('span',{style:S.label},modeLabel('api-key'))),
          ali && h('p',{style:S.hint},tokenPlan?(zh?'仅限北京地域的交互式 AI 工具，不能用于后端服务。请使用本套餐专属 API Key。':'Beijing only. Interactive AI tools only, not backend services. Use a key for this plan.'):(zh?'API Key 不能跨地域或计费方案使用。生产环境推荐业务空间专属域名；试用域名限流较低。':'Match the key to its region and billing plan. Use a workspace endpoint for production; trial endpoints have lower limits.')),
          !row && vendorId==='tokenhub' && mode!=='personal' && h(Field,{label:zh?'地域':'Region',hint:mode==='api-key'?(zh?`资源调度范围：${region==='singapore'?'全球':'中国大陆'}`:`Resource scheduling: ${region==='singapore'?'global':'mainland China'}`):undefined},h('select',{style:S.input,value:region,disabled:busy||fetching,onChange:e=>{const r=e.target.value;setRegion(r);setBaseURL(`https://tokenhub${r==='singapore'?'-intl':''}.tencentmaas.com${mode==='enterprise'?'/plan/v3':'/v1'}`);setApiKey('');setFailure(undefined);}},h('option',{value:'guangzhou'},zh?'广州':'Guangzhou'),h('option',{value:'singapore'},zh?'新加坡':'Singapore'))),
          ali && !tokenPlan && h(Fragment,null,
            h('div',{style:S.twoCol},h('label',{style:S.field},zh?'域名类型':'Endpoint type',h('select',{style:S.input,value:domain,disabled:busy||fetching,onChange:e=>{const d=e.target.value;changeAli(d,regions[d].includes(region)?region:'cn-beijing',workspace);}},Object.entries({shared:'DashScope',workspace:zh?'业务空间专属':'Workspace',trial:zh?'试用':'Trial'}).map(([v,n])=>h('option',{key:v,value:v},n)))),
            h('label',{style:S.field},zh?'地域':'Region',h('select',{style:S.input,value:region,disabled:busy||fetching,onChange:e=>changeAli(domain,e.target.value,workspace)},regions[domain].map(v=>h('option',{key:v,value:v},zh?({'cn-beijing':'华北2（北京）','ap-southeast-1':'新加坡','ap-northeast-1':'日本（东京）','eu-central-1':'德国（法兰克福）','us-east-1':'美国（弗吉尼亚）','cn-hongkong':'中国香港'})[v]:v))))),
            domain==='workspace' && h('label',{style:S.field},'Workspace ID',h('input',{style:S.input,value:workspace,disabled:busy||fetching,onChange:e=>changeAli(domain,region,e.target.value.trim())}))),
          !row && vendorId==='mobile-cloud' && mode==='coding' && h(Field,{label:zh?'资源池':'Resource pool'},
            h('select',{style:S.input,'aria-label':zh?'资源池':'Resource pool',value:region,disabled:busy||fetching,onChange:e=>{const pool=e.target.value;setRegion(pool);setBaseURL(mobileCodingURL(pool,protocol));setApiKey('');setFailure(undefined);}},
              Object.entries(mobileRegions).map(([id,labels])=>h('option',{key:id,value:id},labels[zh?0:1])))),
          (tokenPlan || ali || meteredURLs) && !(vendorId==='tokenhub' && mode==='enterprise') && !(vendorId==='mobile-cloud' && mode==='team') && h(Field,{label:zh?'API 协议':'API protocol'},h('select',{style:S.input,'aria-label':zh?'API 协议':'API protocol',value:protocol,disabled:busy||fetching,onChange:e=>{const next=e.target.value;setProtocol(next);setBaseURL(meteredURLs?meteredURLs[next]:tokenPlan?planURL(vendorId,mode,next):aliURL(domain,region,workspace,next));setFailure(undefined);}},confirmProtocol && h('option',{value:'',disabled:true},zh?'按套餐控制台说明选择协议':'Select the protocol specified by your plan'),h('option',{value:'openai-completions'},'OpenAI Chat Completions'),h('option',{value:'anthropic-messages'},'Anthropic Messages'),(meteredURLs?.['openai-responses'] || planURLs[vendorId]?.[mode]?.['openai-responses']) && h('option',{value:'openai-responses'},'OpenAI Responses'))),
          h('div', { style: S.twoCol },
            h(Field, { label: 'Provider ID', error: routeTaken ? t('routeTaken') : routeInvalid ? t('routeInvalid') : undefined, hint: row || routeTaken || routeInvalid ? undefined : t('routeHint') },
              h('input', { style: { ...S.input, ...S.mono }, 'aria-label':'Provider ID', value: route, readOnly:!!row, spellCheck: false, placeholder: t('routePlaceholder'), autoFocus: !row, onChange: (event) => setRoute(event.target.value) })),
            h(Field, { label: t('displayName') },
              h('input', { style: S.input, value: displayName, placeholder: vendor.name, onChange: (event) => setDisplayName(event.target.value) })),
          ),
          h(Field, { label: t('baseURL'), error: baseInvalid ? t('baseURLRequired') : undefined, hint: baseInvalid ? undefined : tokenPlan ? (zh?'仅填写根地址，不追加接口路径。':'Use the base URL without the operation path.') : (vendor.note ?? t('baseURLHint')) },
            h('input', { style: { ...S.input, ...S.mono }, value: baseURL, disabled: fetching, spellCheck: false, placeholder: t('baseURLPlaceholder'), onChange: (event) => {setBaseURL(event.target.value);setDiscoveryFailure('');} })),
          h(Field, { label: t('key'), hint: row ? (zh?'填写新密钥可直接获取模型；留空保留现有密钥。':'Enter a new key to fetch models, or leave blank to keep the current key.') : (zh?'填写密钥后即可获取模型，无需先保存。也可稍后填写。':'Enter a key to fetch models before saving. You can also add it later.') },
            h('input', { style: { ...S.input, ...S.mono }, 'aria-label': t('key'), value: apiKey, disabled: fetching, type: 'password', autoComplete: 'new-password', spellCheck: false, placeholder: t('keyPlaceholder'), onChange: (event) => {setApiKey(event.target.value);setDiscoveryFailure('');} })),
          h('div', { style: S.field },
            h('div', { style: S.modelHead },
              h('button', { type:'button', style:{display:'inline-flex',alignItems:'center',gap:2,marginLeft:-4,padding:'2px 2px 2px 4px',border:0,borderRadius:'var(--dsw-radius-sm)',background:'transparent',color:'var(--dsw-alias-label-primary)',font:'inherit',fontSize:13,lineHeight:'20px',fontWeight:500,cursor:'pointer'}, 'aria-expanded':modelsOpen, onClick:()=>setModelsOpen(open=>!open) }, t('modelsLabel'), h('svg',{width:16,height:16,viewBox:'0 0 16 16','aria-hidden':true,style:{display:'block',flexShrink:0}},h('path',{d:modelsOpen?'M4 6l4 4 4-4':'m6 4 4 4-4 4',fill:'none',stroke:'currentColor',strokeWidth:1.3,strokeLinecap:'round',strokeLinejoin:'round'}))),
              h('span', { style: S.dim }, t('modelsCount', { n: models.length })),
              h('button', { style: merge(S.ghost, { marginLeft: 'auto' }), type: 'button', disabled: !canDiscover, onClick: () => { void fetchModels(); } }, fetching ? t('fetching') : t('fetchModels')),
              candidates && h(ModelPicker,{found:candidates,models:modelIds,zh,close:()=>setCandidates(null),apply:applyCandidates}),
            ),
            discoveryFailure && h('p',{role:'alert',style:S.error},discoveryFailure),
            discoveryHint && h('p',{style:S.hint},discoveryHint),
            modelsOpen && h(Fragment,null,h('style',null,`
              .cn-model-head{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 28px 28px;gap:6px;align-items:center}
              .cn-model-fields{grid-column:1/3;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 6px;padding:8px 0 6px}
              .cn-model-summary{grid-column:span 2}
              .cn-model-name-label{display:none}
              @container cn-model-row (max-width:440px){.cn-model-name-label{display:block}}
              @container cn-model-row (max-width:440px){.cn-model-summary-name{display:none}.cn-model-head{grid-template-columns:minmax(0,1fr) 28px 28px}.cn-model-summary{grid-column:1}.cn-model-name{grid-column:1/-1;grid-row:2}.cn-model-fields{grid-column:1/-1}}
              @media(hover:hover){.cn-model-entry:has(.cn-model-summary:hover){background:var(--dsw-alias-interactive-bg-hover)}}`),h('div',{style:{display:'flex',flexDirection:'column',gap:12}},models.map((m,index)=>{
              const {id,name,key}=m,open=expandedModel===key,disabled=!props.writable||busy||fetching;
              const patch=values=>updateModel(key,values), issue=refused?modelIssue(m):'';
              const input=(k,label,options={})=>h('input',{style:{...S.input,height:32,boxSizing:'border-box',width:'100%',minWidth:0},disabled,spellCheck:false,'aria-label':`${label} ${index+1}`,placeholder:label,value:m[k],onChange:e=>patch({[k]:e.target.value}),ref:el=>{if(el&&focusModel.current?.key===key&&focusModel.current.field===k){focusModel.current=null;el.focus();}},...options});
              const currentInput=m.input??['text'];const entries=Object.entries(m.reasoningEfforts||{});
              const setEntries=pairs=>patch({reasoningEfforts:Object.fromEntries(pairs)});
              const left=levels.filter(level=>!entries.some(([x])=>level===x));
              const modelLabel=zh?'模型 ID':'Model ID', nameLabel=t('displayName');
              const iconButton={...S.link,width:28,height:28,padding:0,border:0,borderRadius:'var(--dsw-radius-sm)',color:'var(--dsw-alias-label-tertiary)',display:'inline-flex',alignItems:'center',justifyContent:'center'};
              const clipped={minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'};
              const toggle=()=>setExpandedModel(open?null:key);
              return h('div',{key,className:'cn-model-entry',style:{container:'cn-model-row / inline-size',minWidth:0,padding:'6px 6px 6px 12px',border:`0.5px solid var(${issue?'--dsw-alias-state-error-primary':'--dsw-alias-border-l4'})`,borderRadius:'var(--dsw-radius-lg)'}},h('div',{className:'cn-model-head'},
                open?h(Fragment,null,input('id',modelLabel,{autoFocus:!id,'aria-invalid':Boolean(issue&&(!id.trim()||models.some(x=>x.key!==key&&x.id.trim()===id.trim())))}),h('label',{className:'cn-model-name',style:{minWidth:0}},h('span',{className:'cn-model-name-label',style:S.hint},nameLabel),input('name',nameLabel))):
                h('button',{type:'button',className:'cn-model-summary','aria-expanded':open,onClick:toggle,style:{display:'flex',alignItems:'center',minWidth:0,minHeight:32,padding:'0 0 0 10px',gap:8,textAlign:'start',border:0,background:'transparent',font:'inherit',cursor:'pointer'}},
                  h('span',{title:id,style:{...clipped,fontSize:14,lineHeight:'22px',color:'var(--dsw-alias-label-primary)'}},id||modelLabel),name&&h('span',{className:'cn-model-summary-name',title:name,style:{...clipped,fontSize:13,lineHeight:'20px',color:'var(--dsw-alias-label-secondary)'}},name)),
                h('button',{type:'button',style:iconButton,'aria-expanded':open,'aria-label':`${zh?(open?'收起':'展开'):(open?'Collapse':'Expand')} ${id}`,onClick:toggle},h('svg',{width:16,height:16,viewBox:'0 0 16 16','aria-hidden':true,style:{transform:open?'rotate(90deg)':undefined}},h('path',{d:'m6 4 4 4-4 4',stroke:'currentColor',strokeWidth:1.3,strokeLinecap:'round',strokeLinejoin:'round',fill:'none'}))),
                h('button',{type:'button',style:iconButton,'aria-label':`${t('remove')} ${id||index+1}`,title:t('remove'),disabled,onClick:()=>setModels(cur=>cur.filter(x=>x.key!==key))},
                  h('svg',{width:14,height:14,viewBox:'0 0 20 20','aria-hidden':true},h('path',{d:'M3 5.5h14M7 5.5V3h6v2.5M5 6l.8 11h8.4L15 6M8.5 8v6m3-6v6',fill:'none',stroke:'currentColor',strokeWidth:1.4,strokeLinejoin:'round'}))),
                open&&h('div',{className:'cn-model-fields'},
                  caps.map((k,i)=>{const label=(zh?['上下文窗口','最大输出 token 数']:['Context window','Max output tokens'])[i];return h('label',{key:k,style:S.field},h('span',{style:S.hint},label),input(k,label,{placeholder:i?'128K':'1M'}));}),
                  h('div',{style:{...S.field,gridColumn:'1/-1'}},h('span',{style:S.hint},zh?'输入类型':'Input types'),h('div',{style:S.inputRow},['text','image'].map((v,i)=>h('label',{key:v},h('input',{type:'checkbox',checked:currentInput.includes(v),disabled:disabled||(currentInput.length===1&&currentInput.includes(v)),onChange:e=>patch({input:e.target.checked?[...currentInput,v]:currentInput.filter(x=>x!==v)})}),(zh?['文本','图片']:['Text','Image'])[i])))),
                  h('div',{style:{gridColumn:'1/-1',display:'flex',alignItems:'center',justifyContent:'space-between'}},h('span',{style:S.hint},zh?'推理等级':'Reasoning levels'),h('button',{type:'button',role:'switch','aria-checked':!!m.reasoningEfforts,'aria-label':zh?'推理等级':'Reasoning levels',disabled,onClick:()=>patch({reasoningEfforts:m.reasoningEfforts?undefined:Object.fromEntries(levels.filter(k=>['off','low','medium','high'].includes(k)).map(k=>[k,k==='off'?null:k]))}),style:{width:28,height:16,display:'flex',alignItems:'center',justifyContent:m.reasoningEfforts?'flex-end':'flex-start',padding:2,background:m.reasoningEfforts?'var(--dsw-alias-label-primary)':'var(--dsw-alias-border-l3)',border:0,borderRadius:8}},h('span',{style:{width:12,height:12,borderRadius:'50%',background:'var(--dsw-alias-settings-card-fill)'}}))),
                  m.reasoningEfforts&&h('div',{style:{gridColumn:'1/-1',display:'grid',gap:6}},entries.map(([level,wire],at)=>h('div',{key:level,style:{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(0,1fr) auto',gap:6}},
                    h('select',{style:S.input,value:level,disabled,'aria-label':zh?'等级':'Level',onChange:e=>{const to=e.target.value;setEntries(entries.map((x,n)=>n===at?[to,to==='off'?null:(!levelsOnly&&level!=='off'&&wire&&wire!==level?wire:to)]:x));}},[level,...left].map(k=>h('option',{key:k,value:k},k))),
                    h('input',{style:S.input,value:wire??'',disabled:disabled||level==='off'||levelsOnly,'aria-label':zh?'API 值':'API value',onChange:e=>setEntries(entries.map((x,n)=>n===at?[level,e.target.value]:x)),onBlur:()=>{if(level!=='off'&&!wire?.trim())setEntries(entries.map((x,n)=>n===at?[level,level]:x));}}),
                    h('button',{type:'button',style:S.link,disabled,'aria-label':`${t('remove')} ${level}`,onClick:()=>setEntries(entries.filter((x,n)=>n!==at))},'×'))),
                    left.length>0&&h('button',{type:'button',style:{...S.ghost,justifySelf:'start'},disabled,onClick:()=>setEntries([...entries,[left[0],left[0]==='off'?null:left[0]]])},zh?'＋ 添加等级':'+ Add level')),
                  issue&&h('p',{role:'alert',style:{...S.error,gridColumn:'1/-1'}},issue))));
            })),
             h('button',{type:'button',style:{...S.ghost,alignSelf:'flex-start'},disabled:busy||fetching||!props.writable,onClick:addModel},zh?'＋ 添加模型':'+ Add model'),
            models.length === 0 ? h('p', { style: S.hint }, t('modelsHint')) : null),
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
      return h('div', { style: S.page },
        h('div', { style: S.head },
          h('h2', { style: S.title }, t('title')),
          !adding ? h('span', { style: S.dim }, t('modelsCount', { n: state.providers.length })) : null,
          h('button', { style: merge(S.ghost, { marginLeft: 'auto' }), type: 'button', disabled: state.status === 'loading', onClick: () => { void props.store.load(); } }, state.status === 'loading' ? t('refreshing') : t('refresh')),
          state.status === 'error' ? h('p', { style: S.error }, `${t('loadFailed')}：${state.error}`) : null,
          !props.writable ? h('p', { style: S.hint }, t('writableOff')) : null,
        ),
        state.status === 'idle' || state.status === 'loading' ? h('p', {role:'status'}, t('loading')) : state.providers.length === 0
            ? state.status !== 'error' && h('div', { style: S.empty }, t('empty'))
            : h('div', { style: S.list },
                h('input', {type:'search', disabled:!!editing, style:S.input, value:query, 'aria-label': t.lang === 'zh' ? '搜索已添加配置' : 'Search configurations', placeholder: t.lang === 'zh' ? '搜索配置名称、ID、地址或模型' : 'Search name, ID, endpoint or model', onChange:e=>setQuery(e.target.value)}),
                 visible.length ? visible.map((row) => h(ProviderRow, { key: row.route, props:adding?{...props,writable:false}:props, row, t })) : h('div', {style:S.empty, role:'status'}, t.lang === 'zh' ? '没有匹配的配置' : 'No matching configurations', h('button', {style:S.link, type:'button', onClick:()=>setQuery('')}, t.lang === 'zh' ? '清除搜索' : 'Clear search')),
               ),
        adding ? h(AddCard,{props:{...props,onDone:route=>{setSaved(route);setQuery('');setAdding(false);},onCancel:()=>setAdding(false)},t,routes}) : h(AddEntryButton,{label:t('add'),disabled:!props.writable || !!editing,onClick:()=>setAdding(true)}),
      );
    }

    function AddEntryButton({label,disabled,onClick}) {
      return h('button',{type:'button',style:{...S.ghost,width:'100%',height:44,gap:6,border:'1px dashed var(--dsw-alias-border-l3)',borderRadius:'var(--dsw-radius-xl)'},disabled,onClick},h('svg',{'aria-hidden':true,width:16,height:16,viewBox:'0 0 16 16'},h('path',{d:'M8 2.5v11M2.5 8h11',stroke:'currentColor',fill:'none'})),label);
    }
    function FooterEntry(props) {
      const t = useT(props.ctx);
      const state = useStore(props.store);
      const [open, setOpen] = useState(false);
      useEffect(() => { if (props.store.getSnapshot().status === 'idle') void props.store.load(); }, [props.store]);
      const routes = state.providers.map((row) => row.route);
      props = {...props, writable: state.writable && state.status === 'ready'};
      if (open) return h(AddCard, { props: { ...props, onDone: () => setOpen(false), onCancel: () => setOpen(false) }, t, routes });
      return h('div',{style:S.footer},h(AddEntryButton,{disabled:!props.writable,onClick:()=>setOpen(true),label:t('footerAdd')}),
        state.status==='error' && h('button',{type:'button',style:S.link,onClick:()=>props.store.load()},t('refresh')));
    }

    function NavIcon({ size = 16 }) {
      // Crop the original 20px canvas by 2px on each edge without shrinking the glyph.
      return h('svg', { viewBox: '3.6 3.6 28.8 28.8', width: size, height: size, 'aria-hidden': true, style: { display: 'block', flexShrink: 0 } },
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
