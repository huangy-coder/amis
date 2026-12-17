import React, {StrictMode, useState} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {isAlive} from 'mobx-state-tree';
import {Renderer, type SchemaObject} from 'amis';
import {stores} from 'amis-core/lib/factory';
import {
  BasePlugin,
  Editor,
  type EditorManager,
  getEditorPlugins,
  MiniEditor
} from 'amis-editor/minimal';

const stats = {
  created: 0,
  initialized: 0,
  disposed: 0,
  mounted: 0,
  unmounted: 0
};
const managers: EditorManager[] = [];
const pluginIds = () =>
  getEditorPlugins().map(p => (Array.isArray(p) ? p[0] : p).id);
const initialPlugins = pluginIds();

Renderer({type: 'approval', name: 'approval'})(function Approval({label}) {
  return <div className="approval">{label}</div>;
});

class ApprovalPlugin extends BasePlugin {
  static id = 'ApprovalPlugin';
  rendererName = 'approval';
  name = '审批意见';
  description = '审批单上的签批节点';
  tags = ['自定义'];
  scaffold = {type: 'approval', label: '审批'};
  panelTitle = '审批设置';
  panelBody = [{type: 'input-text', name: 'label', label: '节点标题'}];

  constructor(manager: EditorManager) {
    super(manager);
    stats.created++;
    managers.push(manager);
  }
  onInit() {
    stats.initialized++;
  }
  waitForAside?: Promise<void>;
  async asyncUpdateCustomSubRenderersInfo(
    {region}: {region?: string},
    entries: Array<{name?: string}>
  ) {
    if (!region || !this.waitForAside) return;
    if (region === 'aside') await this.waitForAside;
    const item = entries.find(entry => entry.name === this.name);
    if (item) item.name += '-' + region;
  }
  dispose() {
    stats.disposed++;
  }
}

// An editor may temporarily override an existing plugin, without unregistering it.
class LocalButton extends BasePlugin {
  static id = 'ButtonPlugin';
  static priority = 10;
  rendererName = 'button';
  name: string;
  constructor(manager: EditorManager, options: {title: string}) {
    super(manager);
    this.name = options.title;
  }
}
const local: [typeof LocalButton, () => {title: string}] = [
  LocalButton,
  () => ({title: '审批按钮'})
];
const plugins = [ApprovalPlugin, local];
let preview: (value: boolean) => void;
let mobile: (value: boolean) => void;
let schema: SchemaObject;
let root: ReturnType<typeof createRoot>;
const saves: string[] = [];
const editors = new Map<string, EditorManager>();

function Designer({mini, name}: {mini: boolean; name?: string}) {
  const [value, setValue] = useState(schema);
  const [visible, show] = useState(false);
  const [isMobile, setMobile] = useState(false);
  preview = show;
  mobile = setMobile;
  const Component = mini ? MiniEditor : Editor;
  return (
    <Component
      value={value}
      className={name ?? 'is-fixed'}
      amisEnv={name ? {session: 'preview-' + name} : undefined}
      preview={visible}
      isMobile={isMobile}
      plugins={plugins}
      disablePluginList={mini ? ['ButtonPlugin'] : undefined}
      onSave={() => name && saves.push(name)}
      onEditorMount={manager => {
        if (name) editors.set(name, manager);
        stats.mounted++;
      }}
      onEditorUnmount={manager => {
        if (name && editors.get(name) === manager) editors.delete(name);
        stats.unmounted++;
      }}
      onChange={next => {
        schema = next;
        setValue(next);
      }}
    />
  );
}

Object.assign(window, {
  canary: {
    react: React.version,
    mount(value: SchemaObject, mini = false) {
      schema = value;
      root = createRoot(document.getElementById('app')!);
      root.render(
        <StrictMode>
          <Designer mini={mini} />
        </StrictMode>
      );
    },
    preview(value: boolean) {
      preview(value);
    },
    mobile(value: boolean) {
      mobile(value);
    },
    hasPageScope() {
      const manager = managers[0];
      const node = manager.store.root.children.find(
        item => item.type === 'page'
      );
      return !!node && manager.dataSchema.hasScope(`${node.id}-${node.type}`);
    },
    openPair(value: SchemaObject) {
      schema = value;
      root = createRoot(document.getElementById('app')!);
      this.showPair(true);
    },
    showPair(second: boolean, compact = false) {
      root.render(
        <StrictMode>
          <div style={{height: 800}}>
            <Designer name="first" mini={false} />
          </div>
          {second && (
            <div style={{height: 800}}>
              <Designer name="second" mini={compact} />
            </div>
          )}
        </StrictMode>
      );
    },
    reopenFirst() {
      root.unmount();
      root = createRoot(document.getElementById('app')!);
      flushSync(() => this.showPair(false));
    },
    saved() {
      return {
        saves,
        active: [...editors].find(
          ([, m]) => m.store === (window as any).editorStore
        )?.[0]
      };
    },
    async switchRegion() {
      const manager = managers[0];
      const plugin = manager.plugins.find(
        p => p instanceof ApprovalPlugin
      ) as ApprovalPlugin;
      let release!: () => void;
      plugin.waitForAside = new Promise<void>(resolve => {
        release = resolve;
      });
      const slow = manager.buildRenderers('aside');
      await manager.buildRenderers('body');
      release();
      await slow;
      plugin.waitForAside = undefined;
      return {
        region: manager.store.subRendererRegion,
        title: manager.store.subRenderers.find(
          item => item.rendererName === 'approval'
        )?.name
      };
    },
    closeDuringInit() {
      flushSync(() => this.mount({type: 'page', title: 'Quick close'}));
      root.unmount();
    },
    schema() {
      return schema;
    },
    unmount() {
      root.unmount();
    },
    state() {
      const manager = managers[managers.length - 1];
      return {
        ...stats,
        live: managers.filter(m => isAlive(m.store)).length,
        registered:
          JSON.stringify(pluginIds()) === JSON.stringify(initialPlugins),
        active: manager?.plugins
          .filter(p => p.rendererName === 'button')
          .map(p => p.name),
        cached: Object.keys(stores).filter(key => key.startsWith('preview-')),
        debug: !!(window as any).editorStore
      };
    }
  }
});
