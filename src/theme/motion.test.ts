import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sentSchedule, staggerWindow } from '../components/motionPlan';

// motion.ts imports the easing curves from Reanimated and React Native, which do not load in Node. Stand-ins
// are enough to read the timing numbers.
vi.mock('react-native-reanimated', () => {
  const f = (x: unknown) => x;
  return { Easing: { out: f, inOut: f, cubic: f, quad: f, bezier: (...p: number[]) => ({ bezier: p }) } };
});
vi.mock('react-native', () => {
  const f = (x: unknown) => x;
  return { Easing: { out: f, inOut: f, cubic: f, quad: f } };
});

// Springs overshoot and wobble badly with React Native 0.88 and Reanimated 4.7 (the tab highlight left the bar
// and bounced for over a second). All motion uses the timed settings in src/theme/motion.ts. This keeps a spring
// from being added back by accident.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
}

describe('motion', () => {
  it('uses no spring animations anywhere in the app', () => {
    const offenders: string[] = [];
    for (const f of files('src')) {
      const text = readFileSync(f, 'utf8');
      for (const bad of [/\bwithSpring\b/, /Animated\.spring\(/, /\.springify\(/]) {
        if (bad.test(text)) offenders.push(`${f}: ${bad}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps the motion moments short', async () => {
    const m = await import('./motion');
    // List stagger: 50ms apart, capped at the sixth card, each about 220ms, rising 8px.
    expect(m.STAGGER_STEP).toBe(50);
    expect(m.STAGGER_CAP).toBe(6);
    expect(m.STAGGER_RISE).toBe(8);
    expect(m.STAGGER_ITEM.duration).toBe(220);
    // Ease-out with no overshoot: both control points stay within 0 to 1.
    expect(m.STAGGER_ITEM.easing).toEqual({ bezier: [0.33, 1, 0.68, 1] });
    expect(staggerWindow(m.STAGGER_STEP, m.STAGGER_CAP, m.STAGGER_ITEM.duration)).toBeLessThan(800);
    // Number roll: about 300ms.
    expect(m.ROLL.duration).toBe(300);
    // "Enquiry sent": badge about 240ms, steps 90 to 120ms apart, the whole timeline under 900ms.
    expect(m.SENT_BADGE.duration).toBe(240);
    expect(m.SENT_STEPS.gap).toBeGreaterThanOrEqual(90);
    expect(m.SENT_STEPS.gap).toBeLessThanOrEqual(120);
    expect(sentSchedule(m.SENT_BADGE, m.SENT_TEXT, m.SENT_STEPS, 3).end).toBeLessThan(900);
  });
});
