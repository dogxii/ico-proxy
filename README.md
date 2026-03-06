# ico-proxy

Vercel Edge Function，将 Google S2 Favicon API 代理到国内可访问的域名。

部署后域名：`ico.example.com`

## 用法

```
https://ico.example.com/icon?domain=github.com
https://ico.example.com/api/icon?domain=github.com
```

两个路径等价（`vercel.json` 中配置了短路由 `/icon → /api/icon`）。

## 缓存策略

| 层                       | 时长  |
| ------------------------ | ----- |
| 浏览器 `max-age`         | 7 天  |
| Vercel CDN `s-maxage`    | 30 天 |
| `stale-while-revalidate` | 1 天  |

同一 domain 首次请求后，后续请求由 Vercel 边缘节点直接响应，不再回源 Google。

## 部署步骤

1. 将此目录推送到 GitHub
2. 在 [Vercel](https://vercel.com) 中导入该仓库
3. 无需任何环境变量，直接 Deploy
4. 在 Vercel 项目设置 → Domains 中绑定 `ico.example.com`
5. 在你的 DNS 服务商将 `ico.example.com` 的 CNAME 指向 `cname.vercel-dns.com`

## 接口说明

### `GET /icon?domain={hostname}`

| 参数     | 说明                                        | 示例         |
| -------- | ------------------------------------------- | ------------ |
| `domain` | 目标站点域名（仅 hostname，不含协议和路径） | `github.com` |

**成功**：返回 PNG/ICO 图片，HTTP 200  
**失败**：返回 JSON `{"error": "..."}` 及对应 HTTP 状态码
