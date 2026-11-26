import test from 'node:test';
import assert from 'node:assert/strict';
import { deploymentEntries, deletableRemoteKeys } from '../scripts/deploy-plan.mjs';

test('publishes a current registration index and retains old Next static assets', () => {
  const files = [
    { key: 'index.html', path: '/build/index.html', info: {} },
    { key: 'register.html', path: '/build/register.html', info: {} },
    { key: '_next/static/chunks/new.js', path: '/build/new.js', info: {} },
  ];
  const entries = deploymentEntries(files);
  const index = entries.find(e => e.key === 'register/index.html');
  assert.equal(index.path, '/build/register.html');
  assert.equal(index.force, true);
  assert.equal(entries.find(e => e.key === 'register.html').force, true);
  assert.ok(entries.findIndex(e => e.key === '_next/static/chunks/new.js') < entries.findIndex(e => e.key === 'register.html'));
  assert.deepEqual(deletableRemoteKeys(['register/index.html', '_next/static/chunks/old.js', '_next/static/old-build/_buildManifest.js', 'obsolete.html'], entries), ['obsolete.html']);
});

test('refuses an incomplete or conflicting registration build', () => {
  assert.throws(() => deploymentEntries([]), /missing register/);
  assert.throws(() => deploymentEntries([{ key: 'register.html' }, { key: 'register/index.html' }]), /Unexpected/);
});
