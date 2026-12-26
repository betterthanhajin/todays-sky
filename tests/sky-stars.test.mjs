import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as time from '../lib/sky-time.ts';
import * as sky from '../lib/sky-stars.ts';

const evening = { lat: 37.32, lng: 126.83, instant: Date.parse('2026-12-26T13:15Z') };
const catalog = async () => JSON.parse(await readFile(new URL('../lib/sky-catalogue.json', import.meta.url), 'utf8'));

test('manual time follows the local date and corrects for offset changes', () => {
  const at = (date, zone, minute) =>
    new Date(time.instantAtMinute(new Date(date), zone, minute)).toISOString().slice(0,16);
  assert.equal(at('2026-12-26T15:02:47Z','Asia/Seoul',1335),'2026-12-27T13:15');
  assert.equal(at('2026-12-26T04:00Z','Asia/Kathmandu',0),'2026-12-25T18:15');
  assert.equal(at('2026-03-08T19:00Z','America/New_York',60),'2026-03-08T06:00');
  assert.equal(at('2026-11-01T04:30Z','America/New_York',1200),'2026-11-02T01:00');
  assert.equal(at('2026-11-01T06:30Z','America/New_York',90),'2026-11-01T06:30');
  assert.equal(at('2026-03-08T19:00Z','America/New_York',150),'2026-03-08T07:30');
});

test('all constellation paths refer to real and credited star entries', async () => {
  const { stars, figures } = await catalog();
  assert.equal(stars.length, 5047);
  assert.equal(new Set(figures.map(f => f.id)).size, 88);
  assert.equal(figures.find(f => f.id === 'Ori').name, '오리온자리');
  assert.equal(figures.find(f => f.id === 'Gem').name, '쌍둥이자리');
  const sources = await readFile(new URL('../public/stars/credits.txt', import.meta.url), 'utf8');
  assert.match(sources, /Olaf Frohn/);
  assert.match(sources, /XHIP/);
  for (const r of stars) {
    assert.ok(r.every(Number.isFinite));
    assert.ok(Math.abs(r[0]) <= 180 && Math.abs(r[1]) <= 90 && r[2] <= 7);
  }
  for (const f of figures) {
    assert.match(f.name, /^[가-힣]+자리$/);
    for (const path of f.paths) {
      assert.ok(path.length >= 2);
      for (const i of path) assert.ok(stars[i] && Number.isInteger(i));
    }
  }
});

test('winter star altitudes and azimuths match independent unrefracted reference positions', () => {
  const horizon = sky.horizonAt(evening);
  // Reference vectors from Astronomy Engine 2.1.19, EQJ -> HOR.
  for (const [ra,dec,alt,az] of [[84.0534,-1.2019,45.655,144.803],[101.2872,-16.7161,23.607,136.764],[37.95,89.264,37.924,359.811]]) {
    const { east,north,up } = horizon(ra,dec);
    assert.ok(Math.abs(Math.asin(up)*180/Math.PI - alt) < .03);
    assert.ok(Math.abs((Math.atan2(east,north)*180/Math.PI + 360)%360 - az) < .03);
    assert.ok(Math.abs(1-Math.hypot(east,north,up)) < 1e-9);
  }
});

test('equatorial meridian, right ascension wrap and local midnight have no jump', () => {
  const j2000 = { lat:0, lng:0, instant: Date.UTC(2000,0,1,12) };
  assert.ok(sky.horizonAt(j2000)(280.46061837,0).up > .999999);
  const before = sky.horizonAt({...evening, instant:Date.parse('2026-12-26T14:59Z')})(-179,15);
  const after = sky.horizonAt({...evening, instant:Date.parse('2026-12-26T15:00Z')})(181,15);
  const delta = Math.hypot(after.up-before.up,after.east-before.east,after.north-before.north);
  assert.ok(delta > .004 && delta < .0045);
});
