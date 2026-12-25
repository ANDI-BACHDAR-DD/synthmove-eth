/** Minutes of the city's day per second at 1x: a day takes 24 minutes, at 10x 2.4 minutes, at 60x 24 seconds. */
const MINUTES_PER_SECOND = 1;
export const SPEEDS = [1, 10, 60] as const;
export type Speed = (typeof SPEEDS)[number];
export type Moment = { minute: number; playing: boolean; speed: Speed };

/**
 * The time of the twin. The map listens to every frame. The panels, which are slower to draw, read a moment that changes eight times a
 * second. Kept outside React, so that a frame costs no render.
 */
export class DayClock {
  time: number;
  #moment: Moment;
  readonly #frames = new Set<(minute: number) => void>();
  readonly #readers = new Set<() => void>();
  #request = 0;
  #last = 0;
  #told = 0;

  constructor(minute: number, speed: Speed = 10) {
    this.time = minute;
    this.#moment = { minute, playing: false, speed };
  }

  /** Called at once, and then with every frame and every jump. */
  onFrame(draw: (minute: number) => void) {
    this.#frames.add(draw);
    draw(this.time);
    return () => { this.#frames.delete(draw); };
  }

  subscribe = (tell: () => void) => {
    this.#readers.add(tell);
    return () => {
      this.#readers.delete(tell);
      if (!this.#readers.size) this.pause();
    };
  };
  read = () => this.#moment;

  #tell(change: Partial<Moment> = {}) {
    this.#moment = { ...this.#moment, minute: this.time, ...change };
    for (const tell of this.#readers) tell();
  }

  jump(minute: number) {
    this.time = Math.max(0, Math.min(1439.99, minute));
    for (const draw of this.#frames) draw(this.time);
    this.#tell();
  }

  setSpeed(speed: Speed) { this.#tell({ speed }); }

  play() {
    if (this.#request) return;
    this.#last = 0;
    this.#request = requestAnimationFrame(this.#tick);
    this.#tell({ playing: true });
  }

  pause() {
    cancelAnimationFrame(this.#request);
    this.#request = 0;
    if (this.#moment.playing) this.#tell({ playing: false });
  }

  #tick = (at: number) => {
    // A tab that was hidden for a while goes on where it stopped.
    const passed = this.#last ? Math.min(0.25, (at - this.#last) / 1000) : 0;
    this.#last = at;
    this.time = (this.time + passed * this.#moment.speed * MINUTES_PER_SECOND) % 1440;
    for (const draw of this.#frames) draw(this.time);
    if (at - this.#told > 125) {
      this.#told = at;
      this.#tell();
    }
    this.#request = requestAnimationFrame(this.#tick);
  };
}
