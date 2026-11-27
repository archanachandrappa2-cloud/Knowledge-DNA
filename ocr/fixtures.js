
'use strict';

const { existsSync } = require('node:fs');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');

const samples = {
  en: ['The thermostat turns off the heater.', 'A feedback loop keeps temperature stable.'],
  hi: ['लक्ष्य तापमान पर हीटर बंद हो जाता है।', 'संतुलन प्रतिक्रिया तापमान को स्थिर रखती है।'],
  kn: ['ತಾಪಮಾನ ಗುರಿಯನ್ನು ತಲುಪಿದಾಗ ಹೀಟರ್ ನಿಲ್ಲುತ್ತದೆ.', 'ಸಮತೋಲನ ಪ್ರತಿಕ್ರಿಯೆ ತಾಪಮಾನವನ್ನು ಸ್ಥಿರವಾಗಿರಿಸುತ್ತದೆ.']
};

function raster(language) {
  const font = 'C:/Windows/Fonts/Nirmala.ttc';
  if (existsSync(font)) GlobalFonts.registerFromPath(font, 'OCR Fixture');
  const canvas = createCanvas(1700, 550);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  ctx.font = language === 'en' ? '58px Arial' : '56px "OCR Fixture", "Nirmala UI", sans-serif';
  for (const [index, line] of samples[language].entries()) {
    ctx.fillText(line, 80, 150 + index * 110);
  }
  return canvas;
}

function stream(body, header = '') {
  return Buffer.concat([Buffer.from('<< /Length ' + body.length + ' ' + header + ' >>\nstream\n'), body, Buffer.from('\nendstream')]);
}

function pdf(pages) {
  const objects = [Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'), null,
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')];
  const ids = [];
  for (const page of pages) {
    let imageRef = '';
    let draw = '';
    if (page.scan) {
      const image = raster(page.scan);
      const bytes = image.toBuffer('image/jpeg');
      imageRef = '/XObject << /Scan ' + (objects.length + 1) + ' 0 R >>';
      objects.push(stream(bytes, '/Type /XObject /Subtype /Image /Width ' + image.width + ' /Height ' + image.height +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode'));
      draw += 'q 600 0 0 194 0 23 cm /Scan Do Q ';
    }
    if (page.selectable) draw += 'BT /F1 10 Tf 20 15 Td (' + page.selectable + ') Tj ET';
    objects.push(stream(Buffer.from(draw)));
    const contentId = objects.length;
    objects.push(Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 225] /Resources << /Font << /F1 3 0 R >> ' +
      imageRef + ' >> /Contents ' + contentId + ' 0 R >>'));
    ids.push(objects.length);
  }
  objects[1] = Buffer.from('<< /Type /Pages /Count ' + ids.length + ' /Kids [' + ids.map((id) => id + ' 0 R').join(' ') + '] >>');
  const pieces = [Buffer.from('%PDF-1.4\n')];
  const offsets = [];
  let bytes = pieces[0].length;
  for (const [index, value] of objects.entries()) {
    offsets.push(bytes);
    const object = Buffer.concat([Buffer.from((index + 1) + ' 0 obj\n'), value, Buffer.from('\nendobj\n')]);
    pieces.push(object);
    bytes += object.length;
  }
  pieces.push(Buffer.from('xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' +
    offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + bytes + '\n%%EOF\n'));
  return Buffer.concat(pieces);
}

module.exports = { pdf, raster };
