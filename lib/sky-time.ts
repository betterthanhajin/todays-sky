/**
 * 현재 시각을 셰이더의 day 값(0~1)으로 매핑한다.
 *   0   = 한밤 (별이 뜸)
 *  ~0.3 = 노을 (일출·일몰 전후 전환 구간을 지날 때)
 *   1   = 한낮
 *
 * 일출/일몰 ±1시간을 "박명(twilight)" 구간으로 보고 그 사이를 부드럽게 보간한다.
 */
export function computeDay(now: Date, sunrise: Date, sunset: Date): number {
    const t = now.getTime();
    const sr = sunrise.getTime();
    const ss = sunset.getTime();
    const TWILIGHT = 60 * 60 * 1000; // 노을 구간 ±1시간
  
    // smoothstep: 경계를 부드럽게
    const smooth = (x: number) => {
      const c = Math.min(1, Math.max(0, x));
      return c * c * (3 - 2 * c);
    };
  
    if (t < sr - TWILIGHT) return 0;                                   // 일출 한참 전 — 한밤
    if (t < sr + TWILIGHT) return smooth((t - (sr - TWILIGHT)) / (2 * TWILIGHT)); // 일출 전후 — 0→1
    if (t < ss - TWILIGHT) return 1;                                   // 낮
    if (t < ss + TWILIGHT) return 1 - smooth((t - (ss - TWILIGHT)) / (2 * TWILIGHT)); // 일몰 전후 — 1→0
    return 0;                                                          // 일몰 한참 후 — 한밤
  }
  
  export function dayLabel(d: number): string {
    if (d < 0.15) return "지금, 여기 — 한밤";
    if (d < 0.45) return "지금, 여기 — 노을";
    if (d < 0.7) return "지금, 여기 — 여명";
    return "지금, 여기 — 한낮";
  }