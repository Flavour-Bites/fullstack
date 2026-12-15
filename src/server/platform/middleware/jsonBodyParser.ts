import express, { type Request, type RequestHandler } from 'express';
import { IMAGE_UPLOAD_PATH, MAX_IMAGE_UPLOAD_JSON_BYTES } from '@shared/constants';

const defaultJsonParser = express.json({ limit: '1mb' });

export const uploadImageJsonParser = express.json({ limit: MAX_IMAGE_UPLOAD_JSON_BYTES });

function isUploadImageRequest(req: Request): boolean {
  if (req.method !== 'POST') return false;

  const path = req.path.replace(/\/+$/, '') || '/';
  return path.toLowerCase() === IMAGE_UPLOAD_PATH;
}

export const jsonBodyParser: RequestHandler = (req, res, next) => {
  if (isUploadImageRequest(req)) {
    next();
    return;
  }

  defaultJsonParser(req, res, next);
};
