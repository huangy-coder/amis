import subForm from '../../examples/components/Form/SubForm';
import table from '../../examples/components/Form/Table';
import {mountForm} from './fixture';

const form = table.body;
let finish: () => void;
const saved = new Promise<void>(resolve => (finish = resolve));
const canary = mountForm(
  {
    ...form,
    api: 'post:/mock/details',
    data: {
      tableAffixHeader: [
        {aa: 'SKU01', cc: 'aa'},
        {aa: 'SKU02', cc: 'cc'}
      ]
    },
    body: [
      {...form.body[0], needConfirm: false, addable: true, removable: true},
      ...subForm.body[0].body
    ]
  },
  async () => {
    await saved;
    return {};
  }
);
Object.assign(canary, {finish: () => finish()});
