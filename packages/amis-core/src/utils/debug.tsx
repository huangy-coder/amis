/**
 * amis 运行时调试功能，为了避免循环引用，这个组件不要依赖 amis 里的组件
 */

import React, {Component, useEffect, useRef, useState} from 'react';
import cx from 'classnames';
import {createRoot} from 'react-dom/client';
import {DomRef} from './findDomCompat';
import {autorun, makeAutoObservable, observable} from 'mobx';
import {observer} from 'mobx-react';
import {uuidv4, importLazyComponent} from './helper';
import position from './position';
import {resolveVariableAndFilter} from './resolveVariableAndFilter';
import {callStrFunction} from './api';
import isPlainObject from 'lodash/isPlainObject';

export const JsonView = React.lazy(() =>
  import('@microlink/react-json-view').then(importLazyComponent)
);

interface Log {
  cat: string;
  level: string;
  msg: string;
  ext?: any;
}

class AMISDebugStore {
  /**
   * 当前 tab
   */
  tab: 'log' | 'inspect' = 'log';

  /**
   * 显示位置，默认在右边
   */
  position: 'left' | 'right' = 'right';

  /**
   * 组件日志
   */
  logs: Log[] = [];

  /**
   * Debug 面板是否展开
   */
  isExpanded = false;

  /**
   * 是否是 inspect 模式，在这个模式下可以查看数据域
   */
  inspectMode = false;

  /**
   * 当前高亮的组件节点 id
   */
  hoverId = '';

  /**
   * 当前选中的组件节点 id
   */
  activeId = '';

  /**
   * 字段值文本最大展示长度
   */
  ellipsisThreshold?: number = undefined;

  constructor() {
    makeAutoObservable(this, {logs: observable.shallow}, {autoBind: true});
  }

  setTab(tab: 'log' | 'inspect') {
    this.tab = tab;
  }

  setPosition(position: 'left' | 'right') {
    this.position = position;
  }

  hover(id: string) {
    this.hoverId = id;
  }

  inspect(id: string) {
    this.activeId = id;
    this.tab = 'inspect';
    this.inspectMode = false;
  }

  clearSelection(id: string) {
    if (this.activeId === id) this.activeId = '';
    if (this.hoverId === id) this.hoverId = '';
  }

  append(log: Log) {
    this.logs.push(log);
    if (this.logs.length > 200) {
      this.logs.splice(0, this.logs.length - 200);
    }
  }

  clear() {
    this.logs = [];
  }

  open() {
    this.isExpanded = true;
    this.inspectMode = true;
  }

  close() {
    this.isExpanded = false;
    this.activeId = '';
    this.hoverId = '';
    this.inspectMode = false;
  }

  toggleInspectMode() {
    this.inspectMode = !this.inspectMode;
  }
}

const store = new AMISDebugStore();

interface ComponentInspect {
  name: string;
  component: any;
}

// 存储组件信息用于 debug
const ComponentInfo = {} as {[propName: string]: ComponentInspect};

const LogView = observer(({store}: {store: AMISDebugStore}) => {
  const logs = store.logs;
  const ellipsisThreshold = store.ellipsisThreshold ?? 50;

  return (
    <>
      {logs.map((log, index) => {
        let ext =
          typeof log.ext === 'string' &&
          (log.ext.startsWith('{') || log.ext.startsWith('['))
            ? parseJson(log.ext)
            : typeof log.ext === 'object'
            ? normalizeDataForLog(log.ext)
            : log.ext;

        return (
          <div className="AMISDebug-logLine" key={`log-${index}`}>
            <div className="AMISDebug-logLineMsg">
              [{log.cat}] {log.msg}
            </div>
            {typeof ext === 'object' ? (
              <React.Suspense fallback={<div>Loading...</div>}>
                <JsonView
                  name={null}
                  theme="monokai"
                  src={ext}
                  collapsed={true}
                  enableClipboard={false}
                  displayDataTypes={false}
                  collapseStringsAfterLength={ellipsisThreshold}
                  iconStyle="square"
                />
              </React.Suspense>
            ) : (
              <pre className="AMISDebug-value">{JSON.stringify(ext)}</pre>
            )}
          </div>
        );
      })}
    </>
  );
});

const AMISDebug = observer(({store}: {store: AMISDebugStore}) => {
  const activeId = store.activeId;
  const activeComponentInspect = ComponentInfo[activeId];

  // 收集数据域里的数据
  let start = activeComponentInspect?.component?.props?.data || {};
  const stacks = [start];

  while (Object.getPrototypeOf(start) !== Object.prototype) {
    const superData = Object.getPrototypeOf(start);
    if (Object.prototype.toString.call(superData) !== '[object Object]') {
      break;
    }
    stacks.push(superData);
    start = superData;
  }

  const stackDataView = [];
  if (Object.keys(stacks[0]).length || stacks.length > 1) {
    let level = 0;
    for (const stack of stacks) {
      stackDataView.push(
        <div key={`data-${level}`}>
          <h3>Data Level-{level}</h3>
          <React.Suspense fallback={<div>Loading...</div>}>
            <JsonView
              key={`dataview-${stack}`}
              name={null}
              theme="monokai"
              src={stack}
              collapsed={level === 0 ? false : true}
              enableClipboard={false}
              displayDataTypes={false}
              iconStyle="square"
            />
          </React.Suspense>
        </div>
      );
      level += 1;
    }
  }

  const panelRef = useRef<HTMLDivElement>(null);

  const [isResizing, setResizing] = useState(false);

  const [startX, setStartX] = useState(0);

  const [panelWidth, setPanelWidth] = useState(0);

  useEffect(() => {
    const handleMouseUp = () => {
      setResizing(false);
    };
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) {
        return;
      }
      const xOffset =
        store.position === 'right' ? e.clientX - startX : startX - e.clientX;
      const panel = panelRef.current! as HTMLElement;
      const targetWidth = Math.max(200, panelWidth - xOffset);
      panel.style.width = targetWidth + 'px';
      if (e.stopPropagation) e.stopPropagation();
      if (e.preventDefault) e.preventDefault();
      e.cancelBubble = true;
      return false;
    };
    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      if (isResizing) {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      }
    };
  }, [isResizing]);

  // 避免触发 modal 的 closeOnOutside 逻辑
  useEffect(() => {
    const handlePanelMouseUp = (e: Event) => {
      e.preventDefault();
    };

    panelRef.current!.addEventListener('mouseup', handlePanelMouseUp);

    return () => {
      panelRef.current?.removeEventListener('mouseup', handlePanelMouseUp);
    };
  }, []);

  const handleInputKeyUp = React.useCallback((e: React.KeyboardEvent<any>) => {
    if (e.key === 'Enter') {
      const input = e.target as HTMLInputElement;
      const expression = input.value;
      input.value = '';

      try {
        const activeId = store.activeId;
        const ctx = ComponentInfo[activeId]?.component.props.data || {};
        const result = expression.startsWith('${')
          ? resolveVariableAndFilter(expression, ctx, '| raw')
          : callStrFunction(
              new Function('data', `with(data) {return ${expression};}`),
              ['data'],
              ctx
            );

        debug('debug', `evaluate expression \`${expression}\``, result);
      } catch (e) {
        debug(
          'error',
          `evaluate expression \`${expression}\``,
          `Error: ${e.message}`
        );
      } finally {
        store.setTab('log');
      }
    }
  }, []);

  return (
    <div
      className={cx('AMISDebug', {
        'is-expanded': store.isExpanded,
        'is-left': store.position === 'left'
      })}
      ref={panelRef}
    >
      <div className="AMISDebug-toggle" title="open debug" onClick={store.open}>
        {store.isExpanded ? (
          <i className="fas fa-times"></i>
        ) : (
          <i className="fas fa-bug"></i>
        )}
      </div>
      {store.isExpanded ? (
        <div className={cx('AMISDebug-content')}>
          <div className="AMISDebug-close" title="Close" onClick={store.close}>
            <i className="fas fa-times" />
          </div>
          <div
            className="AMISDebug-resize"
            onMouseDown={event => {
              setStartX(event.clientX);
              setPanelWidth(
                parseInt(
                  getComputedStyle(panelRef.current!).getPropertyValue('width'),
                  10
                )
              );
              setResizing(true);
            }}
          ></div>
          <div className="AMISDebug-tab">
            <button
              className={cx({active: store.tab === 'log'})}
              onClick={() => {
                store.setTab('log');
              }}
            >
              Log({store.logs.length})
            </button>
            <button
              className={cx({active: store.tab === 'inspect'})}
              onClick={() => {
                store.setTab('inspect');
              }}
            >
              Inspect
            </button>
          </div>
          <div className="AMISDebug-changePosition">
            {store.position === 'right' ? (
              <i
                className="fas fa-chevron-left"
                title="move to left"
                onClick={() => {
                  store.setPosition('left');
                }}
              />
            ) : (
              <i
                className="fas fa-chevron-right"
                title="move to right"
                onClick={() => {
                  store.setPosition('right');
                }}
              />
            )}
          </div>
          {store.tab === 'log' ? (
            <div className="AMISDebug-log">
              <button
                onClick={() => {
                  store.clear();
                }}
              >
                Clear Log
              </button>
              <LogView store={store} />
            </div>
          ) : null}
          {store.tab === 'inspect' ? (
            <div className="AMISDebug-inspect">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="currentColor"
                viewBox="0 0 1024 1024"
                className={`AMISDebug-inspectIcon ${
                  store.inspectMode ? 'is-active' : ''
                }`}
                onClick={store.toggleInspectMode}
              >
                <path d="M64 192L128 128h768l64 64v384H896v-384H128v512h320V768H128l-64-64v-512z m941.226667 621.226667L576 384v602.496l173.226667-173.226667h256zM640 832v-293.504l210.773333 210.773333h-128L640 832z" />
              </svg>
              {store.inspectMode ? (
                <span>Select an element in the page to inspect it.</span>
              ) : (
                <span>Click to inspect an element.</span>
              )}
              {activeId ? (
                <>
                  <h3>
                    Component:{' '}
                    <span className="primary">
                      {activeComponentInspect?.name}
                    </span>
                  </h3>
                  {stackDataView}
                </>
              ) : null}
            </div>
          ) : null}
          {activeId ? (
            <div className="AMISDebug-footer">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="currentColor"
                viewBox="0 0 1024 1024"
              >
                <path
                  d="M724.48 521.728c-1.8432 7.7824-5.7344 14.848-11.3664 20.48l-341.9136 342.016c-16.6912 16.6912-43.7248 16.6912-60.3136 0s-16.6912-43.7248 0-60.3136L622.6944 512 310.8864 200.0896c-16.6912-16.6912-16.6912-43.7248 0-60.3136 16.6912-16.6912 43.7248-16.6912 60.3136 0l341.9136 341.9136c10.8544 10.8544 14.6432 26.112 11.3664 40.0384z"
                  fill="currentColor"
                ></path>
              </svg>
              <input type="text" placeholder="" onKeyUp={handleInputKeyUp} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});

/**
 * 鼠标移动到某个组件的效果
 */
function handleMouseMove(e: MouseEvent) {
  if (!store.inspectMode) {
    return;
  }
  const dom = e.target as HTMLElement;
  const target = dom.closest(`[data-debug-id]`);
  if (target) {
    store.hover(target.getAttribute('data-debug-id')!);
  }
}

/**
 *  点选某个组件
 */
function handleMouseclick(e: MouseEvent) {
  if (!store.inspectMode) {
    return;
  }
  e.preventDefault();
  const dom = e.target as HTMLElement;
  const target = dom.closest(`[data-debug-id]`);
  if (target && !target.closest('.AMISDebug')) {
    store.inspect(target.getAttribute('data-debug-id')!);
  }
}

// hover 及点击后的高亮
const amisHoverBox = document.createElement('div');
amisHoverBox.className = 'AMISDebug-hoverBox';
const amisActiveBox = document.createElement('div');
amisActiveBox.className = 'AMISDebug-activeBox';
let timer: ReturnType<typeof setTimeout> | null = null;

autorun(() => {
  const hoverId = store.hoverId;
  const hoverElement = document.querySelector(
    `[data-debug-id="${hoverId}"]`
  ) as HTMLElement;
  if (hoverElement) {
    const offset = position(hoverElement, document.body);
    amisHoverBox.style.top = `${offset.top}px`;
    amisHoverBox.style.left = `${offset.left}px`;
    amisHoverBox.style.width = `${offset.width}px`;
    amisHoverBox.style.height = `${offset.height}px`;
  } else {
    amisHoverBox.style.top = '-999999px';
  }
});

autorun(() => {
  const activeId = store.activeId;
  const activeElement = document.querySelector(
    `[data-debug-id="${activeId}"]`
  ) as HTMLElement;

  if (activeElement) {
    const offset = position(activeElement, document.body);
    amisActiveBox.style.top = `${offset.top}px`;
    amisActiveBox.style.left = `${offset.left}px`;
    amisActiveBox.style.width = `${offset.width}px`;
    amisActiveBox.style.height = `${offset.height}px`;
    amisActiveBox.classList.add('shake');

    clearTimeout(timer!);
    timer = setTimeout(() => {
      amisActiveBox.classList.remove('shake');
    }, 500);
  } else {
    amisActiveBox.style.top = '-999999px';
  }
});

// 页面中只能有一个实例
let isEnabled = false;
let debugUsers = 0;

// 多个 amis 根节点共用一个调试面板，普通根节点不应卸载其他根节点的面板。
export function mountDebug() {
  debugUsers++;
  enableDebug();
  return () => {
    if (--debugUsers === 0) disableDebug();
  };
}
let unmount: (() => void) | undefined;

export function enableDebug() {
  if (isEnabled) {
    return;
  }
  isEnabled = true;

  const amisDebugElement = document.createElement('div');
  document.body.appendChild(amisDebugElement);
  const root = createRoot(amisDebugElement);
  root.render(<AMISDebug store={store} />);
  unmount = () => {
    amisDebugElement.remove();
    // effect 清理可能发生在另一棵 React 树的提交期间。
    queueMicrotask(() => root.unmount());
  };

  document.body.appendChild(amisHoverBox);
  document.body.appendChild(amisActiveBox);
  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('click', handleMouseclick, true);
}

export function disableDebug() {
  if (!isEnabled) {
    return;
  }
  isEnabled = false;
  unmount?.();
  unmount = undefined;
  document.body.removeChild(amisHoverBox);
  document.body.removeChild(amisActiveBox);
  document.removeEventListener('mousemove', handleMouseMove);
  document.removeEventListener('click', handleMouseclick, true);
}

interface DebugWrapperProps {
  renderer: any;
  children?: React.ReactNode;
}

export class DebugWrapper extends Component<DebugWrapperProps> {
  private host = new DomRef();

  debugId: string = uuidv4();
  componentDidMount() {
    const root = this.host.current!;
    if (!root) {
      return;
    }
    const {renderer} = this.props;
    root.setAttribute('data-debug-id', this.debugId);
    ComponentInfo[this.debugId] = {
      name: renderer.name,
      component: this.props.children
    };
  }

  componentDidUpdate(prevProps: DebugWrapperProps) {
    const {renderer} = this.props;
    if (!ComponentInfo[this.debugId]) {
      return;
    }
    ComponentInfo[this.debugId] = {
      name: renderer.name,
      component: this.props.children
    };
  }

  componentWillUnmount() {
    delete ComponentInfo[this.debugId];
    store.clearSelection(this.debugId);
  }

  render() {
    return this.host.wrap(this.props.children);
  }
}

type Category = 'api' | 'event' | 'action' | 'debug' | 'error';

function parseJson(str: string) {
  try {
    return JSON.parse(str);
  } catch (e) {
    return e;
  }
}

function normalizeDataForLog(data: any) {
  try {
    return parseJson(JSON.stringify(data));
  } catch {
    let ret: any = {};

    Object.keys(data).forEach(key => {
      const value = data[key];

      if (
        typeof value === 'object' &&
        value !== null &&
        !isPlainObject(value)
      ) {
        ret[key] = '[complicated data]';
      } else {
        ret[key] = value;
      }
    });

    return ret;
  }
}

export function safeStringify(data: any) {
  try {
    return JSON.stringify(data);
  } catch {
    return data;
  }
}

/**
 * 一般调试日志
 * @param msg 简单消息
 * @param ext 扩展信息
 */
export function debug(cat: Category, msg: string, ext?: any) {
  if (!isEnabled) {
    return;
  }

  console.groupCollapsed('[amis debug]', msg);
  console.debug(ext);
  console.groupEnd();

  const log = {
    cat,
    level: 'debug',
    msg: msg,
    ext: safeStringify(ext) // 因为 mobx 会加工，导致性能问题，所以转成字符串最简单
  };
  store.append(log);
}

/**
 * 警告日志
 * @param msg 简单消息
 * @param ext 扩展信息
 */
export function warning(cat: Category, msg: string, ext?: any) {
  if (!isEnabled) {
    return;
  }

  const log: Log = {
    cat,
    level: 'warn',
    msg: msg,
    ext: ext
  };

  console.groupCollapsed('amis debug', msg);
  console.trace(log);
  console.groupEnd();
  store.append(log);
}

// 辅助定位是因为什么属性变化导致了组件更新
export function traceProps(props: any, prevProps: any, componentName: string) {
  console.log(
    componentName,
    Object.keys(props)
      .map(key => {
        if (props[key] !== prevProps[key]) {
          if (key === 'data') {
            return `data[${Object.keys(props[key])
              .map(item => {
                if (props[key][item] !== prevProps[key][item]) {
                  return `${item}`;
                }
                return '';
              })
              .filter(item => item)
              .join(', ')}]`;
          }

          return key;
        }
        return '';
      })
      .filter(item => item)
  );
}
