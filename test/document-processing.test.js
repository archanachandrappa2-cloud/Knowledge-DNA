
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { createApp } = require('../server');
const { estimateTokens, splitDocument, mergeSections } = require('../document-processing');

function words(count) {
  return Array.from({ length: count }, (_, index) =>
    'term' + index + ((index + 1) % 500 === 0 ? '.\r\n\r\n' : (index + 1) % 25 === 0 ? '. ' : ' ')).join('').trimEnd();
}

async function serverFor(t, options) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  t.after(() => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); });
  return 'http://127.0.0.1:' + server.address().port;
}

function jsonPost(url, body) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

async function awaitJob(base, id) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await fetch(base + '/api/documents/' + id);
    const job = await response.json();
    assert.equal(response.status, 200, JSON.stringify(job));
    if (job.state !== 'running') return job;
    await wait(12);
  }
  throw Error('Test job did not finish');
}

function mockResult(input) {
  if (input.sectionSummaries) {
    const quote = input.originalExcerpts[0];
    return { summary: 'Combined document summary.', sourceQuotes: [quote], concepts: ['Feedback loop'],
      relationships: [], flashcards: ['Recall', 'Connect', 'Explain'].map((type) => ({
        question: 'What does a system do?', answer: 'It responds to a change.', type
      })), application: 'How would you intervene?', applicationAnswer: 'Identify what is causing the change.' };
  }
  if (input.summaries) return { summary: 'Combined summaries from all sections.' };
  const quote = input.source.match(/\S+/u)[0];
  return { summary: 'A section about a system.', concepts: [
    { key: 'feedback loop', name: 'Feedback loop', evidence: quote },
    { key: quote, name: quote, evidence: quote }
  ], links: [{ from: 'feedback loop', to: quote, label: 'illustrated by' }] };
}

test('chunking preserves all UTF-16 offsets and text at 5,000, 20,000 and 50,000 words', () => {
  for (const count of [5000, 20000, 50000]) {
    const source = '\t' + words(count) + '\n\n';
    const chunks = splitDocument(source, 2200);
    assert.equal(chunks.map((chunk) => chunk.text).join(''), source);
    assert.equal(chunks.at(-1).end, source.length);
    assert.ok(chunks.length > 1);
    assert.ok(chunks.every((chunk) => estimateTokens(chunk.text) <= 2200 && source.slice(chunk.start, chunk.end) === chunk.text));
  }
});

test('chunking preserves Kannada, Hindi, PDF boundaries and oversized Unicode sequences', () => {
  for (const [language, paragraph] of [
    ['kn', 'ತಾಪಮಾನ ಗುರಿಯನ್ನು ತಲುಪಿದಾಗ ಹೀಟರ್ ನಿಲ್ಲುತ್ತದೆ.'],
    ['hi', 'लक्ष्य तापमान पर हीटर बंद हो जाता है।']
  ]) {
    const source = (paragraph + '\r\n\r\n').repeat(80) + '\f\n' + '😀'.repeat(1600);
    const chunks = splitDocument(source, 256, language);
    assert.equal(chunks.map((part) => part.text).join(''), source);
    assert.ok(chunks.every((chunk) => estimateTokens(chunk.text) <= 256 && !/[\uD800-\uDBFF]$/u.test(chunk.text)));
  }
});

test('duplicate concept keys retain every distinct section reference', () => {
  const shared = (key, name, evidence) => ({ summary: 'A section', concepts: [{ key, name, evidence }], links: [] });
  const result = mergeSections([
    { chunk: { index: 1, start: 0, end: 100 }, result: shared('Feedback-loop', 'Feedback loop', 'First quote.') },
    { chunk: { index: 2, start: 100, end: 200 }, result: shared('feedback loop', 'Feedback loops', 'Second quote.') }
  ]);
  assert.equal(result.concepts.length, 1);
  assert.deepEqual(result.concepts[0].references.map((item) => item.section), [1, 2]);
});

test('large-document jobs process all sections across three sizes and retry Groq rate limits', async (t) => {
  let upstream = 0;
  const pauses = [];
  const base = await serverFor(t, {
    env: { GROQ_API_KEY: 'test-only', DOCUMENT_GROQ_TPM: '250000' },
    documentWait: async (milliseconds) => { pauses.push(milliseconds); await wait(1); },
    groqFetch: async (url, options) => {
      const input = JSON.parse(JSON.parse(options.body).messages[1].content);
      assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
      upstream += 1;
      if (upstream === 1) return Response.json({ error: { code: 'rate_limit' } }, { status: 429, headers: { 'retry-after': '1' } });
      if (input.source) assert.ok(estimateTokens(input.source) <= 2200);
      return Response.json({ choices: [{ message: { content: JSON.stringify(mockResult(input)) } }] });
    }
  });
  for (const count of [5000, 20000, 50000]) {
    const source = words(count);
    const created = await jsonPost(base + '/api/documents', { title: 'Large test', source, language: 'en' });
    assert.equal(created.status, 202);
    const job = await awaitJob(base, (await created.json()).id);
    assert.equal(job.state, 'complete', job.message);
    assert.equal(job.completed, job.total);
    assert.equal(job.result.document.sourceBytes, Buffer.byteLength(source));
    assert.equal(job.result.document.reusedSections, 0);
    const shared = job.result.conceptReferences.find((item) => item.name === 'Feedback loop');
    assert.equal(shared.references.length, job.total);
    assert.ok(shared.references.every((ref) => source.slice(ref.start, ref.end).includes(ref.quote)));
  }
  assert.ok(pauses.some((value) => value > 900));
});

test('a permanently failed chunk returns an explicit failed job without a partial path', async (t) => {
  let requests = 0;
  const base = await serverFor(t, {
    env: { GROQ_API_KEY: 'test-only' },
    documentWait: async () => {},
    groqFetch: async () => { requests += 1; return Response.json({}, { status: 503 }); }
  });
  const response = await jsonPost(base + '/api/documents', { title: 'Failure fixture', source: words(5000) });
  const job = await awaitJob(base, (await response.json()).id);
  assert.equal(job.state, 'failed');
  assert.match(job.message, /after 3 attempts/);
  assert.equal(job.result, undefined);
  assert.equal(requests, 3);
});

function pdfWithPages(count) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + Array.from({ length: count }, (_, i) => (4 + i * 2) + ' 0 R').join(' ') + '] /Count ' + count + ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  for (let index = 0; index < count; index += 1) {
    const text = 'BT /F1 10 Tf 15 100 Td (Page ' + (index + 1) + ' contains the complete example on feedback loops.) Tj ET';
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ' +
      (5 + index * 2) + ' 0 R >>', '<< /Length ' + text.length + ' >>\nstream\n' + text + '\nendstream');
  }
  let result = '%PDF-1.4\n';
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(result.length);
    result += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const xref = result.length;
  return result + 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' +
    offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
}

test('PDF extraction reads all pages beyond 30 and rejects over-limit files before returning text', async (t) => {
  const base = await serverFor(t, { env: { DOCUMENT_PDF_MAX_PAGES: '80' } });
  async function upload(pages) {
    const form = new FormData();
    form.append('pdf', new Blob([pdfWithPages(pages)], { type: 'application/pdf' }), 'long.pdf');
    return fetch(base + '/api/pdf', { method: 'POST', body: form });
  }
  const ok = await upload(80);
  assert.equal(ok.status, 200);
  const result = await ok.json();
  assert.equal(result.pages, 80);
  assert.equal(result.source.split('\f').length, 80);
  assert.match(result.source, /Page 80 contains/);
  const rejected = await upload(81);
  assert.equal(rejected.status, 413);
  assert.match((await rejected.json()).error, /80 pages/);
});

module.exports = { pdfWithPages };
