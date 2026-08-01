(function startVideosAtDoubleSpeed() {
  "use strict";

  const TARGET_PLAYBACK_RATE = 2;
  const trackedVideos = new WeakSet();
  let observer = null;

  function setDefaultPlaybackRate(video) {
    try {
      if (video.defaultPlaybackRate !== TARGET_PLAYBACK_RATE) {
        video.defaultPlaybackRate = TARGET_PLAYBACK_RATE;
      }
      if (video.playbackRate !== TARGET_PLAYBACK_RATE) {
        video.playbackRate = TARGET_PLAYBACK_RATE;
      }
    } catch {
      // A transient or detached media element will be checked again on its next event.
    }
  }

  function trackVideo(video) {
    if (!(video instanceof HTMLVideoElement)) {
      return;
    }

    setDefaultPlaybackRate(video);
    if (trackedVideos.has(video)) {
      return;
    }

    trackedVideos.add(video);
    const newMediaEvents = ["loadstart", "loadedmetadata", "loadeddata", "emptied"];
    for (const eventName of newMediaEvents) {
      video.addEventListener(eventName, () => setDefaultPlaybackRate(video));
    }
  }

  function scanVideos(root) {
    if (!root) {
      return;
    }

    if (root instanceof HTMLVideoElement) {
      trackVideo(root);
      return;
    }

    if (typeof root.querySelectorAll === "function") {
      for (const video of root.querySelectorAll("video")) {
        trackVideo(video);
      }
    }
  }

  function startObserver() {
    if (observer) {
      return true;
    }

    const observationRoot = document.documentElement;
    if (!observationRoot) {
      return false;
    }

    scanVideos(document);
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const addedNode of mutation.addedNodes) {
          scanVideos(addedNode);
        }
      }
    });
    observer.observe(observationRoot, {
      childList: true,
      subtree: true
    });
    return true;
  }

  if (!startObserver()) {
    document.addEventListener("DOMContentLoaded", startObserver, { once: true });
  }
})();
