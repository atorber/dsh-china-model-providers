/**
 * dsh-china-model-providers · Host 半。
 *
 * 这个插件不在 DSH 里新增一套模型协议栈：接入一家厂商 = 往 `llm-pi-ai` 的
 * `providers.<route>` 写一份普通 provider profile（baseURL / api / 模型表 /
 * apiKeyEnv），并把 API Key 写进 credentials。写完之后它就是「设置 → 模型」
 * 里的一张普通 pi-ai 卡片，可以继续编辑、替换密钥、拉取模型列表、删除。
 *
 * 因此 Host 只提供四个很小的 JSON 路由，目录数据在客户端：
 *   GET  /plugins/dsh-china-model-providers/state    已接入的 route 与密钥状态
 *   POST /plugins/dsh-china-model-providers/add      写入一份 profile（可选同时存密钥）
 *   POST /plugins/dsh-china-model-providers/remove   删除 route（连带派生密钥）
 *   POST /plugins/dsh-china-model-providers/discover 用给定端点拉取可用模型
 */

import z from '@deepseek-ai/schemastery'
// Snapshots can include inline request headers; hide them from settings clients.
export const Config = z.object({ parked: z.dict(z.string().role('secret')).default({}).volatile() })
const PLUGIN_ID = 'dsh-china-model-providers'
const ADAPTER_NS = 'llm-pi-ai'
const BASE_PATH = `/plugins/${PLUGIN_ID}`
const ROUTE_PATTERN = /^[a-z][a-z0-9-]{1,31}$/
const MAX_BODY_BYTES = 128 * 1024
const MAX_MODELS = 200

/** 与设置页一致的派生规则：route → 约定的大写凭据名。 */
function deriveKeyRef(route) {
  return `${route.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`
}

function sendJson(res, status, payload) {
  const text = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  })
  res.end(text)
}

/** 只接受同源请求：Host 头必须存在，带 Origin 时必须与 Host 一致。 */
function guardRoute(req, res, expectedMethod) {
  if (req.method !== expectedMethod) {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' })
    return false
  }
  const host = req.headers?.host
  if (!host || typeof host !== 'string') {
    sendJson(res, 403, { ok: false, error: 'Missing Host header' })
    return false
  }
  const origin = req.headers?.origin
  if (origin !== undefined) {
    try {
      if (new URL(origin).host !== host) {
        sendJson(res, 403, { ok: false, error: 'Origin mismatch' })
        return false
      }
    } catch {
      sendJson(res, 403, { ok: false, error: 'Invalid Origin header' })
      return false
    }
  }
  return true
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (text.length === 0) return resolve({})
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function isHttpUrl(value) {
  if (typeof value !== 'string' || value.length === 0) return false
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

const EDITABLE_MODEL_FIELDS = ['name', 'contextWindow', 'maxTokens', 'input', 'reasoningEfforts']
const EFFORTS = new Set(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])

/** Editing is a patch per row. Null unsets an override, absence preserves it. */
function modelList(rawModels, previous = [], api) {
  if (!Array.isArray(rawModels) || !rawModels.length) throw Error('至少要有一个模型')
  if (rawModels.length > MAX_MODELS) throw Error(`模型数量不能超过 ${MAX_MODELS}`)
  const originals = new Map(previous.map(m => [m.id, m])), used = new Set(), ids = new Set()
  return rawModels.map((entry, i) => {
    const raw = typeof entry === 'string' ? {id: entry} : entry
    const id = typeof raw?.id === 'string' ? raw.id.trim() : ''
    if (!id) throw Error(`第 ${i+1} 个模型缺少 ID`)
    if (ids.has(id)) throw Error(`模型 ID 重复：${id}`)
    ids.add(id)
    const source = raw.originalId ?? (typeof entry === 'string' ? id : undefined)
    if (raw.originalId !== undefined && !originals.has(source)) throw Error('原模型不存在，请刷新后重试')
    if (source !== undefined && used.has(source)) throw Error(`原模型重复：${source}`)
    used.add(source)
    const model = {...originals.get(source), id}
    for (const key of EDITABLE_MODEL_FIELDS) {
      if (!Object.hasOwn(raw,key)) continue
      const value = raw[key]
      if (value === null) { delete model[key]; continue }
      if (key === 'name') {
        if (typeof value !== 'string' || !value.trim()) throw Error(`模型 ${id} 的显示名称不能为空`)
        model.name = value.trim()
      } else if (key === 'input') {
        if (!Array.isArray(value) || !value.length || value.some(x=>x !== 'text' && x !== 'image')) throw Error(`模型 ${id} 的输入类型无效`)
        model.input = [...new Set(value)]
      } else if (key === 'reasoningEfforts') {
        if (value !== false) {
          if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).some(k=>k !== 'off')) throw Error(`模型 ${id} 至少需要一个有效推理等级`)
          for (const [level, mapped] of Object.entries(value)) {
            if (!EFFORTS.has(level) || !(level === 'off' && mapped === null || typeof mapped === 'string' && mapped.trim())) throw Error(`模型 ${id} 的推理等级或映射值无效`)
            if (api === 'google-generative-ai' && (!['minimal','low','medium','high'].includes(level) || mapped !== level)) throw Error(`模型 ${id} 的推理等级与 Gemini 协议不匹配`)
          }
        }
        model[key] = value
      } else {
        if (!Number.isSafeInteger(value) || value <= 0) throw Error(`模型 ${id} 的 ${key} 不是合法正整数`)
        model[key] = value
      }
    }
    return model
  })
}

/** 组装要写入 settings 的 provider profile。 */
function buildProfile(input) {
  const route = typeof input.route === 'string' ? input.route.trim() : ''
  if (!ROUTE_PATTERN.test(route)) throw new Error('Provider ID 需以小写字母开头，只含小写字母、数字与连字符')
  if (!isHttpUrl(input.baseURL)) throw new Error('API 地址必须是 http(s) 链接')
  const api = typeof input.api === 'string' && input.api.trim().length > 0 ? input.api.trim() : 'openai-completions'
  const models = modelList(input.models, [], api)
  const displayName = typeof input.displayName === 'string' && input.displayName.trim().length > 0
    ? input.displayName.trim()
    : route
  // pi-ai 的 profile schema 不认识自定义字段，所以目录归属不写进 profile；
  // 客户端用 displayName「厂商 · 备注」识别归属，route 由用户自由命名以支持同一厂商多实例。
  return {
    route,
    profile: {
      displayName,
      apiKeyEnv: deriveKeyRef(route),
      api,
      baseURL: input.baseURL.trim(),
      models,
    },
  }
}

function normalizeKey(value) {
  if (typeof value !== 'string') return ''
  const key = value.trim()
  if (key.length === 0) return ''
  if (!/^[\x21-\x7E]+$/.test(key)) throw new Error('API Key 只能包含可打印 ASCII 字符（不含空格）')
  return key
}

/** 读取 llm-pi-ai 当前的 provider 表与 revision。 */
function readPiAiNamespace(ctx) {
  const descriptor = ctx.settings.describe().find((row) => row.ns === ADAPTER_NS)
  if (descriptor === undefined) {
    throw new Error(`模型插件 ${ADAPTER_NS} 没有启用，无法写入提供商`)
  }
  const value = descriptor.value ?? {}
  const providers = value.providers !== null && typeof value.providers === 'object' ? value.providers : {}
  return { descriptor, providers }
}

export const inject = ['settings']

export function apply(ctx) {
  const credentials = ctx.get('credentials')
  const logger = ctx.logger
  const archive = () => ctx.settings.describe().find(d=>d.ns===PLUGIN_ID)
  const parked = () => archive()?.value?.parked ?? {}

  const describeProvider = async (route, raw) => {
    const profile = raw !== null && typeof raw === 'object' ? raw : {}
    const keyRef = typeof profile.apiKeyEnv === 'string' && profile.apiKeyEnv.length > 0
      ? profile.apiKeyEnv
      : deriveKeyRef(route)
    let keyConfigured = false
    if (credentials !== undefined && keyRef.length > 0) {
      try {
        keyConfigured = Boolean((await credentials.describe(keyRef)).configured)
      } catch {
        keyConfigured = false
      }
    }
    return {
      route,
      displayName: typeof profile.displayName === 'string' && profile.displayName.length > 0 ? profile.displayName : route,
      baseURL: typeof profile.baseURL === 'string' ? profile.baseURL : '',
      api: typeof profile.api === 'string' ? profile.api : 'openai-completions',
      models: Array.isArray(profile.models)
        ? profile.models.filter(model => typeof model?.id === 'string').map(model => Object.fromEntries(
          ['id', ...EDITABLE_MODEL_FIELDS].filter(key => model[key] != null && !(key==='input' && !model.input.length)).map(key=>[key,model[key]])
        ))
        : [],
      keyRef,
      keyConfigured,
    }
  }

  const readState = async () => {
    const { descriptor, providers } = readPiAiNamespace(ctx)
    const rows = await Promise.all(
      Object.entries({...parked(),...providers}).map(async ([route]) => {
        const enabled=Object.hasOwn(providers,route)
        return {...await describeProvider(route,enabled?providers[route]:JSON.parse(parked()[route])),enabled}
      }),
    )
    const editor = ctx.get('configEditor')
    const writable = typeof editor?.edit === 'function'
    return { ok: true, writable, revision: descriptor.revision, providers: rows }
  }

  if (typeof ctx.inject !== 'function') return
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const disposers = []
      const addRoute = (spec) => {
        disposers.push(webCtx.webServer.register(spec))
      }

      addRoute({
        kind: 'exact',
        path: `${BASE_PATH}/state`,
        auth: 'anonymous',
        handler: async (req, res) => {
          if (!guardRoute(req, res, 'GET')) return
          try {
            sendJson(res, 200, await readState())
          } catch (error) {
            sendJson(res, 500, { ok: false, error: error?.message ?? String(error) })
          }
        },
      })

      addRoute({
        kind: 'exact',
        path: `${BASE_PATH}/toggle`,
        handler: async (req,res) => {
          if (!guardRoute(req,res,'POST')) return
          try {
            const {route,enabled,revision}=await readJsonBody(req)
            if (!ROUTE_PATTERN.test(route)||typeof enabled!=='boolean') throw Error('无效的切换请求')
            const {descriptor,providers}=readPiAiNamespace(ctx), a=archive()
            if (!a) throw Error('插件配置尚未加载')
            if (revision!==descriptor.revision) throw Error('配置已变化，请刷新后重试')
            const saved=a.value.parked??{}, has=Object.hasOwn(saved,route), active=Object.hasOwn(providers,route)
            const write=(ns,op,field,value,rev)=>ctx.settings.mutate(ns,[{op,path:[field,route],...(op==='set'?{value}:{})}],rev)
            if (enabled) {
              if (!has || active) throw Error('原配置不存在或同名 ID 已启用，不会覆盖')
              await write(ADAPTER_NS,'set','providers',JSON.parse(saved[route]),revision)
              await write(PLUGIN_ID,'unset','parked',null,a.revision)
            } else {
              if (!active || Object.hasOwn(descriptor.base?.providers??{},route) || !Object.hasOwn(descriptor.user?.providers??{},route)) throw Error('仅可停用当前用户添加的模型配置')
               const profile=descriptor.user.providers[route]
               const snapshot=JSON.stringify(profile)
              if (has && saved[route]!==snapshot) throw Error('同名停用配置已存在，不会覆盖')
              if (!has) await write(PLUGIN_ID,'set','parked',snapshot,a.revision)
              await write(ADAPTER_NS,'unset','providers',null,revision)
            }
            sendJson(res,200,{ok:true})
          } catch(e) {sendJson(res,409,{ok:false,error:e?.message??'切换失败'})}
        },
      })

      addRoute({
        kind: 'exact',
        path: `${BASE_PATH}/add`,
        handler: async (req, res) => {
          if (!guardRoute(req, res, 'POST')) return
          try {
            const body = await readJsonBody(req)
            const { route, profile } = buildProfile(body)
            const key = normalizeKey(body.apiKey)
            const { descriptor, providers } = readPiAiNamespace(ctx)
            if (Object.hasOwn(providers, route) || Object.hasOwn(parked(),route)) {
              sendJson(res, 409, { ok: false, code: 'route-taken', error: `Provider ID「${route}」已经存在` })
              return
            }
            try {
              await ctx.settings.mutate(
                ADAPTER_NS,
                [{ op: 'set', path: ['providers', route], value: profile }],
                descriptor.revision,
              )
            } catch (error) {
              if (error?.code === 'SETTINGS_CONFLICT' || /changed since it was read/.test(error?.message ?? '')) {
                sendJson(res, 409, { ok: false, code: 'conflict', error: '配置刚被其它地方修改，请重试' })
                return
              }
              throw error
            }
            let keyError
            if (key.length > 0) {
              if (credentials === undefined) keyError = '这个包里没有可用的凭据服务'
              else {
                try {
                  await credentials.set(profile.apiKeyEnv, key)
                } catch (error) {
                  keyError = error?.message ?? String(error)
                }
              }
            }
            logger?.info?.(`[${PLUGIN_ID}] 已接入 ${route}${keyError ? '（密钥写入失败）' : ''}`)
            sendJson(res, 200, { ok: true, route, keyConfigured: key.length > 0 && keyError === undefined, keyError })
          } catch (error) {
            sendJson(res, 400, { ok: false, error: error?.message ?? String(error) })
          }
        },
      })

      addRoute({
        kind: 'exact',
        path: `${BASE_PATH}/update`,
        handler: async (req, res) => {
          if (!guardRoute(req, res, 'POST')) return
          try {
            const {route, revision, displayName, baseURL, models, apiKey} = await readJsonBody(req)
            const {descriptor, providers} = readPiAiNamespace(ctx)
            if (revision !== descriptor.revision || !Object.hasOwn(providers, route)) return sendJson(res, 409, {ok:false, code:'conflict', error:'配置已变化，请取消、刷新列表后重新编辑。'})
            if (!isHttpUrl(baseURL) || typeof displayName !== 'string' || !displayName.trim()) throw new Error('请检查名称与 API 地址')
            const old = providers[route], key = normalizeKey(apiKey)
            const ref = old.apiKeyEnv || deriveKeyRef(route)
            if (key && !credentials) throw new Error('凭据服务不可用')
            if (key && Object.entries(providers).some(([id,p])=>id !== route && (p.apiKeyEnv || deriveKeyRef(id)) === ref)) throw new Error('此密钥引用由多个配置共用，请在原生模型页管理密钥。')
            const next = {...old, displayName:displayName.trim(), baseURL:baseURL.trim(), models:modelList(models, old.models, old.api), ...(key ? {apiKeyEnv:ref} : {})}
            await ctx.settings.mutate(ADAPTER_NS,[{op:'set',path:['providers',route],value:next}],revision)
            if (key) {
              try { await credentials.set(ref,key) } catch { return sendJson(res, 500, {ok:false,error:'配置已保存，但新密钥未写入。请返回列表刷新后重新编辑密钥。'}) }
            }
            sendJson(res,200,{ok:true})
          } catch (e) { sendJson(res,400,{ok:false,error:e?.message ?? '保存失败'}) }
        },
      })

      addRoute({
        kind: 'exact',
        path: `${BASE_PATH}/remove`,
        handler: async (req, res) => {
          if (!guardRoute(req, res, 'POST')) return
          try {
            const body = await readJsonBody(req)
            const route = typeof body.route === 'string' ? body.route.trim() : ''
            if (!ROUTE_PATTERN.test(route)) {
              sendJson(res, 400, { ok: false, error: 'Provider ID 不合法' })
              return
            }
            const { descriptor, providers } = readPiAiNamespace(ctx)
            const a=archive(), saved=a?.value?.parked??{}, isParked=Object.hasOwn(saved,route)
            if(isParked && Object.hasOwn(providers,route)) throw Error('存在同名启用和停用配置，未删除')
            const profile = isParked ? JSON.parse(saved[route]) : providers[route]
            if (profile === undefined) {
              sendJson(res, 200, { ok: true, removed: false })
              return
            }
            await ctx.settings.mutate(
              isParked ? PLUGIN_ID : ADAPTER_NS,
              [{ op: 'unset', path: [isParked ? 'parked' : 'providers', route] }],
              isParked ? a.revision : descriptor.revision,
            )
            // 只清理「本页派生出来的那个引用」，宿主自己声明的密钥一律保留。
            const keyRef = typeof profile?.apiKeyEnv === 'string' && profile.apiKeyEnv.length > 0
              ? profile.apiKeyEnv
              : deriveKeyRef(route)
            const remaining=[...Object.entries(readPiAiNamespace(ctx).providers),...Object.entries(parked()).map(([id,json])=>[id,JSON.parse(json)])]
            if (keyRef === deriveKeyRef(route) && credentials !== undefined && !remaining.some(([id,p])=>(p.apiKeyEnv || deriveKeyRef(id))===keyRef)) {
              try {
                await credentials.unset(keyRef)
              } catch (error) {
                logger?.warn?.(`[${PLUGIN_ID}] 清理密钥 ${keyRef} 失败: ${error?.message ?? error}`)
              }
            }
            logger?.info?.(`[${PLUGIN_ID}] 已移除 ${route}`)
            sendJson(res, 200, { ok: true, removed: true })
          } catch (error) {
            if (error?.code === 'SETTINGS_CONFLICT' || /changed since it was read/.test(error?.message ?? '')) {
              sendJson(res, 409, { ok: false, code: 'conflict', error: '配置刚被其它地方修改，请重试' })
              return
            }
            sendJson(res, 400, { ok: false, error: error?.message ?? String(error) })
          }
        },
      })

      addRoute({
        kind: 'exact',
        path: `${BASE_PATH}/discover`,
        handler: async (req, res) => {
          if (!guardRoute(req, res, 'POST')) return
          try {
            const body = await readJsonBody(req)
            if (!isHttpUrl(body.baseURL)) {
              sendJson(res, 400, { ok: false, error: 'API 地址必须是 http(s) 链接' })
              return
            }
            const llm = ctx.get('llm')
            if (llm === undefined) {
              sendJson(res, 500, { ok: false, error: '当前 profile 没有挂载 llm 服务' })
              return
            }
            const key = normalizeKey(body.apiKey)
            const request = {
              ...(typeof body.provider === 'string' && body.provider.length > 0 ? { provider: body.provider } : {}),
              baseURL: body.baseURL.trim(),
              ...(typeof body.api === 'string' && body.api.length > 0 ? { api: body.api } : {}),
              ...(key.length > 0 ? { apiKey: key } : {}),
            }
            const models = await llm.discoverModels(ADAPTER_NS, request)
            sendJson(res, 200, { ok: true, models })
          } catch (error) {
            sendJson(res, 502, { ok: false, error: error?.message ?? String(error) })
          }
        },
      })

      return () => {
        for (const dispose of disposers) {
          try {
            dispose()
          } catch {}
        }
      }
    })
  })
}
