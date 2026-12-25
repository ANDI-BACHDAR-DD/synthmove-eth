const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
export const mean = (xs: readonly number[]) => (xs.length ? sum(xs) / xs.length : 0);

export function quantile(xs: readonly number[], q: number): number {
  if (!xs.length) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const i = Math.floor(at);
  return sorted[i]! + ((sorted[i + 1] ?? sorted[i]!) - sorted[i]!) * (at - i);
}

/** Jensen-Shannon divergence in bits: 0 for the same distribution, 1 for two that share nothing. Takes counts or shares. */
export function jensenShannon(p: ArrayLike<number>, q: ArrayLike<number>): number {
  if (p.length !== q.length) throw new Error("Both distributions need the same classes");
  let [totalP, totalQ] = [0, 0];
  for (let i = 0; i < p.length; i++) { totalP += p[i]!; totalQ += q[i]!; }
  if (!(totalP > 0) || !(totalQ > 0)) return totalP === totalQ ? 0 : 1;
  let d = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]! / totalP;
    const b = q[i]! / totalQ;
    const m = (a + b) / 2;
    if (a > 0) d += (a / 2) * Math.log2(a / m);
    if (b > 0) d += (b / 2) * Math.log2(b / m);
  }
  return Math.max(0, Math.min(1, d));
}

/** One-dimensional Wasserstein-1 distance between two samples, in their own unit: the area between their cumulative distributions. */
export function wasserstein(a: readonly number[], b: readonly number[]): number {
  if (!a.length || !b.length) return a.length === b.length ? 0 : Infinity;
  const [x, y] = [[...a].sort((p, q) => p - q), [...b].sort((p, q) => p - q)];
  let [i, j, area] = [0, 0, 0];
  let last = Math.min(x[0]!, y[0]!);
  while (i < x.length || j < y.length) {
    const next = Math.min(x[i] ?? Infinity, y[j] ?? Infinity);
    area += Math.abs(i / x.length - j / y.length) * (next - last);
    while (x[i] === next) i++;
    while (y[j] === next) j++;
    last = next;
  }
  return area;
}

/** The same distance when only shares per class are known, spread evenly within each class. */
export function wassersteinOfClasses(edges: readonly number[], p: readonly number[], q: readonly number[]): number {
  const [totalP, totalQ] = [sum(p), sum(q)];
  let [area, gap] = [0, 0];
  for (let i = 0; i < p.length; i++) {
    const width = edges[i + 1]! - edges[i]!;
    const next = gap + p[i]! / totalP - q[i]! / totalQ;
    // The gap between the two cumulative lines is straight here. Where it changes sign, it is two triangles.
    area += gap * next >= 0 ? (width * Math.abs(gap + next)) / 2 : (width * (gap * gap + next * next)) / (2 * (Math.abs(gap) + Math.abs(next)));
    gap = next;
  }
  return area;
}

/** Counts per class. The first and last class also take what lies beyond the edges. */
export function histogram(xs: readonly number[], edges: readonly number[]): number[] {
  const counts = new Array<number>(edges.length - 1).fill(0);
  for (const x of xs) {
    let i = 0;
    while (i < counts.length - 1 && x >= edges[i + 1]!) i++;
    counts[i]!++;
  }
  return counts;
}

export type Scaling = { from: number; to: number; n: number; /** Exponent of the power law, p(x) ~ x^-beta. */ beta: number; /** Length scale of the exponential, in the unit of the data. */ scale: number; /** Vuong's statistic. Above 2 the power law describes the tail better, below -2 the exponential does. */ z: number };

/**
 * Is the tail a power law, as a Lévy flight would have it? Fits a power law and an exponential to the same range, both cut off at its
 * end, by maximum likelihood, and compares them with Vuong's test.
 */
export function tailScaling(xs: readonly number[], from: number, to = Math.max(...xs)): Scaling | null {
  const tail = xs.filter((x) => x >= from && x <= to);
  if (tail.length < 50 || to <= from * 1.5) return null;
  const n = tail.length;
  const logs = mean(tail.map(Math.log));
  const average = mean(tail);
  const power = (b: number) => -b * logs - Math.log(Math.abs(b - 1) < 1e-9 ? Math.log(to / from) : (to ** (1 - b) - from ** (1 - b)) / (1 - b));
  const exponential = (r: number) => -r * (average - from) - Math.log(Math.abs(r) < 1e-9 ? to - from : (1 - Math.exp(-r * (to - from))) / r);
  const [beta, rate] = [climb(power, -2, 12), climb(exponential, -3 / from, 12 / from)];
  const [cp, ce] = [power(beta) + beta * logs, exponential(rate) + rate * (average - from)];
  const gains = tail.map((x) => cp - beta * Math.log(x) - (ce - rate * (x - from)));
  const gain = mean(gains);
  const spread = Math.sqrt(mean(gains.map((g) => (g - gain) ** 2)));
  return { from, to, n, beta, scale: 1 / rate, z: spread ? (gain * Math.sqrt(n)) / spread : 0 };
}

/** The highest point of a function with one hill, by golden section. */
function climb(f: (x: number) => number, low: number, high: number): number {
  const g = (Math.sqrt(5) - 1) / 2;
  let [a, b] = [low, high];
  for (let i = 0; i < 80; i++) {
    const [c, d] = [b - g * (b - a), a + g * (b - a)];
    if (f(c) > f(d)) b = d;
    else a = c;
  }
  return (a + b) / 2;
}
