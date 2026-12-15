import { z } from 'zod';
import { isAllowedImageMimeType, MAX_IMAGE_BYTES } from '@shared/constants';

function decodedBase64Bytes(value: string): number {
  const base64 = value.includes(',') ? value.split(',').pop() || '' : value;
  return Buffer.byteLength(base64.trim(), 'base64');
}

export const imageUploadSchema = z.object({
  fileName: z.string().min(1),
  mimeType: z.string().min(1).refine(
    isAllowedImageMimeType,
    'Only JPEG, PNG, WebP, and GIF images are allowed.',
  ),
  size: z.coerce.number().int().positive().max(MAX_IMAGE_BYTES, 'File size must be under 10MB.'),
  dataBase64: z.string().min(1).refine(
    (val) => decodedBase64Bytes(val) <= MAX_IMAGE_BYTES,
    'Decoded image size must be under 10MB.',
  ),
});

export const imageDeleteSchema = z.object({
  publicId: z.string().min(1),
});
