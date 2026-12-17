import React from 'react';
import ReactDOM from 'react-dom';

// 跨窗口的元素不一定是当前窗口 HTMLElement 的实例。
export function findDomCompat(value: unknown): HTMLElement | null {
  const seen = new Set<object>();
  while (value && typeof value === 'object' && !seen.has(value)) {
    if ('nodeType' in value) {
      return value.nodeType === 1 ? (value as HTMLElement) : null;
    }
    seen.add(value);
    if (
      'getWrappedInstance' in value &&
      typeof value.getWrappedInstance === 'function'
    ) {
      value = value.getWrappedInstance();
    } else if (
      'getDOMNode' in value &&
      typeof value.getDOMNode === 'function'
    ) {
      value = value.getDOMNode();
    } else if ('current' in value) {
      value = value.current;
    } else {
      return null;
    }
  }
  return null;
}

// React 18 的官方兼容接口仅用于没有显式 DOM 引用的第三方组件。
// 19 及以上版本不会创建该组件，也不会调用旧接口。
class LegacyBoundary extends React.Component<{children: React.ReactNode}> {
  getDOMNode() {
    const legacy = ReactDOM as {
      findDOMNode?(component: React.Component): Element | Text | null;
    };
    return legacy.findDOMNode?.(this);
  }
  render() {
    return this.props.children;
  }
}

interface FragmentHandle {
  observeUsing(observer: ResizeObserver): void;
  unobserveUsing(observer: ResizeObserver): void;
}

const [major, minor] = React.version.split('.').map(Number);
const supportsFragmentRef = major > 19 || (major === 19 && minor >= 3);

/**
 * 仅用于无法预知子组件根元素的扩展点。固定元素直接使用 createRef。
 * Fragment 会同步将其顶层元素交给 observer，不需要启动尺寸监听，
 * 也不会替换子组件原有的 ref。按需读取可处理多根节点的重排和替换。
 */
export class DomRef {
  private fragment: FragmentHandle | null = null;
  private legacy = major === 18 ? React.createRef<LegacyBoundary>() : null;
  private start: HTMLTemplateElement | null = null;
  private end: HTMLTemplateElement | null = null;

  private attach = (ref: FragmentHandle | null) => {
    this.fragment = ref;
  };
  private attachStart = (element: HTMLTemplateElement | null) => {
    this.start = element;
  };
  private attachEnd = (element: HTMLTemplateElement | null) => {
    this.end = element;
  };

  get current(): HTMLElement | null {
    if (this.legacy) return findDomCompat(this.legacy.current);
    const fragment = this.fragment;
    if (!fragment) {
      const element = this.start?.nextElementSibling;
      return element && element !== this.end ? (element as HTMLElement) : null;
    }
    let first: Element | null = null;
    const observer: ResizeObserver = {
      observe(element) {
        first ??= element;
      },
      unobserve() {},
      disconnect() {}
    };
    fragment.observeUsing(observer);
    fragment.unobserveUsing(observer);
    return first;
  }

  wrap(children: React.ReactNode, key?: string): React.ReactElement {
    if (supportsFragmentRef) {
      const props = {key, ref: this.attach};
      return React.createElement(React.Fragment, props, children);
    }
    if (this.legacy) {
      return React.createElement(LegacyBoundary, {
        key,
        ref: this.legacy,
        children
      });
    }
    // React 19.0–19.2 没有 Fragment ref。两个不参与布局的边界
    // 也能区分空内容和相邻元素，并且不会把表格行包进额外的 div。
    return React.createElement(
      React.Fragment,
      {key},
      React.createElement('template', {ref: this.attachStart}),
      children,
      React.createElement('template', {ref: this.attachEnd})
    );
  }
}
