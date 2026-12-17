import React from 'react';
import {observer} from 'mobx-react';
import SearchPanel from './SearchPanel';
import {EditorStoreType} from '../../store/editor';

interface SearchRendererProps {
  store: EditorStoreType;
}

@observer
export default class SearchRendererPanel extends React.Component<SearchRendererProps> {
  render() {
    const {
      subRenderersByOrder,
      subRenderersKeywords,
      subRenderersTag,
      changeSubRenderersKeywords,
      changeSubRenderersTag
    } = this.props.store;

    return (
      <SearchPanel
        allResult={subRenderersByOrder.filter(
          item => !item.disabledRendererPlugin
        )}
        externalKeyword={subRenderersKeywords || subRenderersTag || ''}
        searchPanelUUID="amis-editor-renderer-search-history"
        onChange={changeSubRenderersKeywords}
        onTagChange={changeSubRenderersTag}
        immediateChange={true}
        closeAutoComplete={true}
      />
    );
  }
}
