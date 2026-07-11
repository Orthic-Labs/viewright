export function scheduleAfterPaint(
  run: () => void,
  requestFrame: (callback: FrameRequestCallback) => number = requestAnimationFrame,
  cancelFrame: (handle: number) => void = cancelAnimationFrame,
) {
  let secondFrame = 0;
  const firstFrame = requestFrame(() => {
    secondFrame = requestFrame(run);
  });

  return () => {
    cancelFrame(firstFrame);
    if (secondFrame) cancelFrame(secondFrame);
  };
}
