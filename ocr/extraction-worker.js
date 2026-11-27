
'use strict';

const path = require('node:path');
const { parentPort, workerData } = require('node:worker_threads');
const { createCanvas, loadImage, DOMMatrix, ImageData, Path2D } = require('@napi-rs/canvas');

globalThis.DOMMatrix ??= DOMMatrix;
globalThis.ImageData ??= ImageData;
globalThis.Path2D ??= Path2D;

const languageCodes = { en: 'eng', kn: 'kan', hi: 'hin' };
const modelNames = { en: 'English', kn: 'Kannada', hi: 'Hindi' };
const meaningful = (text) => (text.match(/[\p{L}\p{N}]/gu) || []).length;
const compact = (text) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

class CanvasFactory {
  create(width, height) {
    const canvas = createCanvas(Math.ceil(width), Math.ceil(height));
    return { canvas, context: canvas.getContext('2d') };
  }

  getNoAlphaContext(canvas) {
    return canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  }

  reset(target, width, height) {
    target.canvas.width = Math.ceil(width);
    target.canvas.height = Math.ceil(height);
  }

  destroy(target) {
    target.canvas.width = target.canvas.height = 1;
    target.canvas = target.context = null;
  }
}

function extractedText(items) {
  return items.map((item) => typeof item.str === 'string'
    ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim();
}

function dimensions(width, height, scale) {
  const factor = Math.min(scale, 3200 / Math.max(width, height), Math.sqrt(7200000 / (width * height)));
  return { factor, width: Math.max(1, Math.ceil(width * factor)), height: Math.max(1, Math.ceil(height * factor)) };
}

async function pdfImage(page) {
  const pageSize = page.getViewport({ scale: 1 });
  const { factor, width, height } = dimensions(pageSize.width, pageSize.height, 3);
  const viewport = page.getViewport({ scale: factor });
  const canvas = createCanvas(width, height);
  await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport, background: '#fff' }).promise;
  return canvas.toBuffer('image/png');
}

function inputImageDimensions(bytes) {
  if (bytes.length >= 24 && bytes[0] === 137) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  if (bytes.length >= 30 && bytes.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = bytes.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
    if (chunk === 'VP8L') {
      const bits = bytes.readUInt32LE(21);
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
    }
    if (chunk === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  }
  const sof = new Set([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207]);
  if (bytes[0] === 255 && bytes[1] === 216) {
    let index = 2;
    while (index + 8 < bytes.length && bytes[index] === 255) {
      while (bytes[index] === 255) index += 1;
      const marker = bytes[index++];
      if (index + 7 >= bytes.length || marker === 218 || marker === 217) break;
      if (sof.has(marker)) return [bytes.readUInt16BE(index + 5), bytes.readUInt16BE(index + 3)];
      const length = bytes.readUInt16BE(index);
      if (length < 2) break;
      index += length;
    }
  }
  return [];
}

async function resizedImage(bytes) {
  const original = Buffer.from(bytes);
  const [inputWidth, inputHeight] = inputImageDimensions(original);
  if (!inputWidth || !inputHeight) throw Object.assign(new Error('The image has invalid or unsupported dimensions.'), { status: 422 });
  if (inputWidth * inputHeight > 40000000) throw Object.assign(
    new Error('The image exceeds 40 megapixels. Resize the scan and upload it again.'), { status: 413 });
  const picture = await loadImage(original);
  const { width, height } = dimensions(picture.width, picture.height, 1);
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(picture, 0, 0, width, height);
  return canvas.toBuffer('image/png');
}

async function extract({ bytes, kind, language, limits }, update) {
  let ocr;
  let pdfTask;
  const warnings = [];
  const records = [];
  const pages = [];
  let sourceBytes = 0;

  function append(page, method, text, confidence) {
    sourceBytes += Buffer.byteLength(text) + (pages.length > 0 ? 3 : 0);
    if (sourceBytes > limits.maxBytes) {
      throw Object.assign(new Error('Extracted text exceeds the configured ' + limits.maxBytes.toLocaleString() + ' byte limit. Split the document.'), { status: 413 });
    }
    pages.push(text);
    records.push({ page, method, ...(confidence === undefined ? {} : { confidence }) });
  }

  async function recognize(image, page, total) {
    if (!ocr) {
      update(page, total, 'Loading the ' + modelNames[language] + ' OCR model.');
      const { createWorker } = require('tesseract.js');
      const code = languageCodes[language];
      const packageRoot = path.dirname(require.resolve('@tesseract.js-data/' + code + '/package.json'));
      ocr = await createWorker(code, 1, { langPath: path.join(packageRoot, '4.0.0_best_int'), cacheMethod: 'none' });
    }
    update(page, total, 'Recognizing text on page ' + page + ' of ' + total + '.');
    let timeout;
    try {
      const result = await Promise.race([
        ocr.recognize(image),
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Page OCR timed out')), 45000); })
      ]);
      return { text: result.data.text.trim(), confidence: Math.round(result.data.confidence || 0) };
    } catch (error) {
      await ocr.terminate().catch(() => {});
      ocr = null;
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function withOcr(native, image, page, total) {
    let recognized;
    try {
      recognized = await recognize(await image(), page, total);
    } catch (error) {
      if (error.status) throw error;
      warnings.push('Page ' + page + ' could not be recognized. Check the scan quality or OCR language.');
    }
    if (!recognized || meaningful(recognized.text) < 3 || recognized.confidence < 20) {
      if (recognized) warnings.push('Page ' + page + ' was unreadable. Use a clearer scan or check the OCR language.');
      return append(page, native ? 'selectable' : 'unreadable', native);
    }
    if (recognized.confidence < 55) warnings.push('Page ' + page + ' has low-confidence OCR. Review its text before continuing.');
    if (!native) return append(page, 'ocr', recognized.text, recognized.confidence);
    const original = compact(native);
    const words = compact(recognized.text);
    if (original.includes(words)) return append(page, 'selectable', native);
    const extra = words.includes(original)
      ? recognized.text.split(/\r?\n/u).filter((line) => !original.includes(compact(line))).join('\n').trim()
      : recognized.text;
    return extra ? append(page, 'mixed', native + '\n' + extra, recognized.confidence) : append(page, 'selectable', native);
  }

  try {
    if (kind === 'image') {
      update(1, 1, 'Reading image.');
      await withOcr('', () => resizedImage(bytes), 1, 1);
    } else {
      const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      pdfTask = getDocument({
        data: bytes, isEvalSupported: false, useSystemFonts: false, maxImageSize: 55000000, CanvasFactory,
        standardFontDataUrl: path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'standard_fonts').split(path.sep).join('/') + '/'
      });
      const pdf = await pdfTask.promise;
      if (pdf.numPages > limits.pdfPages) throw Object.assign(
        new Error('This PDF has ' + pdf.numPages + ' pages. The configured limit is ' + limits.pdfPages + ' pages.'), { status: 413 }
      );
      const rasterOperators = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
      for (let index = 1; index <= pdf.numPages; index += 1) {
        update(index, pdf.numPages, 'Reading page ' + index + ' of ' + pdf.numPages + '.');
        let page;
        try {
          page = await pdf.getPage(index);
          const content = await page.getTextContent();
          const native = extractedText(content.items);
          const count = meaningful(native);
          const raster = count > 0 && count < 65
            ? (await page.getOperatorList()).fnArray.some((op) => rasterOperators.has(op)) : false;
          if (count < 3 || raster) await withOcr(count ? native : '', () => pdfImage(page), index, pdf.numPages);
          else append(index, 'selectable', native);
        } catch (error) {
          if (error.status === 413) throw error;
          warnings.push('Page ' + index + ' could not be read and its page number was retained.');
          append(index, 'unreadable', '');
        } finally {
          page?.cleanup();
        }
      }
    }
    const source = pages.join('\n\f\n');
    if (!meaningful(source)) throw Object.assign(
      new Error(warnings[0] || 'No readable text was found. Try a clearer scan or select the correct OCR language.'), { status: 422 }
    );
    return { source, pages: pages.length, sourceBytes, pageDetails: records, warnings,
      ocrPages: records.filter(({ method }) => method === 'ocr' || method === 'mixed').length,
      unreadablePages: records.filter(({ method }) => method === 'unreadable').map(({ page }) => page) };
  } finally {
    await pdfTask?.destroy().catch(() => {});
    await ocr?.terminate().catch(() => {});
  }
}

if (parentPort) {
  extract(workerData, (page, total, message) => parentPort.postMessage({ type: 'progress', page, total, message }))
    .then((result) => parentPort.postMessage({ type: 'complete', result }))
    .catch((error) => {
      const message = error.status ? error.message : error.name === 'PasswordException'
        ? 'This PDF is password protected. Upload an unlocked copy.'
        : 'This document could not be read. Check that the file is a valid PDF or image.';
      parentPort.postMessage({ type: 'failed', status: error.status || 422, message });
    });
}
