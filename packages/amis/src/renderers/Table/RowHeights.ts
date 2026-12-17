/**
 * 等高时直接换算行号和偏移。行高不同时用树状数组记录与估计高度的差值，
 * 单行测量、前缀和和按偏移查找都是 O(log n)，无需在滚动时扫描全表。
 */
export class RowHeights {
  private deltas?: Float64Array;

  constructor(readonly count: number, readonly estimate: number) {}

  // 前 index 行的累计高度，窗口的结束行不包含在窗口内。
  offset(index: number) {
    let height = index * this.estimate;
    if (this.deltas) {
      for (let i = index; i > 0; i -= i & -i) {
        height += this.deltas[i];
      }
    }
    return height;
  }

  measure(index: number, height: number) {
    if (index < 0 || index >= this.count || !(height > 0)) {
      return false;
    }
    const delta = height - (this.offset(index + 1) - this.offset(index));
    if (!delta) {
      return false;
    }
    const tree =
      this.deltas || (this.deltas = new Float64Array(this.count + 1));
    for (let i = index + 1; i <= this.count; i += i & -i) {
      tree[i] += delta;
    }
    return true;
  }

  // 找到顶部不超过 scrollTop 的最后一行，超过总高度时返回 count。
  indexAt(scrollTop: number) {
    if (scrollTop <= 0) {
      return 0;
    }
    if (!this.deltas) {
      return Math.min(this.count, Math.floor(scrollTop / this.estimate));
    }
    let index = 0;
    let height = 0;
    for (let bit = 2 ** Math.floor(Math.log2(this.count)); bit; bit >>= 1) {
      const next = index + bit;
      if (next <= this.count) {
        const nextHeight = height + bit * this.estimate + this.deltas[next];
        if (nextHeight <= scrollTop) {
          height = nextHeight;
          index = next;
        }
      }
    }
    return index;
  }
}
