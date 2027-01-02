# 会话文件墙 / Chat File Wall (`agy-powertools-mods-chat-images`)

[中文说明](#中文说明) | [English](#english)

---

## 中文说明

[Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) 社区伴生插件，汇总当前 Antigravity 会话中的所有资源文件——包括 **图片**、**音视频**（`.mp4` / `.webm` / `.mp3` / `.wav` 等）、**安装包/压缩包**（`.exe` / `.apk` / `.apks` / `.msi` / `.zip` / `.7z` 等）、**代码/逆向与工程文件**（含 `.smali` / `.patch` / `.pem` / `Dockerfile` / `Makefile` 等）及 **文档**（含 `.wps` / `.et` / `.srt` 等），免去在长对话中反复向上翻找。

### 主要功能

- **顶栏悬浮文件墙（`Alt+I`）与侧栏原生面板（Aux Pane）**：两处入口功能完整对齐，均支持分类标签、多维筛选（来源 / 格式 / 目录 / 时间 / 大小 / 仅可预览）、增强搜索（路径匹配、空格 AND、`-排除`、`*.ext`）、6 向排序、可移除筛选标签、`/` 快捷聚焦与中英文一键切换。
- **全类型自动归类与精确排序**：整合当前会话本地目录（`.user_uploaded`、产物目录、`scratch/` 一级文件）与 `transcript.jsonl` 引用的本地文件，引用资源优先按会话出现时间排序，会话下拉显示可读标题摘要。
- **安全图文、音视频与源码预览**：
  - **图片**：站内全屏灯箱预览，支持放大缩放与 `←`/`→` 切换。
  - **音视频**：支持 HTTP Range 断点续播，点击「播放」直接在弹窗内预览视频或音频。
  - **代码 / 文本**：弹窗带行号与文件内关键字高亮过滤，自动拦截含 `\0` 的二进制文件并安全对齐 UTF-8 截断边界，支持一键复制正文与完整路径。
  - **安装包 / 二进制**：展示浅/深色自适应高对比徽标与目录位置，点击「位置 / 文件夹」在系统文件管理器中直接高亮定位（不自动执行二进制）。
- **消息快速定位**：点击「定位」匹配对话中的图片、文件链接或文本路径片段，平滑滚动并闪烁高亮原消息。

### 安装方法

#### 方式一：免 Git 一键从 Release Zip 安装（推荐给普通用户）

```powershell
# Windows PowerShell（自动下载最新版 Zip 安装，无需 Git）
$rel = Invoke-RestMethod 'https://api.github.com/repos/cccccczyi/agy-powertools-mods-chat-images/releases/latest'
$zip = ($rel.assets | Where-Object name -like '*.zip' | Where-Object name -notlike '*.sha256' | Select-Object -First 1).browser_download_url
$tmp = Join-Path $env:TEMP "ptmod-ci-$PID"; New-Item -ItemType Directory -Force -Path $tmp | Out-Null
Invoke-WebRequest $zip -OutFile "$tmp\pkg.zip"; Expand-Archive "$tmp\pkg.zip" "$tmp\ext" -Force
$dir = (Get-ChildItem "$tmp\ext" -Directory | Select-Object -First 1).FullName
powershell -NoProfile -ExecutionPolicy Bypass -File "$dir\install.ps1"
Remove-Item $tmp -Recurse -Force
```

```bash
# macOS / Linux（无需 Git，依赖 curl + unzip + python3）
TMP_DIR="$(mktemp -d)"
ZIP_URL="$(curl -fsSL https://api.github.com/repos/cccccczyi/agy-powertools-mods-chat-images/releases/latest | python3 -c "import sys,json;a=json.load(sys.stdin)['assets'];print([x['browser_download_url'] for x in a if x['name'].endswith('.zip')][0])")"
curl -fsSL "$ZIP_URL" -o "$TMP_DIR/pkg.zip" && unzip -q "$TMP_DIR/pkg.zip" -d "$TMP_DIR/ext"
sh "$TMP_DIR"/ext/*/install.sh && rm -rf "$TMP_DIR"
```

#### 方式二：Git 克隆安装

```powershell
# Windows PowerShell
git clone https://github.com/cccccczyi/agy-powertools-mods-chat-images.git
cd agy-powertools-mods-chat-images
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```bash
# macOS / Linux
git clone https://github.com/cccccczyi/agy-powertools-mods-chat-images.git
cd agy-powertools-mods-chat-images
sh ./install.sh
```

#### 方式三：通过 `agy` CLI 安装

```bash
agy plugin install https://github.com/cccccczyi/agy-powertools-mods-chat-images
```

> 提示：顶栏悬浮文件墙通过本地调试接口挂载，请确保客户端以 `--remote-debugging-port=0` 启动（`agy-powertools` 默认已自动配置）。

### 运行范围与安全说明

- **本地读取范围**：仅以只读方式扫描 `~/.gemini/antigravity/brain/<conversationId>/` 及其 `transcript.jsonl` 中明确引用的本地文件，并读取 `%APPDATA%/Antigravity/DevToolsActivePort`（或 macOS/Linux 对应目录）用于向本地对话页注入界面。
- **权限与进程隔离**：全部接口监听 `127.0.0.1` 随机端口并校验随会话令牌及来源；`/api/file` 附加沙箱 CSP 响应头；不修改 `app.asar` 与 `agy-powertools/` 本体目录；前端零 `innerHTML` / `eval`。
- **外部网络请求**：**零外部网络请求**。
- **持久化数据**：仅在 `~/.gemini/antigravity/plugin_data/agy-powertools-mods-chat-images/` 写入 `sidecar.pid` 用于单实例接管，退出时自动清理。

### 卸载方式

- 在 Antigravity **Customizations > Installed** 中禁用或卸载 `agy-powertools-mods-chat-images`；或运行：
  - Windows：`powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -Mode Uninstall`
  - macOS / Linux：`sh ./install.sh --uninstall`
  - 也可直接删除 `~/.gemini/config/plugins/agy-powertools-mods-chat-images/` 与 `~/.gemini/antigravity/plugin_data/agy-powertools-mods-chat-images/` 并重启客户端。

### 更新日志

- **v1.2.9**（2027-01-02）
  - 热修复 Windows 热升级目录占用问题：`install.ps1` 改为先按相对路径覆盖复制文件、再清理过期文件与空目录，不再对运行中的 `sidecars/chat_images` 工作目录执行整目录 `Remove-Item -Recurse`，确保 Antigravity 运行期间升级插件不中断、不残留旧文件。
- **v1.2.8**（2027-01-02）
  - 敏感 `.env` 文件过滤：`scanner.mjs` 新增 `isBlockedEnvFile`，在目录扫描（含上传、产物、临时）与 `transcript.jsonl` 引用提取中统一排除 `.env`、`.env.local`、`.env.production` 等环境密钥文件，保留 `.env.example` / `.env.sample` / `.env.template` / `.env.dist` 模板文件。
  - 安装脚本复制前清理：`install.ps1` 与 `install.sh` 在复制 `assets`、`sidecars` 及清单文件前先清理对应目标项，避免旧版本残留文件并确保跨平台替换行为一致。
  - `folderFilter` 哨兵值收敛：`shared-ui.mjs` 的 `populateFacetCounts` 支持可选 `allValue`，顶栏悬浮抽屉与 Aux 侧栏将目录筛选的「全部目录」哨兵由 `'all'` 改为 `''`，防止名为 `all` 的真实目录发生冲突。
- **v1.2.7**（2026-12-30）
  - 排序偏好持久化：`shared-ui.mjs` 新增 `SORT_MODE_KEY` 与 `readSortStorage`，顶栏悬浮抽屉与 Aux 侧栏自动保存并恢复 6 向排序状态。
  - 代码预览首尾切换与 Aux 会话检索分页：`readSafeTextPreview` 新增 `tail` 选项与 `trimIncompleteUtf8Head`（UTF-8 头部安全边界对齐），`/api/preview?tail=1` 支持大文件「看开头 / 看末尾」一键切换；`/api/conversations?limit=` 返回 `hasMore`，Aux 侧栏新增会话搜索过滤与「加载更多」按钮。
  - 媒体播放快捷键/倍速与破图回退：双端媒体弹窗新增倍速选择（`0.75x`-`2x`）、`Space` 播放/暂停与 `←`/`→` 快退/快进 5 秒；缩略图与灯箱图片加载失败时回退为徽标或居中错误提示；`release.yml` 升级 `actions/checkout@v7` 消除 Node.js 20 弃用警告。
- **v1.2.6**（2026-12-28）
  - CDP 轻量挂载探针：`cdp.mjs` 新增 `buildMountProbeScript`，每 2.5 秒仅发送约 200 字节的状态探针并在已挂载时直接调用 `ensureMounted()`；仅在首次注入、页面重载或版本/令牌变化时下发完整脚本，大幅降低常驻 WebSocket 载荷与 V8 重复解析开销。
  - 双端一键「复制全部路径」：顶栏悬浮抽屉与 Aux 侧栏筛选底栏新增「复制全部路径 / Copy paths」按钮（`shownCount > 0` 时显示），通过共享函数 `formatPathsText` 按当前筛选与排序结果去重复制全部路径并提示条数。
- **v1.2.5**（2026-12-26）
  - `transcript.jsonl` 流式分块与增量解析：移除 16 MB 硬截断限制，按 256 KB 字节块安全切分换行（不拆断跨块 UTF-8 字符），基于文件前缀与已提交偏移量增量追加新记录并在截断或覆盖时自动重置；`listRecentImageConversations` 分类计数合并为单趟遍历。
  - 单趟分面统计与搜索索引缓存：`shared-ui.mjs` 新增 `computeFacetStats` 与 `populateFacetCounts`，在顶栏抽屉与 Aux 侧栏中将原先 7 趟以上过滤与计数合并为单次遍历，并惰性缓存非可枚举的小写搜索索引（`_hayZh` / `_hayEn`）。
  - 注入脚本与扫描缓存复用：`cdp.mjs` 惰性缓存 `buildInjectScript` 结果避免每 2.5 秒重复拼接；顶栏抽屉打开（点击按钮、`Alt+I`、`openGallery`）改为复用 2.5 秒短时扫描缓存，仅手动点击「刷新」时传递 `fresh=1`。
- **v1.2.4**（2026-12-23）
  - 提取共享前端逻辑至 `sidecars/chat_images/lib/shared-ui.mjs`：统一顶栏悬浮抽屉与 Aux 侧栏的 `SHARED_I18N`、格式化、搜索/筛选/排序/分面统计、高亮、焦点判定与本地存储读取函数，通过 `buildSharedUiScript()` 以 `.toString()` 注入两端脚本，消除双端重复代码。
  - 拆分 Aux 侧栏 HTML 视图至 `sidecars/chat_images/lib/aux-html.mjs`：内联脚本收口至 IIFE，并复用 `updateFilterChrome()` 返回的 `{ hasMediaAny, hasOtherAny }`，将 `main.mjs` 由 1208 行精简至 343 行、`ui-inject.mjs` 由 1817 行精简至 1453 行。
  - 版本号单一来源收敛：`PLUGIN_VERSION` 直接读取 `plugin.json`，移除 `cdp.mjs`、`ui-inject.mjs`、`main.mjs` 与单测中的硬编码版本号，并补充版本一致性回归测试。
- **v1.2.3**（2026-12-19）
  - 弹窗互斥关闭：悬浮抽屉中 `openMediaModal`、`openCodePreview` 与 `openLightbox` 入口互调关闭其余弹窗，Aux 侧栏切换弹窗时同步停止并释放音视频播放资源。
  - 收紧 Windows 盘符提取边界：`scanTextForLinks` 增加左边界负向断言与 `://` 排除，前置避免将 `https://...` 等 URL 误截为 `s://...`，并导出供单测验证。
  - 补充 `/api/file` HTTP `Range` 集成测试：`main.mjs` 增加直接运行守卫并导出 `startLocalApiServer`，新增对 `.mp4` / `.mp3` 的 `200`、`206`（区间/开放尾部/后缀）、`416`（越界/非法/空文件）、`401` / `403` 与沙箱响应头的端到端校验。
- **v1.2.2**（2026-12-19）
  - 新增多维筛选与排序（双端完整对齐）：顶栏悬浮抽屉与 Aux 侧栏面板均新增可折叠筛选面板（折叠状态持久化），支持按**来源**、**格式（扩展名）**、**目录**、**时间**（今天 / 近 24h / 近 7 天 / 近 30 天）、**大小**（`<10 KB` / `10 KB - 1 MB` / `1 - 10 MB` / `>=10 MB`）与**仅可预览**组合过滤，均带动态计数与当前选择保留。
  - 增强搜索与排序：搜索同时匹配 `relPath` / `displayPath` 与本地化目录名（英文下 `conv root`），支持空格多词 AND、`-排除` 及 `*.ext` 写法；排序扩展为 6 向（时间正倒序、名称 A-Z / Z-A 数字感知、体积大-小 / 小-大），顶栏排序按钮联动翻转当前维度方向。
  - 交互与稳定性修复：新增可移除已选筛选标签（Chips）、实时匹配统计、空状态一键重置及 `/` 快捷聚焦搜索框（拦截 `contenteditable` 编辑区避免误抢主聊天框焦点）；修复 `media`/`other` 自动回退时序导致的统计短暂错位；清理冗余 `I18N` 键并补充双端回归测试。
- **v1.2.1**（2026-12-18）
  - 扩展格式识别：新增音视频（`.mp4` / `.webm` / `.mov` / `.mkv` / `.mp3` / `.wav` / `.flac` / `.ogg` 等）、动态/图标图像（`.apng` / `.jfif` / `.cur`）、多包格式（`.apks` / `.appx` / `.msixbundle` / `.lz4` / `.lzma`）、逆向与工程配置（`.smali` / `.asm` / `.patch` / `.diff` / `.pem` / `.crt` / `.tf` / `.hcl` / `.nix` 及 `Dockerfile` / `Makefile` / `Gemfile` 等无扩展名工程文件）、文档与字幕（`.wps` / `.et` / `.dps` / `.rst` / `.srt` / `.vtt` / `.ass`）；在引用列表中保留 `.so` / `.dll` / `.dex` / `.jks` / `.ttf` / `.sqlite` / `.onnx` / `.psd` 等重要文件，并屏蔽 `.ssh` / `.aws` / `.gnupg` 敏感目录。
  - 新增媒体标签与播放：顶栏抽屉与 Aux 面板新增「媒体」动态标签及自适应弹窗播放器（`<video>` / `<audio>`），`/api/file` 支持 HTTP `Range` 分片传输（`206` / `416`）。
  - 修复 Linux / macOS 路径解析：`scanTextForLinks` 补充 POSIX 绝对路径与无扩展名工程文件识别，修复跨平台引用扫描遗漏。
- **v1.2.0**（2026-12-18）
  - Aux 侧栏面板完整对齐顶栏文件墙功能：支持全部分类标签、来源筛选、消息定位、代码高亮检索、图片放大与浅/深色主题自适应。
  - 新增中英双语一键切换（持久化存储语言偏好）。
  - 增强 `transcript.jsonl` 多参数引用按消息时间排序与可读会话标题摘要；源码预览拦截含 `\0` 的二进制文件并确保 UTF-8 截断不乱码。
- **v1.1.3**（2026-12-17）
  - 规范并修正插件清单、安装文档与开源许可证中的仓库链接及版本元数据。
- **v1.1.2**（2026-12-17）
  - 首次发布伴生插件：提供顶栏悬浮文件墙（`Alt+I`）、会话资源自动分类、全屏图片灯箱、行号代码预览、文件管理器定位及 GitHub Actions 自动构建 Release 工作流。

---

## English

Companion plugin for [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) that gathers every resource in your current Antigravity conversation — **images**, **audio/video** (`.mp4`, `.webm`, `.mp3`, `.wav`, etc.), **installers/archives** (`.exe`, `.apk`, `.apks`, `.msi`, `.zip`, `.7z`, etc.), **source/reverse/config files** (`.smali`, `.patch`, `.pem`, `Dockerfile`, `Makefile`, etc.), and **documents** (including `.wps`, `.srt`, etc.) — into a searchable top-bar drawer (`Alt+I`) and Auxiliary Pane view.

### Key Features

- **Unified Top Drawer (`Alt+I`) & Native Aux Pane**: Both views support category tabs, multi-criteria filtering (`Source`, `Ext`, `Folder`, `Time`, `Size`, `Previewable`), enhanced search (full path, space-separated AND, `-exclude`, `*.ext`), 6-mode sorting, removable filter chips, `/` search focus shortcut, readable conversation titles, and instant `EN / 中` language switching.
- **Safe Media & Source Previews**:
  - Full-screen image lightbox with zoom and `←` / `→` navigation, plus an inline `<video>`/`<audio>` modal with HTTP `Range` seeking support.
  - Syntax-safe text/code modal with line numbers, in-file keyword filtering, binary `\0` guard, UTF-8 boundary-safe truncation, and one-click Copy Text / Copy Path.
  - Adaptive high-contrast badges in both light and dark themes; clicking Folder highlights the file in Explorer/Finder without executing binaries.
- **Message Jump**: Scrolls smoothly to the matching image, file link, or inline text mention in the conversation.

### Installation

Run the one-liner from the **Git-free Release Zip** section above, or clone and run `./install.ps1` (Windows) / `./install.sh` (macOS/Linux), or run:

```bash
agy plugin install https://github.com/cccccczyi/agy-powertools-mods-chat-images
```

### Runtime Scope, Security & Uninstall

- **Read-only local scan**: Only inspects `~/.gemini/antigravity/brain/<cid>/` and local file references explicitly present in `transcript.jsonl`, plus local `DevToolsActivePort`.
- **Loopback-only & zero network**: Binds `127.0.0.1` with a per-session random token and Origin validation, attaches sandbox CSP headers on `/api/file`, never uses `innerHTML`/`eval`, never modifies `app.asar` or `agy-powertools/`, and makes **zero outbound requests**.
- **Uninstall**: Disable/remove in **Customizations > Installed**, run `./install.ps1 -Mode Uninstall` / `sh ./install.sh --uninstall`, or delete `~/.gemini/config/plugins/agy-powertools-mods-chat-images/` and restart Antigravity.

### Changelog

- **v1.2.9** (2027-01-02)
  - Windows live-upgrade hotfix: updated `install.ps1` to copy files by relative path first and then prune stale files and empty directories instead of calling `Remove-Item -Recurse` on active directories such as `sidecars/chat_images`, preventing failures when the sidecar holds its working directory open while Antigravity is running.
- **v1.2.8** (2027-01-02)
  - Sensitive `.env` filtering: added `isBlockedEnvFile` in `scanner.mjs` to exclude `.env`, `.env.local`, `.env.production`, and other non-template env files across uploads, artifacts, scratch files, and `transcript.jsonl` references while keeping `.env.example`, `.env.sample`, `.env.template`, and `.env.dist`.
  - Clean-before-copy installers: `install.ps1` and `install.sh` now remove each existing destination item before copying so removed files from older versions do not linger and directory replacement behaves consistently across platforms.
  - `folderFilter` empty-string sentinel: added an optional `allValue` parameter to `populateFacetCounts` in `shared-ui.mjs` and switched both the top drawer and Aux Pane folder filter sentinel from `'all'` to `''` so a real directory named `all` can be filtered without colliding.
- **v1.2.7** (2026-12-30)
  - Persistent sort mode: added `SORT_MODE_KEY` and `readSortStorage` in `shared-ui.mjs` so both the top drawer and Aux Pane remember the active 6-mode sort across reloads.
  - Tail preview & Aux conversation search/pagination: added `tail` mode with `trimIncompleteUtf8Head` to `readSafeTextPreview` and `/api/preview?tail=1` so truncated files can toggle between head and tail 256 KB safely; `/api/conversations?limit=` now returns `hasMore`, paired with a conversation filter box and `Load more` button in Aux Pane.
  - Media playback controls, image fallback & CI runner upgrade: both media modals add `0.75x`-`2x` playback speed, `Space` play/pause, and `←`/`→` 5 s seek; broken thumbnails and lightbox images fall back cleanly to badges/error labels; upgraded `.github/workflows/release.yml` to `actions/checkout@v7` to clear the Node.js 20 deprecation warning.
- **v1.2.6** (2026-12-28)
  - Lightweight CDP mount probe: added `buildMountProbeScript` in `cdp.mjs` so 2.5 s ticks send only a ~200-byte check that invokes `ensureMounted()` when active, transmitting the full cached injection script only on first mount, navigation reload, or version/token changes.
  - Batch copy paths in both views: added a `Copy paths` button to both the top drawer and Aux Pane filter footer (visible when `shownCount > 0`), backed by shared `formatPathsText` to deduplicate and copy all currently filtered and sorted paths with count feedback.
- **v1.2.5** (2026-12-26)
  - Streaming and incremental `transcript.jsonl` parsing: lifted the 16 MB hard cutoff using 256 KB newline-aligned byte chunks (safe across UTF-8 boundaries), incrementally appends new lines via prefix and committed-offset validation with clean reset on truncation/replacement, and counts conversation kinds in a single pass.
  - Single-pass facet aggregation and search indexing: added `computeFacetStats` and `populateFacetCounts` in `shared-ui.mjs` so both the top drawer and Aux Pane compute filtered items, source/ext/folder/kind facets, and previewable counts in one pass with lazy non-enumerable lowercase search haystacks (`_hayZh` / `_hayEn`).
  - Cached injection & drawer scan reuse: `cdp.mjs` caches the generated `buildInjectScript` payload across 2.5 s ticks, and opening the floating drawer (`btn`, `Alt+I`, `openGallery`) reuses the 2.5 s scan cache while explicit Refresh still sends `fresh=1`.
- **v1.2.4** (2026-12-23)
  - Extracted shared UI logic into `sidecars/chat_images/lib/shared-ui.mjs`: unified `SHARED_I18N`, formatting, search/filter/sort/facet helpers, text highlighting, editable-focus checks, and storage helpers between the top drawer and Aux Pane via `buildSharedUiScript()`.
  - Split the Aux Pane HTML renderer into `sidecars/chat_images/lib/aux-html.mjs` with an IIFE-wrapped inline script and reused `{ hasMediaAny, hasOtherAny }` from `updateFilterChrome()`, shrinking `main.mjs` (1208 to 343 lines) and `ui-inject.mjs` (1817 to 1453 lines).
  - Single source of truth for version: `PLUGIN_VERSION` reads directly from `plugin.json`, removing hardcoded version strings across `cdp.mjs`, `ui-inject.mjs`, `main.mjs`, and tests, with a regression test enforcing parity.
- **v1.2.3** (2026-12-19)
  - Modal mutual exclusion: `openMediaModal`, `openCodePreview`, and `openLightbox` in the floating drawer now close sibling modals before opening; Aux Pane resets modal state and pauses/unloads media elements when switching views.
  - Tightened Windows drive-path boundary in `scanTextForLinks`: added left-boundary negative lookbehind and `://` exclusion to avoid matching URL tails like `s://...`, and exported the helper for direct testing.
  - Added `/api/file` HTTP `Range` integration tests: guarded top-level startup in `main.mjs`, exported `startLocalApiServer`, and verified `200`, `206` (slice, open-ended, suffix), `416` (out-of-bounds, malformed, empty file), `401`/`403`, MIME types, and sandbox headers for `.mp4`/`.mp3`.
- **v1.2.2** (2026-12-19)
  - Added multi-criteria filtering across both top drawer and Aux Pane with a persistent collapsible filter panel covering `Source`, `Ext`, `Folder`, `Time` (`Today`, `24h`, `7d`, `30d`), `Size` (`<10 KB`, `10 KB - 1 MB`, `1 - 10 MB`, `>=10 MB`), and `Previewable` with dynamic facet counts.
  - Enhanced search and sorting: search now matches `relPath`, `displayPath`, and localized folder labels (`conv root`), supporting space-separated AND terms, `-exclude`, and `*.ext`; added 6-mode sorting (time, numeric-aware name, size) synced with the header sort toggle.
  - UX & stability fixes: added removable active filter chips, live matched/total counters, empty-state reset button, and `/` search shortcut guarded against `contenteditable` editors; fixed `media`/`other` auto-reset ordering in `updateFilterChrome()`; removed unused `I18N` keys and added regression tests for both entrypoints.
- **v1.2.1** (2026-12-18)
  - Expanded format coverage: added audio/video (`.mp4`, `.webm`, `.mov`, `.mkv`, `.mp3`, `.wav`, `.flac`, `.ogg`, etc.), animated/icon images (`.apng`, `.jfif`, `.cur`), additional packages (`.apks`, `.appx`, `.msixbundle`, `.lz4`, `.lzma`), source/reverse/infra configs (`.smali`, `.asm`, `.patch`, `.diff`, `.pem`, `.crt`, `.tf`, `.hcl`, `.nix`, plus extensionless `Dockerfile`, `Makefile`, `Gemfile`, etc.), and docs/subtitles (`.wps`, `.et`, `.dps`, `.rst`, `.srt`, `.vtt`, `.ass`); kept key binary assets (`.so`, `.dll`, `.dex`, `.jks`, `.ttf`, `.sqlite`, `.onnx`, `.psd`) in `ref` results while skipping `.ssh`/`.aws`/`.gnupg`.
  - Added dynamic `Media` tab, inline `<video>`/`<audio>` modal players in both top drawer and Aux Pane, and HTTP `Range` byte streaming (`206`/`416`) on `/api/file`.
  - Fixed `scanTextForLinks` to match POSIX absolute file paths alongside Windows drive paths.
- **v1.2.0** (2026-12-18)
  - Full Aux Pane feature parity (categories, source filter, jump-to-message, code search preview, zoom lightbox, and adaptive light/dark styling).
  - Added persistent `EN / 中` bilingual toggle, chronological transcript reference ordering, readable conversation titles, binary `\0` guard, and UTF-8 boundary-safe text truncation.
- **v1.1.3** (2026-12-17)
  - Standardized repository links, installation commands, license metadata, and default fallback version.
- **v1.1.2** (2026-12-17)
  - Initial release: top-bar floating drawer (`Alt+I`), resource scanner, image lightbox, code previewer, Explorer/Finder reveal, cross-platform installers, and automated Release workflow.
