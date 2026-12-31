export function combineSortFns<T>(sortFns: ((a: T, b: T) => number)[]) {
  return (a: T, b: T) => {
    for (let i = 0; i < sortFns.length; i++) {
      const val = sortFns[i](a, b);
      if (val !== 0) { return val; }
    }
    return 0;
  }
}