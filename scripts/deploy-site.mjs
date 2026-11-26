import { S3Client, ListObjectsV2Command, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { lookup } from 'mime-types';
import { settings } from './aws-access.mjs';
import { deploymentEntries, deletableRemoteKeys } from './deploy-plan.mjs';

const dry = process.argv.includes('--dry-run');
const config = settings('deploy');
const bucket = process.env.AWS_S3_BUCKET;
const distribution = process.env.AWS_CLOUDFRONT_DISTRIBUTION_ID;
if (!bucket || !distribution) throw Error('Missing deployment bucket or CloudFront distribution.');
const root = resolve('out');
async function files(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) result.push(...await files(path));
    else if (entry.isFile()) result.push(path);
    else throw Error(`Unsupported entry in build: ${path}`);
  }
  return result;
}
const local = await files(root);
if (!local.length || !local.some(p => relative(root, p) === 'index.html')) throw Error('Build is empty or missing index.html; refusing to sync.');
const entries = deploymentEntries(await Promise.all(local.map(async path => ({ key: relative(root, path).split(sep).join('/'), path, info: await stat(path) }))));
const s3 = new S3Client(config);
const remote = new Map();
let token;
do {
  const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }));
  for (const item of page.Contents || []) remote.set(item.Key, item);
  token = page.NextContinuationToken;
} while (token);
let uploads = 0, deletes = 0;
for (const { key, path, info, force } of entries) {
  const previous = remote.get(key);
  if (!force && previous && previous.Size === info.size && previous.LastModified >= info.mtime) continue;
  uploads++;
  if (dry) console.log(`upload ${key}`);
  if (!dry) await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: createReadStream(path), ContentLength: info.size, ContentType: lookup(path) || 'application/octet-stream', CacheControl: 'public, max-age=3600' }));
}
for (const key of deletableRemoteKeys(remote.keys(), entries)) {
  deletes++;
  if (dry) console.log(`delete ${key}`);
  if (!dry) await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
console.log(`${dry ? 'Would upload' : 'Uploaded'} ${uploads} files and ${dry ? 'delete' : 'deleted'} ${deletes} obsolete files.`);
if (!dry && !process.argv.includes('--sync-only')) {
  const cf = new CloudFrontClient(config);
  const result = await cf.send(new CreateInvalidationCommand({ DistributionId: distribution, InvalidationBatch: { CallerReference: `cbc-${Date.now()}-${crypto.randomUUID()}`, Paths: { Quantity: 1, Items: ['/*'] } } }));
  console.log(`CloudFront invalidation ${result.Invalidation.Id} submitted.`);
}
