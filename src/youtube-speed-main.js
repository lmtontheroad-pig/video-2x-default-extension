(function setYouTubeDefaultPlaybackRate() {
  "use strict";

  const TARGET_PLAYBACK_RATE = 2;
  const INSTALLATION_MARKER = Symbol.for("video-2x.youtube-default-rate");
  const MAX_RETRY_COUNT = 20;
  const RETRY_DELAY_MS = 250;

  if (globalThis[INSTALLATION_MARKER]) {
    return;
  }

  try {
    Object.defineProperty(globalThis, INSTALLATION_MARKER, {
      value: true,
      enumerable: false,
      writable: false,
      configurable: false
    });
  } catch {
    globalThis[INSTALLATION_MARKER] = true;
  }

  let activeVideoKey = "";
  let appliedForActiveVideo = false;
  let retryCount = 0;
  let retryTimer = null;
  let observer = null;

  function getVideoKey() {
    try {
      const url = new URL(location.href);
      const watchId = url.searchParams.get("v");
      if (watchId) {
        return `watch:${watchId}`;
      }

      const pathMatch = /^\/(?:shorts|embed)\/([^/?#]+)/.exec(url.pathname);
      return pathMatch ? `${url.pathname.split("/")[1]}:${pathMatch[1]}` : "";
    } catch {
      return "";
    }
  }

  function clearRetryTimer() {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function synchronizeVideoKey() {
    const nextVideoKey = getVideoKey();
    if (nextVideoKey === activeVideoKey) {
      return;
    }

    activeVideoKey = nextVideoKey;
    appliedForActiveVideo = false;
    retryCount = 0;
    clearRetryTimer();
  }

  function applyDefaultThroughYouTubePlayer() {
    synchronizeVideoKey();
    if (!activeVideoKey || appliedForActiveVideo) {
      return appliedForActiveVideo;
    }

    const player =
      document.getElementById("movie_player") ||
      document.querySelector(".html5-video-player");
    const video =
      player?.querySelector("video") ||
      document.querySelector("video.html5-main-video");
    if (!player || !video || typeof player.setPlaybackRate !== "function") {
      return false;
    }

    try {
      video.defaultPlaybackRate = TARGET_PLAYBACK_RATE;
      player.setPlaybackRate(TARGET_PLAYBACK_RATE);

      const playerRate =
        typeof player.getPlaybackRate === "function"
          ? Number(player.getPlaybackRate())
          : Number(video.playbackRate);
      if (playerRate === TARGET_PLAYBACK_RATE || video.playbackRate === TARGET_PLAYBACK_RATE) {
        appliedForActiveVideo = true;
        clearRetryTimer();
        return true;
      }
    } catch {
      // Retry briefly while YouTube finishes initializing its player API.
    }

    return false;
  }

  function scheduleDefaultApplication(delay = 0) {
    synchronizeVideoKey();
    if (!activeVideoKey || appliedForActiveVideo || retryTimer !== null) {
      return;
    }

    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (applyDefaultThroughYouTubePlayer()) {
        return;
      }

      if (retryCount < MAX_RETRY_COUNT) {
        retryCount += 1;
        scheduleDefaultApplication(RETRY_DELAY_MS);
      }
    }, delay);
  }

  function handleYouTubeNavigation() {
    synchronizeVideoKey();
    scheduleDefaultApplication();
  }

  document.addEventListener("yt-navigate-finish", handleYouTubeNavigation, true);
  document.addEventListener("yt-page-data-updated", handleYouTubeNavigation, true);
  window.addEventListener("popstate", handleYouTubeNavigation);

  function startObserver() {
    if (observer || !document.documentElement) {
      return;
    }

    observer = new MutationObserver(() => {
      synchronizeVideoKey();
      if (!appliedForActiveVideo) {
        scheduleDefaultApplication();
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
    scheduleDefaultApplication();
  }

  if (document.documentElement) {
    startObserver();
  } else {
    document.addEventListener("DOMContentLoaded", startObserver, { once: true });
  }
})();
