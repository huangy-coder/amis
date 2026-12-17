/**
 * @file 虚拟的渲染器，也就是说其实并不存在渲染器，而是弄个假的用来编辑。
 */
import {isAlive} from 'mobx-state-tree';
import React from 'react';
import {DomRef, releaseStore, retainStore} from 'amis-core';
import {RendererInfo} from '../plugin';
import {EditorNodeContext, EditorNodeType} from '../store/node';

export interface VRendererProps extends RendererInfo {
  path: string;
  data?: any;
  widthMutable?: boolean;
  children?: React.ReactNode;
}

export class VRenderer extends React.Component<VRendererProps> {
  private host = new DomRef();

  static contextType = EditorNodeContext;
  editorNode: EditorNodeType;

  private initNode() {
    const {data, path, widthMutable, ...info} = this.props;
    const parent: EditorNodeType = this.context as any;
    this.editorNode = parent.addChild({
      id: info.id,
      type: info.type,
      label: info.name,
      path: this.props.path,
      schemaPath: info.schemaPath,
      info: info,
      getData: () => this.props.data,
      widthMutable,
      memberIndex: info.memberIndex
    });
  }

  componentDidMount() {
    if (!this.editorNode) {
      this.initNode();
      this.forceUpdate();
    }
    retainStore(this.editorNode);
    this.markDom(this.editorNode.id);
  }

  componentDidUpdate() {
    this.markDom(this.editorNode.id);
  }

  componentWillUnmount() {
    const node = this.editorNode;
    const parent: EditorNodeType = this.context as any;
    releaseStore(node, () => {
      if (isAlive(node) && isAlive(parent)) parent.removeChild(node);
    });
  }

  /**
   * 弄点标记
   */
  markDom(id: string) {
    const root = this.host.current!;

    if (!root) {
      return;
    }

    const info = this.editorNode.info!;
    let dom = info.wrapperResolve
      ? info.wrapperResolve(root, this.props as any)
      : root;
    (Array.isArray(dom) ? dom : dom ? [dom] : []).forEach(dom =>
      dom.setAttribute('data-editor-id', id)
    );
  }

  render() {
    if (!this.editorNode) return null;
    return this.host.wrap(
      <EditorNodeContext.Provider value={this.editorNode}>
        {this.props.children}
      </EditorNodeContext.Provider>
    );
  }
}
