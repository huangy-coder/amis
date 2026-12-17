import {TableStore, SELECTED_STATUS} from '../../src/store/table';

import type {IRow, ITableStore} from '../../src/store/table';

let table: ITableStore;
let firstLevel: IRow;
let secondLevel: IRow;
let secondLevel2: IRow;
let thirdLevel: IRow;
let thirdLevel2: IRow;
let thirdLevel3: IRow;

beforeEach(() => {
  table = TableStore.create({id: 'mock-id', storeType: 'table'});
  table.initRows([
    {
      name: '手机维修',
      children: [
        {
          name: '苹果',
          children: [
            {
              name: 'iphone系列'
            }
          ]
        },
        {
          name: '华为',
          children: [
            {
              name: 'mate系列'
            },
            {
              name: 'p系列'
            }
          ]
        }
      ]
    }
  ]);

  firstLevel = table.rows[0];
  secondLevel = table.rows[0].children[0];
  secondLevel2 = table.rows[0].children[1];
  thirdLevel = table.rows[0].children[0].children[0];
  thirdLevel2 = table.rows[0].children[1].children[0];
  thirdLevel3 = table.rows[0].children[1].children[1];
});

describe('Row', () => {
  it('通过parent快速拿到父节点', () => {
    expect(secondLevel.parent).toEqual(firstLevel);
  });

  it('通过table快速拿到根节点', () => {
    expect(thirdLevel.table).toEqual(table);
  });
});

describe('TableStore', () => {
  it('刷新禁用状态和调整顺序时保留相同列的实例', () => {
    const item = {id: 'sku', name: 'sku', label: '货号'};
    const qty = {id: 'qty', name: 'qty', label: '数量'};
    table.updateColumns([item, qty]);
    const sku = table.columns.find(column => column.name === 'sku')!;
    sku.setWidth(120);
    table.updateColumns([qty, {...item, label: '只读货号'}]);
    const current = table.columns.find(column => column.name === 'sku')!;
    expect(current === sku).toBe(true);
    expect(current.width).toBe(120);
    expect(current.label).toBe('只读货号');
    expect(current.rawIndex).toBe(1);
  });

  it('批量追加时保留已有行，并正确处理截短和按标识重新排序', () => {
    const store = TableStore.create({id: 'batch', storeType: 'table'});
    const rows = [{id: 'a'}, {id: 'b'}, {id: 'c'}];
    const getId = (row: {id: string}) => row.id;
    store.initRows(rows.slice(0, 1), getId);
    const a = store.rows[0];
    store.initRows(rows, getId);
    expect(store.rows[0]).toBe(a);
    const b = store.rows[1];
    store.initRows(rows.slice(0, 2), getId);
    expect(store.rows).toHaveLength(2);
    store.initRows([{id: 'b', name: 'B'}, rows[0], rows[2]], getId, 'match');
    expect(store.rows[0]).toBe(b);
    expect(store.rows[0].data.name).toBe('B');
    expect(store.rows[1]).toBe(a);
    expect(store.rows[2].id).toBe('c');
    store.initRows(rows, getId, false);
    expect(store.rows[0]).not.toBe(a);
  });

  it('虚拟表格的事件数据和行状态随编辑、悬浮、选择及重排更新', () => {
    const store = TableStore.create({
      id: 'virtual',
      storeType: 'table',
      lazyRenderAfter: 10
    });
    const rows = Array.from({length: 250}, (_, i) => ({
      id: String(i),
      name: 'Row ' + i
    }));
    store.initRows(rows, row => row.id);
    const far = store.rows[222];
    expect(store.modified).toBe(0);
    expect(store.moved).toBe(0);
    expect(store.eventContext.items[222]).toBe(far.data);
    far.change({name: 'Edited'});
    expect(store.modified).toBe(1);
    expect(store.modifiedRows[0]).toBe(far);
    expect(store.eventContext.items[222].name).toBe('Edited');
    expect(store.eventContext.unSelectedItems[222]).toBe(far.data);
    expect(store.getUnSelectedItems().pop()).toBe(rows[249]);
    expect(store.getUnSelectedItems()).toHaveLength(250);
    store.setHoverRow(far.id);
    expect(store.hoverRow).toBe(far);
    store.setHoverRow(store.rows[1].id);
    expect(store.hoverRow).toBe(store.rows[1]);
    expect(far.isHover).toBe(false);

    far.setCheckdisable(true);
    store.updateSelected([]);
    expect(far.checkdisable).toBe(false);
    store.updateSelected([rows[222]], 'id');
    expect(store.eventContext.selectedItems[0]).toBe(far.data);
    expect(store.eventContext.unSelectedItems).toHaveLength(249);
    expect(store.eventContext.unSelectedItems[222]).toBe(rows[223]);
    far.reset();
    expect(store.modified).toBe(0);
    store.exchange(222, 224);
    expect(store.moved).toBe(3);
    expect(store.movedRows[2]).toBe(far);
    expect(store.eventContext.items[224]).toBe(rows[222]);
    store.exchange(224, 222);
    expect(store.moved).toBe(0);
  });

  it('虚拟表格选中项保留引用和类型匹配顺序，支持禁用和条件勾选', () => {
    const store = TableStore.create({
      id: 'selection',
      storeType: 'table',
      lazyRenderAfter: 1,
      multiple: true
    });
    const rows = [{value: 1}, {value: '1'}, {value: '1'}, {value: 2}];
    store.initRows(rows);
    store.updateSelected([rows[2], {value: '1'}, {value: '2'}]);
    expect(store.selectedRows.map(row => row.index)).toEqual([2, 1, 3]);
    expect(store.getUnSelectedItems()).toEqual([rows[0]]);
    expect(store.allChecked).toBe(false);
    store.updateSelected(rows);
    expect(store.allChecked).toBe(true);
    store.updateSelected([...rows.slice(0, 3), rows[0]]);
    expect(store.allChecked).toBe(false);
    store.update({maxItemSelectionLength: 1});
    store.updateSelected([rows[0]]);
    expect(store.rows[2].checkdisable).toBe(true);
    store.update({
      maxItemSelectionLength: Infinity,
      itemCheckableOn: 'this.value === 2'
    });
    store.updateSelected([rows[3]]);
    expect(store.rows[2].checkdisable).toBe(false);
    expect(store.allChecked).toBe(true);
  });

  it('行数据变化后未选中项、嵌套状态与改动标记保持同步', () => {
    const store = TableStore.create({id: 'rows', storeType: 'table'});
    store.initRows([{id: 'a'}, {id: 'b'}]);
    expect(store.isNested).toBe(false);
    expect(store.unSelectedRows).toHaveLength(2);
    expect(store.modifiedRows).toHaveLength(0);
    store.rows[0].change({value: 1});
    expect(store.modifiedRows).toEqual([store.rows[0]]);
    store.rows[0].reset();
    expect(store.modifiedRows).toHaveLength(0);
    store.initRows([{id: 'a', children: [{id: 'child'}]}, {id: 'b'}]);
    expect(store.isNested).toBe(true);
    expect(store.unSelectedRows.map(row => row.data.id)).toEqual([
      'a',
      'child',
      'b'
    ]);
    store.rows[0].toggle(true);
    expect(store.unSelectedRows.map(row => row.data.id)).toEqual(['b']);
    store.initRows([{id: 'a', defer: true}]);
    expect(store.isNested).toBe(true);
    store.initRows([{id: 'a'}]);
    expect(store.isNested).toBe(false);
  });

  it('选中父节点,所有子节点自动选中', () => {
    firstLevel.toggle(true);

    const selectedRows = table.selectedRows.map(row => row.data.name);

    expect(selectedRows).toEqual(
      expect.arrayContaining([
        '苹果',
        'iphone系列',
        '华为',
        'mate系列',
        'p系列'
      ])
    );
  });

  it('选中所有子节点,所有父节点自动选中', () => {
    thirdLevel.toggle(true);
    thirdLevel2.toggle(true);
    thirdLevel3.toggle(true);

    const selectedRows = table.selectedRows.map(row => row.data.name);

    expect(selectedRows).toEqual(
      expect.arrayContaining(['苹果', '华为', '手机维修'])
    );
  });

  it('默认情况下,父节点是未选中状态,选中一个子节点切换到部分选中状态,选中所有2个子节点切换到全部选中状态', () => {
    expect(firstLevel.childrenSelected()).toBe(SELECTED_STATUS.NONE);
    expect(firstLevel.partial).toBe(false);

    secondLevel.toggle(true);

    expect(firstLevel.childrenSelected()).toBe(SELECTED_STATUS.PARTIAL);
    expect(firstLevel.partial).toBe(true);

    secondLevel2.toggle(true);

    expect(firstLevel.childrenSelected()).toBe(SELECTED_STATUS.ALL);
    expect(firstLevel.partial).toBe(false);
  });

  it('多个子节点只选中一个,祖先节点不会被选中,但会被标记为部分选中状态', () => {
    thirdLevel2.toggle(true);

    expect(secondLevel2.checked).toBe(false);
    expect(secondLevel2.partial).toBe(true);

    expect(firstLevel.checked).toBe(false);
    expect(firstLevel.partial).toBe(true);
  });
});
