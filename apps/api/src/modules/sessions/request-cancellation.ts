import type { Request, Response } from 'express';

export function createRequestAbortSignal(
  req: Request,
  res: Response,
): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  const onAborted = () => controller.abort();
  const onResponseClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };

  if (req.aborted || res.destroyed) {
    controller.abort();
  } else {
    req.once('aborted', onAborted);
    res.once('close', onResponseClose);
  }

  return {
    signal: controller.signal,
    dispose: () => {
      req.off('aborted', onAborted);
      res.off('close', onResponseClose);
    },
  };
}
