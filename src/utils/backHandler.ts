type BackHandler = () => void;

const stack: BackHandler[] = [];

/**
 * Registers a modal/overlay close handler so Android back-swipe closes it
 * before navigating tabs or exiting the app.
 */
export function pushBackHandler(handler: BackHandler): () => void {
  stack.push(handler);
  return () => {
    const idx = stack.lastIndexOf(handler);
    if (idx !== -1) stack.splice(idx, 1);
  };
}

/**
 * Invokes and removes the topmost active modal back handler if one exists.
 */
export function invokeTopBackHandler(): boolean {
  const handler = stack.pop();
  if (!handler) return false;
  handler();
  return true;
}
