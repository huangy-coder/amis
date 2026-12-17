import React from 'react';
import Editor from './Editor';
import cx from 'classnames';
import Preview from './Preview';
import {SubEditor} from './SubEditor';
import {ScaffoldModal} from './ScaffoldModal';
import {autobind} from '../util';
import {BaseEventContext, BasicPanelItem, PluginEvent} from '../plugin';

export default class MiniEditor extends Editor {
  componentDidMount() {
    super.componentDidMount();
    this.manager.on('build-panels', this.buildPanels);
  }

  componentWillUnmount() {
    this.manager.off('build-panels', this.buildPanels);
    super.componentWillUnmount();
  }

  @autobind
  buildPanels(event: PluginEvent<BaseEventContext>) {
    const panels: Array<BasicPanelItem> = event.context.data!;

    // todo, 以后干脆不要收集。
    // 因为 MiniEditor 不显示面板，所以把搜集的所有面板都干掉。
    if (Array.isArray(panels)) {
      panels.splice(0, panels.length);
    }
  }

  render() {
    if (!this.manager) return null;
    const {preview, className, theme, data, isMobile, autoFocus, previewProps} =
      this.props;
    const amisEnv = this.props.amisEnv ?? previewProps?.amisEnv;

    return (
      <div
        ref={this.mainRef}
        onPointerDownCapture={this.activate}
        onFocusCapture={this.activate}
        className={cx(
          'ae-Editor',
          {
            preview: preview
          },
          className
        )}
      >
        <div className="ae-Editor-inner" onContextMenu={this.handleContextMenu}>
          <div className="ae-Main">
            <Preview
              {...previewProps}
              amisEnv={amisEnv}
              isMobile={isMobile}
              editable={!preview}
              store={this.store}
              manager={this.manager}
              theme={theme}
              data={data}
              autoFocus={autoFocus}
              appLocale={this.props.appLocale}
            ></Preview>
          </div>
        </div>

        <SubEditor
          store={this.store}
          manager={this.manager}
          theme={theme}
          amisEnv={amisEnv}
        />
        <ScaffoldModal
          store={this.store}
          manager={this.manager}
          theme={theme}
        />
      </div>
    );
  }
}
