"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  isTargetPlaylistUrl,
  parseAttributeList,
  rewriteMasterPlaylist
} = require("../src/x-quality-core.js");

function countStreamVariants(text) {
  return (text.match(/^#EXT-X-STREAM-INF:/gm) || []).length;
}

function infoLineForUri(text, uri) {
  const lines = text.split(/\r\n|\n|\r/);
  const uriIndex = lines.indexOf(uri);
  assert.ok(uriIndex > 0, `Missing URI: ${uri}`);
  return lines[uriIndex - 1];
}

test("recognizes only target video.twimg.com HLS playlist URLs", () => {
  assert.equal(
    isTargetPlaylistUrl("https://video.twimg.com/ext_tw_video/master.m3u8?tag=12"),
    true
  );
  assert.equal(isTargetPlaylistUrl("https://video.twimg.com/video.mp4"), false);
  assert.equal(isTargetPlaylistUrl("https://example.com/master.m3u8"), false);
});

test("preserves all quality choices and marks 720p as preferred under the cap", () => {
  const input = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    "#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360",
    "360/index.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720",
    "720/index.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=5200000,RESOLUTION=1920x1080",
    "1080/index.m3u8",
    ""
  ].join("\n");

  const output = rewriteMasterPlaylist(input);
  assert.equal(countStreamVariants(output), 3);
  assert.match(output, /360\/index\.m3u8/);
  assert.match(output, /720\/index\.m3u8/);
  assert.match(output, /1080\/index\.m3u8/);
  assert.match(infoLineForUri(output, "720/index.m3u8"), /BANDWIDTH=1(?:,|$)/);
  assert.match(
    infoLineForUri(output, "1080/index.m3u8"),
    /BANDWIDTH=2147483647(?:,|$)/
  );
});

test("prefers 720p when it is highest while preserving 360p", () => {
  const input = [
    "#EXTM3U",
    "#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360",
    "360.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720",
    "720.m3u8"
  ].join("\r\n");

  const output = rewriteMasterPlaylist(input);
  assert.match(output, /720\.m3u8/);
  assert.match(output, /360\.m3u8/);
  assert.equal(countStreamVariants(output), 2);
  assert.match(infoLineForUri(output, "720.m3u8"), /BANDWIDTH=1(?:,|$)/);
  assert.match(output, /\r\n/);
  assert.doesNotMatch(output, /(^|[^\r])\n/);
});

test("caps vertical video preference at 720x1280", () => {
  const input = [
    "#EXTM3U",
    "#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=720x1280",
    "vertical-720.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1080x1920",
    "vertical-1080.m3u8"
  ].join("\n");

  const output = rewriteMasterPlaylist(input);
  assert.match(output, /vertical-1080\.m3u8/);
  assert.match(output, /vertical-720\.m3u8/);
  assert.match(infoLineForUri(output, "vertical-720.m3u8"), /BANDWIDTH=1(?:,|$)/);
  assert.match(
    infoLineForUri(output, "vertical-1080.m3u8"),
    /BANDWIDTH=2147483647(?:,|$)/
  );
});

test("uses the lowest available resolution when every variant exceeds 720p", () => {
  const input = [
    "#EXTM3U",
    "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080",
    "1080.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=9000000,RESOLUTION=2560x1440",
    "1440.m3u8"
  ].join("\n");

  const output = rewriteMasterPlaylist(input);
  assert.match(infoLineForUri(output, "1080.m3u8"), /BANDWIDTH=1(?:,|$)/);
  assert.match(
    infoLineForUri(output, "1440.m3u8"),
    /BANDWIDTH=2147483647(?:,|$)/
  );
});

test("prefers higher bandwidth when resolutions are equal", () => {
  const input = [
    "#EXTM3U",
    "#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720",
    "lower-bandwidth.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720",
    "higher-bandwidth.m3u8"
  ].join("\n");

  const output = rewriteMasterPlaylist(input);
  assert.match(output, /higher-bandwidth\.m3u8/);
  assert.match(output, /lower-bandwidth\.m3u8/);
  assert.match(infoLineForUri(output, "higher-bandwidth.m3u8"), /BANDWIDTH=1(?:,|$)/);
});

test("prefers average bandwidth when the resolution is equal", () => {
  const input = [
    "#EXTM3U",
    "#EXT-X-STREAM-INF:BANDWIDTH=4000000,AVERAGE-BANDWIDTH=2100000,RESOLUTION=1280x720",
    "lower-average.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=3500000,AVERAGE-BANDWIDTH=2900000,RESOLUTION=1280x720",
    "higher-average.m3u8"
  ].join("\n");

  const output = rewriteMasterPlaylist(input);
  assert.match(output, /higher-average\.m3u8/);
  assert.match(output, /lower-average\.m3u8/);
  assert.match(
    infoLineForUri(output, "higher-average.m3u8"),
    /BANDWIDTH=1,AVERAGE-BANDWIDTH=1(?:,|$)/
  );
});

test("parses a quoted CODECS value containing a comma", () => {
  const attributes = parseAttributeList(
    'BANDWIDTH=5200000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"'
  );

  assert.equal(attributes.BANDWIDTH, "5200000");
  assert.equal(attributes.RESOLUTION, "1920x1080");
  assert.equal(attributes.CODECS, "avc1.640028,mp4a.40.2");
});

test("returns an ordinary media playlist unchanged", () => {
  const input = [
    "#EXTM3U",
    "#EXT-X-TARGETDURATION:6",
    "#EXTINF:6.0,",
    "segment-001.ts",
    "#EXT-X-ENDLIST"
  ].join("\n");
  assert.equal(rewriteMasterPlaylist(input), input);
});

test("returns ordinary text and empty text unchanged", () => {
  assert.equal(rewriteMasterPlaylist("not a playlist"), "not a playlist");
  assert.equal(rewriteMasterPlaylist(""), "");
});

test("returns a malformed master playlist unchanged", () => {
  const input = [
    "#EXTM3U",
    "#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=640x360",
    "#EXT-X-ENDLIST"
  ].join("\n");
  assert.equal(rewriteMasterPlaylist(input), input);
});

test("preserves EXT-X-MEDIA audio declarations", () => {
  const audioLine =
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Default",DEFAULT=YES,URI="audio/main.m3u8"';
  const input = [
    "#EXTM3U",
    audioLine,
    '#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=640x360,AUDIO="audio"',
    "360.m3u8",
    '#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720,AUDIO="audio"',
    "720.m3u8"
  ].join("\n");

  const output = rewriteMasterPlaylist(input);
  assert.match(output, new RegExp(audioLine.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(countStreamVariants(output), 2);
});

test("chooses the last valid variant when all quality attributes are missing", () => {
  const input = [
    "#EXTM3U",
    "#EXT-X-STREAM-INF:CODECS=\"avc1.4d401f\"",
    "first.m3u8",
    "#EXT-X-STREAM-INF:CODECS=\"avc1.4d401f\"",
    "last.m3u8"
  ].join("\n");

  const output = rewriteMasterPlaylist(input);
  assert.match(output, /last\.m3u8/);
  assert.match(output, /first\.m3u8/);
  assert.match(infoLineForUri(output, "last.m3u8"), /BANDWIDTH=1(?:,|$)/);
  assert.match(
    infoLineForUri(output, "first.m3u8"),
    /BANDWIDTH=2147483647(?:,|$)/
  );
});
