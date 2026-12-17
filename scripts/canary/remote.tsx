import remote from '../../examples/components/Form/Remote';
import {mountForm} from './fixture';

const form = remote.body[0];
const pending = new Map<string, () => void>();
const canary = mountForm(
  {
    ...form,
    body: form.body
      .filter(field => field.name === 'select2' || field.name === 'text2')
      .map(field =>
        field.name === 'select2'
          ? {
              ...field,
              autoComplete: {url: field.autoComplete, sendOn: '!!this.term'}
            }
          : field
      )
  },
  async url => {
    const term = new URL(url, location.origin).searchParams.get('term') || '';
    if (term === 'A' || term === 'B' || term === 'D') {
      await new Promise<void>(resolve => pending.set(term, resolve));
    }
    return {options: [{label: 'Project ' + term, value: term}]};
  }
);

Object.assign(canary, {
  pending: (term: string) => pending.has(term),
  finish(term: string) {
    pending.get(term)!();
    pending.delete(term);
  }
});
