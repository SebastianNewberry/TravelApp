import { useSyncExternalStore } from 'react';

function subscribe() {
  return () => {};
}

// `useSyncExternalStore` returns `server` during SSR/static rendering
// and `client` on the client, avoiding hydration mismatches and cascading renders.
export function useClientOnlyValue<S, C>(server: S, client: C): S | C {
  return useSyncExternalStore<S | C>(
    subscribe,
    () => client,
    () => server,
  );
}
