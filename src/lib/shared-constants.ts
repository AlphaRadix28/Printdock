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
