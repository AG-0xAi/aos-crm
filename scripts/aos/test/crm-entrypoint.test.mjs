// node --test scripts/aos/test/crm-entrypoint.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const entrypoint = fileURLToPath(
  new URL(
    '../../../packages/twenty-docker/twenty/entrypoint.sh',
    import.meta.url,
  ),
);

const bin = mkdtempSync(join(tmpdir(), 'crm-entrypoint-'));

after(() => rmSync(bin, { recursive: true, force: true }));

const stub = (name, body) => {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
};

stub('yarn', 'case "$*" in $FAIL_STEP) exit 7 ;; esac');
stub('psql', 'echo "$HAS_SCHEMA"');

const run = (env) =>
  spawnSync('sh', [entrypoint, 'echo', 'CONTAINER_COMMAND_RAN'], {
    encoding: 'utf8',
    env: { PATH: `${bin}:/usr/bin:/bin`, HAS_SCHEMA: 't', ...env },
  });

const strict = { MIGRATIONS_STRICT: 'true' };
const failingUpgrade = { FAIL_STEP: 'command:prod upgrade' };
const failingInit = { FAIL_STEP: 'database:init:prod', HAS_SCHEMA: 'f' };

test('strict mode stops on a failed upgrade', () => {
  const { status, stdout } = run({ ...strict, ...failingUpgrade });

  assert.equal(status, 1);
  assert.match(stdout, /Error: upgrade failed/);
  assert.doesNotMatch(stdout, /CONTAINER_COMMAND_RAN/);
});

test('without strict mode a failed upgrade only warns', () => {
  const { status, stdout } = run(failingUpgrade);

  assert.equal(status, 0);
  assert.match(stdout, /Warning: Upgrade completed with errors/);
  assert.match(stdout, /CONTAINER_COMMAND_RAN/);
});

test('strict mode stops on a failed database init', () => {
  const { status, stdout } = run({ ...strict, ...failingInit });

  assert.equal(status, 1);
  assert.match(stdout, /Error: database:init:prod failed/);
  assert.doesNotMatch(stdout, /CONTAINER_COMMAND_RAN/);
});

test('without strict mode a failed database init exits as before', () => {
  const { status, stdout } = run(failingInit);

  assert.equal(status, 7);
  assert.doesNotMatch(stdout, /Error:|CONTAINER_COMMAND_RAN/);
});

for (const step of ['command:prod cache:flush', 'command:prod cron:*']) {
  test(`strict mode keeps going when ${step} fails`, () => {
    const { status, stdout } = run({ ...strict, FAIL_STEP: step });

    assert.equal(status, 0);
    assert.match(stdout, /Warning: /);
    assert.match(stdout, /CONTAINER_COMMAND_RAN/);
  });
}
