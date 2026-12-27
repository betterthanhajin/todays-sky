import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  seasonsFor, dayTimeline, monthDays, moveMonth, clearDay, clearMoment,
} from '../lib/sky-calendar.ts';
import { clockAt, skyMoment } from '../lib/sky-time.ts';

const ansan = { lat: 37.32, lng: 126.83 };
const tromso = { lat: 69.65, lng: 18.96 };
const korea = 'Asia/Seoul';

test('season shortcuts use the displayed year and the location’s hemisphere', () => {
  assert.deepEqual(seasonsFor(2028, false).map(s => [s.name, s.date]), [
    ['봄', '2028-04-15'], ['여름', '2028-07-15'], ['가을', '2028-10-15'], ['겨울', '2028-01-15'],
  ]);
  assert.deepEqual(seasonsFor(2025, true).map(s => s.date),
    ['2025-10-15', '2025-01-15', '2025-04-15', '2025-07-15']);
});

test('month navigation clamps end days, leap years and century boundaries', () => {
  assert.equal(monthDays(1900, 2), 28);
  assert.equal(monthDays(2000, 2), 29);
  assert.equal(monthDays(2100, 2), 28);
  assert.equal(moveMonth('2028-01-31', 1), '2028-02-29');
  assert.equal(moveMonth('2028-02-29', 12), '2029-02-28');
  assert.equal(moveMonth('2028-01-31', -1), '2027-12-31');
  assert.equal(moveMonth('1900-01-07', -1), '1900-01-07');
  assert.equal(moveMonth('2100-12-21', 1), '2100-12-21');
});

test('impossible dates and skipped days cannot silently open a different sky', () => {
  for (const date of ['1899-12-31', '2101-01-01', '2027-02-29', '2026-04-31', '2026-00-00', 'bad']) {
    assert.equal(dayTimeline(date, korea), null);
  }
  assert.equal(dayTimeline('2011-12-30', 'Pacific/Apia'), null);
  assert.equal(dayTimeline('2011-12-30', korea)(1320).minute, 1320);
  const west = dayTimeline('2028-02-29', 'Pacific/Honolulu')(1320);
  const east = dayTimeline('2028-02-29', 'Pacific/Kiritimati')(1320);
  assert.equal(west.instant - east.instant, 86400000);
  assert.deepEqual(clockAt(new Date(east.instant), 'Pacific/Kiritimati'), {date:'2028-02-29', minute:1320});
});

test('the custom day timeline retains local midnight, DST gap direction and first repeated hour', () => {
  const gap = dayTimeline('2026-03-08', 'America/New_York');
  assert.equal(gap(0).minute, 0);
  assert.equal(gap(150).minute, 180);
  assert.equal(gap(150, true).minute, 119);
  const repeat = dayTimeline('2026-11-01','America/New_York');
  assert.equal(repeat(90).instant, Date.parse('2026-11-01T05:30:00Z'));
});

test('four seasonal solar events match independent Ansan reference times within two minutes', () => {
  for (const [date, rise, set] of [
    ['2026-04-15', 358, 1147], ['2026-07-15', 323, 1193],
    ['2026-10-15', 400, 1076], ['2026-01-15', 465, 1058],
  ]) {
    const day = clearDay(date, korea, ansan);
    assert.ok(Math.abs(day.sunrise - rise) <= 2);
    assert.ok(Math.abs(day.sunset - set) <= 2);
    assert.equal(day.polar, undefined);
    assert.equal(at(date, korea, ansan, day.sunrise).label, '일출');
    assert.equal(at(date, korea, ansan, day.sunset).label, '일몰');
  }
});

function at(date, zone, position, minute) {
  const {instant} = dayTimeline(date, zone)(minute);
  return clearMoment(clearDay(date, zone, position), {...position, instant}, minute);
}

test('the moon and illumination follow the selected instant without live cloud, fog or rain', () => {
  const night = at('2026-01-15', korea, ansan, 1320);
  const later = at('2026-01-29', korea, ansan, 1320);
  assert.equal(night.weather, '');
  assert.equal(night.frame.cover, 0);
  assert.equal(night.frame.mist, 0);
  assert.equal(night.label, '밤');
  assert.ok(Math.abs(night.frame.phase - later.frame.phase) > 0.35);
  assert.notEqual(night.frame.moonY, later.frame.moonY);
  assert.ok(at('2026-07-15', korea, ansan, 720).frame.day > .95);
});

test('only a clear simulation opts out of the decorative cloud layer', () => {
  const current = skyMoment(720, null, 360, 1080, {cloud:0, weatherCode:0, hours:[]});
  assert.ok(!current.frame.cloudless);
  for (const minute of [720, 1320]) {
    assert.equal(at('2026-07-15', korea, ansan, minute).frame.cloudless, true);
  }
});

test('the local solar day respects +14 and a fractional time zone', () => {
  const east = clearDay('2026-04-01', 'Pacific/Kiritimati', {lat:1.87, lng:-157.4});
  assert.ok(Math.abs(east.sunrise - 389) < 3);
  assert.ok(Math.abs(east.sunset - 1117) < 3);
  const kathmandu = clearDay('2026-06-21', 'Asia/Kathmandu', {lat:27.72, lng:85.32});
  assert.ok(kathmandu.sunrise > 295 && kathmandu.sunrise < 320);
  assert.ok(kathmandu.sunset > 1130 && kathmandu.sunset < 1160);
});

test('polar nights and midnight sun have no fabricated solar events', () => {
  for (const [date, polar, label] of [['2026-06-21','day','백야'],['2026-12-21','night','극야']]) {
    const day = clearDay(date, 'Europe/Oslo', tromso);
    assert.equal(day.polar, polar);
    assert.equal(day.sunrise, null);
    assert.equal(day.sunset, null);
    assert.equal(at(date, 'Europe/Oslo', tromso, 0).label, label);
  }
});

test('midnight transition days can have one event or sunset before sunrise', () => {
  const first = clearDay('2026-05-16', 'Europe/Oslo', tromso);
  assert.ok(first.sunrise > 0);
  assert.equal(first.sunset, null);
  const next = clearDay('2026-05-17', 'Europe/Oslo', tromso);
  assert.ok(next.sunset !== null && next.sunset < next.sunrise);
  for (const date of ['2026-05-16', '2026-05-17']) {
    const noon = at(date, 'Europe/Oslo', tromso, 720);
    assert.ok(noon.frame.day > .9);
    assert.ok(noon.frame.sunY > .252);
    const { cloudless, ...values } = noon.frame;
    assert.equal(cloudless, true);
    assert.ok(Object.values(values).every(Number.isFinite));
  }
});
