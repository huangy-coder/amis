import React from 'react';
import {DomRef} from './utils/findDomCompat';

interface TaggerWrapperProps {
  children: React.ReactElement;
  tagger: {
    [propName: string]: string | number;
  };
}

/**
 * 自动给组件对应 dom 打标记，开发态时才会进来
 * @param param0
 * @returns
 */
export const TaggerWrapper: React.FC<TaggerWrapperProps> = ({
  children,
  tagger
}) => {
  const ref = React.useMemo(() => new DomRef(), []);

  React.useLayoutEffect(() => {
    const dom = ref.current;
    if (!dom || !tagger) {
      return;
    }

    const attrs: any = {};
    Object.keys(tagger).forEach(key => {
      if (typeof tagger[key] === 'string' || typeof tagger[key] === 'number') {
        attrs[`data-amis-tagger-${key}`] = String(tagger[key]);
      }
    });

    Object.keys(attrs).forEach(key => {
      dom?.setAttribute(key, attrs[key]);
    });

    return () => {
      Object.keys(attrs).forEach(key => {
        dom?.removeAttribute(key);
      });
    };
  }, [children, tagger, ref]);

  return ref.wrap(children);
};

export default TaggerWrapper;
