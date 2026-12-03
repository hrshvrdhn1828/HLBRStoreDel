import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { DEV_MODE } from '@/lib/dev-mode';

const s3 = new S3Client({ region: process.env.AWS_REGION || 'ap-south-1' });

/** The private documents bucket arrival photos go to. Empty or "off" = not in use. */
const bucket = process.env.S3_DOCUMENTS_BUCKET?.trim() ?? '';
export const DOCUMENTS_BUCKET = bucket.toLowerCase() === 'off' ? '' : bucket;
const ARRIVAL_PREFIX = 'Orders/Deliveries/Arrivals/images';

/** Whether arrival photos are in use here. Without the bucket the app works as before: no photo step. */
export const photosEnabled = () => DEV_MODE || Boolean(DOCUMENTS_BUCKET);

/** Orders/Deliveries/Arrivals/images/<storeId>/<India date>/<orderId>-<timestamp>.jpg */
export function arrivalPhotoKey(storeId: string, orderId: string, at: Date): string {
  const date = at.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return `${ARRIVAL_PREFIX}/${storeId}/${date}/${orderId}-${at.getTime()}.jpg`;
}

// Dev mode has no bucket: photos are kept in memory.
const devPhotos = ((globalThis as { __devPhotos?: Map<string, Uint8Array> }).__devPhotos ??= new Map());

export async function savePhoto(key: string, bytes: Uint8Array): Promise<void> {
  if (DEV_MODE) {
    devPhotos.set(key, bytes);
    return;
  }
  await s3.send(new PutObjectCommand({ Bucket: DOCUMENTS_BUCKET, Key: key, Body: bytes, ContentType: 'image/jpeg' }));
}

export async function streamPhoto(key: string): Promise<Response> {
  let body: BodyInit | undefined;
  if (DEV_MODE) {
    const bytes = devPhotos.get(key);
    body = bytes ? new Uint8Array(bytes) : undefined;
  } else {
    body = (await s3.send(new GetObjectCommand({ Bucket: DOCUMENTS_BUCKET, Key: key }))).Body?.transformToWebStream();
  }
  if (!body) return new Response('Not found', { status: 404 });
  return new Response(body, {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
