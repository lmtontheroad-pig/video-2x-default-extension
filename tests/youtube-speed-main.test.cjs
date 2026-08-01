"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const youtubeMainScript = fs.readFileSync(
  path.join(__dirname, "..", "src", "youtube-speed-main.js"),
  "utf8"
);

function waitForScheduledApplication() {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

test("uses the YouTube player API once per video and respects manual changes", async () => {
  let activeMutationObserver = null;

  class FakeVideo extends EventTarget {
    constructor() {
      super();
      this.defaultPlaybackRate = 1;
      this.playbackRate = 1;
    }
  }

  class FakePlayer {
    constructor(video) {
      this.video = video;
      this.playbackRate = 1;
      this.setPlaybackRateCalls = 0;
    }

    querySelector(selector) {
      return selector === "video" ? this.video : null;
    }

    setPlaybackRate(rate) {
      this.setPlaybackRateCalls += 1;
      this.playbackRate = rate;
      this.video.playbackRate = rate;
    }

    getPlaybackRate() {
      return this.playbackRate;
    }
  }

  class FakeDocument extends EventTarget {
    constructor(player) {
      super();
      this.player = player;
      this.documentElement = {};
    }

    getElementById(id) {
      return id === "movie_player" ? this.player : null;
    }

    querySelector() {
      return null;
    }
  }

  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
      activeMutationObserver = this;
    }

    observe() {}
  }

  const video = new FakeVideo();
  const player = new FakePlayer(video);
  const document = new FakeDocument(player);
  const window = new EventTarget();
  const location = { href: "https://www.youtube.com/watch?v=first" };

  vm.runInNewContext(youtubeMainScript, {
    clearTimeout,
    document,
    location,
    MutationObserver: FakeMutationObserver,
    setTimeout,
    URL,
    window
  });
  await waitForScheduledApplication();

  assert.equal(player.playbackRate, 2);
  assert.equal(video.defaultPlaybackRate, 2);
  assert.equal(player.setPlaybackRateCalls, 1);

  player.setPlaybackRate(1);
  video.dispatchEvent(new Event("ratechange"));
  video.dispatchEvent(new Event("playing"));
  activeMutationObserver.callback();
  document.dispatchEvent(new Event("yt-page-data-updated"));
  await waitForScheduledApplication();

  assert.equal(player.playbackRate, 1);
  assert.equal(player.setPlaybackRateCalls, 2);

  location.href = "https://www.youtube.com/watch?v=second";
  document.dispatchEvent(new Event("yt-navigate-finish"));
  await waitForScheduledApplication();

  assert.equal(player.playbackRate, 2);
  assert.equal(player.setPlaybackRateCalls, 3);
});
