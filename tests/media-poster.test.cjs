'use strict';
// Regressionstests fuer Video-Poster unter pbs.twimg.com/media/<hash> (new X-web DOM).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'xLoader.user.js'), 'utf8');

const domBlock = src.slice(src.indexOf('// ============================ DOM-Medien-Extraktion'), src.indexOf('// ============================ X-API (Video-/GIF-URLs)'));
const resolveBlock = src.slice(src.indexOf('function normBase('), src.indexOf('function syndicationToken('));
const mergeBlock = src.slice(src.indexOf('async function mergeDomItems('), src.indexOf('function syndicationToken('));
const combined = domBlock + '\n' + resolveBlock;

function context(entriesRef, fakeNow, logs) {
  const performance = {
    getEntriesByType: type => type === 'resource' ? entriesRef.slice() : [],
    now: () => fakeNow.now,
  };
  const ctx = {
    URL, Uint8Array, Error, Promise, Number, String, Math, Object, Array, Set,
    CONFIG: {
      tweetSelector: 'article',
      mediaSelectors: ['img', 'video', 'source'],
      containerSelector: '[data-testid="none"]',
      dataUrlAttrs: [],
      performanceEntryMaxAgeMs: 30000,
    },
    performance,
    document: { querySelectorAll: () => [] },
    Date: { now: () => fakeNow.now },
    ensureNotCancelled() {},
    abortableDelay: async ms => { fakeNow.now += ms; },
    log: { info: m => logs.push('I ' + m), warn: m => logs.push('W ' + m), error: m => logs.push('E ' + m) },
    renderedTweetMedia: () => [],
    getTweetId: () => '1',
    mediaIdOf,
    extFromUrl: url => /\.png(?:\?|$)/i.test(url) ? 'png' : 'jpg',
  };
  vm.createContext(ctx);
  vm.runInContext(combined, ctx);
  return ctx;
}

class El {
  constructor(tag, attrs) {
    this.tagName = tag.toUpperCase(); this.attrs = attrs || {}; this.children = []; this.parent = null;
    this.src = this.attrs.src || ''; this.currentSrc = this.src;
    this.isConnected = true; this.paused = true; this.muted = false;
    this.videoWidth = 0; this.videoHeight = 0;
  }
  append(c) { c.parent = this; this.children.push(c); return c; }
  getAttribute(n) { return n in this.attrs ? String(this.attrs[n]) : null; }
  matches(sel) {
    const s = sel.trim();
    if (s === 'video[poster]') return this.tagName === 'VIDEO' && 'poster' in this.attrs;
    if (s.indexOf('img[src*="amplify_video_thumb"]') === 0) return this.tagName === 'IMG' && String(this.src).indexOf('amplify_video_thumb') !== -1;
    if (s.indexOf('img[src*="ext_tw_video_thumb"]') === 0) return this.tagName === 'IMG' && String(this.src).indexOf('ext_tw_video_thumb') !== -1;
    return s.split(',').map(x => x.trim().toUpperCase()).includes(this.tagName);
  }
  closest(sel) { for (let n = this; n; n = n.parent) if (n.matches(sel)) return n; return null; }
  querySelectorAll(sel) {
    const want = sel.split(',').map(s => s.trim()); const out = [];
    (function walk(n) { for (const c of n.children) { if (want.some(w => c.matches(w))) out.push(c); walk(c); } })(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  play() { this.paused = false; if (this.onPlay) this.onPlay(); return Promise.resolve(); }
  pause() { this.paused = true; }
}

function mediaIdOf(u) {
  const m = String(u).match(/(?:amplify_video|ext_tw_video|tweet_video)[^/]*\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

test('bestVideoUrlForMediaId bevorzugt die Master-Playlist vor Varianten', () => {
  const entries = [
    { name: 'https://video.twimg.com/amplify_video/123/pl/masterToken.m3u8?tag=29', startTime: 10 },
    { name: 'https://video.twimg.com/amplify_video/123/pl/avc1/1280x720/variantToken.m3u8', startTime: 20 },
    { name: 'https://video.twimg.com/amplify_video/123/pl/mp4a/128000/audioToken.m3u8', startTime: 30 },
  ];
  const ctx = context(entries, { now: 1000 }, []);
  assert.equal(ctx.bestVideoUrlForMediaId('123'), entries[0].name);
  assert.equal(ctx.isMasterHlsUrl(entries[0].name), true);
  assert.equal(ctx.isMasterHlsUrl(entries[1].name), false);
});

test('isTweetVideoPosterUrl erkennt /media/-Poster nur am video[poster], nicht bei Fotos', () => {
  const ctx = context([], { now: 1000 }, []);
  const article = new El('article');
  const video = article.append(new El('video', { poster: 'https://pbs.twimg.com/media/AbCdEf?format=jpg&name=medium', src: 'blob:https://x.com/a' }));
  const poster = video.getAttribute('poster');
  assert.equal(ctx.isTweetVideoPosterUrl(article, poster), true);
  assert.equal(ctx.isTweetVideoPosterUrl(article, 'https://pbs.twimg.com/media/OtherHash?format=jpg&name=medium'), false);

  const photoArticle = new El('article');
  const img = photoArticle.append(new El('img', { src: 'https://pbs.twimg.com/media/PhotoHash?format=jpg&name=large' }));
  img.src = img.getAttribute('src'); img.currentSrc = img.src;
  assert.equal(ctx.isTweetVideoPosterUrl(photoArticle, img.src), false);
});

test('resolveHiddenPosterVideoUrls startet stumm, findet Medien-ID ueber Aufloesung und nimmt Master', async () => {
  const entries = []; const logs = []; const fakeNow = { now: 1000 };
  const ctx = context(entries, fakeNow, logs);
  const poster = 'https://pbs.twimg.com/media/PosterHash?format=jpg&name=medium';
  const video = new El('video', { poster, src: 'blob:https://x.com/a' });
  video.videoWidth = 1280; video.videoHeight = 720;
  video.onPlay = () => {
    entries.push({ name: 'https://video.twimg.com/amplify_video/222/pl/masterToken.m3u8?tag=29', startTime: fakeNow.now });
    entries.push({ name: 'https://video.twimg.com/amplify_video/222/pl/avc1/1280x720/variantToken.m3u8', startTime: fakeNow.now + 5 });
  };
  video.parentElement = { querySelector: () => video, click() {} };
  const article = new El('article'); article.append(video);
  const result = await ctx.resolveHiddenPosterVideoUrls(article, [ctx.normBase(poster)], null);
  assert.equal(video.muted, true);
  assert.equal(video.paused, true);
  assert.deepEqual({ ...result }, {
    [ctx.normBase(poster)]: 'https://video.twimg.com/amplify_video/222/pl/masterToken.m3u8?tag=29',
  });
  assert.ok(logs.some(l => /Playlist gefunden/.test(l)));
});

test('mergeDomItems liefert fuer /media/-Poster nur MP4 (kein JPG) und dedupliziert API-Videos', async () => {
  const entries = [
    { name: 'https://video.twimg.com/amplify_video/210/pl/masterToken.m3u8?tag=29', startTime: 100 },
    { name: 'https://video.twimg.com/amplify_video/210/pl/avc1/1280x720/variantToken.m3u8', startTime: 110 },
  ];
  const fakeNow = { now: 1000 };
  const ctx = context(entries, fakeNow, []);
  const poster = 'https://pbs.twimg.com/media/PosterHash?format=jpg&name=medium';
  const article = new El('article');
  const video = article.append(new El('video', { poster, src: 'blob:https://x.com/a' }));
  video.videoWidth = 1280; video.videoHeight = 720;
  video.parentElement = { querySelector: () => video, click() {} };
  const items = await ctx.mergeDomItems(article, [], null);
  assert.deepEqual(items.map(x => ({ url: x.url, ext: x.ext })), [{
    url: 'https://video.twimg.com/amplify_video/210/pl/masterToken.m3u8?tag=29', ext: 'mp4',
  }]);
  const api = { url: 'https://video.twimg.com/amplify_video/210/vid/avc1/1280x720/a.mp4?tag=29', ext: 'mp4' };
  const deduped = await ctx.mergeDomItems(article, [api], null);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].url, api.url);
});

test('mergeDomItems speichert unaufloesbare /media/-Poster nicht als JPG', async () => {
  const logs = []; const fakeNow = { now: 1000 };
  const ctx = context([], fakeNow, logs);
  const poster = 'https://pbs.twimg.com/media/PosterHash?format=jpg&name=medium';
  const article = new El('article');
  const video = article.append(new El('video', { poster, src: 'blob:https://x.com/a' }));
  video.videoWidth = 1280; video.videoHeight = 720;
  video.parentElement = { querySelector: () => video, click() {} };
  const items = await ctx.mergeDomItems(article, [], null);
  assert.deepEqual([...items], []);
  assert.ok(logs.some(l => /^W Video-Auflösung \(Medien-Poster\)/.test(l)));
});

test('mergeDomItems laesst normale Foto-Tweets weiter als JPG durch', async () => {
  const ctx = context([], { now: 1000 }, []);
  const article = new El('article');
  const img = article.append(new El('img', { src: 'https://pbs.twimg.com/media/PhotoHash?format=jpg&name=large' }));
  img.src = img.getAttribute('src'); img.currentSrc = img.src;
  const items = await ctx.mergeDomItems(article, [], null);
  assert.deepEqual(items.map(x => ({ url: x.url, ext: x.ext })), [{
    url: 'https://pbs.twimg.com/media/PhotoHash?format=jpg&name=large', ext: 'jpg',
  }]);
});

test('performanceHlsFromTweet bevorzugt die Master-Playlist', () => {
  const entries = [
    { name: 'https://video.twimg.com/amplify_video/333/pl/masterToken.m3u8?tag=29', startTime: 10 },
    { name: 'https://video.twimg.com/amplify_video/333/pl/avc1/1280x720/variantToken.m3u8', startTime: 20 },
  ];
  const ctx = context(entries, { now: 1000 }, []);
  const article = new El('article');
  const img = article.append(new El('img', { src: 'https://pbs.twimg.com/amplify_video_thumb/333/img/poster.jpg' }));
  img.src = img.getAttribute('src'); img.currentSrc = img.src;
  const found = ctx.performanceHlsFromTweet(article);
  assert.equal(found.length, 1);
  assert.equal(found[0].url, entries[0].name);
  assert.equal(found[0].hls, true);
});
