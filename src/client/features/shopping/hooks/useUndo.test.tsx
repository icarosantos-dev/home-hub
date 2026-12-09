import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNDO_WINDOW_MS } from '../../../../shared/sync-limits';
import { useUndo } from './useUndo';

describe('useUndo', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('COMP-05: keeps the offer for the 5-second window and then removes it', () => {
    const { result } = renderHook(() => useUndo());

    act(() => result.current.show({ message: 'feito', undo: vi.fn() }));
    expect(result.current.offer?.message).toBe('feito');

    act(() => vi.advanceTimersByTime(UNDO_WINDOW_MS - 1));
    expect(result.current.offer).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.offer).toBeNull();
  });

  it('COMP-05: a newer offer restarts the window instead of ending early', () => {
    const { result } = renderHook(() => useUndo());

    act(() => result.current.show({ message: 'um', undo: vi.fn() }));
    act(() => vi.advanceTimersByTime(UNDO_WINDOW_MS - 1000));
    act(() => result.current.show({ message: 'dois', undo: vi.fn() }));
    act(() => vi.advanceTimersByTime(UNDO_WINDOW_MS - 1000));

    expect(result.current.offer?.message).toBe('dois');
  });

  it('COMP-05: closing removes the offer at once', () => {
    const { result } = renderHook(() => useUndo());
    act(() => result.current.show({ message: 'feito', undo: vi.fn() }));

    act(() => result.current.close());

    expect(result.current.offer).toBeNull();
  });
});
