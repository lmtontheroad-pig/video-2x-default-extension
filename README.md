# Video 2x for X, Bilibili, YouTube & Weibo

[![Tests](https://github.com/lmtontheroad-pig/video-2x-default-extension/actions/workflows/test.yml/badge.svg)](https://github.com/lmtontheroad-pig/video-2x-default-extension/actions/workflows/test.yml)

一个无需编译的 Chrome Manifest V3 扩展：

- 在 X（原 Twitter）、哔哩哔哩、YouTube 和微博上，新视频默认以 `2x` 开始播放，随后可以手动调速。
- 微博优先选择 2K（1440P），其次是 1080P，再往下选择可用的最高档。4K 仍可手动选择。
- 仅在 X 上拦截 `video.twimg.com` 的 HLS 主播放列表，保留全部清晰度选项并让自动模式最高优先到 720P。
- 不添加播放器界面，不收集或上传浏览数据，不加载远程代码。

## 本地安装

1. 打开 `chrome://extensions`。
2. 开启右上角的“开发者模式”。
3. 选择“加载已解压的扩展程序”。
4. 选择解压或克隆后的项目根目录。
5. 重新加载已经打开的 X、哔哩哔哩、YouTube 和微博页面。

安装或更新后必须重新加载已经打开的目标页面。X 的网络拦截器还必须在播放器请求 HLS 主播放列表之前安装。

## 工作方式

`src/default-speed.js` 在 X、哔哩哔哩和微博的隔离环境中运行。首次发现视频和媒体加载时，脚本将 `defaultPlaybackRate` 和 `playbackRate` 设为 `2`。`MutationObserver` 跟踪新增节点，`WeakSet` 避免同一个播放器移回页面时重复设置倍速。手动调速、暂停和继续播放都不会触发重设。

微博支持 `weibo.com`、`www.weibo.com`、`video.weibo.com` 和 `m.weibo.cn` 的 HTTPS 页面，包括信息流和 `/tv/show/` 视频详情页。通过 `t.cn` 打开时，扩展在跳转到上述微博页面后生效。

`src/weibo-quality.js` 在播放开始后读取微博的原生画质菜单，优先选择 2K（1440P），其次为 1080P，再选更低档。同档优先高帧率。脚本跳过 4K、未标分辨率的原画以及标明锁定、付费或禁用的选项。没有合适的档位时沿用播放器设置。用户仍可手动切换画质。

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

### 两倍速（X、哔哩哔哩、YouTube、微博）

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
5. 在 X 帖子详情/弹出播放器、哔哩哔哩视频页、YouTube 普通视频/Shorts 和微博信息流/视频详情页中分别检查。

### 微博画质偏好

在微博信息流或视频详情页查看原生菜单。有 4K、2K、1080P 时应选 2K，只有 4K、1080P、720P 时应选 1080P。手动切换画质后，暂停再继续播放应保留手动选择。

### X 画质偏好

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

- `manifest.json` 指定四个网站的域名、执行时机、执行环境和图标。
- `src/x-quality-core.js`：可在浏览器和 Node.js 中使用的纯 HLS 解析/选择逻辑。
- `src/x-quality-main.js`：页面主环境中的 XHR 与 fetch 一次性拦截器。
- `src/default-speed.js` 为 X、B站和微博的新视频设置默认两倍速，并跟踪动态添加的视频。
- `src/weibo-quality.js` 仅在微博播放器中按 2K、1080P、更低档的顺序选择画质。
- `src/youtube-speed-main.js`：通过 YouTube 播放器接口同步默认速度和原生菜单状态。
- `tests/x-quality-core.test.cjs`：HLS 画质逻辑的 Node.js 内置测试。
- `tests/default-speed.test.cjs`：默认倍速与手动变速行为的 Node.js 内置测试。
- `tests/youtube-speed-main.test.cjs`：YouTube 播放器接口调用和单次默认行为测试。
- `icons/`：由提供的 Logo 生成的 Chrome 标准尺寸图标。

## 已知限制

- 微博播放器没有可识别的清晰度选项时，沿用微博自身的画质设置。扩展不会请求额外的视频地址。
- X 的画质偏好仅适用于 `video.twimg.com` 返回的多变体 HLS 主播放列表。哔哩哔哩和 YouTube 由各自的播放器控制画质。
- 哔哩哔哩直播和 YouTube Music 不在默认匹配范围内，避免把直播追帧或音乐播放意外加速。
- 扩展通过调整 HLS 带宽提示让自动模式最高优先到 720P，并保留 1080P 等原生手动清晰度选项；实际解码尺寸仍可能受源文件、CDN、浏览器媒体能力或 X 后续播放器逻辑影响。
- X 若更换视频域名、协议、请求方式或主播放列表结构，画质拦截可能失效；此时扩展会回退到原响应，优先保证视频继续播放。
- Chrome 扩展内容脚本不会自动补注入已打开的页面，安装或更新扩展后需要刷新 X 标签页。
