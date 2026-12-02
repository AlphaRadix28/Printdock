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

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu & Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Chandigarh',
  'Dadra & Nagar Haveli and Daman & Diu',
  'Andaman & Nicobar Islands',
  'Lakshadweep',
] as const;

export function escapeHtml(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
