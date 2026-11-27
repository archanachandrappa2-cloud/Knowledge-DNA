
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { createApp } = require('../server');
const { pdf, raster } = require('../ocr/fixtures');

async function serverFor(t) {
  const server = createApp({ env: {} }).listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  t.after(() => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); });
  return 'http://127.0.0.1:' + server.address().port;
}

function upload(base, route, bytes, name, type, language='en') {
  const form = new FormData();
  form.append('pdf', new Blob([bytes], { type }), name);
  form.append('language', language);
  return fetch(base + route, { method: 'POST', body: form });
}

test('mixed PDF keeps selectable text, OCR text, and an unreadable page placeholder with progress', async (t) => {
  const base = await serverFor(t);
  const fixture = pdf([{ selectable: 'Selectable material explains how systems change over time.' }, { scan: 'en', selectable: 'Page two footer' }, {}]);
  const started = await upload(base, '/api/pdf/jobs', fixture, 'mixed.pdf', 'application/pdf');
  assert.equal(started.status, 202);
  const { id } = await started.json();
  let job;
  let pageProgress = false;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const response = await fetch(base + '/api/pdf/jobs/' + id);
    job = await response.json();
    if (job.state !== 'running') break;
    pageProgress ||= job.page > 0 && job.total === 3;
    await wait(150);
  }
  assert.equal(job.state, 'complete', JSON.stringify(job));
  assert.ok(pageProgress);
  assert.equal(job.result.pages, 3);
  const pages = job.result.source.split('\f');
  assert.match(pages[0], /Selectable material/);
  assert.match(pages[1], /thermostat turns off the heater/i);
  assert.match(pages[1], /Page two footer/);
  assert.equal(job.result.pageDetails[1].method, 'mixed');
  assert.equal(pages[2].trim(), '');
  assert.deepEqual(job.result.unreadablePages, [3]);
  assert.ok(job.result.warnings.some((warning) => /Page 3/.test(warning)));
  assert.equal(job.result.ocrPages, 1);
});

test('real Hindi and Kannada raster scans use the selected local OCR models', async (t) => {
  const base = await serverFor(t);
  for (const [language, script] of [['hi', /\p{Script=Devanagari}/u], ['kn', /\p{Script=Kannada}/u]]) {
    const response = await upload(base, '/api/pdf', raster(language).toBuffer('image/png'), 'scan.png', 'image/png', language);
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    assert.equal(result.pages, 1);
    assert.equal(result.ocrPages, 1);
    assert.match(result.source, script);
  }
});

test('wholly unreadable documents return a clear error instead of a selectable text requirement', async (t) => {
  const base = await serverFor(t);
  const response = await upload(base, '/api/pdf', pdf([{}]), 'blank.pdf', 'application/pdf');
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /Page 1/);
});
