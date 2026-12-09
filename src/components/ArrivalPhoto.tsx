'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { safeMessage } from '@/lib/userError';

const MAX_SIDE = 1280;

/** Shrinks a camera photo to a small JPEG, so it uploads quickly. */
async function toSmallJpeg(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the photo'))), 'image/jpeg', 0.75));
}

/**
 * A camera step. By default the "Arrived" one: a photo showing part of the delivery address, which stops the delivery
 * time. Also used on a handover floor (see PassControls).
 */
export default function ArrivalPhoto({
  orderId,
  step = 'arrival',
  label = 'Arrived: take photo',
  hint = 'Show part of the delivery address in the photo. Then call the customer.',
}: {
  orderId: string;
  step?: 'arrival' | 'handover' | 'return-photo';
  label?: string;
  hint?: string;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('photo', await toSmallJpeg(file), 'arrival.jpg');
      const res = await fetch(`/api/orders/${orderId}/${step}`, { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not upload the photo');
      router.refresh();
    } catch (err) {
      setError(safeMessage(err));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-1 border-t border-stone-300 pt-3">
      {/* `capture` opens the camera directly on phones. */}
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
      <button type="button" onClick={() => input.current?.click()} disabled={busy} className="rounded-lg bg-fuchsia-700 px-4 py-3 text-base font-bold text-white hover:bg-fuchsia-800 disabled:opacity-60">
        {busy ? 'Uploading…' : label}
      </button>
      <p className="text-center text-xs text-stone-500">{hint}</p>
      {error && <p className="text-center text-xs text-red-600">{error}</p>}
    </div>
  );
}
