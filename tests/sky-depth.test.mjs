import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as scene from '../lib/sky-depth.ts';

test('lunar light is a unit vector with a right-handed waxing and left-handed waning limb', () => {
  const { lunarLight } = scene;
  assert.ok(lunarLight(0)[2] < -.999);
  assert.ok(lunarLight(.5)[2] > .999);
  assert.ok(lunarLight(.25)[0] > .9);
  assert.ok(lunarLight(.75)[0] < -.9);
  for (let i = 0; i <= 100; i++) {
    const vector = lunarLight(i / 100);
    assert.ok(Math.abs(Math.hypot(...vector) - 1) < 1e-7);
  }
});

test('stars turn with the hour while preserving a continuous orientation over midnight', () => {
  const position = scene.domeRotation;
  const separation = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  assert.ok(separation(position(0), position(.5)) > 1.99);
  assert.ok(separation(position(0), position(1)) < .00001);
  assert.ok(separation(position(0), position(1439/1440)) < .005);
});

test('the cloud buffer fits the GPU budget and the moon remains circular and visible on narrow phones', () => {
  for (const [width,height] of [[320,568],[390,844],[780,1688],[844,390],[1440,900],[3840,2160]]) {
    const [w,h] = scene.cloudDimensions(width,height);
    assert.ok(w <= width && h <= height && w*h <= 240000, [width,height,w,h]);
    assert.ok(Math.abs((w/h) / (width/height) - 1) < .01);
    const radius = scene.moonRadius(width,height) * height;
    assert.ok(radius >= .032 * Math.min(width,height));
    assert.ok(radius <= .086 * width && radius <= .055 * height);
  }
  assert.deepEqual(scene.cloudDimensions(1,1), [1,1]);
});

test('window motion returns smoothly to rest, clamps out-of-bounds drags and respects reduced motion', () => {
  const held = scene.cameraTarget(1000,-200,390,844);
  assert.deepEqual(held,[1,-1]);
  assert.deepEqual(scene.cameraTarget(195,422,390,844),[0,0]);
  const move = scene.easeView(0,1,50,false);
  assert.ok(move > 0 && move < 1);
  assert.ok(scene.easeView(move,0,100,false) < move);
  assert.equal(scene.easeView(move,1,50,true),0);
  const oneStep = scene.easeView(0,1,100,false);
  assert.ok(Math.abs(oneStep - scene.easeView(move,1,50,false))<1e-6);
});

test('the spherical surface and relief maps are bundled with local attribution', async () => {
  const sources = await readFile(new URL('../public/moon/credits.txt',import.meta.url),'utf8');
  for (const file of ['lroc_color_poles_1k.jpg','ldem_3_8bit.jpg']) {
    const jpeg = await readFile(new URL('../public/moon/'+file,import.meta.url));
    assert.ok(sources.includes(file));
    assert.equal(jpeg.readUInt16BE(0),0xffd8);
    assert.equal(jpeg.readUInt16BE(jpeg.byteLength-2),0xffd9);
    assert.ok(jpeg.length < 160000);
  }
});

test('the fallback masks a new moon and lights opposite sides for the two quarters', () => {
  for (const phase of [0, 1]) assert.equal(scene.fallbackMoon(phase).visibility, 0);
  assert.equal(scene.fallbackMoon(.5).visibility, 1);
  const xValues = phase => scene.fallbackMoon(phase).outline.map(([x]) => x);
  assert.ok(Math.min(...xValues(.25)) >= 50 - 1e-8);
  assert.ok(Math.max(...xValues(.75)) <= 50 + 1e-8);
  assert.equal(Math.min(...xValues(.5)), 0);
  assert.equal(Math.max(...xValues(.5)), 100);
});
