import React from 'react';
import hoistNonReactStatic from 'hoist-non-react-statics';

type InputProps = Record<string, any>;
type FieldState = Record<string, {controlled: boolean; value: unknown}>;
type Props = {input: InputProps; forwardedRef: React.ForwardedRef<unknown>};

export function uncontrollable<
  T extends React.ComponentType<any>,
  P extends InputProps
>(arg: T, config: P, mapping?: Array<string>): T {
  if (
    mapping?.length &&
    typeof arg === 'function' &&
    !arg.prototype?.isReactComponent
  ) {
    throw new TypeError(
      'Cannot forward instance methods to a function component'
    );
  }
  const fields = Object.keys(config).map(name => ({
    name,
    handler: config[name],
    initial: 'default' + name.charAt(0).toUpperCase() + name.slice(1)
  }));

  // 由 React 管理每个字段的模式和本地值，避免 StrictMode 重放挂载后仍然
  // 标记为已卸载。只有首次渲染或切回非受控模式时才应用默认值。
  class Control extends React.Component<Props, FieldState> {
    state: FieldState = {};

    static getDerivedStateFromProps({input}: Props, state: FieldState) {
      let changes: FieldState | null = null;
      for (const {name, initial} of fields) {
        const controlled = input[name] !== undefined;
        if (state[name]?.controlled !== controlled) {
          changes ??= {};
          changes[name] = {controlled, value: input[initial]};
        }
      }
      return changes;
    }

    private handlers = Object.fromEntries(
      fields.map(({name, handler}) => [
        handler,
        (value: unknown, ...args: unknown[]) => {
          const {input} = this.props;
          input[handler]?.(value, ...args);
          if (input[name] === undefined) {
            this.setState({[name]: {controlled: false, value}});
          }
        }
      ])
    );

    render() {
      const {input, forwardedRef} = this.props;
      const props = {...input, ...this.handlers};
      for (const {name, initial} of fields) {
        delete props[initial];
        if (!this.state[name].controlled) props[name] = this.state[name].value;
      }
      return React.createElement(arg, {...props, ref: forwardedRef});
    }
  }

  const Wrapped = React.forwardRef<unknown, InputProps>((props, ref) => (
    <Control input={props} forwardedRef={ref} />
  ));
  Wrapped.displayName = `Uncontrolled(${
    arg.displayName || arg.name || 'Component'
  })`;
  const result = Object.assign(Wrapped, {
    ControlledComponent: arg,
    deferControlTo(
      component: React.ComponentType<any>,
      additions = {},
      methods?: string[]
    ) {
      return uncontrollable(component, {...config, ...additions}, methods);
    }
  });
  return hoistNonReactStatic(result, arg) as unknown as T;
}
