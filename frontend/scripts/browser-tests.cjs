const path = require('node:path');
const fs = require('node:fs');
const { spawn, spawnSync } = require('node:child_process');
const options = { stdio: 'inherit', env: { ...process.env, NEXT_DIST_DIR: '.next-test' } };
const typesFile = path.resolve('next-env.d.ts');
const originalTypes = fs.existsSync(typesFile) ? fs.readFileSync(typesFile) : null;
process.once('exit', () => {
  if (originalTypes) fs.writeFileSync(typesFile, originalTypes);
});
const build = spawnSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build'], options);
if (build.status !== 0) process.exit(build.status ?? 1);
// Own the server directly: Playwright's Windows shell cleanup can leave Next running.
const server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', '3100'], {
  ...options, stdio: ['ignore', 'pipe', 'inherit']
});
const stop = () => server.kill();
process.once('SIGINT', () => { stop(); process.exit(130); });
process.once('SIGTERM', () => { stop(); process.exit(143); });

(async () => {
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Browser test server did not become ready')), 30000);
      const finish = (error) => {
        clearTimeout(timer);
        server.off('exit', earlyExit);
        error ? reject(error) : resolve();
      };
      const earlyExit = (code) => finish(new Error(`Browser test server exited before startup (${code})`));
      server.once('error', finish);
      server.once('exit', earlyExit);
      server.stdout.on('data', (chunk) => {
        process.stdout.write(chunk);
        if (chunk.toString().includes('Ready in')) finish();
      });
    });
    process.exitCode = await new Promise((resolve, reject) => {
      const tests = spawn(process.execPath, [path.join(path.dirname(require.resolve('@playwright/test/package.json')), 'cli.js'), 'test'], options);
      tests.once('error', reject);
      tests.once('exit', (code) => resolve(code ?? 1));
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    stop();
  }
})();
