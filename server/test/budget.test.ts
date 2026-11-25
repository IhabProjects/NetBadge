import { describe, expect, it } from 'vitest';

import { budgetStatus, canSpend, COST, spend } from '../src/lib/budget.js';

describe('daily AI budget', () => {
  it('stops optional calls once the daily cap is reached', () => {
    const cap = budgetStatus().capUsd;
    expect(canSpend('web_search')).toBe(true);
    const n = Math.ceil(cap / COST.web_search);
    spend('web_search', n);
    expect(canSpend('web_search')).toBe(false);
    expect(budgetStatus().spentUsd).toBeGreaterThanOrEqual(cap);
  });
});
