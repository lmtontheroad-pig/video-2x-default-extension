(function preferWeiboQualityUpTo2K() {
  "use strict";

  const CONTROL = ".wbpv-quality, .vjs-quality-selector, .vjs-resolution-button";
  const ITEM = ".wbpv-menu-item, .vjs-menu-item";
  const SELECTED = '.wbpv-selected, .vjs-selected, [aria-checked="true"], [aria-selected="true"]';
  const UNAVAILABLE = '[disabled], [aria-disabled="true"], [class*="disabled"], [class*="locked"], [class*="paywall"], [class*="vip" i]';
  const RESTRICTED = /会员|VIP|开通|解锁|付费|登录|专享/i;
  const handled = new WeakMap();
  const pending = new WeakMap();

  function qualityScore(label) {
    const text = label.toUpperCase().replace(/\s+/g, "");
    if (/自动|AUTO/.test(text) || RESTRICTED.test(text)) return 0;

    // Weibo's 2K tier must outrank 1080P even when the latter has a higher frame rate.
    const k = text.match(/(\d+(?:\.\d+)?)K/);
    const size = text.match(/(\d{3,5})[X×](\d{3,5})/);
    const p = text.match(/(\d{3,4})P/) || text.match(/(\d{3,4})$/);
    let resolution;
    if (k) {
      if (Number(k[1]) !== 2) return 0;
      resolution = 1440;
    } else if (size) {
      resolution = Math.min(Number(size[1]), Number(size[2]));
    } else {
      resolution = Number(p?.[1]);
    }
    if (!resolution) {
      if (/原画|原始画质/.test(text)) return 0;
      if (/蓝光/.test(text)) resolution = 1080;
      else if (/超清/.test(text)) resolution = 720;
      else if (/高清/.test(text)) resolution = 480;
      else if (/标清/.test(text)) resolution = 360;
      else return 0;
    }

    if (resolution !== 1440 && resolution > 1080) return 0;
    const fps = text.match(/(?:K|P)(120|60|50|30|25|24)|([1-9]\d{1,2})(?:FPS|帧)/);
    return resolution * 1000 + Number(fps?.[1] || fps?.[2] || 0);
  }

  function preferredOption(control) {
    let best = null;
    for (const item of control.querySelectorAll(ITEM)) {
      if (item.matches(UNAVAILABLE) || item.querySelector(UNAVAILABLE)) continue;
      const label = item.querySelector(".wbpv-menu-item-text")?.textContent || item.textContent;
      if (RESTRICTED.test(item.textContent) || RESTRICTED.test(item.title)) continue;
      const score = qualityScore(label?.trim() || item.getAttribute("aria-label") || "");
      if (score > (best?.score || 0)) best = { item, score };
    }
    return best;
  }

  // Stop before reaching a feed container shared by multiple players.
  function findSibling(element, selector) {
    let root = element.parentElement;
    for (let depth = 0; root && root !== document.body && depth < 6; depth++) {
      if (root.querySelectorAll("video").length > 1) break;
      const match = root.querySelector(selector);
      if (match) return match;
      if (root.matches("article, [role=feed]")) break;
      root = root.parentElement;
    }
    return null;
  }

  function videoKey(video) {
    // Changing quality can change currentSrc without changing the video.
    const post = video.closest("[data-video-id], [data-mid], [mid]");
    return location.pathname.match(/^\/tv\/show\/[^/]+/)?.[0] ||
      post?.getAttribute("data-video-id") || post?.getAttribute("data-mid") || post?.getAttribute("mid") ||
      video.poster || "";
  }

  function onPlayback(video) {
    if (!(video instanceof HTMLVideoElement)) return;
    const key = videoKey(video);
    clearTimeout(pending.get(video));
    pending.delete(video);
    if (handled.get(video) === key) return;

    // The player can mount its quality controls after playback begins.
    const delays = [150, 350, 800, 1600];
    let hovered = false;
    function choose() {
      pending.delete(video);
      if (!video.isConnected || video.paused) return;
      if (videoKey(video) !== key) return onPlayback(video);
      const control = findSibling(video, CONTROL);
      if (control && handled.get(control) === key) {
        handled.set(video, key);
        return;
      }
      const best = control && preferredOption(control);
      if (!best && control && !hovered && !control.querySelector(ITEM) && !control.matches(":hover")) {
        // Some players only build the quality list when the control is hovered.
        hovered = true;
        control.dispatchEvent(new MouseEvent("mouseenter"));
        setTimeout(() => {
          if (control.isConnected && !control.matches(":hover")) {
            control.dispatchEvent(new MouseEvent("mouseleave"));
          }
        }, 400);
      }
      if (!best || (delays.length && control.querySelectorAll(ITEM).length === 1)) {
        if (delays.length) pending.set(video, setTimeout(choose, delays.shift()));
        return;
      }

      handled.set(video, key);
      handled.set(control, key);
      const current = control.querySelector(".wbpv-quality-value");
      if (best.item.matches(SELECTED) || qualityScore(current?.textContent || "") === best.score) return;
      best.item.click();
    }
    pending.set(video, setTimeout(choose, 100));
  }

  // A manual choice during initialization takes precedence over pending work.
  document.addEventListener("click", (event) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const control = event.target.closest(ITEM)?.closest(CONTROL);
    if (!control) return;
    const video = findSibling(control, "video");
    if (!video) return;
    clearTimeout(pending.get(video));
    pending.delete(video);
    const key = videoKey(video);
    handled.set(video, key);
    handled.set(control, key);
  }, true);

  document.addEventListener("playing", (event) => onPlayback(event.target), true);
  for (const video of document.querySelectorAll("video")) {
    if (!video.paused) onPlayback(video);
  }
})();
