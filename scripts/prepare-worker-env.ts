import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// OpenNext copies every local .env mode into this module. Deployments must use
// Worker secrets, without carrying development database/bootstrap credentials.
const file = resolve('.open-next/cloudflare/next-env.mjs');
const bundled = await import(pathToFileURL(file).href);
const source = ['production', 'development', 'test']
  .map((mode) => {
    const publicValues = Object.fromEntries(
      Object.entries(bundled[mode] ?? {}).filter(([key]) => key.startsWith('NEXT_PUBLIC_')),
    );
    return `export const ${mode} = ${JSON.stringify(publicValues)};\n`;
  })
  .join('');
await writeFile(file, source);
console.log('Worker bundle prepared: private environment fallbacks removed.');
