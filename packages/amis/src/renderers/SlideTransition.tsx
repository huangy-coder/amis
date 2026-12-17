import React from 'react';
import Transition from 'react-transition-group/Transition';

// 每张幻灯片都有独立且稳定的节点引用，切换时前后两张可以同时出现在 DOM 中。
export function SlideTransition({
  children,
  ...props
}: {
  in: boolean;
  timeout: number;
  children: (
    status: string,
    ref: React.Ref<HTMLDivElement>
  ) => React.ReactElement;
}) {
  const nodeRef = React.useRef<HTMLDivElement>(null);
  return (
    <Transition {...props} mountOnEnter unmountOnExit nodeRef={nodeRef}>
      {status => children(status, nodeRef)}
    </Transition>
  );
}
