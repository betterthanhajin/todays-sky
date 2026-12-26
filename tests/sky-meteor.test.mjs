import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceNight, meteorAt } from '../lib/sky-meteor.ts';

const clear = { day: 0, cover: .16, mist: 0 };
const portrait = t => meteorAt(t, 390 / 844, .32, .45);

test('only time spent watching a dark sky counts towards the next meteor', () => {
  assert.equal(advanceNight(3, .2, clear, false), 3.2);
  assert.equal(advanceNight(3, .2, clear, true), 0);
  assert.equal(advanceNight(3, .2, { ...clear, day: .02 }, false), 0);
  assert.equal(advanceNight(3, .2, { ...clear, cover: 1 }, false), 0);
  assert.equal(advanceNight(3, .2, { ...clear, mist: 1 }, false), 0);
  assert.equal(advanceNight(2, 0, clear, false), 2);
});

test('the first shooting star crosses the sky, burns out, then loses its wake', () => {
  assert.equal(portrait(3), null);
  const a = portrait(3.7), b = portrait(4.2), c = portrait(4.6);
  assert.ok(a.light < b.light && b.light > .95 && c.light < b.light);
  assert.ok(a.y > b.y && b.y > c.y);
  assert.ok(b.tailY > b.y && b.tailX > b.x);
  assert.ok(c.head === 0 && c.light > 0);
  assert.equal(portrait(5), null);
});

test('single brief streaks have irregular, quiet intervals and varied directions', () => {
  const starts = [], durations = [], directions = new Set();
  let active = false;
  for (let i = 0; i < 6000; i++) {
    const t = i / 10, streak = portrait(t);
    if (!active && streak) starts.push(t);
    if (active && !streak) durations.push(t - starts.at(-1));
    if (streak) directions.add(Math.sign(streak.x - streak.tailX));
    active = !!streak;
  }
  const gaps = starts.slice(1).map((t, i) => t - starts[i]);
  assert.ok(starts.length >= 12 && starts.length <= 22);
  assert.ok(gaps.every(g => g > 18 && g < 50));
  assert.ok(Math.max(...gaps) - Math.min(...gaps) > 6);
  assert.ok(durations.every(d => d > .8 && d < 1.5));
  assert.deepEqual(directions, new Set([-1, 1]));
});

test('the whole streak stays on screen and clear of the Moon in portrait and landscape', () => {
  for (const aspect of [320/568, 390/844, 768/1024, 1, 1.01, 1440/860, 844/390]) {
    for (let i = 0; i <= 20; i++) {
      const mx = .215 + .57*i/20, my = .252 + (aspect <= 1 ? .67 : 1)*.51*Math.sin(Math.PI*i/20);
      for (let tick = 0; tick < 1800; tick++) {
        const m = meteorAt(tick / 10, aspect, mx, my);
        if (!m) continue;
        for (const [x, y] of [[m.x,m.y],[m.tailX,m.tailY]]) {
          assert.ok(x > .08 && x < .96 && y > .42 && y < .87);
          assert.ok(Math.hypot((x-mx)*aspect,y-my) > .055);
        }
      }
    }
  }
});
