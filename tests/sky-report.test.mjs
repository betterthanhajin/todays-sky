import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportFrom } from '../lib/sky-report.ts';

const date = '2026-12-26';
const dawn = '2026-12-26T07:43:49+09:00', dusk = '2026-12-26T17:21:10+09:00';
const sun = { status: 'OK', results: {
  date, timezone: 'Asia/Seoul', sunrise: dawn, sunset: dusk, moonrise: null, moonset: null,
  moon_illumination: 93.4, moon_phase: 'Waning Gibbous', moon_phase_value: 0.58,
}};
const epoch = text => Date.parse(text) / 1000;
const weather = {
  timezone: 'Asia/Seoul',
  current: { cloud_cover: 0, weather_code: 0 },
  hourly: { time: [epoch('2026-12-25T15:00:00Z'), epoch('2026-12-25T16:00:00Z'), epoch('2026-12-25T17:00:00Z')],
    cloud_cover: [0, null, 64], weather_code: [0, 3, 2] },
  daily: { sunrise: [epoch(dawn)], sunset: [epoch(dusk)] },
};

test('sky data keeps the local date, valid forecast rows and moon phase', () => {
  const data = reportFrom(sun, weather);
  assert.equal(data.date, date);
  assert.equal(data.zone, sun.results.timezone);
  assert.equal(data.cloud, 0);
  assert.equal(data.phaseValue, 0.58);
  assert.deepEqual(data.hours, [{ minute: 0, cloud: 0, code: 0 }, { minute: 120, cloud: 64, code: 2 }]);
});

test('weather can supply the solar times when the astronomy request fails', () => {
  for (const a of [null, { status: 'ERROR' }, { ...sun, results: { ...sun.results, sunrise: 'invalid' } }]) {
    const data = reportFrom(a, weather);
    assert.equal(data.date, date);
    assert.equal(Date.parse(data.sunrise), Date.parse(dawn));
    assert.equal(Date.parse(data.sunset), Date.parse(dusk));
  }
});

test('a failed weather request never implies clear skies', () => {
  const data = reportFrom(sun, undefined);
  assert.equal(data.weatherCode, null);
  assert.equal(data.cloud, null);
  assert.equal(data.hours.length, 0);
  assert.equal(data.date, date);
  assert.equal(reportFrom(null, null), null);
  assert.equal(reportFrom({ status: 'OK', results: { sunrise: 'bad' } }, {}), null);
});

test('ignores stale astronomy data across local midnight', () => {
  const stale = { ...sun, results: { ...sun.results, date: '2026-12-25', sunrise: '2026-12-25T07:45:00+09:00', sunset: '2026-12-25T17:21:00+09:00' } };
  const data = reportFrom(stale, weather);
  assert.equal(data.date, date);
  assert.equal(Date.parse(data.sunrise), Date.parse(dawn));
  assert.equal(data.phaseValue, null);
});

test('the Arctic keeps its local weather without inventing solar events', () => {
  for (const [status, polar, daylight] of [['polar_night', 'night', 0], ['midnight_sun', 'day', 86400]]) {
    const ts = epoch('2026-12-25T23:00:00Z');
    const arctic = { status: 'OK', results: {
      date, timezone: 'Europe/Oslo', sunrise: null, sunset: null, sun_status: status,
    } };
    const forecast = { timezone: 'Europe/Oslo', current: { time: ts, weather_code: 71, cloud_cover: 27 },
      daily: { sunrise: [ts], sunset: [ts], daylight_duration: [daylight] },
      hourly: { time: [ts], weather_code: [71], cloud_cover: [27] } };
    for (const data of [reportFrom(arctic, forecast), reportFrom(null, forecast), reportFrom(arctic, null)]) {
      assert.ok(data);
      assert.equal(data.polar, polar);
      assert.equal(data.date, date);
      assert.equal(data.sunrise, null);
      assert.equal(data.sunset, null);
    }
    assert.deepEqual(reportFrom(arctic, forecast).hours, [{ minute: 0, code: 71, cloud: 27 }]);
    const stale = { ...arctic, results: { ...arctic.results, date: '2026-12-25' } };
    assert.equal(reportFrom(stale, weather).polar, undefined);
  }
});

test('equal solar times without a polar status or known daylight are not evidence of a polar day', () => {
  const ts = epoch('2026-12-26T12:00Z');
  const empty = { timezone: 'UTC', daily: { sunrise: [ts], sunset: [ts] } };
  assert.equal(reportFrom(null, empty), null);
  assert.equal(reportFrom(null, { ...empty, daily: { ...empty.daily, daylight_duration: [null] } }), null);
});
