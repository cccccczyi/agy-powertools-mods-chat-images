# 会话文件墙 (agy-powertools-mods-chat-images)

[Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) 社区伴生插件，汇总当前 Antigravity 会话中的所有资源文件——包括 **图片**、**安装包/压缩包**（`.exe` / `.apk` / `.msi` / `.zip` / `.7z` 等）、**代码/脚本** 与 **文档**，免去在长对话中反复向上翻找。

## 主要功能

- **顶栏快捷文件墙（`Alt+I`）**：在对话窗口右上角工具栏挂载文件墙图标与计数角标，一键展开当前会话资源抽屉。
- **全类型自动归类与即时搜索**：整合当前会话本地目录（`.user_uploaded`、产物目录、`scratch/` 一级文件）与 `transcript.jsonl` 引用的本地文件，支持按「全部 / 图片 / 安装包 / 代码 / 文档 / 其他」筛选，并支持按文件名、扩展名或目录实时搜索。
- **图文与源码双预览**：
  - **图片**：点击缩略图打开全屏灯箱预览，支持放大缩放与 `←`/`→` 切换。
  - **代码 / 文本**：点击「查看」或卡片直接弹出源码/文本预览窗，支持一键复制正文与路径。
  - **安装包 / 二进制**：展示扩展名徽标与目录位置，点击「文件夹」在系统文件管理器中直接高亮定位（不自动执行二进制）。
- **消息快速定位**：点击「定位」匹配对话中的图片或文件路径按钮，平滑滚动并闪烁高亮原消息。
- **侧边栏原生面板（Aux Pane）**：同步提供侧栏视图，可切换浏览最近包含文件资源的会话。

## 安装方法

### 方式一：本地克隆安装（推荐）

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

### 方式二：通过 `agy` CLI 安装

```bash
agy plugin install https://github.com/cccccczyi/agy-powertools-mods-chat-images
```

> 提示：顶栏悬浮文件墙通过本地调试接口挂载，请确保客户端以 `--remote-debugging-port=0` 启动（`agy-powertools` 默认已自动配置）。

## 运行范围与安全说明

- **本地读取范围**：仅以只读方式扫描 `~/.gemini/antigravity/brain/<conversationId>/` 及其 `transcript.jsonl` 中明确引用的本地文件，并读取 `%APPDATA%/Antigravity/DevToolsActivePort`（或 macOS/Linux 对应目录）用于向本地对话页注入界面。
- **权限与进程隔离**：全部接口监听 `127.0.0.1` 随机端口并校验随机随会话令牌及来源；`/api/file` 附加沙箱 CSP 响应头；不修改 `app.asar` 与 `agy-powertools/` 本体目录；前端零 `innerHTML` / `eval`。
- **外部网络请求**：**零外部网络请求**。
- **持久化数据**：仅在 `~/.gemini/antigravity/plugin_data/agy-powertools-mods-chat-images/` 写入 `sidecar.pid` 用于单实例接管，退出时自动清理。

## 卸载方式

- 在 Antigravity **Customizations > Installed** 中禁用或卸载 `agy-powertools-mods-chat-images`；或运行：
  - Windows：`powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -Mode Uninstall`
  - macOS / Linux：`sh ./install.sh --uninstall`
  - 也可直接删除 `~/.gemini/config/plugins/agy-powertools-mods-chat-images/` 与 `~/.gemini/antigravity/plugin_data/agy-powertools-mods-chat-images/` 并重启客户端。
