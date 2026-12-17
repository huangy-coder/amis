import React from 'react';
import {act, render, cleanup, fireEvent, waitFor} from '@testing-library/react';
import '../../../src';
import {render as amisRender} from '../../../src';
import {makeEnv, wait} from '../../helper';
import {clearStoresCache} from '../../../src';

afterEach(() => {
  cleanup();
  clearStoresCache();
});

const projectOptions = {
  type: 'form',
  body: [
    {
      type: 'input-text',
      name: 'department',
      value: 'A',
      changeImmediately: true
    },
    {
      type: 'radios',
      name: 'project',
      source: '/projects?department=${department}'
    }
  ]
};

const response = (data: object) => ({
  status: 200,
  data: {status: 0, msg: '', data}
});
const projects = (value: string) =>
  response({options: [{label: 'Project ' + value, value}]});

test.each([false, true])(
  'StrictMode loads options once using initialized data (initApi=%s)',
  async remote => {
    const urls: string[] = [];
    const {findByText} = render(
      <React.StrictMode>
        {amisRender(
          {...projectOptions, initApi: remote ? '/init' : undefined},
          {},
          makeEnv({
            fetcher: async ({url}) => {
              urls.push(url);
              if (url === '/init') return response({department: 'B'});
              return projects(url.split('=')[1]);
            }
          })
        )}
      </React.StrictMode>
    );
    const department = remote ? 'B' : 'A';
    await findByText('Project ' + department);
    expect(urls).toEqual([
      ...(remote ? ['/init'] : []),
      '/projects?department=' + department
    ]);
  }
);

test('a late options response cannot overwrite a more recent department', async () => {
  let finishB: (result: ReturnType<typeof projects>) => void;
  const {container, findByText, queryByText} = render(
    amisRender(
      projectOptions,
      {},
      makeEnv({
        fetcher: async ({url}) => {
          const department = url.split('=')[1];
          if (department === 'B') {
            return new Promise<ReturnType<typeof projects>>(resolve => {
              finishB = resolve;
            });
          }
          return projects(department);
        }
      })
    )
  );
  await findByText('Project A');
  const input = container.querySelector('input[name=department]')!;
  fireEvent.change(input, {target: {value: 'B'}});
  await waitFor(() => expect(finishB).toBeDefined());
  fireEvent.change(input, {target: {value: 'C'}});
  await findByText('Project C');
  await act(async () => {
    finishB(projects('B'));
  });
  expect(queryByText('Project B')).toBeNull();
  expect(queryByText('Project C')).toBeInTheDocument();
});

test('options:linkage', async () => {
  const onSubmit = jest.fn();
  const {container, getByText} = render(
    amisRender(
      {
        type: 'form',
        wrapWithPanel: false,
        controls: [
          {
            label: '选项x',
            type: 'list',
            multiple: false,
            labelClassName: 'text-muted',
            name: 'a',
            inline: true,
            options: [
              {
                label: '选项1',
                value: 1
              },
              {
                label: '选项2',
                value: 2
              },
              {
                label: '选项3',
                value: 3
              }
            ]
          },
          {
            label: '选项y',
            type: 'radios',
            labelClassName: 'text-muted',
            name: 'b',
            inline: true,
            options: [
              {
                label: '选项a',
                value: 1,
                disabledOn: 'data.a == 1'
              },
              {
                label: '选项b',
                value: 2,
                hiddenOn: 'data.a == 2'
              },
              {
                label: '选项c',
                value: 3,
                visibleOn: 'data.a == 3'
              }
            ]
          }
        ]
      },
      {},
      makeEnv({})
    )
  );

  expect(container).toMatchSnapshot();
  fireEvent.click(getByText('选项1'));
  await wait(600);

  expect(container).toMatchSnapshot();

  fireEvent.click(getByText('选项2'));
  await wait(600);

  expect(container).toMatchSnapshot();

  fireEvent.click(getByText('选项3'));
  await wait(600);

  expect(container).toMatchSnapshot();
});

test('options:autoFill', async () => {
  const onSubmit = jest.fn();
  const {container, getByText} = render(
    amisRender(
      {
        type: 'form',
        wrapWithPanel: false,
        data: {},
        controls: [
          {
            label: '选项x',
            type: 'list',
            name: 'select',
            multiple: false,
            autoFill: {
              a: '${label}',
              b: '${value}'
            },
            options: [
              {
                label: '选项1',
                value: 1
              },
              {
                label: '选项2',
                value: 2
              },
              {
                label: '选项3',
                value: 3
              }
            ]
          },

          {
            type: 'submit',
            label: 'Submit'
          }
        ]
      },
      {
        onSubmit
      },
      makeEnv({})
    )
  );

  fireEvent.click(getByText('选项1'));
  await wait(300);
  fireEvent.click(getByText('Submit'));
  await waitFor(() => {
    expect(onSubmit).toHaveBeenCalled();
  });

  // 做了数据填充，预期将对应的值设置上
  expect(onSubmit.mock.calls[0][0]).toMatchObject({
    a: '选项1',
    b: 1,
    select: 1
  });

  fireEvent.click(getByText('选项2'));
  await wait(300);
  fireEvent.click(getByText('Submit'));

  await waitFor(() => {
    expect(onSubmit).toBeCalledTimes(2);
  });

  // 做了切换，预期将对应的值设置上
  expect(onSubmit.mock.calls[1][0]).toMatchObject({
    a: '选项2',
    b: 2,
    select: 2
  });
});

test('options:autoFill-multiple', async () => {
  const onSubmit = jest.fn();
  const {container, getByText} = render(
    amisRender(
      {
        type: 'form',
        wrapWithPanel: false,
        data: {},
        controls: [
          {
            label: '选项x',
            type: 'list',
            name: 'select',
            multiple: true,
            autoFill: {
              a: '${items|pick:label,value}'
            },
            options: [
              {
                label: '选项1',
                value: 1
              },
              {
                label: '选项2',
                value: 2
              },
              {
                label: '选项3',
                value: 3
              }
            ]
          },

          {
            type: 'submit',
            label: 'Submit'
          }
        ]
      },
      {
        onSubmit
      },
      makeEnv({})
    )
  );

  fireEvent.click(getByText('选项1'));
  await wait(300);
  fireEvent.click(getByText('选项2'));
  await wait(300);
  fireEvent.click(getByText('Submit'));
  await waitFor(() => {
    expect(onSubmit).toHaveBeenCalled();
  });

  // 多选模式使用 items 变量的，看看是否设置对了
  expect(onSubmit.mock.calls[0][0]).toMatchObject({
    a: [
      {label: '选项1', value: 1},
      {label: '选项2', value: 2}
    ],
    select: '1,2'
  });
});

test('options:autoFill-merge', async () => {
  const onSubmit = jest.fn();
  const {container, getByText} = render(
    amisRender(
      {
        type: 'form',
        wrapWithPanel: false,
        data: {
          a: {
            b: {
              c: 1
            },
            d: 2
          }
        },
        controls: [
          {
            label: '选项x',
            type: 'list',
            name: 'select',
            multiple: false,
            autoFill: {
              'a.b': '${{d: value}}',
              'd': '${label}'
            },
            options: [
              {
                label: '选项1',
                value: 1
              },
              {
                label: '选项2',
                value: 2
              },
              {
                label: '选项3',
                value: 3
              }
            ]
          },

          {
            type: 'submit',
            label: 'Submit'
          }
        ]
      },
      {
        onSubmit
      },
      makeEnv({})
    )
  );
  await wait(200);

  fireEvent.click(getByText('选项1'));
  await wait(300);
  fireEvent.click(getByText('Submit'));
  await waitFor(() => {
    expect(onSubmit).toHaveBeenCalled();
  });

  // 特殊用法，左侧 key 是个路径
  // 这个 case，只修改对应的属性，不应该导致这个路径所属的对象，其他属性清空了
  // 右侧始终是 replace 模式，不能出现 merge 情况
  expect(onSubmit.mock.calls[0][0]).toEqual({
    a: {
      b: {
        // 注意，这里没有 c: 1
        d: 1
      },
      d: 2 // 因为只autoFill 了 b 属性，a.d 属性必须保留
    },
    d: '选项1',
    select: 1
  });
});
