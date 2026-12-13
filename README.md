# dsh-web-search-exa（自维护）

自维护的 DeepSeek Harness Exa 搜索提供方，基于官方 `@deepseek-ai/dsh-web-search-exa@0.2.2-rc.1` 的源码 fork，适配 DSH `0.3.0-rc.1`。

## 功能

- 注册 `ctx.web` 的 `exa` 搜索 provider，供 `web_search` 使用。
- 保持官方原版的 REST 行为：`POST https://api.exa.ai/search`，从启动环境的 `EXA_API_KEY` 读取密钥。
- 每个结果取第一条非空 highlight：完整内容作为 `summary` 交给模型（由 `dsh-tool-web` 限制为 800 字），`snippet` 截断为 300 字用于展示；`publishedDate` 映射为 `publishedAt`；没有 highlight 的结果会被丢弃。
- Exa 不返回生成式答案，因此结果不包含 `content`。
- 不实现匿名 Exa MCP 兜底；不在本项目内保存密钥。

## 从 GitHub 安装

```sh
dsh plugin --profile web add git+ssh://git@github.com/nsecgo/dsh-web-search-exa.git
```

- 需要本机有访问该仓库的 GitHub SSH key；使用 HTTPS 时把 URL 换成 `git+https://github.com/nsecgo/dsh-web-search-exa.git`。
- 安装后重启 DSH；如果插件管理器没有自动启用该 bundle，在 **Plugins** 页面启用 `dsh-web-search-exa`。
- 目标机器需要在启动 DSH 的环境中设置 `EXA_API_KEY`。

## 使用

安装并启用本 bundle 后，在 DSH Web GUI 打开 **Settings → Plugins → Web search and fetch**，在 **Search** 菜单选择 **Exa**。插件本身没有独立设置页；`EXA_API_KEY` 修改后重启 DSH 生效。`web_fetch` 继续由现有的 `http` fetch provider 提供。

## 配置

| 字段 | 默认值 | 说明 |
|---|---|---|
| `apiKey` | `$EXA_API_KEY` | Exa API Key；为空或缺失时 provider 不可用。也可在 profile 的 `cordis.patch.yml` 中配置，但不建议把密钥写进文件。 |
| `baseURL` | `https://api.exa.ai` | 接口基址，自动追加 `/search`。 |
| `searchType` | `auto` | 检索模式：`auto`、`keyword` 或 `neural`。 |
| `numResults` | 未设置 | 单次检索的默认结果数；请求里的 `maxResults` 优先。 |
| `highlightsPerResult` | `1` | 每条结果请求的 highlight 句数。 |

## 包结构

- `package.json`：`dsh.bundle.patch` 指向 `cordis.patch.yml`。
- `package.json` 的 `engines.dsh` 声明支持的 DSH 版本范围（当前 `^0.3.0-rc.1`）；升级 DSH 后先核对 `dsh-web` 与 `dsh-launch-environment` 的 API 再调整该范围。
- `cordis.patch.yml`：插入 Loader 行 `id: web-search-exa`、`name: dsh-web-search-exa`。
- `lib/index.js`：插件入口，读取 `EXA_API_KEY` 并注册 provider。
- `lib/provider.js`：`ExaSearchProvider` 与结果映射。
- `src/`：基于官方 0.2.2-rc.1 的 TypeScript 源码（已同步 `ctx.effect` 生命周期修复），供维护参考（不参与运行时）。
- `locale/`、`icon.svg`：插件管理器显示元数据与图标。

维护注意：`@deepseek-ai/*` 依赖全部声明为 optional `peerDependencies`，由 DSH 运行时提供；不要改成普通 `dependencies`，否则本地 `link:` 安装会从自身目录解析失败。

## 开发

本地开发可直接修改 `lib/`（运行时入口）并在 profile 中以 `link:` 安装；`src/` 保留为 TypeScript 参考源码。发布到 GitHub 前不需要额外构建步骤。

## 上游

- 官方源码：`https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.2.2-rc.1/packages/web/web-search-exa`
- 官方 npm 包：`@deepseek-ai/dsh-web-search-exa@0.2.2-rc.1`
