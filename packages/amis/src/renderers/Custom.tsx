import React from 'react';
import {createPortal} from 'react-dom';
import memoize from 'lodash/memoize';
import noop from 'lodash/noop';
import isString from 'lodash/isString';
import {AMISSchemaBase, Renderer, RendererProps} from 'amis-core';
import {BaseSchema} from '../Schema';
import {FormControlProps} from 'amis-core';
import isEqual from 'lodash/isEqual';

/**
 * 自定义组件
 */
/**
 * 自定义组件，占位用于扩展自渲染逻辑。支持传入自定义渲染器。
 */
export interface AMISCustomSchema extends AMISSchemaBase {
  /**
   * 指定为 custom 组件
   */
  type: 'custom';

  /**
   * 组件挂载时的回调函数
   */
  onMount?: Function | string;

  /**
   * 组件更新时的回调函数
   */
  onUpdate?: Function | string;

  /**
   * 组件卸载时的回调函数
   */
  onUnmount?: Function | string;

  /**
   * 是否内联渲染
   */
  inline?: boolean;

  /**
   * 组件唯一标识符
   */
  id?: string;

  /**
   * HTML 字符串
   */
  html?: string;
}

export interface CustomProps extends FormControlProps, AMISCustomSchema {
  className?: string;
  value?: any;
  wrapperComponent?: any;
  inline?: boolean;
}

// 添加resolver，指定所有参数的联合字符串为key。因为最后一个参数为函数体
// 缓存一下，避免在 crud 中的自定义组件被大量执行
const getFunction = memoize(
  (...args) => {
    return new Function(...args);
  },
  (...args) => JSON.stringify(args)
);

interface CustomState {
  template: {__html: string};
}

export class Custom extends React.Component<CustomProps, CustomState> {
  static defaultProps: Partial<CustomProps> = {
    inline: false
  };

  dom = React.createRef<HTMLElement>();
  onUpdate: Function = noop;
  onMount: Function = noop;
  onUnmount: Function = noop;

  private hasMounted = false;
  private portals = new Map<HTMLElement, React.ReactPortal>();
  private nextPortalId = 0;

  // React 19.0–19.2 会在对象引用变化时重写 innerHTML，清掉 onMount 追加的节点。
  static getDerivedStateFromProps({html}: CustomProps, state: CustomState) {
    const content = html || '';
    return content === state.template.__html
      ? null
      : {template: {__html: content}};
  }

  constructor(props: CustomProps) {
    super(props);
    this.state = {template: {__html: props.html || ''}};
    this.initOnMount(props);
    this.initOnUpdate(props);
    this.initOnUnmount(props);
    this.renderChild = this.renderChild.bind(this);
    this.unmountChildElem = this.unmountChildElem.bind(this);
  }

  initOnMount({onMount}: CustomProps) {
    this.onMount =
      typeof onMount === 'string'
        ? getFunction('dom', 'value', 'onChange', 'props', onMount)
        : onMount || noop;
  }

  initOnUpdate({onUpdate}: CustomProps) {
    this.onUpdate =
      typeof onUpdate === 'string'
        ? getFunction('dom', 'data', 'prevData', 'props', onUpdate)
        : onUpdate || noop;
  }

  initOnUnmount({onUnmount}: CustomProps) {
    this.onUnmount =
      typeof onUnmount === 'string'
        ? getFunction('props', onUnmount)
        : onUnmount || noop;
  }

  componentDidUpdate(prevProps: CustomProps) {
    const changed = this.props.onUpdate !== prevProps.onUpdate;
    if (changed) {
      this.initOnUpdate(this.props);
    }
    if (
      this.props.onUpdate &&
      (changed || !isEqual(this.props.data, prevProps.data))
    ) {
      this.onUpdate(
        this.dom.current,
        this.props.data,
        prevProps.data,
        this.props
      );
    }
    if (this.props.onMount !== prevProps.onMount) {
      this.initOnMount(this.props);
    }
    if (this.props.onUnmount !== prevProps.onUnmount) {
      this.initOnUnmount(this.props);
    }
  }

  componentDidMount() {
    const {value, onChange} = this.props;
    const host = this.dom.current;
    // StrictMode 复用同一 DOM，再次挂载前恢复模板，避免扩展追加重复控件。
    if (this.hasMounted && this.props.onMount && host?.nodeType === 1) {
      host.innerHTML = this.state.template.__html;
    }
    this.hasMounted = true;
    this.onMount(host, value, onChange, this.props);
  }

  componentWillUnmount() {
    this.onUnmount(this.props);
    this.portals.clear();
  }

  unmountChildElem() {
    this.portals.clear();
    this.forceUpdate();
  }

  // 共用父级的 React 树，替换同一容器的内容并随父组件一同卸载。
  renderChild(
    schemaPosition: string,
    childSchema: any,
    insertElemDom: HTMLElement | string
  ) {
    const target = isString(insertElemDom)
      ? document.getElementById(insertElemDom)
      : insertElemDom;
    if (!childSchema || !target) return null;
    const key = this.portals.get(target)?.key ?? String(this.nextPortalId++);
    const child = createPortal(
      this.props.render(schemaPosition, childSchema),
      target,
      key
    );
    this.portals.set(target, child);
    this.forceUpdate();
    return child;
  }

  render() {
    const {
      className,
      style,
      id,
      wrapperComponent,
      inline,
      translate: __,
      classnames: cx
    } = this.props;
    const Component = wrapperComponent || (inline ? 'span' : 'div');
    return (
      <>
        <Component
          ref={this.dom}
          className={cx(className)}
          style={style}
          id={id}
          dangerouslySetInnerHTML={this.state.template}
        />
        {Array.from(this.portals.values())}
      </>
    );
  }
}

@Renderer({
  type: 'custom'
})
export class CustomRenderer extends Custom {}
