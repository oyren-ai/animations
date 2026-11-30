/**
 * Six textbook sorting algorithms that record every primitive operation they perform.
 *
 * Each algorithm sorts its own copy of the input and returns the exact operation log:
 * - `cmp`   one comparison of two strip values (the unit of the race budget),
 * - `swap`  one exchange of two strips (only real exchanges, never i === j),
 * - `write` one overwrite of a position with a value (merge sort copies back from its buffer).
 *
 * Nothing is scripted: the log is whatever the algorithm actually did on this input, and
 * replaying it from the shuffled array must reproduce the algorithm's own final array.
 */

export const OP_CMP = 0;
export const OP_SWAP = 1;
export const OP_WRITE = 2;

export type SortAlgorithmId = "bubble" | "insertion" | "selection" | "merge" | "quick" | "heap";

/** Flat op log: [kind, a, b] triples. For cmp/swap a,b are positions; for write a = position, b = value. */
export interface OpLog {
  readonly ops: Int32Array;
  readonly length: number;
  readonly comparisons: number;
  readonly swaps: number;
  readonly writes: number;
  readonly sorted: Int32Array;
}

class Recorder {
  private buf: Int32Array;
  length = 0;
  comparisons = 0;
  swaps = 0;
  writes = 0;
  readonly a: Int32Array;

  constructor(input: ArrayLike<number>) {
    this.a = Int32Array.from(input);
    this.buf = new Int32Array(3 * 4096);
  }

  private push(kind: number, x: number, y: number): void {
    if ((this.length + 1) * 3 > this.buf.length) {
      const next = new Int32Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    const o = this.length * 3;
    this.buf[o] = kind;
    this.buf[o + 1] = x;
    this.buf[o + 2] = y;
    this.length++;
  }

  /** Records one comparison of the values currently at positions i and j and returns a[i] < a[j]. */
  less(i: number, j: number): boolean {
    this.comparisons++;
    this.push(OP_CMP, i, j);
    return this.a[i] < this.a[j];
  }

  /** Records a comparison of two values that live outside the array (merge buffer) at visual positions i, j. */
  lessValues(vi: number, vj: number, i: number, j: number): boolean {
    this.comparisons++;
    this.push(OP_CMP, i, j);
    return vi < vj;
  }

  swap(i: number, j: number): void {
    if (i === j) return;
    this.swaps++;
    this.push(OP_SWAP, i, j);
    const t = this.a[i];
    this.a[i] = this.a[j];
    this.a[j] = t;
  }

  write(i: number, v: number): void {
    this.writes++;
    this.push(OP_WRITE, i, v);
    this.a[i] = v;
  }

  finish(): OpLog {
    return {
      ops: this.buf.slice(0, this.length * 3),
      length: this.length,
      comparisons: this.comparisons,
      swaps: this.swaps,
      writes: this.writes,
      sorted: this.a,
    };
  }
}

/** Bubble sort with the usual early exit when a pass makes no swap. */
function bubbleSort(r: Recorder): void {
  const n = r.a.length;
  for (let pass = 0; pass < n - 1; pass++) {
    let swapped = false;
    for (let j = 0; j < n - 1 - pass; j++) {
      if (r.less(j + 1, j)) {
        r.swap(j, j + 1);
        swapped = true;
      }
    }
    if (!swapped) break;
  }
}

/** Insertion sort by adjacent exchanges: each strip walks left until its left neighbour is smaller. */
function insertionSort(r: Recorder): void {
  const n = r.a.length;
  for (let i = 1; i < n; i++) {
    for (let j = i; j > 0; j--) {
      if (r.less(j, j - 1)) r.swap(j - 1, j);
      else break;
    }
  }
}

/** Selection sort: scan for the smallest remaining strip, then one swap into place. */
function selectionSort(r: Recorder): void {
  const n = r.a.length;
  for (let i = 0; i < n - 1; i++) {
    let m = i;
    for (let j = i + 1; j < n; j++) {
      if (r.less(j, m)) m = j;
    }
    r.swap(i, m);
  }
}

/** Top-down merge sort with an auxiliary buffer; merged values are written back into the array. */
function mergeSort(r: Recorder): void {
  const a = r.a;
  const aux = new Int32Array(a.length);
  const sort = (lo: number, hi: number): void => {
    if (hi <= lo) return;
    const mid = (lo + hi) >> 1;
    sort(lo, mid);
    sort(mid + 1, hi);
    for (let k = lo; k <= hi; k++) aux[k] = a[k];
    let i = lo;
    let j = mid + 1;
    for (let k = lo; k <= hi; k++) {
      if (i > mid) r.write(k, aux[j++]);
      else if (j > hi) r.write(k, aux[i++]);
      else if (r.lessValues(aux[j], aux[i], j, i)) r.write(k, aux[j++]);
      else r.write(k, aux[i++]);
    }
  };
  sort(0, a.length - 1);
}

/** Quicksort with the textbook Lomuto partition (pivot = last element of the range). */
function quickSort(r: Recorder): void {
  const sort = (lo: number, hi: number): void => {
    if (hi <= lo) return;
    let i = lo;
    for (let j = lo; j < hi; j++) {
      if (r.less(j, hi)) {
        r.swap(i, j);
        i++;
      }
    }
    r.swap(i, hi);
    sort(lo, i - 1);
    sort(i + 1, hi);
  };
  sort(0, r.a.length - 1);
}

/** Heapsort: build a max-heap bottom-up, then repeatedly swap the root to the end and sift down. */
function heapSort(r: Recorder): void {
  const n = r.a.length;
  const siftDown = (start: number, size: number): void => {
    let i = start;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= size) return;
      if (c + 1 < size && r.less(c, c + 1)) c++;
      if (!r.less(i, c)) return;
      r.swap(i, c);
      i = c;
    }
  };
  for (let i = (n >> 1) - 1; i >= 0; i--) siftDown(i, n);
  for (let end = n - 1; end > 0; end--) {
    r.swap(0, end);
    siftDown(0, end);
  }
}

const IMPLEMENTATIONS: Record<SortAlgorithmId, (r: Recorder) => void> = {
  bubble: bubbleSort,
  insertion: insertionSort,
  selection: selectionSort,
  merge: mergeSort,
  quick: quickSort,
  heap: heapSort,
};

/** Runs one algorithm on a copy of `input` and returns its complete operation log. */
export function recordSort(id: SortAlgorithmId, input: ArrayLike<number>): OpLog {
  const r = new Recorder(input);
  IMPLEMENTATIONS[id](r);
  return r.finish();
}

/** Applies one recorded op to an array in place (used by the frame stepper and by tests). */
export function applyOp(a: Int32Array, ops: Int32Array, index: number): void {
  const o = index * 3;
  const kind = ops[o];
  if (kind === OP_SWAP) {
    const i = ops[o + 1];
    const j = ops[o + 2];
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  } else if (kind === OP_WRITE) {
    a[ops[o + 1]] = ops[o + 2];
  }
}
