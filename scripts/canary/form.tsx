import type {Schema} from 'amis-core';
import combo from '../../examples/components/Form/Combo';
import fieldsets from '../../examples/components/Form/FieldSetInTabs';
import formula from '../../examples/components/Form/Formula';
import {mountForm} from './fixture';

const baseCombo = combo.body[0].tabs[0].body[0] as Schema;
const totals = formula.body[1] as Schema;
const details = baseCombo.body[2];
const reorder = baseCombo.body[3];
const purchase = {
  type: 'form',
  api: 'post:/mock/save',
  initApi: '/mock/init',
  title: '采购申请',
  data: {a: 0, b: 0, combo1: [{a: '', b: 'a'}]},
  body: [
    {
      type: 'tabs',
      tabs: [
        {
          title: '费用',
          body: [
            {
              type: 'input-text',
              name: 'department',
              required: true,
              label: '部门'
            },
            ...totals.body,
            {type: 'switch', name: 'urgent', label: '加急', value: false},
            {
              type: 'input-text',
              name: 'reason',
              label: '原因',
              required: true,
              visibleOn: 'this.urgent',
              clearValueOnHidden: true
            }
          ]
        },
        {
          title: '明细',
          body: [
            {
              type: 'input-text',
              name: 'reviewer',
              required: true,
              label: '复核人'
            },
            {
              ...details,
              scaffold: {a: '', b: 'b'},
              items: details.items.map((item: Schema) =>
                item.name === 'a'
                  ? {...item, required: true}
                  : {...item, unique: true}
              )
            },
            reorder
          ]
        }
      ]
    }
  ],
  actions: [
    {type: 'reset', label: '重置'},
    {type: 'submit', label: '提交'}
  ]
};
mountForm(purchase, url =>
  url === '/mock/init' ? {department: 'dys', a: 2, b: 5} : {}
);
Object.assign(window, {
  openFieldsets() {
    mountForm({...fieldsets.body, api: 'post:/mock/fieldsets'});
  },
  openEmptyForm() {
    mountForm({type: 'page', body: [totals, formula.body[2], baseCombo]});
  }
});
