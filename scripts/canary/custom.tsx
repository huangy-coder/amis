import React from 'react';
import {Renderer, ScopedContext, Select, Tab, Tabs} from 'amis';
import type {IScopedContext, RendererProps} from 'amis-core';
import custom from '../../examples/components/Form/Custom';
import {mountForm} from './fixture';

const changes: string[] = [];
let scope: IScopedContext;

@Renderer({type: 'approval-route'})
class ApprovalRoute extends React.Component<RendererProps> {
  static contextType = ScopedContext;
  declare context: IScopedContext;

  componentDidMount() {
    scope = this.context;
    scope.registerComponent(this);
  }
  componentWillUnmount() {
    this.context.unRegisterComponent(this);
  }
  render() {
    const select = {
      options: [
        {label: '本地', value: 'local'},
        {label: '跨区', value: 'global'}
      ],
      simpleValue: true,
      defaultValue: 'local',
      onChange: (value: unknown) => changes.push(String(value))
    };
    const tabs = {
      defaultActiveKey: 'pending',
      onSelect: (key: string | number) => changes.push(String(key))
    };
    return (
      <section className="approval-route">
        <Select {...select} />
        <Tabs {...tabs}>
          <Tab title="待办" eventKey="pending">
            等待签批
          </Tab>
          <Tab title="已办" eventKey="done">
            签批完成
          </Tab>
        </Tabs>
      </section>
    );
  }
}

const canary = mountForm({
  type: 'page',
  ...custom,
  body: [...custom.body, {type: 'approval-route', name: 'review'}]
});
Object.assign(canary, {
  route: () => ({
    registered: scope.getComponents().filter(c => c instanceof ApprovalRoute)
      .length,
    changes
  })
});
