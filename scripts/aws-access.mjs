import dotenv from 'dotenv';
dotenv.config({ path: '.env', quiet: true });

export function settings(kind) {
  const prefix = kind === 'deploy' ? 'CBC_DEPLOY' : 'CBC_DATABASE';
  const accessKeyId = process.env[`${prefix}_ACCESS_KEY_ID`];
  const secretAccessKey = process.env[`${prefix}_SECRET_ACCESS_KEY`];
  if (!accessKeyId || !secretAccessKey) throw new Error(`Missing ${prefix} credentials in .env`);
  return { region: process.env.AWS_REGION || 'us-east-1', credentials: { accessKeyId, secretAccessKey } };
}
