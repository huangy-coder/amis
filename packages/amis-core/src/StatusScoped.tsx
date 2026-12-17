// 多语言支持
import React from 'react';
import hoistNonReactStatic from 'hoist-non-react-statics';
import {IStatusStore, StatusStore} from './store/status';
import {releaseStore, retainStore} from './store/lifecycle';
import {destroy} from 'mobx-state-tree';

export interface StatusScopedProps {
  statusStore: IStatusStore;
}

export interface StatusScopedWrapperProps {
  children: (props: {statusStore: IStatusStore}) => React.JSX.Element;
}

export function StatusScopedWrapper({children}: StatusScopedWrapperProps) {
  const store = React.useMemo(() => StatusStore.create({}), []);
  React.useEffect(() => {
    retainStore(store);
    return () => releaseStore(store, () => destroy(store));
  }, [store]);

  return children({statusStore: store});
}

export function StatusScoped<
  T extends React.ComponentType<React.ComponentProps<T> & StatusScopedProps>
>(ComposedComponent: T) {
  type Props = React.JSX.LibraryManagedAttributes<
    T,
    Omit<React.ComponentProps<T>, keyof StatusScopedProps>
  >;
  return React.forwardRef<React.ComponentRef<T>, Props>((props, ref) => {
    return (
      <StatusScopedWrapper>
        {({statusStore}) => (
          <ComposedComponent
            {...(props as any)}
            statusStore={statusStore}
            ref={ref}
          />
        )}
      </StatusScopedWrapper>
    );
  });
}
