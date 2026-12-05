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

/** 规范化一条模型声明；只保留 pi-ai profile 认识的字段。 */
function cleanModel(raw) {
  if (raw === null || typeof raw !== 'object') throw new Error('模型条目必须是一个对象')
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (id.length === 0) throw new Error('模型条目缺少 id')
  const model = { id }
  if (typeof raw.name === 'string' && raw.name.trim().length > 0) model.name = raw.name.trim()
  for (const key of ['contextWindow', 'maxTokens']) {
    const value = raw[key]
    if (value === undefined || value === null) continue
    if (!Number.isInteger(value) || value <= 0 || value > 10_000_000) {
      throw new Error(`模型 ${id} 的 ${key} 不是合法正整数`)
    }
    model[key] = value
  }
  if (raw.input !== undefined) {
    if (!Array.isArray(raw.input) || raw.input.length === 0) throw new Error(`模型 ${id} 的 input 必须是非空数组`)
    const allowed = new Set(['text', 'image', 'audio', 'video', 'pdf'])
    model.input = raw.input.filter((kind) => allowed.has(kind))
    if (model.input.length === 0) throw new Error(`模型 ${id} 的 input 没有受支持的类型`)
  }
  return model
}

/** 组装要写入 settings 的 provider profile。 */
function buildProfile(input) {
  const route = typeof input.route === 'string' ? input.route.trim() : ''
  if (!ROUTE_PATTERN.test(route)) throw new Error('Provider ID 需以小写字母开头，只含小写字母、数字与连字符')
  if (!isHttpUrl(input.baseURL)) throw new Error('API 地址必须是 http(s) 链接')
  const api = typeof input.api === 'string' && input.api.trim().length > 0 ? input.api.trim() : 'openai-completions'
  if (!Array.isArray(input.models) || input.models.length === 0) throw new Error('至少要有一个模型')
  if (input.models.length > MAX_MODELS) throw new Error(`模型数量不能超过 ${MAX_MODELS}`)
  const seen = new Set()
  const models = input.models.map(cleanModel).filter((model) => {
    if (seen.has(model.id)) return false
    seen.add(model.id)
    return true
  })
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
        ? profile.models.filter((model) => model !== null && typeof model === 'object' && typeof model.id === 'string').map((model) => ({
          id: model.id,
          name: typeof model.name === 'string' ? model.name : '',
          input: Array.isArray(model.input) ? model.input : [],
        }))
        : [],
      keyRef,
      keyConfigured,
    }
  }

  const readState = async () => {
    const { descriptor, providers } = readPiAiNamespace(ctx)
    const rows = await Promise.all(
      Object.entries(providers).map(([route, raw]) => describeProvider(route, raw)),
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
        path: `${BASE_PATH}/add`,
        handler: async (req, res) => {
          if (!guardRoute(req, res, 'POST')) return
          try {
            const body = await readJsonBody(req)
            const { route, profile } = buildProfile(body)
            const key = normalizeKey(body.apiKey)
            const { descriptor, providers } = readPiAiNamespace(ctx)
            if (Object.hasOwn(providers, route)) {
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
            if (!isHttpUrl(baseURL) || typeof displayName !== 'string' || !displayName.trim() || !Array.isArray(models) || !models.length || models.length > MAX_MODELS || models.some(id => typeof id !== 'string' || !id.trim())) throw new Error('请检查名称、API 地址与模型列表')
            const old = providers[route], key = normalizeKey(apiKey)
            const retained = new Map((old.models ?? []).map(m => [m.id, m]))
            const ref = old.apiKeyEnv || deriveKeyRef(route)
            if (key && !credentials) throw new Error('凭据服务不可用')
            if (key && Object.entries(providers).some(([id,p])=>id !== route && (p.apiKeyEnv || deriveKeyRef(id)) === ref)) throw new Error('此密钥引用由多个配置共用，请在原生模型页管理密钥。')
            const next = {...old, displayName:displayName.trim(), baseURL:baseURL.trim(), models:[...new Set(models.map(id=>id.trim()))].map(id=>retained.get(id) ?? {id}), ...(key ? {apiKeyEnv:ref} : {})}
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
            const profile = providers[route]
            if (profile === undefined) {
              sendJson(res, 200, { ok: true, removed: false })
              return
            }
            await ctx.settings.mutate(
              ADAPTER_NS,
              [{ op: 'unset', path: ['providers', route] }],
              descriptor.revision,
            )
            // 只清理「本页派生出来的那个引用」，宿主自己声明的密钥一律保留。
            const keyRef = typeof profile?.apiKeyEnv === 'string' && profile.apiKeyEnv.length > 0
              ? profile.apiKeyEnv
              : deriveKeyRef(route)
            if (keyRef === deriveKeyRef(route) && credentials !== undefined) {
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
