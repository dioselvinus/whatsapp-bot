import { createHash } from 'crypto';
import { getConfig } from '../config';
import { ProtectedFragment } from '../types';

interface DetectionResult {
  redactedText: string;
  maskedText: string;
  fragments: ProtectedFragment[];
  category?: string;
  isSensitive: boolean;
}

const PLACEHOLDER_MAP: Record<string,string> = {
  otp: '[OTP]',
  video_key: '[VIDEO_KEY]',
  access_token: '[ACCESS_TOKEN]',
  token: '[TOKEN]',
  room: '[ROOM_KEY]',
  default: '[SENSITIVE]'
};

const hashValue = (value: string): string => {
  const cfg = getConfig();
  // Use bcrypt if installed and configured else fallback to sha256
  if (cfg.sensitivity.hashAlgo === 'bcrypt') {
    // Lazy import to avoid cost if not used
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const bcrypt = require('bcryptjs');
    const salt = bcrypt.genSaltSync(cfg.sensitivity.bcryptRounds);
    return bcrypt.hashSync(value, salt);
  }
  const h = createHash('sha256');
  h.update(value + '::' + process.env.WEBHOOK_SECRET);
  return 'sha256$' + h.digest('hex');
};

const maskFragment = (fragment: string, style: 'partial' | 'full'): string => {
  if (style === 'full') return '[REDACTED]';
  if (fragment.length <= 4) return fragment[0] + '*'.repeat(fragment.length - 1);
  return fragment.slice(0,2) + '*'.repeat(Math.min(4, fragment.length - 2));
};

export const detectAndRedactSensitive = (text: string): DetectionResult => {
  const cfg = getConfig().sensitivity;
  if (!cfg.enabled) {
    return { redactedText: text, maskedText: text, fragments: [], isSensitive: false };
  }

  const otpRegex = new RegExp(cfg.otpRegex, 'g');
  const videoRegex = new RegExp(cfg.videoKeyRegex, 'g');

  const found: {value:string; type:string; index:number}[] = [];
  let m: RegExpExecArray | null;
  while ((m = otpRegex.exec(text)) !== null) {
    found.push({ value: m[0], type: 'otp', index: m.index });
  }
  while ((m = videoRegex.exec(text)) !== null) {
    found.push({ value: m[0], type: 'video_key', index: m.index });
  }

  // Basic keyword proximity classification fallback
  if (found.length === 0) {
    const lower = text.toLowerCase();
    if (cfg.keywords.some(k => lower.includes(k))) {
      // Attempt to extract a token-like sequence
      const tokenMatch = /[A-Za-z0-9-_]{8,}/.exec(text);
      if (tokenMatch) {
        found.push({ value: tokenMatch[0], type: 'token', index: tokenMatch.index });
      }
    }
  }

  if (found.length === 0) {
    return { redactedText: text, maskedText: text, fragments: [], isSensitive: false };
  }

  // Limit fragments
  const limited = found.slice(0, getConfig().sensitivity.maxFragments);

  let redacted = text;
  let masked = text;
  const fragments: ProtectedFragment[] = [];

  // Replace from end to start to avoid shifting indexes
  const sorted = [...limited].sort((a,b) => b.index - a.index);
  for (const f of sorted) {
    const placeholder = PLACEHOLDER_MAP[f.type] || PLACEHOLDER_MAP.default;
    const maskedFrag = maskFragment(f.value, getConfig().sensitivity.maskStyle);
    redacted = redacted.slice(0,f.index) + placeholder + redacted.slice(f.index + f.value.length);
    masked = masked.slice(0,f.index) + maskedFrag + masked.slice(f.index + f.value.length);
    fragments.push({
      originalType: f.type,
      placeholder,
      hash: hashValue(f.value),
      algo: getConfig().sensitivity.hashAlgo,
      createdAt: new Date()
    });
  }

  const primaryCategory = fragments[0]?.originalType;

  return {
    redactedText: redacted,
    maskedText: masked,
    fragments: fragments.reverse(), // chronological order
    category: primaryCategory,
    isSensitive: true
  };
};

export const sanitizeForLog = (text: string): string => {
  const detection = detectAndRedactSensitive(text);
  if (!detection.isSensitive) return text;
  return detection.redactedText;
};
