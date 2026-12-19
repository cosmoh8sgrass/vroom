import { RACERS } from "../../shared/cast";
import { TRACK_LENGTH } from "../../shared/sim";
import type { View } from "./scenery";

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
/** How long a call's words stay up, and so how long whoever it named stays in the shot. */
export const CAPTION_S = 5.2;
const PUNCH_FOR = 0.7;
/** Share of the wide shot kept on each side of the runner it is for, so none of them is cut in half. */
const ROOM = 0.2;

/** Decides how much of the track is on screen and where, by writing the view's ppu and cam. */
export class Camera {
  /** Track units across the screen. */
  units = 160;
  /** Left edge of the screen, in track units. */
  private left = -48;
  /** Seconds since each runner was last named. */
  private named = RACERS.map(() => Infinity);
  private newest = -1;
  /**
   * Whether the newest named runner has the wide shot. It only ever goes on while their words are up, so
   * the zoom changes once for a call, not every time they wander near the edge.
   */
  private wide = false;
  private punched = { id: -1, age: PUNCH_FOR };

  constructor(private readonly view: View) {}

  /** Track units a phone or a screen can show comfortably. */
  private get base(): number {
    return clamp(this.view.w / 7.6, 92, 215);
  }

  reset(): void {
    this.units = this.base * 0.8;
    this.left = -this.units * 0.3;
    this.view.ppu = this.view.w / this.units;
    this.view.cam = this.left * this.view.ppu;
    this.named = RACERS.map(() => Infinity);
    this.newest = -1;
    this.wide = false;
    this.punched = { id: -1, age: PUNCH_FOR };
  }

  /** Somebody called this runner: whatever happens to them gets seen. */
  name(id: number): void {
    // The same runner again, like a banana they were sent at reaching them, keeps the shot they had.
    if (id !== this.newest) this.wide = false;
    this.named[id] = 0;
    this.newest = id;
  }

  /** Your own call landed: a quick push in on whoever it was about. */
  punch(id: number): void {
    this.punched = { id, age: 0 };
  }

  /** Who the punch is on, and how far in it is (1 is none). */
  get zoom(): { id: number; scale: number } {
    const u = this.punched.age / PUNCH_FOR;
    const pulse = u >= 1 ? 0 : Math.min(1, u / 0.2) * (1 - Math.max(0, (u - 0.35) / 0.65) ** 2);
    return { id: this.punched.id, scale: 1 + 0.11 * pulse };
  }

  /**
   * xs: where each runner is, in track units, lean included. order: runner ids from first to last.
   * busy: runners who should stay in view if they fit.
   */
  follow(xs: number[], order: number[], busy: boolean[], started: boolean, dt: number): void {
    const v = this.view;
    const base = this.base;
    this.punched.age += dt;
    this.named = this.named.map((age) => age + dt);
    const fresh = (id: number) => this.named[id] < CAPTION_S;
    if (this.newest < 0 || !fresh(this.newest)) this.wide = false;
    else if (!this.wide) {
      // Named out of the shot, or drifting off its back edge, as somebody running the wrong way does.
      const at = this.screen(xs[this.newest]);
      this.wide = at < v.w * 0.12 || at > v.w;
    }
    const focus = this.wide ? xs[this.newest] : null;
    // Everyone who is leading, or has just had something happen to them, stays in view.
    const must = [xs[order[0]], xs[order[1]], xs[order[2]], ...xs.filter((_, id) => busy[id] || fresh(id))];
    let high = Math.max(...must);
    let low = Math.max(Math.min(...must), high - base * 1.15);
    // The wide shot: as much as fits around them, and if even that is not enough, the leaders can wait.
    const stretch = focus !== null;
    if (stretch) {
      low = Math.max(Math.min(...must), high - base * 1.9);
      if (focus < low) {
        low = focus;
        high = Math.min(high, focus + base * 1.9);
      }
    }
    const want = stretch ? clamp((high - low + base * 0.3) / (1 - ROOM), base * 0.8, base * 2.8) : clamp(high - low + base * 0.42, base * 0.8, base * 1.4);
    // Widening for a call has to be quick, or the joke is over before it is in view.
    const was = this.units;
    this.units += (want - this.units) * (1 - Math.exp(-dt * (stretch ? 5 : want > this.units ? 3 : 1.6)));
    // Zoomed about whoever the shot is for, or the middle: about the left edge, zooming in pushes the leaders off.
    this.left += (was - this.units) * (stretch ? clamp((focus - this.left) / was, 0, 1) : 0.5);
    v.ppu = v.w / this.units;
    const middle = Math.min((high + low) / 2, TRACK_LENGTH + 8);
    let aim = started ? middle - this.units * (stretch ? 0.5 : 0.47) : -this.units * 0.3;
    if (started && stretch) aim = clamp(aim, focus - this.units * (1 - ROOM), focus - this.units * ROOM);
    // Eased in track units, so a change of zoom doesn't slide the whole world sideways.
    this.left = Math.abs(aim - this.left) > this.units ? aim : this.left + (aim - this.left) * (1 - Math.exp(-dt * 4.5));
    v.cam = this.left * v.ppu;
  }

  /** Screen pixels of a point on the track, in track units. */
  screen(x: number): number {
    return x * this.view.ppu - this.view.cam;
  }
}
