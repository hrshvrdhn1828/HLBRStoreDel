import { NextRequest } from 'next/server';

const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

/** The JPEG in a request's `photo` field, or why it can't be used. */
export async function readPhoto(request: NextRequest): Promise<{ bytes: Uint8Array } | { error: string; status: number }> {
  const photo = (await request.formData().catch(() => null))?.get('photo');
  if (!(photo instanceof Blob) || photo.size === 0) return { error: 'Take a photo first', status: 400 };
  if (photo.size > MAX_PHOTO_BYTES) return { error: 'The photo is too large', status: 413 };
  const bytes = new Uint8Array(await photo.arrayBuffer());
  // The app sends JPEG; check the file really starts like one.
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { error: 'The photo must be a JPEG image', status: 400 };
  return { bytes };
}
