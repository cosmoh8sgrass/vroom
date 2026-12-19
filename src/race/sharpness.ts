/** A phone that can't keep up gets fewer pixels, which is hard to see, instead of a race that stutters, which isn't. */
export class Sharpness {
  /** Most canvas pixels per screen pixel. */
  ceiling = 2;
  /** Seconds of late frames lately. */
  private late = 0;
  /** Seconds a frame takes, lately. */
  private pace = 1 / 60;
  /** After a drop: how fast frames were before it, and what to go back to. */
  private trial: { before: number; ceiling: number; time: number; frames: number } | null = null;
  private settled = false;

  /** True when the ceiling just changed and the canvas needs new pixels. ratio: what the canvas uses now. */
  frame(seconds: number, ratio: number): boolean {
    if (this.settled) return false;
    // Coming back from another tab, or a stall while something loads, is one long frame that says nothing about the drawing.
    const dt = Math.min(seconds, 0.25);
    this.pace += (dt - this.pace) * 0.05;
    const trial = this.trial;
    if (trial) {
      trial.time += dt;
      trial.frames++;
      if (trial.time < 1.5) return false;
      this.trial = null;
      // No faster with fewer pixels: the screen or the battery sets the pace, not the drawing.
      if (trial.time / trial.frames > trial.before * 0.85) {
        this.ceiling = trial.ceiling;
        this.settled = true;
        return true;
      }
    }
    this.late = dt > 0.028 ? this.late + dt : Math.max(0, this.late - dt * 2);
    if (this.late < 1.5 || ratio <= 1) return false;
    this.late = 0;
    this.trial = { before: this.pace, ceiling: this.ceiling, time: 0, frames: 0 };
    this.ceiling = Math.max(1, ratio * 0.7);
    return true;
  }
}
