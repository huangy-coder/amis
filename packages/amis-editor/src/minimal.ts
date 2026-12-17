// 保留编辑器的基础控件和常用表单，完整入口仍然注册全部插件。
export * from './bootstrap';
import './plugin/Container';
import './plugin/Panel';
import './plugin/Form/Form';
import './plugin/Form/InputText';
import './plugin/Form/Textarea';
import './plugin/Form/InputNumber';
import './plugin/Form/Select';
import './plugin/Button';
import './plugin/Tpl';
import './plugin/Page';
import './plugin/Others/Action';
export * from './controls';

// 每个入口都是静态可分析的 import()，由打包器单独分包。
function loadTable() {
  return Promise.all([
    import('./plugin/Table'),
    import('./plugin/Others/TableCell')
  ]);
}

const plugins = {
  'chart': () => import('./plugin/Chart'),
  'video': () => import('./plugin/Video'),
  'pdf-viewer': () => import('./plugin/PdfViewer'),
  'office-viewer': () => import('./plugin/OfficeViewer'),
  'input-date': () => import('./plugin/Form/InputDate'),
  'input-file': () => import('./plugin/Form/InputFile'),
  'dialog': () => import('./plugin/Dialog'),
  'drawer': () => import('./plugin/Drawer'),
  'tabs': () => import('./plugin/Tabs'),
  'grid': () => import('./plugin/Grid'),
  'service': () => import('./plugin/Service'),
  'table': loadTable,
  'crud': () => Promise.all([loadTable(), import('./plugin/CRUD')]),
  'all': () => import('./plugin')
};

export type EditorPluginName = keyof typeof plugins;

/** 在创建 Editor 之前调用。模块只执行一次，已注册的插件由各编辑器共享。 */
export async function loadEditorPlugins(names: readonly EditorPluginName[]) {
  const unique = [...new Set(names)];
  for (const name of unique) {
    if (!Object.prototype.hasOwnProperty.call(plugins, name)) {
      throw new Error('Unknown editor plugin: ' + name);
    }
  }
  await Promise.all(unique.map(name => plugins[name]()));
}
