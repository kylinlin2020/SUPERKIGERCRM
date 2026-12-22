import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const scroll = vi.hoisted(() => vi.fn());
vi.mock('../../client/components/crm/scroll-within-view.js', () => ({
  scrollWithinView: scroll,
}));

import { useKeyboardFit } from '../../client/components/crm/keyboard-fit.js';

// What a phone reports: the visual viewport shrinks when its keyboard opens,
// the window (the layout viewport) does not.
class FakeViewport extends EventTarget {
  height = 844;
  offsetTop = 0;
  scale = 1;
}
const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
afterEach(() => {
  if (original) Object.defineProperty(window, 'visualViewport', original);
  else Reflect.deleteProperty(window, 'visualViewport');
});
function install(): FakeViewport {
  const view = new FakeViewport();
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: view,
  });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: 844,
  });
  return view;
}

describe('a dialog above the phone keyboard', () => {
  it('changes nothing without a keyboard', () => {
    install();
    expect(
      renderHook(() => useKeyboardFit(null)).result.current,
    ).toBeUndefined();
  });
  it('fits the dialog into what the keyboard leaves, and lets go when it closes', () => {
    const view = install();
    const { result } = renderHook(() => useKeyboardFit(null));
    act(() => {
      view.height = 500;
      view.offsetTop = 20;
      view.dispatchEvent(new Event('resize'));
    });
    expect(result.current).toEqual({ top: '270px', maxHeight: '484px' });
    act(() => {
      view.height = 844;
      view.offsetTop = 0;
      view.dispatchEvent(new Event('resize'));
    });
    expect(result.current).toBeUndefined();
  });
  it('leaves a pinch zoom alone', () => {
    const view = install();
    const { result } = renderHook(() => useKeyboardFit(null));
    act(() => {
      view.height = 422;
      view.scale = 2;
      view.dispatchEvent(new Event('resize'));
    });
    expect(result.current).toBeUndefined();
  });
  it('scrolls the field typed in back into the body when the body shrinks', () => {
    let observed: (() => void) | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          observed = callback;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    const body = document.createElement('div');
    const field = document.createElement('input');
    const outside = document.createElement('input');
    body.append(field);
    document.body.append(body, outside);
    let height = 600;
    Object.defineProperty(body, 'clientHeight', { get: () => height });
    renderHook(() => useKeyboardFit(body));
    field.focus();
    height = 300;
    observed?.();
    expect(scroll).toHaveBeenCalledWith(field, {
      block: 'nearest',
      behavior: 'auto',
    });
    // Growing again, or focus outside the body, moves nothing.
    scroll.mockClear();
    height = 600;
    observed?.();
    outside.focus();
    height = 200;
    observed?.();
    expect(scroll).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    body.remove();
    outside.remove();
  });
});
