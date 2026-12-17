/**
 * 兼容之前的 RootCloseWrapper 写法
 */

import React from 'react';
import useRootClose from 'react-overlays/useRootClose';
import {findDomCompat} from '../utils/findDomCompat';

export const RootClose = ({children, onRootClose, rootRef, ...props}: any) => {
  const localRef = React.useRef<HTMLElement | null>(null);
  const attachRef = React.useCallback((value: unknown) => {
    localRef.current = findDomCompat(value);
  }, []);
  const boundary = rootRef || localRef;
  const onClose = React.useCallback(
    (e: Event) => {
      const rootElement = boundary.current;
      const target = e.target as HTMLElement;
      const belongedModal = target.closest('[role=dialog]');
      if (
        !target.isConnected || // 如果不在文档树中，忽略
        (rootElement && belongedModal && !belongedModal.contains(rootElement)) // 如果点击的是 modal 里面的，但是 rootElement 不在 modal 里面，忽略
      ) {
        return;
      }
      onRootClose && onRootClose(e);
    },
    [boundary, onRootClose]
  );

  useRootClose(boundary, onClose, props);

  return typeof children === 'function' ? children(attachRef) : children;
};
