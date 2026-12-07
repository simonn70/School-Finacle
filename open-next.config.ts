import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// School records are rendered dynamically; no R2/ISR cache is required.
export default {
  ...defineCloudflareConfig({}),
  // The default build targets Workers. Invoke Next directly inside the adapter
  // so it cannot recurse through `npm run build`.
  buildCommand: 'npm run build:next',
};
