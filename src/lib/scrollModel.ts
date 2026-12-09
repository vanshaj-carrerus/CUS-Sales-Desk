/**
 * The physics behind the app's smooth scrolling, with no DOM in it so it can be tested on its own.
 *
 * Wheel input moves a *target*, and the real scroll position glides towards it, so each notch of a wheel
 * eases in and out instead of jumping. Reaching the top or bottom simply stops there.
 */
export interface ScrollTuning {
  /** Time constant of the glide, in ms (bigger = longer, floatier glide). */
  glideMs: number;
}

export const DEFAULT_TUNING: ScrollTuning = { glideMs: 120 };

export interface Frame {
  /** The scroll position to apply, or null if the page didn't move this frame. */
  top: number | null;
  /** Whether another frame is needed. */
  active: boolean;
}

export class ScrollModel {
  current = 0;
  target = 0;

  constructor(private readonly tuning: ScrollTuning = DEFAULT_TUNING) {}

  /** Adopt a position the model didn't cause (keyboard, scrollbar drag, a route change). Stops any glide. */
  sync(y: number) {
    this.current = this.target = y;
  }

  /** Feed one wheel event. `dy` is in pixels (positive = scrolling down), `max` the furthest scroll position. */
  wheel(dy: number, max: number) {
    this.target = Math.min(max, Math.max(0, this.target + dy));
  }

  /** Advance by `dt` ms (frame-rate independent). */
  step(dt: number): Frame {
    let top: number | null = null;
    if (this.current !== this.target) {
      this.current += (this.target - this.current) * (1 - Math.exp(-dt / this.tuning.glideMs));
      if (Math.abs(this.target - this.current) < 0.3) this.current = this.target;
      top = this.current;
    }
    return { top, active: this.current !== this.target };
  }
}
