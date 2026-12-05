// `npm run dev` with the author's personal features on (XTOUR_PERSONAL=1:
// the Ukrainian airfields repository). Never used for a public build;
// scripts/package-release.mjs refuses to run with the flag set.
import { spawnSync } from 'node:child_process';

const result = spawnSync('npm', ['run', 'dev'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, XTOUR_PERSONAL: '1' },
});
process.exit(result.status ?? 1);
