# 会话文件墙 / Chat File Wall (`agy-powertools-mods-chat-images`)

[中文说明](#中文说明) | [English](#english)

---

## 中文说明

[Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) 社区伴生插件，汇总当前 Antigravity 会话中的所有资源文件——包括 **图片**、**音视频**（`.mp4` / `.webm` / `.mp3` / `.wav` 等）、**安装包/压缩包**（`.exe` / `.apk` / `.apks` / `.msi` / `.zip` / `.7z` 等）、**代码/逆向与工程文件**（含 `.smali` / `.patch` / `.pem` / `Dockerfile` / `Makefile` 等）及 **文档**（含 `.wps` / `.et` / `.srt` 等），免去在长对话中反复向上翻找。

### 主要功能

- **顶栏悬浮文件墙（`Alt+I`）与侧栏原生面板（Aux Pane）**：两处入口功能完整对齐，均支持分类标签、来源筛选（上传 / 产物 / 临时 / 引用）、即时搜索、时间排序与中英文一键切换。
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
curl -fsSL "$ZIP_URL" -o "$TMP_DIR/pkg.zip" && unzip -q "$ZIP_DIR/pkg.zip" -d "$TMP_DIR/ext"
```
