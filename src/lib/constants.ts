import path from 'node:path';

export const PAPER_SIZE_PRESETS = [
  'A4',
  'Passport Size',
  'A3',
  'A5',
  'Letter',
  'Legal',
  '4x6 Photo',
  '5x7 Photo',
  'Stamp Size',
  'B4',
  'B5',
  'Executive',
] as const;

export const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'docx',
  'xlsx',
  'pptx',
  'tif',
  'tiff',
]);

export const OFFICE_EXTENSIONS = new Set(['docx', 'xlsx', 'pptx']);

export const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff']);

export const ID_CARD_TYPES = [
  { value: 'aadhaar', label: 'Aadhaar Card' },
  { value: 'pan', label: 'PAN Card' },
  { value: 'driving_license', label: 'Driving License' },
  { value: 'voter_id', label: 'Voter ID Card' },
  { value: 'passport', label: 'Passport' },
  { value: 'college_id', label: 'College / School ID' },
  { value: 'other', label: 'Other / Custom' },
] as const;

export const PRESET_REJECT_REASONS = [
  'File corrupted or unreadable',
  'Low resolution / blurry document',
  'Wrong file format or password-protected PDF',
  'Printer busy / paper size unavailable',
  'Inappropriate or restricted content',
  'Customer did not respond at counter',
] as const;

export const STORAGE_ROOT = path.resolve(process.cwd(), process.env.STORAGE_DIR || './data/uploads');
export const TUS_DIR = path.join(STORAGE_ROOT, '_tus');
export const FILES_DIR = path.join(STORAGE_ROOT, 'files');
export const THUMBS_DIR = path.join(STORAGE_ROOT, 'thumbnails');
export const TRACKING_DB_PATH = path.resolve(
  process.cwd(),
  process.env.TRACKING_DB_PATH || './data/tracking.db'
);

export const DEFAULT_MAX_FILE_MB = 50;
export const DEFAULT_MAX_ORDER_MB = 1024; // 1 GB combined

export const RETENTION_MS = {
  DELETE_AFTER_DONE_OR_REJECT: 30 * 60 * 1000, // 30 minutes
  AUTO_REJECT_UNREAD: 2 * 60 * 60 * 1000, // 2 hours
  ABANDONED_ORDER_DELETE: 12 * 60 * 60 * 1000, // 12 hours
  TRACKING_DB_PURGE: 4 * 60 * 60 * 1000, // 4 hours
};
