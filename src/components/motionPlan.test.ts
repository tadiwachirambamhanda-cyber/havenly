import { describe, it, expect } from 'vitest';
import {
  easeOutCubic, rollFrom, rollValue, rollValues, sentSchedule, shouldStagger, slotProgress, staggerDelay, staggerWindow,
} from './motionPlan';

describe('easeOutCubic', () => {
  it('starts at 0, ends at 1 and never goes past either end', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
    for (let t = 0; t <= 1; t += 0.05) {
      expect(easeOutCubic(t)).toBeGreaterThanOrEqual(0);
      expect(easeOutCubic(t)).toBeLessThanOrEqual(1);
    }
  });
});

describe('rollValue', () => {
  it('is a whole number between the two values and ends exactly on the target', () => {
    for (let t = 0; t < 1; t += 0.07) {
      const v = rollValue(4200, 2800, t);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeLessThanOrEqual(4200);
      expect(v).toBeGreaterThanOrEqual(2800);
    }
    expect(rollValue(4200, 2800, 1)).toBe(2800);
    expect(rollValue(4200, 2800, 1.4)).toBe(2800);
    expect(rollValue(0, 350, 0)).toBe(0);
  });

  it('moves only one way (no overshoot) going up and going down', () => {
    let last = 1000;
    for (let t = 0; t <= 1; t += 0.05) { const v = rollValue(1000, 3150, t); expect(v).toBeGreaterThanOrEqual(last); last = v; }
    last = 3150;
    for (let t = 0; t <= 1; t += 0.05) { const v = rollValue(3150, 1000, t); expect(v).toBeLessThanOrEqual(last); last = v; }
  });

  it('rolls a range, and a value with no start begins at its target', () => {
    expect(rollValues([3000, 3100], [2000, 2050], 1)).toEqual([2000, 2050]);
    expect(rollValues([3000], [2000, 2050], 0)).toEqual([3000, 2050]);
  });
});

describe('rollFrom (Reduce Motion)', () => {
  it('jumps straight to the target when Reduce Motion is on or nothing changed', () => {
    expect(rollFrom([4200], [2800], true)).toBeNull();
    expect(rollFrom([2800], [2800], false)).toBeNull();
    expect(rollFrom([4200], [2800], false)).toEqual([4200]);
  });
});

describe('stagger', () => {
  it('waits one step per card and caps at the sixth', () => {
    expect([0, 1, 2, 5, 6, 30].map((i) => staggerDelay(i, 50, 6))).toEqual([0, 50, 100, 250, 250, 250]);
    expect(staggerDelay(-1, 50, 6)).toBe(0);
  });

  it('keeps the first-load window short', () => {
    expect(staggerWindow(50, 6, 220)).toBe(620);
  });

  it('never animates with Reduce Motion on or after the first load', () => {
    expect(shouldStagger(true, true)).toBe(false);
    expect(shouldStagger(false, false)).toBe(false);
    expect(shouldStagger(false, true)).toBe(true);
  });
});

describe('sentSchedule', () => {
  const s = sentSchedule({ at: 0, duration: 240 }, { at: 160, gap: 60, duration: 220 }, { at: 360, gap: 100, duration: 220 }, 3);

  it('runs badge, then text, then the steps in order, all under 900ms', () => {
    expect(s.title.at).toBeGreaterThan(s.badge.at);
    expect(s.summary.at).toBeGreaterThan(s.title.at);
    expect(s.steps.map((x) => x.at)).toEqual([360, 460, 560]);
    expect(s.end).toBe(780);
    expect(s.end).toBeLessThan(900);
  });

  it('gives eased progress from 0 to 1 that never overshoots', () => {
    expect(slotProgress(s.steps[0], 0)).toBe(0);
    expect(slotProgress(s.steps[0], 360)).toBe(0);
    expect(slotProgress(s.steps[0], 580)).toBe(1);
    expect(slotProgress(s.steps[0], 5000)).toBe(1);
    expect(slotProgress(s.steps[0], 470)).toBeGreaterThan(0.5);
  });
});
