import React from 'react';
import {
  getScrollParent,
  IRow,
  ITableStore,
  resizeSensor,
  themeable,
  ThemeProps
} from 'amis-core';
import {observer} from 'mobx-react-lite';
import {runInAction} from 'mobx';
import {RowHeights} from './RowHeights';

interface LazyRows {
  items: IRow[];
  render: (from: number, to: number) => React.ReactNode;
}

export interface VirtualTableBodyProps extends ThemeProps {
  rows: React.ReactNode[] | LazyRows;
  store: ITableStore;
}

// 在 observer 内部构造窗口行，保留行样式表达式和 buildItemProps 的响应式依赖。
const VisibleRows = observer(function VisibleRows({
  rows,
  from,
  to
}: Pick<VirtualTableBodyProps, 'rows'> & {from: number; to: number}) {
  return (
    <>{Array.isArray(rows) ? rows.slice(from, to) : rows.render(from, to)}</>
  );
});

function VirtualTableBody(props: VirtualTableBodyProps) {
  const {className, rows, store, classPrefix} = props;
  const leadingPlaceholderRef = React.useRef<HTMLDivElement>(null);
  const tBodyRef = React.useRef<HTMLTableSectionElement>(null);
  const endAnchor = React.useRef<HTMLElement | null>(null);
  const [scrollTop, setScrollTop] = React.useState(0);
  const [viewport, setViewport] = React.useState(20 * 44);
  const [estimate, setEstimate] = React.useState(44);
  const [, refresh] = React.useReducer(n => n + 1, 0);

  const items = React.useMemo(
    () =>
      Array.isArray(rows)
        ? rows.map(row => {
            const props = (
              row as React.ReactElement<{footableMode?: boolean; item?: IRow}>
            )?.props;
            // 详情行与主行共享 item，但不能复用主行高度。
            return props?.footableMode ? undefined : props?.item;
          })
        : rows.items,
    [rows]
  );
  // ObservableArray 在重排、截短时引用不变，rows 由 TableBody 重新创建。
  const heights = React.useMemo(() => {
    const index = new RowHeights(items.length, estimate);
    const layout =
      items === store.rows ? store.flatRowSnapshots ?? items : items;
    layout.forEach((item, i) => {
      if (item?.height) {
        index.measure(i, item.height);
      }
    });
    return index;
  }, [items, estimate, rows, store]);

  const buffer = 10;
  const totalHeight = heights.offset(items.length);
  const top = Math.max(0, Math.min(scrollTop, totalHeight - viewport));
  let from = Math.max(0, heights.indexAt(top) - buffer);
  let to = Math.min(items.length, heights.indexAt(top + viewport) + 1 + buffer);

  // 若边界切过合并单元格，将整个单元格纳入 [from, to)。
  if (store.combineNum) {
    while (from > 0 && Object.values(items[from]?.rowSpans || {}).includes(0)) {
      from--;
    }
    for (let i = from; i < to; i++) {
      const spans = Object.values(items[i]?.rowSpans || {}) as number[];
      to = Math.min(items.length, Math.max(to, i + Math.max(1, ...spans)));
    }
  }

  // React 18 的外部 store 更新会抢先于滚动状态提交。先提交新窗口，
  // 再切换布局，避免第一次滚动时重复构造旧窗口的行。
  React.useLayoutEffect(() => {
    if (scrollTop && store.tableLayout !== 'fixed') {
      store.switchToFixedLayout();
    }
  }, [scrollTop, store]);

  // 首次滚到末尾时，新测得的行高可能增加总高度，保持最后一行可见。
  React.useLayoutEffect(() => {
    const parent = endAnchor.current;
    if (parent && to === items.length) {
      parent.scrollTop = parent.scrollHeight;
    }
  }, [from, to, totalHeight, items.length]);

  React.useLayoutEffect(() => {
    const tbody = tBodyRef.current!;
    const elements = Array.from(tbody.rows);
    const positions = new Map<Element, number>();
    elements.forEach((element, index) => positions.set(element, from + index));

    const measure = (changedRows: Element[]) => {
      const changes: [number, number][] = [];
      for (const element of changedRows) {
        const index = positions.get(element);
        if (index === undefined || element.parentElement !== tbody) continue;
        const height = (element as HTMLElement).offsetHeight;
        if (!height) continue;
        if (index === 0 && items[index]) setEstimate(height);
        if (heights.measure(index, height)) {
          changes.push([index, height]);
        }
      }
      if (!changes.length) return;
      // 一帧内更新所有实测高度，避免逐行触发表格的派生计算。
      runInAction(() => {
        changes.forEach(([index, height]) => items[index]?.setHeight(height));
      });
      refresh();
    };
    if (typeof ResizeObserver === 'undefined') {
      measure(elements);
      return;
    }
    const observer = new ResizeObserver(entries =>
      measure(entries.map(entry => entry.target))
    );
    elements.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [items, from, to, heights]);

  React.useEffect(() => {
    const table = tBodyRef.current!.parentElement!;
    const wrap = table.parentElement!;
    const rootDom = wrap.closest(`.${classPrefix}Table`)!;
    const firstRow = leadingPlaceholderRef.current!;
    const isAutoFill = rootDom.classList.contains(
      `${classPrefix}Table--autoFillHeight`
    );
    const parent = isAutoFill
      ? wrap
      : getScrollParent(rootDom as HTMLElement) || document.body;
    const isDocument = parent === document.body;
    const scrollContainer = isDocument ? document : parent;
    const scrollElement = isDocument ? document.documentElement : parent;

    const check = () => {
      const fixedHeader = rootDom.querySelector(
        `:scope > .${classPrefix}Table-fixedTop`
      );
      // 外层滚动容器可能还包含表格之前的内容，只计算越过表体的距离。
      let scrollTop = scrollElement.scrollTop;
      if (!isAutoFill || fixedHeader) {
        const edge = fixedHeader
          ? fixedHeader.getBoundingClientRect().bottom
          : isDocument
          ? 0
          : parent.getBoundingClientRect().top + parent.clientTop;
        scrollTop = Math.max(0, edge - firstRow.getBoundingClientRect().top);
      }
      endAnchor.current =
        scrollTop > 0 &&
        Math.abs(
          scrollElement.scrollHeight -
            scrollElement.clientHeight -
            scrollElement.scrollTop
        ) <= 1
          ? scrollElement
          : null;
      setScrollTop(scrollTop);
    };
    let timer: number | undefined;
    const schedule = () => {
      if (timer !== undefined) return;
      timer = requestAnimationFrame(() => {
        timer = undefined;
        check();
      });
    };
    const resize = () => {
      setViewport(
        scrollElement.clientHeight ||
          (isAutoFill ? 20 * 44 : window.innerHeight)
      );
      check();
    };
    const dispose = resizeSensor(wrap, resize);
    scrollContainer.addEventListener('scroll', schedule);
    window.addEventListener('resize', resize);
    resize();
    return () => {
      endAnchor.current = null;
      if (timer !== undefined) cancelAnimationFrame(timer);
      dispose();
      scrollContainer.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', resize);
    };
  }, [classPrefix, store]);

  const offsetHeight = heights.offset(from);
  const styles = {
    '--Table-scroll-height': `${totalHeight}px`,
    '--Table-scroll-offset': `${offsetHeight}px`,
    '--Table-frame-height': `${heights.offset(to) - offsetHeight}px`
  } as React.CSSProperties;

  return (
    <>
      <tbody style={styles} className="virtual-table-body-placeholder leading">
        <tr>
          <td colSpan={store.filteredColumns.length}>
            <div ref={leadingPlaceholderRef}></div>
          </td>
        </tr>
      </tbody>
      <tbody className={className} ref={tBodyRef}>
        <VisibleRows rows={rows} from={from} to={to} />
      </tbody>
      <tbody style={styles} className="virtual-table-body-placeholder trailing">
        <tr>
          <td colSpan={store.filteredColumns.length}>
            <div></div>
          </td>
        </tr>
      </tbody>
    </>
  );
}

export default themeable(VirtualTableBody);
