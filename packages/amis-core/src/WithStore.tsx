import hoistNonReactStatic from 'hoist-non-react-statics';
import {observer} from 'mobx-react';
import {untracked} from 'mobx';
import {releaseStore, retainStore} from './store/lifecycle';
import {removeStore} from './store/manager';
import {isAlive} from 'mobx-state-tree';
import React from 'react';
import {RendererProps} from './factory';
import {IIRendererStore} from './store';
import {RendererData, SchemaNode} from './types';
import getExprProperties from './utils/filter-schema';
import {
  createObject,
  extendObject,
  guid,
  isObjectShallowModified,
  syncDataFromSuper,
  isSuperDataModified
} from './utils/helper';
import {dataMapping, tokenize} from './utils/tpl-builtin';
import {RootStoreContext} from './WithRootStore';
import {extractObjectChain} from './utils/object';

/**
 * 忽略静态数据中的 schema 属性
 *
 * 比如 https://github.com/baidu/amis/issues/8972 中的用法
 */
function ignoreSchemaProps(key: string, value: any) {
  if (['clickAction'].includes(key) && typeof value !== 'string') {
    return true;
  }

  return false;
}

export function HocStoreFactory(renderer: {
  storeType: string;
  extendsData?: boolean | ((props: any) => boolean);
  shouldSyncSuperStore?: (
    store: any,
    props: any,
    prevProps: any
  ) => boolean | undefined;
}): any {
  return function <T extends React.ComponentType<RendererProps>>(Component: T) {
    type Props = Omit<
      RendererProps,
      'store' | 'data' | 'dataUpdatedAt' | 'scope'
    > & {
      store?: IIRendererStore;
      data?: RendererData;
      scope?: RendererData;
      storeRef?: (store: IIRendererStore | null) => void;
      rootStore: any;
      topStore: any;
    };

    @observer
    class StoreFactory extends React.Component<Props> {
      static displayName = `WithStore(${
        Component.displayName || Component.name
      })`;
      static ComposedComponent = Component;
      static contextType = RootStoreContext;
      store!: IIRendererStore;
      context!: React.ContextType<typeof RootStoreContext>;
      ref: any;

      constructor(props: Props) {
        super(props);

        this.renderChild = this.renderChild.bind(this);
        this.refFn = this.refFn.bind(this);
      }

      private initStore(props: Props) {
        const store = this.context.addStore({
          id: guid(),
          path: this.props.$path,
          storeType: renderer.storeType,
          parentId: this.props.store ? this.props.store.id : ''
        }) as IIRendererStore;
        store.setTopStore(props.topStore);

        this.store = store;

        const extendsData =
          typeof renderer.extendsData === 'function'
            ? renderer.extendsData(props)
            : renderer.extendsData;

        if (extendsData === false) {
          store.initData(
            createObject(
              (this.props.data as any)
                ? (this.props.data as any).__super
                : null,
              {
                ...this.formatData(
                  dataMapping(
                    this.props.defaultData,
                    this.props.data,
                    ignoreSchemaProps
                  )
                ),
                ...this.formatData(this.props.data)
              }
            )
          );
        } else if (
          this.props.scope ||
          (this.props.data && (this.props.data as any).__super)
        ) {
          if (this.props.store && this.props.data === this.props.scope) {
            store.initData(
              createObject(this.props.store.data, {
                ...this.formatData(
                  dataMapping(
                    this.props.defaultData,
                    this.props.data,
                    ignoreSchemaProps
                  )
                )
              })
            );
          } else {
            store.initData(
              createObject(
                (this.props.data as any).__super || this.props.scope,
                {
                  ...this.formatData(
                    dataMapping(
                      this.props.defaultData,
                      this.props.data,
                      ignoreSchemaProps
                    )
                  ),
                  ...this.formatData(this.props.data)
                }
              )
            );
          }
        } else {
          store.initData({
            ...this.formatData(
              dataMapping(
                this.props.defaultData,
                this.props.data,
                ignoreSchemaProps
              )
            ),
            ...this.formatData(this.props.data)
          });
        }
      }

      getWrappedInstance() {
        return this.ref;
      }

      refFn(ref: any) {
        this.ref = ref;
      }

      formatData(data: any): object {
        if (Array.isArray(data)) {
          return {
            items: data
          };
        }

        return data as object;
      }

      componentDidUpdate(prevProps: Props) {
        const props = this.props;
        const store = this.store;

        const shouldSync = renderer.shouldSyncSuperStore?.(
          store,
          props,
          prevProps
        );

        if (shouldSync === false) {
          return;
        }

        const extendsData =
          typeof renderer.extendsData === 'function'
            ? renderer.extendsData(props)
            : renderer.extendsData;
        if (extendsData === false) {
          if (
            shouldSync === true ||
            prevProps.defaultData !== props.defaultData ||
            (props.trackExpression
              ? tokenize(props.trackExpression, props.data!) !==
                tokenize(props.trackExpression, prevProps.data!)
              : isObjectShallowModified(prevProps.data, props.data) ||
                //
                // 特殊处理 CRUD。
                // CRUD 中 toolbar 里面的 data 是空对象，但是 __super 会不一样
                (props.data &&
                  prevProps.data &&
                  props.data.__super !== prevProps.data.__super))
          ) {
            store.initData(
              extendObject(props.data, {
                ...this.formatData(
                  dataMapping(
                    this.props.defaultData,
                    this.props.data,
                    ignoreSchemaProps
                  )
                ),
                ...(store.hasRemoteData ? store.data : null), // todo 只保留 remote 数据
                ...this.formatData(props.data)
              }),
              (props.updatePristineAfterStoreDataReInit ??
                props.dataUpdatedAt !== prevProps.dataUpdatedAt) === false,
              props.data?.__changeReason
            );
          }
        } else if (
          shouldSync === true ||
          (props.trackExpression
            ? tokenize(props.trackExpression, props.data!) !==
              tokenize(props.trackExpression, prevProps.data!)
            : isObjectShallowModified(prevProps.data, props.data) ||
              (props.syncSuperStore !== false &&
                isSuperDataModified(props.data, prevProps.data, store)))
        ) {
          if (props.store && props.scope === props.data) {
            store.initData(
              createObject(props.store.data, {
                ...this.formatData(
                  dataMapping(
                    this.props.defaultData,
                    this.props.data,
                    ignoreSchemaProps
                  )
                ),
                ...(props.syncSuperStore === false
                  ? {
                      ...store.data
                    }
                  : syncDataFromSuper(
                      store.data,
                      props.store.data,
                      prevProps.scope,
                      store,
                      props.syncSuperStore === true
                    ))
              }),
              (props.updatePristineAfterStoreDataReInit ??
                props.dataUpdatedAt !== prevProps.dataUpdatedAt) === false,

              props.data?.__changeReason
            );
          } else if (props.data && (props.data as any).__super) {
            store.initData(
              extendObject(props.data, {
                ...this.formatData(
                  dataMapping(
                    this.props.defaultData,
                    this.props.data,
                    ignoreSchemaProps
                  )
                ),
                ...// 有远程数据
                // 或者顶级 store
                (store.hasRemoteData || !store.path.includes('/')
                  ? {
                      ...store.data,
                      ...props.data
                    }
                  : // combo 不需要同步，如果要同步，在 Combo.tsx 里面已经实现了相关逻辑
                  // 目前主要的问题是，如果 combo 中表单项名字和 combo 本身的名字一样，会导致里面的值会被覆盖成数组
                  props.store?.storeType === 'ComboStore'
                  ? undefined
                  : syncDataFromSuper(
                      {...store.pristineDiff, ...props.data},
                      (props.data as any).__super,
                      (prevProps.data as any).__super,
                      store,
                      false
                    ))
              }),
              (props.updatePristineAfterStoreDataReInit ??
                props.dataUpdatedAt !== prevProps.dataUpdatedAt) === false,
              props.data?.__changeReason
            );
          } else {
            store.initData(
              createObject(props.scope, props.data),
              (props.updatePristineAfterStoreDataReInit ??
                props.dataUpdatedAt !== prevProps.dataUpdatedAt) === false,
              props.data?.__changeReason
            );
          }
        } else if (
          !props.trackExpression &&
          (!props.store || props.data !== props.scope) &&
          props.data &&
          props.data.__super
        ) {
          // 这个用法很少，当 data.__super 值发生变化时，更新 store.data
          if (
            !prevProps.data ||
            isObjectShallowModified(
              props.data.__super,
              prevProps.data.__super,
              false
            )
          ) {
            store.initData(
              createObject(props.data.__super, {
                ...props.data,
                ...store.data
              }),

              (props.updatePristineAfterStoreDataReInit ??
                props.dataUpdatedAt !== prevProps.dataUpdatedAt) === false ||
                (store.storeType === 'FormStore' &&
                  prevProps.store?.storeType === 'CRUDStore'),

              props.data?.__changeReason
            );
          }
          // nextProps.data.__super !== props.data.__super) &&
        } else if (
          !props.trackExpression &&
          props.scope &&
          props.data === props.store!.data &&
          prevProps.data !== props.data
        ) {
          // 只有父级数据变动的时候才应该进来，
          // 目前看来这个 case 很少有情况下能进来
          store.initData(
            createObject(props.scope, {
              // ...nextProps.data,
              ...store.data
            }),
            (props.updatePristineAfterStoreDataReInit ??
              props.dataUpdatedAt !== prevProps.dataUpdatedAt) === false,

            props.data?.__changeReason
          );
        }
      }

      componentDidMount() {
        retainStore(this.store);
        this.props.storeRef?.(this.store);
      }

      componentWillUnmount() {
        const store = this.store;
        this.props.storeRef?.(null);
        releaseStore(store, () => {
          if (isAlive(store)) {
            store.setTopStore(null);
            removeStore(store);
          }
        });
      }

      renderChild(
        region: string,
        node: SchemaNode,
        subProps: {
          data?: object;
          [propName: string]: any;
        } = {}
      ) {
        // 此回调由子组件的 observer 调用。仅隔离父组件 props，保留对 store 的跟踪。
        const render = untracked(() => this.props.render);

        return render(region, node, {
          data: this.store.data,
          dataUpdatedAt: this.store.updatedAt,
          ...subProps,
          scope: this.store.data,
          store: this.store
        });
      }

      render() {
        if (!this.store) untracked(() => this.initStore(this.props));
        const {detectField, storeRef, ...rest} = this.props;
        // observer 已跟踪 store.data，在本次渲染直接派生属性，避免 reaction
        // 再次求值、序列化以及 setState 合并时保留已经删除的规则。
        const exprProps =
          !detectField || detectField === 'data'
            ? getExprProperties(this.props, this.store.data)
            : {};

        if (exprProps.hidden || exprProps.visible === false) {
          return null;
        }

        const refConfig =
          Component.prototype?.isReactComponent ||
          (Component as any).$$typeof === Symbol.for('react.forward_ref')
            ? {ref: this.refFn}
            : {forwardedRef: this.refFn};

        return (
          <Component
            {
              ...(rest as any) /* todo */
            }
            {...exprProps}
            {...refConfig}
            data={this.store.data}
            dataUpdatedAt={this.store.updatedAt}
            store={this.store}
            scope={this.store.data}
            render={this.renderChild}
          />
        );
      }
    }
    hoistNonReactStatic(StoreFactory, Component);

    return StoreFactory;
  };
}
