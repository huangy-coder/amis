import type {LineSeriesOption} from 'echarts';
import {CT_DLbls} from '../../../../openxml/ChartTypes';

export function buildLabel(dLbls?: CT_DLbls): LineSeriesOption['label'] {
  if (dLbls) {
    // todo: 目前解析漏掉了 EG_DLblShared
  }

  return {};
}
