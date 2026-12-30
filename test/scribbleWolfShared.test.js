'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Shared = require('../public/games/scribbleWolfShared.js');
const DrawPad = require('../public/games/scribbleWolfDrawPad.js');

function makeImageData(w, h) {
  return {
    width: w,
    height: h,
    data: new Uint8ClampedArray(w * h * 4),
  };
}

function setPx(img, x, y, r, g, b, a) {
  const i = (y * img.width + x) * 4;
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = a;
}

function getPx(img, x, y) {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

function assertValidSvgXml(xml, label) {
  assert.ok(xml.includes('<svg') && xml.includes('</svg>'), `${label} missing <svg> root`);
  assert.ok(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(xml), `${label} missing xmlns`);
  assert.ok(/viewBox="0 0 256 256"/.test(xml), `${label} expected 256x256 viewBox`);
  // Check no unescaped '&' outside standard entities
  assert.equal(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(xml), false, `${label} has unescaped &`);
  // Tag balance check for simple SVG documents
  const stack = [];
  const tagRe = /<\/?([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?(\/?)>/g;
  let m;
  while ((m = tagRe.exec(xml)) !== null) {
    const full = m[0];
    const name = m[1];
    const selfClose = m[2] === '/';
    if (full.startsWith('</')) {
      const top = stack.pop();
      assert.equal(top, name, `${label} mismatched closing tag </${name}> expected </${top}>`);
    } else if (!selfClose) {
      stack.push(name);
    }
  }
  assert.equal(stack.length, 0, `${label} unclosed tags: ${stack.join(',')}`);
}

test('wolfCountFor & resolveWolfCount follow player-count bounds', () => {
  assert.equal(Shared.wolfCountFor(4), 1);
  assert.equal(Shared.wolfCountFor(6), 1);
  assert.equal(Shared.wolfCountFor(7), 2);
  assert.equal(Shared.wolfCountFor(10), 2);
  assert.equal(Shared.resolveWolfCount(6, 3), 2); // capped so wolf < good
  assert.equal(Shared.resolveWolfCount(7, 3), 3);
  assert.equal(Shared.resolveWolfCount(4, 'auto'), 1);
});

test('floodFill fills 256x256 region in < 50ms and respects borders', () => {
  const img = makeImageData(256, 256);
  // Draw an enclosed black border rectangle from (50,50) to (120,120)
  for (let x = 50; x <= 120; x += 1) {
    setPx(img, x, 50, 0, 0, 0, 255);
    setPx(img, x, 120, 0, 0, 0, 255);
  }
  for (let y = 50; y <= 120; y += 1) {
    setPx(img, 50, y, 0, 0, 0, 255);
    setPx(img, 120, y, 0, 0, 0, 255);
  }

  const t0 = performance.now();
  const filledInside = DrawPad.floodFill(img, 80, 80, [255, 0, 0, 255], 32);
  const dtInside = performance.now() - t0;
  assert.equal(filledInside, 69 * 69);
  assert.ok(dtInside < 50, `Inside fill too slow: ${dtInside.toFixed(1)}ms`);
  assert.deepEqual(getPx(img, 80, 80), [255, 0, 0, 255]);
  assert.deepEqual(getPx(img, 10, 10), [0, 0, 0, 0], 'Fill must not leak across border');

  // Fill large outer area (nearly full 256x256)
  const imgBig = makeImageData(256, 256);
  const t1 = performance.now();
  const filledBig = DrawPad.floodFill(imgBig, 0, 0, [0, 128, 255, 255], 32);
  const dtBig = performance.now() - t1;
  assert.equal(filledBig, 256 * 256);
  assert.ok(dtBig < 50, `Full 256x256 fill too slow: ${dtBig.toFixed(1)}ms`);
});

test('all 8 avatar preset SVGs and 3 decal SVGs are valid XML', () => {
  const presetsDir = path.join(__dirname, '..', 'public', 'assets', 'scribble-wolf', 'presets');
  for (let i = 1; i <= 8; i += 1) {
    const file = path.join(presetsDir, `${i}.svg`);
    assert.ok(fs.existsSync(file), `Missing preset ${i}.svg`);
    assertValidSvgXml(fs.readFileSync(file, 'utf8'), `presets/${i}.svg`);
  }

  const decalsDir = path.join(__dirname, '..', 'public', 'assets', 'scribble-wolf', 'decals');
  for (let i = 1; i <= 3; i += 1) {
    const file = path.join(decalsDir, `${i}.svg`);
    assert.ok(fs.existsSync(file), `Missing decal ${i}.svg`);
    assertValidSvgXml(fs.readFileSync(file, 'utf8'), `decals/${i}.svg`);
  }
});
