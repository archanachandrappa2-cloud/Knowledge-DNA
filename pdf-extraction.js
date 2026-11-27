
'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Worker } = require('node:worker_threads');

function fileKind(bytes) {
  if (!bytes?.length) return null;
  if (bytes.subarray(0, 1024).includes(Buffer.from('%PDF-'))) return 'pdf';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
      (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')) return 'image';
  return null;
}

const documentError = (status, message) => Object.assign(new Error(message), { status });

function makeExtractionService(limits) {
  const jobs = new Map();
  let active = false;
  const retentionMs = 15 * 60 * 1000;

  function extract(buffer, kind, language, onProgress = () => {}) {
    if (active) throw documentError(429, 'Another document is being read. Try again when that extraction completes.');
    active = true;
    return new Promise((resolve, reject) => {
      const bytes = Uint8Array.from(buffer);
      const worker = new Worker(path.join(__dirname, 'ocr', 'extraction-worker.js'), {
        workerData: { bytes, kind, language, limits }, transferList: [bytes.buffer]
      });
      let settled = false;
      const timer = setTimeout(() => finish(documentError(504, 'Extraction timed out. Split the file into smaller page ranges and try again.')), retentionMs);
      function finish(error, result) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void worker.terminate().catch(() => {});
        if (error) reject(error);
        else resolve(result);
      }
      worker.on('message', (message) => {
        if (message.type === 'progress') onProgress(message);
        else if (message.type === 'complete') finish(null, message.result);
        else finish(documentError(message.status || 422, message.message));
      });
      worker.once('error', () => finish(documentError(503, 'Document extraction is unavailable. Check the OCR installation and try again.')));
      worker.once('exit', () => finish(documentError(503, 'The extraction worker stopped before producing text. Please retry.')));
    }).finally(() => { active = false; });
  }

  function start(buffer, kind, language) {
    const now = Date.now();
    for (const [id, item] of jobs) {
      if (item.expiresAt && item.expiresAt <= now) jobs.delete(id);
    }
    if (active || jobs.size >= 12) throw documentError(429, 'The extraction queue is busy. Try again shortly.');
    const id = randomUUID();
    const job = { state: 'running', page: 0, total: 0, message: 'Preparing document extraction.' };
    jobs.set(id, job);
    void extract(buffer, kind, language, ({ page, total, message }) => {
      Object.assign(job, { page, total, message });
    }).then((result) => {
      Object.assign(job, { state: 'complete', result, message: 'Document extraction complete.' });
    }).catch((error) => {
      Object.assign(job, { state: 'failed', message: error.message, code: error.status || 422 });
    }).finally(() => { job.expiresAt = Date.now() + retentionMs; });
    return { id, ...job };
  }

  function get(id) {
    const job = jobs.get(id);
    if (!job || (job.expiresAt && job.expiresAt <= Date.now())) {
      jobs.delete(id);
      return null;
    }
    const { expiresAt, ...status } = job;
    return status;
  }

  return { extract, start, get };
}

module.exports = { makeExtractionService, fileKind };
