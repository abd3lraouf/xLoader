'use strict';
// Regressionstests für die Dezember-2026-Fixes (DOM/HLS, Multi-moof, Firefox-ArrayBuffer).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'xLoader.user.js'), 'utf8');

// ---------- 1) DOM: <video poster> und tweet_video_thumb ----------
const domBlock = src.slice(src.indexOf('// ============================ DOM-Medien-Extraktion'), src.indexOf('// ============================ X-API (Video-/GIF-URLs)'));
class El {
  constructor(tag, attrs) {
    this.tagName = tag.toUpperCase(); this.attrs = attrs || {}; this.children = []; this.parent = null;
    this.src = this.attrs.src || ''; this.currentSrc = this.src;
  }
  append(c) { c.parent = this; this.children.push(c); return c; }
  getAttribute(n) { return n in this.attrs ? String(this.attrs[n]) : null; }
  matches(sel) { return sel.split(',').map(s => s.trim().toUpperCase()).includes(this.tagName); }
  closest(sel) { for (let n = this; n; n = n.parent) if (n.matches(sel)) return n; return null; }
  querySelectorAll(sel) {
    const want = sel.split(',').map(s => s.trim().toUpperCase()); const out = [];
    (function walk(n) { for (const c of n.children) { if (want.includes(c.tagName)) out.push(c); walk(c); } })(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
const domCtx = { CONFIG: { tweetSelector: 'article', mediaSelectors: ['img', 'video', 'source'], containerSelector: '[data-testid="none"]', dataUrlAttrs: [] }, URL, String, Array };
vm.createContext(domCtx);
vm.runInContext(domBlock, domCtx);

test('extractDomMedia erfasst das <video poster> eines blob:-Players', () => {
  const article = new El('article');
  const video = article.append(new El('video', { src: 'blob:https://x.com/abc', poster: 'https://pbs.twimg.com/amplify_video_thumb/1234567890123456789/img/poster.jpg' }));
  video.src = 'blob:https://x.com/abc';
  const urls = domCtx.extractDomMedia(article);
  assert.deepEqual([...urls], ['https://pbs.twimg.com/amplify_video_thumb/1234567890123456789/img/poster.jpg']);
});

test('extractDomMedia leitet aus tweet_video_thumb die MP4-URL ab', () => {
  const article = new El('article');
  const img = article.append(new El('img', { src: 'https://pbs.twimg.com/tweet_video_thumb/AbCdEfGhIjKlMnOpQ?format=jpg&name=small' }));
  img.src = 'https://pbs.twimg.com/tweet_video_thumb/AbCdEfGhIjKlMnOpQ?format=jpg&name=small'; img.currentSrc = img.src;
  assert.deepEqual([...domCtx.extractDomMedia(article)], ['https://video.twimg.com/tweet_video/AbCdEfGhIjKlMnOpQ.mp4']);
});

// ---------- 2) HLS-Auflösung: video[poster] + Performance-Einträge ----------
const resolveBlock = src.slice(src.indexOf('function normBase('), src.indexOf('/**\n     * Ergänzt API-Medien'));
const isProgressive = u => /^https:\/\/video\.twimg\.com\/(?:amplify_video|ext_tw_video|tweet_video)\/.*\.mp4(?:\?|$)/.test(u) && /\/vid\/[^/]+\/\d+x\d+\/[^/]+\.mp4$|^\/tweet_video\//.test(new URL(u).pathname);
const hlsUrl = u => /^https:\/\/video\.twimg\.com\/.+\.m3u8(?:\?|$)/.test(u);
const mediaIdOf = u => { const m = String(u).match(/(?:amplify_video|ext_tw_video|tweet_video)[^/]*\/([A-Za-z0-9_-]+)/); return m ? m[1] : null; };

function resolveCtx(entries, fakeNowRef, logs) {
  const ctx = {
    URL, isProgressiveVideoUrl: isProgressive, hlsUrl, mediaIdOf, collectVideoUrls: () => [],
    ensureNotCancelled() {}, abortableDelay: async ms => { fakeNowRef.now += 1000; },
    performance: { getEntriesByType: () => entries },
    Date: { now: () => fakeNowRef.now },
    log: { info: m => logs.push('I ' + m), warn: m => logs.push('W ' + m), error: m => logs.push('E ' + m) },
  };
  vm.createContext(ctx);
  vm.runInContext(resolveBlock, ctx);
  return ctx;
}

test('resolvableVideoEntryUrl akzeptiert Video-HLS und progressive MP4s, überspringt Audio-Playlists', () => {
  const ctx = resolveCtx([], { now: 1000000 }, []);
  const base = 'https://video.twimg.com/amplify_video/1234567890123456789/';
  assert.equal(ctx.resolvableVideoEntryUrl(base + 'pl/avc1/812x720/playlist.m3u8'), base + 'pl/avc1/812x720/playlist.m3u8');
  assert.equal(ctx.resolvableVideoEntryUrl(base + 'vid/avc1/812x720/x.mp4?tag=29'), base + 'vid/avc1/812x720/x.mp4?tag=29');
  assert.equal(ctx.resolvableVideoEntryUrl(base + 'pl/mp4a/64000/playlist.m3u8'), null);
  assert.equal(ctx.resolvableVideoEntryUrl('https://example.test/pl/master.m3u8'), null);
});

test('resolvePosterVideoUrls findet video[poster] und startet die Wiedergabe stumm', async () => {
  const entries = []; const logs = []; const fakeNow = { now: 1000000 };
  const videoPl = 'https://video.twimg.com/amplify_video/1234567890123456789/pl/avc1/812x720/playlist.m3u8';
  let played = 0;
  const video = {
    tagName: 'VIDEO', isConnected: true, muted: false, paused: true,
    getAttribute: n => n === 'poster' ? 'https://pbs.twimg.com/amplify_video_thumb/1234567890123456789/img/poster.jpg' : (n === 'src' ? 'blob:https://x.com/abc' : null),
    closest: () => null, querySelectorAll: () => [], querySelector: () => null, pause() {},
    play() { played++; entries.push({ name: 'https://video.twimg.com/amplify_video/1234567890123456789/pl/mp4a/64000/playlist.m3u8' }, { name: videoPl }); return Promise.resolve(); },
  };
  video.parentElement = { querySelector: () => video, click() {} };
  const tweet = { querySelectorAll: sel => sel === 'video[poster]' ? [video] : [] };
  const ctx = resolveCtx(entries, fakeNow, logs);
  const resolved = await ctx.resolvePosterVideoUrls(tweet, ['1234567890123456789'], null);
  assert.equal(played, 1);
  assert.equal(video.muted, true);
  assert.deepEqual({ ...resolved }, { '1234567890123456789': videoPl });
  assert.ok(logs.some(l => /Playlist gefunden/.test(l)));
});

test('resolvePosterVideoUrls ignoriert reine Audio-Playlists und loggt die offenen Ziele', async () => {
  const entries = []; const logs = []; const fakeNow = { now: 1000000 };
  const video = {
    tagName: 'VIDEO', isConnected: true, muted: false, paused: true,
    getAttribute: n => n === 'poster' ? 'https://pbs.twimg.com/amplify_video_thumb/1234567890123456789/img/poster.jpg' : null,
    closest: () => null, querySelectorAll: () => [], querySelector: () => null, pause() {},
    play() { entries.push({ name: 'https://video.twimg.com/amplify_video/1234567890123456789/pl/mp4a/64000/playlist.m3u8' }); return Promise.resolve(); },
  };
  video.parentElement = { querySelector: () => video, click() {} };
  const tweet = { querySelectorAll: sel => sel === 'video[poster]' ? [video] : [] };
  const ctx = resolveCtx(entries, fakeNow, logs);
  const resolved = await ctx.resolvePosterVideoUrls(tweet, ['1234567890123456789'], null);
  assert.deepEqual({ ...resolved }, {});
  assert.ok(logs.some(l => /^W Video-Auflösung: 1 von 1 Ziel\(en\) nach/.test(l)));
});

// ---------- 3) mp4ValidateFragment: mehrere moof-Fragmente ----------
const mp4Block = src.slice(src.indexOf('function mp4Boxes('), src.indexOf('function validateTsSegment('));
const mp4Ctx = {};
vm.createContext(mp4Ctx);
vm.runInContext(mp4Block, mp4Ctx);
function box(type, payload) {
  const b = Buffer.alloc(8 + payload.length);
  b.writeUInt32BE(b.length, 0); b.write(type, 4, 'ascii'); payload.copy(b, 8); return b;
}
function fragment(trackId, time, samples, mediaBytes) {
  const tfhd = Buffer.alloc(8); tfhd.writeUInt32BE(trackId, 4);
  const tfdt = Buffer.alloc(8); tfdt.writeUInt32BE(time, 4);
  const trun = Buffer.alloc(8); trun.writeUInt32BE(samples, 4);
  const traf = box('traf', Buffer.concat([box('tfhd', tfhd), box('tfdt', tfdt), box('trun', trun)]));
  const moof = box('moof', Buffer.concat([box('mfhd', Buffer.alloc(8)), traf]));
  return Buffer.concat([moof, box('mdat', Buffer.alloc(mediaBytes, 1))]);
}
test('mp4ValidateFragment akzeptiert ein einzelnes Fragment', () => {
  const r = mp4Ctx.mp4ValidateFragment(new Uint8Array(fragment(1, 0, 2, 20)), [1]);
  assert.equal(r.decodeTime, 0); assert.equal(r.samples, 2);
});
test('mp4ValidateFragment akzeptiert mehrere moof/mdat-Paare in einem Segment', () => {
  const seg = Buffer.concat([fragment(1, 0, 91, 200), fragment(1, 3032000, 33, 80)]);
  const r = mp4Ctx.mp4ValidateFragment(new Uint8Array(seg), [1]);
  assert.equal(r.decodeTime, 0); assert.equal(r.samples, 124);
});
test('mp4ValidateFragment lehnt unbekannte Track-IDs und fehlende moofs weiter ab', () => {
  assert.throws(() => mp4Ctx.mp4ValidateFragment(new Uint8Array(fragment(2, 0, 1, 10)), [1]), /unbekannte Fragment-Track-ID/);
  assert.throws(() => mp4Ctx.mp4ValidateFragment(new Uint8Array(box('mdat', Buffer.alloc(10, 1))), [1]), /unvollständiges MP4-Medienfragment/);
});

// ---------- 4) Firefox: ArrayBuffer-Fallback für direkte Downloads ----------
const bufferBlock = src.slice(src.indexOf('function downloadSelectedFileBuffer('), src.indexOf('async function downloadSelectedFileStream('));
function bufferCtx(opts) {
  const state = { gm: [], writes: [], closed: 0, opened: 0, aborted: 0, progress: [], logs: [] };
  const ctx = {
    URL, Uint8Array, Error, Promise, Number, String, Math,
    ensureNotCancelled(signal) { if (signal && signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; } },
    downloadAbortError() { const e = new Error('Download vom Benutzer abgebrochen'); e.name = 'AbortError'; return e; },
    isCancellation(e, signal) { return !!(signal && signal.aborted) || !!(e && e.name === 'AbortError'); },
    onDownloadAbort(signal, fn) { if (!signal) return () => {}; if (signal.aborted) { fn(); return () => {}; } signal.addEventListener('abort', fn, { once: true }); return () => signal.removeEventListener('abort', fn); },
    assertFullHttpResponse(status) { if (status !== 200) throw new Error('Download HTTP ' + status); },
    assertMediaContentType() {},
    mediaTotalFromHeaders(h) { const m = /content-length:\s*(\d+)/i.exec(h || ''); return m ? Number(m[1]) : 0; },
    assertMediaPrefix(bytes) { if (!bytes || bytes.length < 12) throw new Error('Download: unplausibler Medieninhalt'); },
    log: { info() {}, warn: m => state.logs.push(m), error() {} },
    GM_xmlhttpRequest: o => { state.gm.push(o); opts.gm(o, state); return { abort() {} }; },
    downloadSelectedFileStream: async () => { throw opts.streamError; },
  };
  vm.createContext(ctx);
  vm.runInContext(bufferBlock, ctx);
  return { ctx, state };
}
const MEDIA = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 53, 0, 0, 0, 0]);
function memFile(state) {
  return { async createWritable() { state.opened++; return { async write(b) { state.writes.push(Buffer.from(b)); }, async close() { state.closed++; }, async abort() { state.aborted++; } }; } };
}
function okArrayBuffer(o, state) {
  queueMicrotask(() => {
    if (o.responseType !== 'arraybuffer') return o.onloadstart({ status: 200, response: {} });
    o.onload({ status: 200, responseHeaders: 'content-type: video/mp4\r\ncontent-length: ' + MEDIA.length, response: MEDIA.slice().buffer });
  });
}
test('kein GM-Stream: Wrapper fällt auf ArrayBuffer zurück und speichert die Bytes', async () => {
  const { ctx, state } = bufferCtx({ streamError: new Error('Tampermonkey liefert keinen Download-Stream'), gm: okArrayBuffer });
  await ctx.downloadSelectedFile('https://video.twimg.com/tweet_video/x.mp4', memFile(state), p => state.progress.push(p));
  assert.equal(state.gm.length, 1);
  assert.equal(state.gm[0].responseType, 'arraybuffer');
  assert.equal(state.closed, 1);
  assert.equal(Buffer.concat(state.writes).length, MEDIA.length);
  assert.ok(state.logs.some(l => /ArrayBuffer-Fallback/.test(l)));
  assert.equal(state.progress.at(-1).done, MEDIA.length);
});
test('echte Stream-Fehler lösen keinen ArrayBuffer-Fallback aus', async () => {
  const http = bufferCtx({ streamError: new Error('Download HTTP 403'), gm: okArrayBuffer });
  await assert.rejects(http.ctx.downloadSelectedFile('u', memFile(http.state), null, null), /HTTP 403/);
  assert.equal(http.state.gm.length, 0); assert.equal(http.state.opened, 0);
  const abortErr = new Error('Download vom Benutzer abgebrochen'); abortErr.name = 'AbortError';
  const ab = bufferCtx({ streamError: abortErr, gm: okArrayBuffer });
  await assert.rejects(ab.ctx.downloadSelectedFile('u', memFile(ab.state), null, null), e => e.name === 'AbortError');
  assert.equal(ab.state.gm.length, 0);
});
test('ArrayBuffer-Fallback meldet HTTP-Fehler ohne Datei anzulegen', async () => {
  const { ctx, state } = bufferCtx({
    streamError: new Error('Tampermonkey liefert keinen Download-Stream'),
    gm: o => queueMicrotask(() => o.onload({ status: 403, responseHeaders: '', response: null })),
  });
  await assert.rejects(ctx.downloadSelectedFile('https://video.twimg.com/tweet_video/x.mp4', memFile(state), null, null), /HTTP 403/);
  assert.equal(state.opened, 0); assert.equal(state.writes.length, 0);
});
