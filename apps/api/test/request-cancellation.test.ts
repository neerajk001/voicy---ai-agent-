import { EventEmitter } from 'node:events';

import type { Request, Response } from 'express';
import { describe, expect, it } from 'vitest';

import { createRequestAbortSignal } from '../src/modules/sessions/request-cancellation.js';

function createPair() {
  const req = Object.assign(new EventEmitter(), { aborted: false }) as Request;
  const res = Object.assign(new EventEmitter(), {
    destroyed: false,
    writableEnded: false,
  }) as Response;
  return { req, res };
}

describe('createRequestAbortSignal', () => {
  it('aborts when the request is abandoned', () => {
    const { req, res } = createPair();
    const cancellation = createRequestAbortSignal(req, res);

    req.emit('aborted');

    expect(cancellation.signal.aborted).toBe(true);
    cancellation.dispose();
  });

  it('aborts on a response close before the response is complete', () => {
    const { req, res } = createPair();
    const cancellation = createRequestAbortSignal(req, res);

    res.emit('close');

    expect(cancellation.signal.aborted).toBe(true);
    cancellation.dispose();
  });

  it('does not abort when the response closes after completion', () => {
    const { req, res } = createPair();
    Object.defineProperty(res, 'writableEnded', { value: true });
    const cancellation = createRequestAbortSignal(req, res);

    res.emit('close');

    expect(cancellation.signal.aborted).toBe(false);
    cancellation.dispose();
  });
});
