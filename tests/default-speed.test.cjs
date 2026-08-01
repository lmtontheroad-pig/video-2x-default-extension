"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const contentScript = fs.readFileSync(
  path.join(__dirname, "..", "src", "default-speed.js"),
  "utf8"
);

function createEnvironment(initialVideos = []) {
  let activeObserver = null;

  class FakeVideo extends EventTarget {
    constructor() {
      super();
      this.defaultPlaybackRate = 1;
      this.playbackRate = 1;
    }

    querySelectorAll() {
      return [];
    }
  }

  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
      activeObserver = this;
    }

    observe(root, options) {
      this.root = root;
      this.options = options;
    }
  }

  const documentElement = {};
  const document = {
    documentElement,
    querySelectorAll(selector) {
      return selector === "video" ? initialVideos : [];
    },
    addEventListener() {}
  };

  vm.runInNewContext(contentScript, {
    document,
    HTMLVideoElement: FakeVideo,
    MutationObserver: FakeMutationObserver
  });

  return {
    FakeVideo,
    getObserver: () => activeObserver
  };
}

test("starts an existing video at 2x but respects a later manual rate", () => {
  const initialVideo = new (class extends EventTarget {
    constructor() {
      super();
      this.defaultPlaybackRate = 1;
      this.playbackRate = 1;
    }

    querySelectorAll() {
      return [];
    }
  })();

  let activeObserver = null;
  class TestMutationObserver {
    constructor(callback) {
      this.callback = callback;
      activeObserver = this;
    }

    observe() {}
  }

  vm.runInNewContext(contentScript, {
    document: {
      documentElement: {},
      querySelectorAll: () => [initialVideo],
      addEventListener() {}
    },
    HTMLVideoElement: initialVideo.constructor,
    MutationObserver: TestMutationObserver
  });

  assert.equal(initialVideo.playbackRate, 2);
  assert.equal(initialVideo.defaultPlaybackRate, 2);

  initialVideo.playbackRate = 1;
  initialVideo.dispatchEvent(new Event("ratechange"));
  initialVideo.dispatchEvent(new Event("play"));
  initialVideo.dispatchEvent(new Event("playing"));
  assert.equal(initialVideo.playbackRate, 1);
  assert.ok(activeObserver);
});

test("applies 2x again when the same element loads a new media resource", () => {
  const environment = createEnvironment();
  const video = new environment.FakeVideo();
  environment.getObserver().callback([{ addedNodes: [video] }]);
  assert.equal(video.playbackRate, 2);

  video.playbackRate = 1;
  video.dispatchEvent(new Event("loadedmetadata"));
  assert.equal(video.playbackRate, 2);
});

test("starts dynamically inserted videos at 2x", () => {
  const environment = createEnvironment();
  const video = new environment.FakeVideo();

  environment.getObserver().callback([{ addedNodes: [video] }]);

  assert.equal(video.playbackRate, 2);
  assert.equal(video.defaultPlaybackRate, 2);
});
