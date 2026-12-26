type SortCmp<T> = (x: T, y: T) => number;

interface TimSortRun {
  start: number;
  length: number;
}

function computeMinrun(size: number): number {
  const topBit = 32 - Math.clz32(size);
  const shift = Math.max(topBit, 6) - 6;
  const minrun = size >>> shift;
  const mask = (1 << shift) - 1;
  if (mask & size) return minrun + 1;
  return minrun;
}

function binaryInsertionFind<T>(
  dst: T[],
  first: number,
  x: T,
  size: number,
  sortCmp: SortCmp<T>,
): number {
  let l = 0;
  let r = size - 1;
  let c = r >> 1;

  if (sortCmp(x, dst[first]) < 0) {
    return 0;
  } else if (sortCmp(x, dst[first + r]) > 0) {
    return r;
  }

  while (true) {
    if (sortCmp(x, dst[first + c]) < 0) {
      if (c - l <= 1) return c;
      r = c;
    } else {
      if (r - c <= 1) return c + 1;
      l = c;
    }
    c = l + ((r - l) >> 1);
  }
}

function binaryInsertionSortStart<T>(
  dst: T[],
  first: number,
  start: number,
  size: number,
  sortCmp: SortCmp<T>,
): void {
  for (let i = start; i < size; i++) {
    if (sortCmp(dst[first + i - 1], dst[first + i]) <= 0) continue;

    const x = dst[first + i];
    const location = binaryInsertionFind(dst, first, x, i, sortCmp);
    dst.copyWithin(first + location + 1, first + location, first + i);
    dst[first + location] = x;
  }
}

function reverseElements<T>(dst: T[], start: number, end: number): void {
  for (; start < end; start++, end--) {
    [dst[start], dst[end]] = [dst[end], dst[start]];
  }
}

function countRun<T>(dst: T[], start: number, size: number, sortCmp: SortCmp<T>): number {
  if (size - start === 1) return 1;

  if (start >= size - 2) {
    if (sortCmp(dst[size - 2], dst[size - 1]) > 0) reverseElements(dst, size - 2, size - 1);
    return 2;
  }

  let curr = start + 2;

  if (sortCmp(dst[start], dst[start + 1]) <= 0) {
    while (curr !== size - 1 && sortCmp(dst[curr - 1], dst[curr]) <= 0) curr++;
    return curr - start;
  } else {
    while (curr !== size - 1 && sortCmp(dst[curr - 1], dst[curr]) > 0) curr++;
    reverseElements(dst, start, curr - 1);
    return curr - start;
  }
}

function checkInvariant(stack: TimSortRun[]): boolean {
  if (stack.length < 2) return true;

  const [a, b, c] = stack.slice(-3).map((run) => run.length);
  if (stack.length === 2) return a > b;

  return !(a <= b + c || b <= c);
}

function timSortMerge<T>(
  dst: T[],
  stack: TimSortRun[],
  stackCurr: number,
  sortCmp: SortCmp<T>,
): void {
  const a = stack[stackCurr - 2].length;
  const b = stack[stackCurr - 1].length;
  const curr = stack[stackCurr - 2].start;

  if (a < b) {
    const storage = dst.slice(curr, curr + a);
    let i = 0;
    let j = curr + a;
    for (let k = curr; k < curr + a + b && i < a; k++) {
      dst[k] = j < curr + a + b && sortCmp(storage[i], dst[j]) > 0 ? dst[j++] : storage[i++];
    }
  } else {
    const storage = dst.slice(curr + a, curr + a + b);
    let i = b;
    let j = curr + a;
    for (let k = curr + a + b - 1; k >= curr && i > 0; k--) {
      dst[k] = j > curr && sortCmp(dst[j - 1], storage[i - 1]) > 0 ? dst[--j] : storage[--i];
    }
  }
  stack[stackCurr - 2].length += b;
  stack.splice(stackCurr - 1, 1);
}

function timSortCollapse<T>(
  dst: T[],
  stack: TimSortRun[],
  size: number,
  sortCmp: SortCmp<T>,
): void {
  while (stack.length > 1) {
    if (stack.length === 2) {
      const [a, b] = stack;
      if (a.length + b.length === size || a.length <= b.length) {
        timSortMerge(dst, stack, 2, sortCmp);
      }
      break;
    }

    const [b, c, d] = stack.slice(-3).map((run) => run.length);
    const abc = stack.length >= 4 && stack.at(-4)!.length <= b + c;
    const bcd = b <= c + d || abc;
    const cd = c <= d;

    if (!bcd && !cd) break;

    timSortMerge(dst, stack, bcd && !cd ? stack.length - 1 : stack.length, sortCmp);
  }
}

/** @noRailsEquivalent PERMANENT */
export function timSort<T>(dst: T[], sortCmp: SortCmp<T>): T[] {
  const size = dst.length;
  if (size <= 1) return dst;

  if (size < 64) {
    binaryInsertionSortStart(dst, 0, 1, size, sortCmp);
    return dst;
  }

  const minrun = computeMinrun(size);
  const runStack: TimSortRun[] = [];
  let curr = 0;

  for (let pushed = 1; curr < size; pushed++) {
    let len = countRun(dst, curr, size, sortCmp);
    const run = Math.min(minrun, size - curr);
    if (run > len) {
      binaryInsertionSortStart(dst, curr, len, run, sortCmp);
      len = run;
    }
    runStack.push({ start: curr, length: len });
    curr += len;

    if (curr < size && pushed >= 3) {
      while (!checkInvariant(runStack)) timSortCollapse(dst, runStack, size, sortCmp);
    }
  }

  while (runStack.length > 1) timSortMerge(dst, runStack, runStack.length, sortCmp);
  return dst;
}
