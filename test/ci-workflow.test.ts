import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const WORKFLOW_URL = new URL('../.github/workflows/publish.yml', import.meta.url);
const readWorkflow = (): string => readFileSync(WORKFLOW_URL, 'utf8');

test('publish.yml enforces least-privilege permissions and job-scoped concurrency', () => {
  const yml = readWorkflow();
  assert.equal(yml.includes('\t'), false, 'YAML must not use tab indentation');
  assert.match(yml, /^permissions:\r?\n  contents: read$/m);
  assert.equal(/^concurrency:/m.test(yml), false, 'top-level concurrency would cancel active publish jobs');
  assert.match(yml, /branches:\s*\['\*\*'\]/);
  assert.match(yml, /tags:\s*\['v\*'\]/);
  assert.match(yml, /^\s*pull_request:/m);
});

test('publish.yml test job runs cross-OS Node 22 & 24 matrix with dist smoke check', () => {
  const yml = readWorkflow();
  const [testSection = ''] = yml.split(/\r?\n  publish:\r?\n/);
  assert.match(testSection, /cancel-in-progress:\s*\$\{\{\s*!startsWith\(github\.ref,\s*'refs\/tags\/v'\)\s*\}\}/);
  assert.match(testSection, /fail-fast:\s*false/);
  assert.match(testSection, /os:\s*\[ubuntu-latest,\s*windows-latest\]/);
  assert.match(testSection, /node:\s*\['22',\s*'24'\]/);
  assert.equal(testSection.includes('id-token: write'), false, 'test job must not hold id-token: write');
  assert.equal(testSection.includes('NPM_TOKEN'), false, 'test job must not access NPM_TOKEN');
  for (const cmd of ['npm ci', 'npm run typecheck', 'npm test', 'npm run build', './dist/index.js', 'npm pack --dry-run']) {
    assert.ok(testSection.includes(cmd), `test job missing step: ${cmd}`);
  }
});

test('publish.yml publish job stages releases via npm stage publish on push', () => {
  const yml = readWorkflow();
  const [, publishSection = ''] = yml.split(/\r?\n  publish:\r?\n/);
  assert.ok(publishSection.length > 0, 'publish job section must exist');
  assert.match(publishSection, /needs:\s*test/);
  assert.match(
    publishSection,
    /if:\s*github\.event_name == 'push' && \(github\.ref == 'refs\/heads\/main' \|\| github\.ref == 'refs\/heads\/feat\/v1' \|\| startsWith\(github\.ref, 'refs\/tags\/v'\)\)/,
  );
  assert.match(publishSection, /cancel-in-progress:\s*false/);
  assert.match(publishSection, /permissions:\r?\n      contents: read\r?\n      id-token: write/);
  assert.equal(publishSection.includes('registry-url'), false, 'avoid setup-node injecting empty NODE_AUTH_TOKEN');
  assert.ok(publishSection.includes('GITHUB_REF_NAME'), 'must verify pushed tag matches package.json version');
  assert.ok(publishSection.includes('11015000'), 'must guard npm >= 11.15.0 for npm stage publish');
  assert.ok(publishSection.includes('npm view'), 'must pre-check live npm versions for push idempotency');
  assert.ok(publishSection.includes('if [ -n "${NPM_TOKEN:-}" ]'), 'must only configure _authToken when NPM_TOKEN is set');
  assert.ok(publishSection.includes('npm stage publish --provenance --access public'));
  assert.ok(publishSection.includes('E409'), 'must treat HTTP 409 Conflict on stage endpoint as already staged');
  assert.equal(/\bnpm publish --provenance/.test(publishSection), false, 'must stage rather than direct-publish');
  assert.ok(publishSection.includes('GITHUB_STEP_SUMMARY'), 'must output npm stage approve summary hint');
});

test('package.json defines repository.url, Node 22/24 test glob, and version >= 0.1.2', () => {
  const pkgUrl = new URL('../package.json', import.meta.url);
  const pkg = JSON.parse(readFileSync(pkgUrl, 'utf8')) as {
    version?: string;
    repository?: { type?: string; url?: string };
    scripts?: { test?: string };
  };
  assert.deepEqual(pkg.repository, {
    type: 'git',
    url: 'git+https://github.com/MEhabMohamed/ehab-encrypt.git',
  });
  assert.match(pkg.scripts?.test ?? '', /"test\/\*\*\/\*\.test\.ts"/, 'Node 22/24 require a quoted glob, not bare test/');
  assert.equal(pkg.version !== '0.1.0' && pkg.version !== '0.1.1' && /^\d+\.\d+\.\d+/.test(pkg.version ?? ''), true);
});
