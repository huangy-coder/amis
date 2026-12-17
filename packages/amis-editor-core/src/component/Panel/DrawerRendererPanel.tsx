import {observer} from 'mobx-react';
import React from 'react';
import {EditorManager} from '../../manager';
import {EditorStoreType} from '../../store/editor';
import {Drawer} from 'amis';
import {autobind} from '../../util';
import {EditorNodeType} from '../../store/node';

export interface PanelsProps {
  store: EditorStoreType;
  manager: EditorManager;
  node: EditorNodeType | undefined;
  panelItem: any;
  theme?: string;
}

@observer
export class DrawerRendererPanel extends React.Component<PanelsProps> {
  private drawerDom: HTMLDivElement | null = null;
  private setDrawerDom = (node: HTMLDivElement | null) => {
    this.drawerDom = node;
  };

  @autobind
  getPopOverContainer() {
    return this.drawerDom!;
  }

  render() {
    const {store, manager, node, panelItem, theme} = this.props;
    const id = store.activeId;
    const showInsertRenderer = store.showInsertRenderer;

    return (
      <Drawer
        onRootRef={this.setDrawerDom}
        position="left"
        size="md"
        theme={theme}
        show={showInsertRenderer}
        onHide={store.closeInsertRendererPanel}
        className="ae-InsertRendererPanel-drawer"
        bodyClassName="ae-drawer-renderers"
      >
        {panelItem.title && (
          <div className="ae-drawer-title">{panelItem.title}</div>
        )}
        {panelItem && panelItem.component ? (
          <panelItem.component
            key={panelItem.key}
            id={id}
            info={node?.info}
            path={node?.path}
            value={store.value}
            onChange={manager.panelChangeValue}
            store={store}
            manager={manager}
            popOverContainer={this.getPopOverContainer}
          />
        ) : null}
      </Drawer>
    );
  }
}
