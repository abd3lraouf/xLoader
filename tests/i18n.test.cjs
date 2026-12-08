// Sprachauswahl und Übersetzung der sichtbaren Texte (v1.0.45).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../xLoader.user.js'), 'utf8');
const block = source.slice(source.indexOf('// ============================ Sprache (i18n)'),
  source.indexOf('// ============================ Sprache Ende'));

function load(languages, stored) {
  const store = new Map(stored ? [['xloader-lang', stored]] : []);
  const ctx = {
    navigator: { languages },
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) }
  };
  vm.createContext(ctx);
  vm.runInContext(block + '\n;globalThis.X={t,localizeError,I18N,get LANG(){return LANG}};', ctx);
  return ctx.X;
}

test('browser language picks the table, unknown languages fall back to English', () => {
  assert.equal(load(['de-DE', 'en']).LANG, 'de');
  assert.equal(load(['ru']).LANG, 'ru');
  assert.equal(load(['ar-EG', 'fr']).LANG, 'en');
  assert.equal(load(['ar-EG', 'ru-RU']).LANG, 'ru');
  assert.equal(load([]).LANG, 'en');
});

test('stored language overrides the browser language', () => {
  assert.equal(load(['de-DE'], 'en').LANG, 'en');
  assert.equal(load(['en-US'], 'auto').LANG, 'en');
  assert.equal(load(['en-US'], 'xx').LANG, 'en');
});

test('menu labels are English by default', () => {
  const X = load(['en-US']);
  assert.equal(X.t('menu.language', { name: 'English' }), 'Language: English (click to change)');
  assert.equal(X.t('menu.clearCache'), 'Clear media cache');
  assert.equal(X.t('menu.template', { template: '@{handle}_{id}_{index}.{ext}' }),
    'Change filename pattern: @{handle}_{id}_{index}.{ext}');
});

test('placeholders without a value stay in the text', () => {
  const X = load(['en-US']);
  assert.match(X.t('prompt.template'), /\{handle\} \{id\} \{index\} \{ext\} \{date\} \{time\} \{type\}/);
  assert.equal(X.t('progress.loadingPct', { i: 1, n: 2, pct: 40 }), 'Downloading 1/2 … 40%');
});

test('every language defines every English key', () => {
  const X = load(['en-US']);
  const keys = Object.keys(X.I18N.en);
  for (const lang of Object.keys(X.I18N)) {
    assert.deepEqual(Object.keys(X.I18N[lang]).sort(), keys.slice().sort(), lang);
  }
});

test('known German errors are shown in the user language, internals stay as they are', () => {
  const X = load(['en-US']);
  assert.equal(X.localizeError('Download vom Benutzer abgebrochen'), 'Download cancelled');
  assert.equal(X.localizeError('HLS-Dateiauswahl benötigt einen neuen Klick; erneut klicken'),
    'The save dialog needs a fresh click – click the button again');
  assert.equal(X.localizeError('Download unvollständig'), 'The download was incomplete – click again');
  assert.equal(X.localizeError('Download: leere Datei'), 'The download was incomplete – click again');
  assert.equal(X.localizeError('GM_download: Timeout'), 'No response (timeout)');
  assert.equal(X.localizeError('HLS: ftyp fehlt'), 'HLS: ftyp fehlt');
  assert.equal(X.localizeError(''), 'unknown error');
});
