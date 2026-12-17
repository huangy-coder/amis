import React, {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {clearStoresCache, render} from 'amis';
import {stores} from 'amis-core/lib/factory';

export function mountForm(
  schema: Parameters<typeof render>[0],
  respond: (url: string) => object | Promise<object> = () => ({})
) {
  const root = createRoot(document.getElementById('app')!);
  const session = 'business-canary';
  const calls: object[] = [];
  const notices: string[] = [];
  const app = render(
    schema,
    {},
    {
      session,
      theme: 'cxd',
      fetcher: async ({url, method, data}) => {
        // Capture the exact request sent, even if a field changes after submit.
        calls.push(JSON.parse(JSON.stringify({url, method, data})));
        return {
          status: 200,
          data: {status: 0, msg: '', data: await respond(url)}
        };
      },
      notify: (level, message) => notices.push(String(message)),
      confirm: async () => true
    }
  );
  root.render(<StrictMode>{app}</StrictMode>);
  const canary = {
    react: React.version,
    calls,
    notices,
    unmount() {
      root.unmount();
    },
    remaining() {
      return Object.keys(stores[session]?.stores ?? {}).length;
    },
    clear() {
      clearStoresCache(session);
    }
  };
  Object.assign(window, {canary});
  return canary;
}
