// Consume the published types with the host's React definitions. Do not use
// the source aliases from the workspace tsconfig for this check.
import {useState} from 'react';
import {
  render,
  Renderer,
  Tab,
  Tabs,
  type RendererProps,
  type SchemaObject
} from 'amis';
import {DomRef} from 'amis-core';
import Button from 'amis-ui/components/Button';
import Select from 'amis-ui/components/Select';
import {BasePlugin, Editor, loadEditorPlugins} from 'amis-editor/minimal';

Renderer({type: 'approval'})(function Approval({data}: RendererProps) {
  return <span>{data.stage}</span>;
});

class ApprovalPlugin extends BasePlugin {
  static id = 'ApprovalPlugin';
  rendererName = 'approval';
  name = 'Approval';
}

const initial: SchemaObject = {
  type: 'page',
  body: {type: 'form', body: [{type: 'input-text', name: 'field'}]}
};

export function Consumer() {
  const [host] = useState(() => new DomRef());
  const [schema, update] = useState<SchemaObject>(initial);
  const [option, select] = useState('one');
  return (
    <>
      {host.wrap(<Button onClick={loadChart}>Chart</Button>)}
      <Select
        options={[{label: 'Option', value: 'one'}]}
        simpleValue
        value={option}
        onChange={value => select(typeof value === 'string' ? value : '')}
      />
      <Select
        options={[{label: 'Option', value: 'one'}]}
        defaultValue="one"
        simpleValue
        onChange={() => {}}
      />
      <Tabs defaultActiveKey="pending">
        <Tab eventKey="pending" title="Pending">
          {render(schema)}
        </Tab>
      </Tabs>
      <Editor value={schema} onChange={update} plugins={[ApprovalPlugin]} />
    </>
  );
}

export const loadChart = () => loadEditorPlugins(['chart']);
