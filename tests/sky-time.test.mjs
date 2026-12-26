import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clockAt, timeLabel, sunlightAt, moonAt, weatherAt, weatherText, parsePlace, clampMinute,
} from '../lib/sky-time.ts';

const sunrise = 457;
const sunset = 1021;

test('the local clock tracks the target time zone, not the browser or server', () => {
  const instant = new Date('2026-12-26T15:05:00Z');
  assert.deepEqual(clockAt(instant, 'Asia/Seoul'), { date: '2026-12-27', minute: 5 });
  assert.deepEqual(clockAt(instant, 'America/Los_Angeles'), { date: '2026-12-26', minute: 425 });
  assert.equal(timeLabel(0), '00:00');
  assert.equal(timeLabel(1439), '23:59');
  assert.equal(timeLabel(72), '01:12');
  assert.equal(clampMinute(-100), 0);
  assert.equal(clampMinute(1650), 1439);
});

test('sunrise and sunset meet the horizon on opposite sides, with distinct labels', () => {
  const rise = sunlightAt(sunrise, sunrise, sunset);
  const set = sunlightAt(sunset, sunrise, sunset);
  const noon = sunlightAt((sunrise + sunset) / 2, sunrise, sunset);
  assert.equal(rise.label, '일출');
  assert.equal(set.label, '일몰');
  assert.ok(Math.abs(rise.altitude) < 1e-5 && Math.abs(set.altitude) < 1e-5);
  assert.ok(rise.x < noon.x && noon.x < set.x);
  assert.ok(noon.altitude > 0.99);
  assert.ok(sunlightAt(0, sunrise, sunset).altitude < 0);
  assert.equal(sunlightAt(sunrise - 25, sunrise, sunset).label, '여명');
  assert.equal(sunlightAt(sunset + 25, sunrise, sunset).label, '저녁노을');
});

test('there are no abrupt brightness or altitude changes at twilight or midnight', () => {
  for (const [up, down] of [[457, 1021], [286, 1204], [645, 719]]) {
    let last = sunlightAt(1439, up, down);
    for (let minute = 0; minute < 1440; minute++) {
      const light = sunlightAt(minute, up, down);
      assert.ok(Number.isFinite(light.x) && light.x >= 0 && light.x <= 1);
      assert.ok(light.day >= 0 && light.day <= 1);
      assert.ok(Math.abs(last.day - light.day) < 0.045);
      assert.ok(Math.abs(last.altitude - light.altitude) < 0.05);
      last = light;
    }
  }
});

test('the moon follows a single pass across midnight', () => {
  const before = moonAt(1439, 1196, 582);
  const after = moonAt(0, 1196, 582);
  assert.ok(before.altitude > 0 && after.altitude > 0);
  assert.ok(Math.abs(before.x - after.x) < 0.01);
  assert.ok(moonAt(850, 1196, 582).altitude < 0);
});

test('scrubbing interpolates cloud cover and keeps true clear values', () => {
  const data = { cloud: 40, weatherCode: 1, hours: [
    { minute: 480, cloud: 0, code: 0 },
    { minute: 540, cloud: 100, code: 61 },
  ] };
  assert.deepEqual(weatherAt(data, 480), { cloud: 0, code: 0 });
  assert.equal(weatherAt(data, 510).cloud, 50);
  assert.deepEqual(weatherAt(data, 1439), { cloud: 100, code: 61 });
  assert.deepEqual(weatherAt({ ...data, hours: [] }, 600), { cloud: 40, code: 1 });
  assert.deepEqual(weatherAt(data, null), { cloud: 40, code: 1 });
  assert.equal(weatherText(0), '맑음');
  assert.equal(weatherText(61), '비');
  assert.equal(weatherText(85), '눈');
  assert.equal(weatherText(null), '');
});

test('coordinates stay in bounds and lose precise location before a request', () => {
  const parse = (lat, lng) => parsePlace(new URLSearchParams({ lat, lng }));
  assert.deepEqual(parse('37.568435', '126.977242'), { lat: 37.57, lng: 126.98 });
  assert.deepEqual(parse('0', '0'), { lat: 0, lng: 0 });
  for (const bad of ['', '  ', '91', 'NaN', 'Infinity', '23&extra=1']) assert.equal(parse(bad, '0'), null);
  assert.equal(parse('42', '-181'), null);
  assert.equal(parsePlace(new URLSearchParams()), null);
});

test('hand gestures move through a full day and stop at the two ends', async () => {
  const { dragTime } = await import('../lib/sky-time.ts');
  assert.equal(dragTime(570, -195, 390), 0);
  assert.equal(dragTime(570, 195, 390), 1290);
  assert.equal(dragTime(570, 300, 390), 1439);
  assert.equal(dragTime(570, 1, 0), 570);
});

test('a missing forecast or sun time gives an explicit fallback without an invented weather label', async () => {
  const { skyMoment } = await import('../lib/sky-time.ts');
  const initial = skyMoment(720, null, 360, 1080, null);
  assert.equal(initial.label, '한낮');
  assert.equal(initial.weather, '');
  assert.ok(initial.frame.sunY > .7);
  const hour = { hours: [{minute:420, cloud:0, code:0},{minute:540, cloud:100, code:61}], cloud:0, weatherCode:0 };
  const swipe = skyMoment(480, 480, 480, 1020, hour);
  assert.equal(swipe.label, '일출');
  assert.equal(swipe.weather, '비');
  assert.equal(swipe.frame.cover, .5);
  assert.equal(swipe.frame.sunY, .252);
  assert.ok(swipe.frame.mist > 0);
  const live = skyMoment(480, null, 480, 1020, hour);
  assert.equal(live.weather, '맑음');
  assert.equal(live.frame.cover, 0);
  const midnight = skyMoment(0, null, 480, 1020, hour, 1110, 400, 0);
  assert.equal(midnight.label, '밤');
  assert.equal(midnight.frame.phase, 0);
  assert.ok(midnight.frame.moonY > .3);
});

test('polar skies stay on the same side of the horizon when the time changes', async () => {
  const { skyMoment } = await import('../lib/sky-time.ts');
  for (const polar of ['day', 'night']) {
    for (const at of [0, 360, 720, 1080, 1439]) {
      const moment = skyMoment(at, at, 360, 1080, { polar, hours: [], cloud: 42, weatherCode: 71 });
      assert.equal(moment.label, polar === 'day' ? '백야' : '극야');
      assert.equal(moment.weather, '눈');
      assert.ok(polar === 'day' ? moment.frame.sunY > .25 : moment.frame.sunY < 0);
      assert.ok(polar === 'day' ? moment.frame.day > .8 : moment.frame.day < .2);
    }
  }
});
