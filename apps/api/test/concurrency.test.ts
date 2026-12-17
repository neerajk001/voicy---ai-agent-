import { describe, expect, it } from 'vitest';

import { ConcurrencyLimiter } from '../src/modules/sessions/concurrency.js';

describe('ConcurrencyLimiter', () => {
  it('enforces the maximum and frees slots on release', () => {
    const limiter = new ConcurrencyLimiter(2);
    const first = limiter.tryAcquire();
    const second = limiter.tryAcquire();

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(limiter.tryAcquire()).toBeNull();
    expect(limiter.activeCount).toBe(2);

    first?.();
    expect(limiter.activeCount).toBe(1);

    const third = limiter.tryAcquire();
    expect(third).not.toBeNull();
    expect(limiter.activeCount).toBe(2);

    first?.();
    expect(limiter.activeCount).toBe(2);

    second?.();
    third?.();
    expect(limiter.activeCount).toBe(0);

    const recovered = limiter.tryAcquire();
    expect(recovered).not.toBeNull();
    expect(limiter.activeCount).toBe(1);
    recovered?.();
    expect(limiter.activeCount).toBe(0);
  });
});
