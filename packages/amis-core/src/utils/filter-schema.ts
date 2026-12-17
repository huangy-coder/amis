import {
  evalExpression,
  evalExpressionWithConditionBuilder,
  filter
} from './tpl';
import {PlainObject} from '../types';
import {injectPropsToObject, mapObject} from './helper';
import isPlainObject from 'lodash/isPlainObject';
import {tokenize} from './tokenize';
import {classnames, type ClassValue} from '../theme';

/**
 * 计算下发给子组件的className，处理对象类型的className，将其中的表达式计算出来，避免被classnames识别为true
 *
 * @param value - CSS类名值
 * @param ctx - 数据域
 */
export function filterClassNameObject(
  classValue: ClassValue,
  ctx: Record<string, any> = {}
) {
  let result = classValue;

  if (classValue && typeof classValue === 'string') {
    result = tokenize(classValue, ctx);
  } else if (classValue && isPlainObject(classValue)) {
    result = mapObject(
      classValue,
      (value: any) =>
        typeof value === 'string' ? evalExpression(value, ctx) : value,
      undefined,
      (key: string) => tokenize(key, ctx)
    );
  }

  return result;
}

interface ExprKey {
  key: string;
  name: string;
  type: string;
}

// 只缓存属性名的解析结果。值、数据域、忽略列表和 __props 每次都可能不同。
const exprKeys = new WeakMap<
  PlainObject,
  {
    keys: string[];
    rules: ExprKey[];
    sealed: boolean;
  }
>();

function getExprKeys(schema: PlainObject): ExprKey[] {
  if (!schema || typeof schema !== 'object') {
    return [];
  }
  const cached = exprKeys.get(schema);
  if (cached?.sealed) {
    return cached.rules;
  }
  const keys = Object.getOwnPropertyNames(schema);
  // 编辑器可能原地增删字段，顺序也会影响 className 与 classNameExpr 的覆盖。
  if (
    cached &&
    keys.length === cached.keys.length &&
    keys.every((key, i) => key === cached.keys[i])
  ) {
    return cached.rules;
  }
  const rules: ExprKey[] = [];
  for (const key of keys) {
    const parts = /^(.*)(On|Expr|[cC]lassName)(Raw)?$/.exec(key);
    if (parts) {
      rules.push({key, name: parts[1], type: parts[2]});
    }
  }
  exprKeys.set(schema, {keys, rules, sealed: Object.isSealed(schema)});
  return rules;
}

/** 计算 On、Expr 和 className 属性。 */
export function getExprProperties(
  schema: PlainObject,
  data: object = {},
  ignoreList: Array<string> = ['addOn', 'ref'],
  props?: any
): PlainObject {
  const exprProps: PlainObject = {};
  let ctx: any = null;

  getExprKeys(schema).forEach(({key, name, type}) => {
    if (ignoreList && ~ignoreList.indexOf(key)) {
      return;
    }

    let value: any = schema[key];

    if (
      value &&
      (typeof value === 'string' ||
        Object.prototype.toString.call(value) === '[object Object]') &&
      name &&
      (type === 'On' || type === 'Expr')
    ) {
      if (
        !ctx &&
        props &&
        typeof value === 'string' &&
        value.includes('__props')
      ) {
        ctx = injectPropsToObject(data, {__props: props});
      }
      value =
        type === 'On'
          ? props?.[name] ||
            evalExpressionWithConditionBuilder(value, ctx || data)
          : filter(value, ctx || data);

      // classNameExpr 做合并处理
      if (/className$/i.test(name) && props?.[name]) {
        value = classnames(value, props[name]);
      }

      exprProps[name] = value;
    } else if (
      (type === 'className' || type === 'ClassName') &&
      !props?.[key] && // 如果 props 里面有则是 props 优先
      value &&
      (typeof value === 'string' || isPlainObject(value))
    ) {
      exprProps[`${key}Raw`] = value;
      exprProps[key] = filterClassNameObject(value, data);
    }
  });

  return exprProps;
}

export function hasExprPropertiesChanged(
  schema: PlainObject,
  prevSchema: PlainObject
) {
  const current = getExprKeys(schema);
  const previous = getExprKeys(prevSchema);
  return (
    current.length !== previous.length ||
    current.some(
      ({key}, i) => key !== previous[i].key || schema[key] !== prevSchema[key]
    )
  );
}

export default getExprProperties;
