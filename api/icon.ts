/**
 * ico.example.com/api/icon?domain=github.com
 *
 * Vercel Edge Function — Google Favicon 代理
 *
 * 工作原理：
 *   1. 从查询参数取 domain（如 github.com）
 *   2. 向 Google S2 Favicon API 请求图标
 *   3. 将图片流式转发给客户端
 *   4. 设置长 Cache-Control，Vercel CDN 会在边缘节点缓存
 *      → 同一 domain 第二次请求直接由最近边缘节点响应，不再回源 Google
 *
 * 部署后访问：
 *   https://ico.example.com/api/icon?domain=github.com
 */

export const config = {
  runtime: 'edge',
}

// 图标尺寸（Google S2 支持 16 / 32 / 64）
const ICON_SIZE = 64

// 浏览器 / CDN 缓存时长（秒）
// 7 天浏览器缓存 + 30 天 CDN 缓存（stale-while-revalidate 1 天）
const CACHE_BROWSER = 60 * 60 * 24 * 7       // 7d
const CACHE_CDN     = 60 * 60 * 24 * 30      // 30d
const CACHE_SWR     = 60 * 60 * 24           // 1d（后台刷新窗口）

// 上游请求超时（毫秒）
const UPSTREAM_TIMEOUT_MS = 5000

// 允许跨域的来源（* 表示全部允许，部署后可按需收窄）
const CORS_ORIGIN = '*'

export default async function handler(req: Request): Promise<Response> {
  // ---- CORS 预检 ----
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(),
    })
  }

  // ---- 只接受 GET ----
  if (req.method !== 'GET') {
    return errorResponse(405, 'Method Not Allowed')
  }

  // ---- 解析 domain 参数 ----
  const { searchParams } = new URL(req.url)
  const rawDomain = searchParams.get('domain') ?? ''
  const domain = sanitizeDomain(rawDomain)

  if (!domain) {
    return errorResponse(400, 'Missing or invalid "domain" parameter')
  }

  // ---- 构造 Google favicon URL ----
  const upstreamUrl =
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${ICON_SIZE}`

  // ---- 带超时地请求上游 ----
  let upstreamRes: Response
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)

    upstreamRes = await fetch(upstreamUrl, {
      signal: controller.signal,
      headers: {
        // 伪装成普通浏览器请求，避免被 Google 拒绝
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
          'AppleWebKit/537.36 (KHTML, like Gecko) ' +
          'Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'image/webp,image/apng,image/*,*/*;q=0.8',
        'Referer': 'https://www.google.com/',
      },
    })
    clearTimeout(timeoutId)
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError'
    return errorResponse(
      504,
      isTimeout ? 'Upstream timeout' : 'Upstream fetch failed',
    )
  }

  // ---- 转发响应 ----
  if (!upstreamRes.ok) {
    return errorResponse(upstreamRes.status, 'Upstream error')
  }

  const contentType =
    upstreamRes.headers.get('content-type') ?? 'image/png'

  return new Response(upstreamRes.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      // 强缓存：浏览器 7 天，CDN 30 天，过期后后台 revalidate 1 天
      'Cache-Control':
        `public, max-age=${CACHE_BROWSER}, s-maxage=${CACHE_CDN}, stale-while-revalidate=${CACHE_SWR}`,
      // Vercel CDN 缓存标签，方便按需 purge
      'CDN-Cache-Control': `public, max-age=${CACHE_CDN}`,
      ...corsHeaders(),
    },
  })
}

// ---- 工具函数 ----

/** 清洗域名，只保留合法字符，防止注入 */
function sanitizeDomain(raw: string): string {
  const trimmed = raw.trim().toLowerCase()
  // 只允许字母、数字、连字符、点（hostname 合法字符集）
  if (!/^[a-z0-9.\-]+$/.test(trimmed)) return ''
  // 必须包含至少一个点（排除纯单词如 "localhost"）
  if (!trimmed.includes('.')) return ''
  // 长度限制，防止超长输入
  if (trimmed.length > 253) return ''
  return trimmed
}

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': CORS_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  }
}

function errorResponse(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(),
    },
  })
}
