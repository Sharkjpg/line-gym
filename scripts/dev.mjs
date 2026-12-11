// `npm run dev`: start Vite, bundle the main process, then launch Electron pointed at Vite.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import electronPath from 'electron';

execFileSync(process.execPath, ['scripts/build-electron.mjs'], { stdio: 'inherit' });
const server = await createServer({ configFile: 'vite.config.ts' });
await server.listen();
const url = server.resolvedUrls?.local?.[0] ?? 'http://localhost:5173/';
console.log(`\n  Vite ready at ${url} — launching Electron…\n`);

const args = ['.'];
if (process.platform === 'linux' && process.getuid?.() === 0) args.push('--no-sandbox');
const child = spawn(electronPath, args, {
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: url },
});
child.on('close', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
