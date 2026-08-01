# Video 2x for X, Bilibili & YouTube

[![Tests](https://github.com/lmtontheroad-pig/video-2x-default-extension/actions/workflows/test.yml/badge.svg)](https://github.com/lmtontheroad-pig/video-2x-default-extension/actions/workflows/test.yml)

一个无需编译的 Chrome Manifest V3 扩展：

- 在 X（原 Twitter）、哔哩哔哩和 YouTube 上，让现有及动态加载的新视频默认以 `2x` 开始播放；随后允许手动切换到任意速度。
- 仅在 X 上拦截 `video.twimg.com` 的 HLS 主播放列表，保留全部清晰度选项并让自动模式最高优先到 720P。
- 不添加播放器界面，不收集或上传浏览数据，不加载远程代码。

## 本地安装

1. 打开 `chrome://extensions`。
2. 开启右上角的“开发者模式”。
3. 选择“加载已解压的扩展程序”。
4. 选择解压或克隆后的项目根目录。
5. 重新加载已经打开的 X、哔哩哔哩和 YouTube 页面。

安装或更新后必须重新加载已经打开的目标页面。X 的网络拦截器还必须在播放器请求 HLS 主播放列表之前安装。

## 工作方式

`src/default-speed.js` 在 Chrome 的隔离环境中运行，并匹配 X 和哔哩哔哩的桌面及移动网页。它用 `WeakSet` 跟踪视频元素，在首次发现视频或元素真正加载新媒体资源时，把 `defaultPlaybackRate` 和 `playbackRate` 设为 `2`。它不监听 `ratechange`，也不会在暂停、继续播放时强制恢复，因此同一个视频上手动选择的 `1x`、`1.5x` 等速度会被保留。`MutationObserver` 只处理新增节点，不使用高频全页轮询；匹配的播放器 iframe 也会独立处理。

`src/youtube-speed-main.js` 仅在 YouTube 的页面主执行环境运行。它在每个新视频上调用 YouTube 播放器自身的 `setPlaybackRate(2)`，让实际速度和播放器菜单的选中状态保持一致；成功设置一次后停止干预，用户可直接选择“正常”或其他速度。

`src/x-quality-core.js` 解析 HLS `#EXT-X-STREAM-INF`。它优先选择短边不超过 720 像素的最高变体；横屏通常是 `1280×720`，竖屏通常是 `720×1280`。如果所有变体都超过上限，则选择其中最低的一档。改写时保留所有变体、地址、音频轨道和全局标签，只调整带宽提示，因此 X 的原生清晰度菜单仍可显示，并允许手动切到 1080P。无法安全解析时原样返回。

`src/x-quality-main.js` 在页面主执行环境中尽早包装 `XMLHttpRequest` 与 `fetch`。它只处理 `https://video.twimg.com/...m3u8` 文本响应；视频分片、图片、接口、MP4 和其他域名均直接透传。

## 自动测试

需要 Node.js 18 或更高版本。在项目根目录运行：

```powershell
npm test
```

测试覆盖新视频默认 `2x`、手动变速不被覆盖、YouTube 菜单状态同步、动态视频节点，以及横屏与竖屏分辨率选择、同分辨率带宽比较、带逗号的 `CODECS`、音频声明保留、换行符保留和异常内容安全回退。

## 手动验证

### 两倍速（X、哔哩哔哩、YouTube）

1. 在任一目标网站打开并播放一个视频。
2. 在开发者工具控制台执行：

   ```javascript
   document.querySelector("video")?.playbackRate
   ```

   结果应为 `2`。
3. 执行以下代码，确认当前视频保持为 `1`，不会被扩展改回 `2`：

   ```javascript
   document.querySelector("video").playbackRate = 1
   ```

4. 连续滚动或站内切换到另一个新视频，确认新播放器重新默认采用两倍速。
5. 在 X 帖子详情/弹出播放器、哔哩哔哩视频页以及 YouTube 普通视频/Shorts 中分别检查。

### 最高画质

1. 打开开发者工具的“网络”面板并筛选 `m3u8`。
2. 播放一个具有多个清晰度的视频。
3. 在控制台检查当前视频实际解码尺寸：

   ```javascript
   const video = document.querySelector("video");
   [video?.videoWidth, video?.videoHeight]
   ```

4. 确认控制台没有播放列表拦截导致的异常。
5. 运行上方 Node.js 测试，确认所有清晰度变体均被保留，且 720P 被标记为自动模式首选。

## 文件说明

- `manifest.json`：X、哔哩哔哩、YouTube 的域名、执行时机、执行环境与图标声明；不申请额外权限。
- `src/x-quality-core.js`：可在浏览器和 Node.js 中使用的纯 HLS 解析/选择逻辑。
- `src/x-quality-main.js`：页面主环境中的 XHR 与 fetch 一次性拦截器。
- `src/default-speed.js`：X/B站新视频默认两倍速与动态视频节点跟踪，并尊重当前视频的手动变速。
- `src/youtube-speed-main.js`：通过 YouTube 播放器接口同步默认速度和原生菜单状态。
- `tests/x-quality-core.test.cjs`：HLS 画质逻辑的 Node.js 内置测试。
- `tests/default-speed.test.cjs`：默认倍速与手动变速行为的 Node.js 内置测试。
- `tests/youtube-speed-main.test.cjs`：YouTube 播放器接口调用和单次默认行为测试。
- `icons/`：由提供的 Logo 生成的 Chrome 标准尺寸图标。

## 已知限制

- 最高画质控制仍只适用于 X 上由 `video.twimg.com` 返回的多变体 HLS 主播放列表，不修改哔哩哔哩或 YouTube 的清晰度与自适应流逻辑。单一 MP4、单变体 HLS 或其他协议无法制造不存在的清晰度。
- 哔哩哔哩直播和 YouTube Music 不在默认匹配范围内，避免把直播追帧或音乐播放意外加速。
- 扩展通过调整 HLS 带宽提示让自动模式最高优先到 720P，并保留 1080P 等原生手动清晰度选项；实际解码尺寸仍可能受源文件、CDN、浏览器媒体能力或 X 后续播放器逻辑影响。
- X 若更换视频域名、协议、请求方式或主播放列表结构，画质拦截可能失效；此时扩展会回退到原响应，优先保证视频继续播放。
- Chrome 扩展内容脚本不会自动补注入已打开的页面，安装或更新扩展后需要刷新 X 标签页。
