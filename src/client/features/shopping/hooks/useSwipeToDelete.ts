import { useRef, type PointerEvent } from 'react';

/** How far to the side, in pixels, a drag must go to delete (COMP-11). */
export const SWIPE_DISTANCE_PX = 96;
/** A drag that goes up or down more than it goes sideways is a scroll, not a delete. */
const SIDEWAYS_RATIO = 2;

/** Whether a drag from (startX, startY) to (endX, endY) is a deliberate sideways swipe (COMP-11). */
export function isSwipe(startX: number, startY: number, endX: number, endY: number): boolean {
  const sideways = Math.abs(endX - startX);
  return sideways >= SWIPE_DISTANCE_PX && sideways >= SIDEWAYS_RATIO * Math.abs(endY - startY);
}

/** Pointer handlers that call `onSwipe` after a sideways drag on the element (COMP-11). */
export function useSwipeToDelete(onSwipe: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const last = useRef({ x: 0, y: 0 });
  return {
    /** Starts tracking the drag. */
    onPointerDown(event: PointerEvent): void {
      start.current = { x: event.clientX, y: event.clientY };
      last.current = start.current;
    },
    /** Remembers where the pointer is. */
    onPointerMove(event: PointerEvent): void {
      if (start.current !== null) last.current = { x: event.clientX, y: event.clientY };
    },
    /** Deletes when the drag was a sideways swipe, then forgets it. */
    onPointerUp(): void {
      const from = start.current;
      start.current = null;
      if (from !== null && isSwipe(from.x, from.y, last.current.x, last.current.y)) onSwipe();
    },
    /** A cancelled gesture (the browser took over to scroll) deletes nothing. */
    onPointerCancel(): void {
      start.current = null;
    },
  };
}
