import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// School records are rendered dynamically; no R2/ISR cache is required.
export default defineCloudflareConfig({});
