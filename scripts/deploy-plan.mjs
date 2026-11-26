// Keep registration URLs aligned with CloudFront's directory-index rewrite.
export function deploymentEntries(files) {
  const entries = files.map(({ key, path, info }) => ({ key, path, info }));
  const registration = entries.find(entry => entry.key === 'register.html');
  if (!registration) throw new Error('Build is missing register.html; refusing to sync.');
  if (entries.some(entry => entry.key === 'register/index.html')) throw new Error('Unexpected register/index.html in build; check routing before syncing.');
  registration.force = true;
  entries.push({ ...registration, key: 'register/index.html' });
  // Publish supporting assets before HTML references them.
  return entries.sort((a, b) => Number(a.key.endsWith('.html')) - Number(b.key.endsWith('.html')) || a.key.localeCompare(b.key));
}

export function deletableRemoteKeys(remoteKeys, entries) {
  const wanted = new Set(entries.map(entry => entry.key));
  return [...remoteKeys].filter(key => !wanted.has(key) && !key.startsWith('_next/static/'));
}
