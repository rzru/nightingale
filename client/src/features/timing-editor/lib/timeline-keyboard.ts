import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

import { KEY_FINE_STEP_S, KEY_SHIFT_STEP_S, KEY_STEP_S } from './timing-model';

export function arrowDelta(event: ReactKeyboardEvent): number | null {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
    return null;
  }
  let step = KEY_STEP_S;
  if (event.shiftKey) {
    step = KEY_SHIFT_STEP_S;
  } else if (event.altKey) {
    step = KEY_FINE_STEP_S;
  }
  return event.key === 'ArrowLeft' ? -step : step;
}
