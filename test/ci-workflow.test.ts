import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const WORKFLOW_URL = new URL('../.github/workflows/publish.yml', import.meta.url);
const readWorkflow = (): string => readFileSync(WORKFLOW_URL, 'utf8');

test('publish.yml enforces least-privilege permissions and tag-safe concurrency', () => {
  const yml = readWorkflow();
  assert.equal(yml.includes('\t'), false, 'YAML must not use tab indentation');
  assert.match(yml, /^permissions:\r?\n  contents: read$/m);
  assert.match(yml, /cancel-in-progress:\s*\$\{\{\s*!startsWith\(github\.ref,\s*'refs\/tags\/v'\)\s*\}\}/);
  assert.match(yml, /branches:\s*\['\*\*'\]/);
  assert.match(yml, /tags:\s*\['v\*'\]/);
  assert.match(yml, /^\s*pull_request:/m);
});

test('publish.yml test job runs cross-OS Node 22 & 24 matrix with dist smoke check', () => {
  const yml = readWorkflow();
  const [testSection = ''] = yml.split(/\r?\n  publish:\r?\n/);
  assert.match(testSection, /fail-fast:\s*false/);
  assert.match(testSection, /os:\s*\[ubuntu-latest,\s*windows-latest\]/);
  assert.match(testSection, /node:\s*\['22',\s*'24'\]/);
  assert.equal(testSection.includes('id-token: write'), false, 'test job must not hold id-token: write');
  assert.equal(testSection.includes('NPM_TOKEN'), false, 'test job must not access NPM_TOKEN');
  for (const cmd of ['npm ci', 'npm run typecheck', 'npm test', 'npm run build', './dist/index.js', 'npm pack --dry-run']) {
    assert.ok(testSection.includes(cmd), `test job missing step: ${cmd}`);
  }
});

test('publish.yml publish job gates on v* tags, checks version, and supports OIDC + NPM_TOKEN', () => {
  const yml = readWorkflow();
  const [, publishSection = ''] = yml.split(/\r?\n  publish:\r?\n/);
  assert.ok(publishSection.length > 0, 'publish job section must exist');
  assert.match(publishSection, /needs:\s*test/);
  assert.match(publishSection, /if:\s*github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/v'\)/);
  assert.match(publishSection, /permissions:\r?\n      contents: read\r?\n      id-token: write/);
  assert.equal(publishSection.includes('registry-url'), false, 'avoid setup-node injecting empty NODE_AUTH_TOKEN');
  assert.ok(publishSection.includes('GITHUB_REF_NAME'), 'must verify pushed tag matches package.json version');
  assert.ok(publishSection.includes('if [ -n "${NPM_TOKEN:-}" ]'), 'must only configure _authToken when NPM_TOKEN is set');
  assert.ok(publishSection.includes('11005001'), 'must guard npm >= 11.5.1 for secretless OIDC');
  assert.ok(publishSection.includes('npm publish --provenance --access public'));
});

test('package.json defines repository.url matching GitHub remote for npm --provenance', () => {
  const pkgUrl = new URL('../package.json', import.meta.url);
  const pkg = JSON.parse(readFileSync(pkgUrl, 'utf8')) as {
    repository?: { type?: string; url?: string };
    scripts?: { test?: string };
  };
  assert.deepEqual(pkg.repository, {
    type: 'git',
    url: 'git+https://github.com/MEhabMohamed/ehab-encrypt.git',
  });
  assert.match(pkg.scripts?.test ?? '', /"test\/\*\*\/\*\.test\.ts"/, 'Node 22/24 require a quoted glob, not bare test/');
});
