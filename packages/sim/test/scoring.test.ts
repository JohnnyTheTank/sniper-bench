import { describe, expect, it } from 'vitest';
import { getRankTitle, SimEngine } from '../src/index.js';

describe('Scoring & Rank Titles', () => {
  it('sums stage max scores to exactly 1000 and maps rank titles correctly', () => {
    const engine = new SimEngine(1, 'sim', true);
    const report = engine.getScoreReport();
    const sumMax = report.stages.reduce((acc, s) => acc + s.maxScore, 0);
    expect(sumMax).toBe(1000);

    expect(getRankTitle(100)).toBe('Küchendienst');
    expect(getRankTitle(250)).toBe('Zwergen-Praktikant');
    expect(getRankTitle(450)).toBe('Schütze');
    expect(getRankTitle(650)).toBe('Scharfschütze');
    expect(getRankTitle(820)).toBe('Elite');
    expect(getRankTitle(950)).toBe('Zwergenschreck');
  });
});
