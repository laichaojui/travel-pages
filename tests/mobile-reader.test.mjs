import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mobileReaderSize } from '../src/reader-size.js';

test('mobile sheets fit small portrait phones without clipping bottom controls', () => {
  for (const [width, height] of [[320,360],[360,430],[390,600],[430,680],[768,850]]) {
    const page = mobileReaderSize(width, height);
    assert.ok(page.width <= width - 24);
    assert.ok(page.height <= height - 16);
    assert.ok(Math.abs(page.width / page.height - 0.71) < 0.01);
  }
});

test('landscape phones keep a readable page width and scroll vertically', () => {
  const page = mobileReaderSize(844, 220);
  assert.equal(page.width, 520);
  assert.ok(page.height > 220);
});
