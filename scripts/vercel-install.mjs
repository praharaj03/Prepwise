import { spawn } from 'node:child_process';

// Some build environments still export npm's obsolete cache-dir setting.
// Translate it before starting npm so its configuration parser never sees it.
const env = { ...process.env };
const cacheKey = Object.keys(env).find(key => key.toLowerCase() === 'npm_config_cache');
for (const key of Object.keys(env)) {
  if (key.toLowerCase().replaceAll('-', '_') !== 'npm_config_cache_dir') continue;
  if (!cacheKey && !env.npm_config_cache && env[key]) env.npm_config_cache = env[key];
  delete env[key];
}

const dryRun = process.argv.slice(2);
if (dryRun.some(argument => argument !== '--dry-run')) throw new Error('Only --dry-run is supported.');
const windows = process.platform === 'win32';
console.log('Installing dependencies with Node ' + process.version);
const options = {
  env,
  stdio: 'inherit',
  windowsHide: true,
};
const child = windows
  ? spawn(dryRun.length ? 'npm ci --dry-run' : 'npm ci', { ...options, shell: true })
  : spawn('npm', ['ci', ...dryRun], options);
child.once('error', error => { console.error('Dependency installation could not start:', error.message); process.exitCode = 1; });
child.once('exit', code => { process.exitCode = code ?? 1; });
