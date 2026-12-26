import type { SkyFrame } from "./sky-renderer";

// Count only visible night seconds. Switching to daylight or reducing motion
// clears any streak already in flight.
export function advanceNight(
  seconds: number, dt: number, sky: Pick<SkyFrame, "day" | "cover" | "mist">, reduced: boolean,
) {
  if (reduced || sky.day > .001 || sky.cover >= .94 || sky.mist >= 1) return 0;
  return seconds + dt;
}

function smooth(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

// A repeatable sequence keeps each flight continuous across repaints.
// Jitter the start inside each slot, leaving at least 20 seconds between starts.
function variation(seed: number) {
  const x = Math.sin(seed * 91.713) * 43758.5453;
  return x - Math.floor(x);
}

export function meteorAt(seconds: number, aspect: number, moonX: number, moonY: number) {
  if (seconds <= 3.6) return null;
  const slot = Math.floor(seconds / 32);
  const age = seconds - slot * 32 - 3.6 - variation(slot) * 12;
  if (age <= 0 || age >= 1.2) return null;

  // On phones pass above the Moon, on wider displays pass beside it.
  // Leave the clock on the left and the controls below undisturbed.
  const portrait = aspect <= 1;
  const left = portrait ? .54 : Math.max(.41, Math.min(.74, moonX + .075 / aspect));
  const right = Math.min(.93, left + Math.min(.38, .48 / aspect) * (1 - .27 * variation(slot + 7)));
  const top = .81 - .076 * variation(slot + 19);
  const bottom = Math.max(portrait ? moonY + .069 : 0, .56 + .06 * variation(slot + 11));
  const reverse = variation(slot * 3) > .5;
  const start = reverse ? left : right;
  const dx = (reverse ? right : left) - start;

  // A slightly decelerating head burns out first. The wake follows its
  // earlier positions until it catches up and fades.
  const travel = (a: number) => {
    const t = Math.max(0, Math.min(1, a / .88));
    return t * (1.12 - .12 * t);
  };
  const head = travel(age), tail = travel(age - .46);
  return {
    x: start + dx * head, y: top + (bottom - top) * head,
    tailX: start + dx * tail, tailY: top + (bottom - top) * tail,
    light: smooth(age / .22) * smooth((1.2 - age) / .55),
    head: 1 - smooth((age - .62) / .26),
  };
}
