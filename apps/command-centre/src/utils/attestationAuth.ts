import type { TrinetraRoleCode } from '@trinetra/api-client';

export type SelfRegisterRoleCode = Exclude<TrinetraRoleCode, 'state_admin'>;

export interface RoleOption {
  code: SelfRegisterRoleCode;
  label: string;
  description: string;
}

export const ROLE_OPTIONS: RoleOption[] = [
  {
    code: 'command_operator',
    label: 'Command Operator',
    description: 'Incident triage, unit dispatch & verification',
  },
  {
    code: 'field_officer',
    label: 'Field Officer',
    description: 'Submit field reports, photos & GPS logs',
  },
  {
    code: 'analyst',
    label: 'Analyst',
    description: 'Review SAR flood data, forecasts & models',
  },
  {
    code: 'observer',
    label: 'Observer',
    description: 'Read-only monitoring across districts',
  },
];

export const ATTESTATION_WORDS = [
  'anchor', 'harbor', 'delta', 'river', 'monsoon', 'beacon', 'ridge', 'shelter',
  'compass', 'crest', 'basalt', 'signal', 'coast', 'canopy', 'flood', 'bridge',
  'survey', 'vector', 'granite', 'horizon', 'radar', 'pulse', 'summit', 'valley',
  'tide', 'surge', 'prism', 'cipher', 'relay', 'kernel', 'atlas', 'datum',
  'amber', 'saffron', 'cedar', 'willow', 'quartz', 'cobalt', 'slate', 'lagoon',
  'estuary', 'zenith', 'meridian', 'ledger', 'quorum', 'vault', 'shield', 'verify',
] as const;

function randomUint32Array(length: number): Uint32Array {
  const arr = new Uint32Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i += 1) {
      arr[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }
  return arr;
}

/** Draw 12 unique randomized words for key attestation. */
export function drawPhrase(): string[] {
  const pool = [...ATTESTATION_WORDS];
  const rnd = randomUint32Array(pool.length);
  for (let i = 0; i < 12; i += 1) {
    const j = i + ((rnd[i] ?? i) % (pool.length - i));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return pool.slice(0, 12);
}

/** Randomly pick 5 or 6 distinct box indices (0..11) sorted ascending. */
export function pickChallengeIndices(count?: number): number[] {
  const rnd = randomUint32Array(13);
  const targetCount = count ?? (5 + ((rnd[12] ?? 0) % 2));
  const indices = Array.from({ length: 12 }, (_, idx) => idx);
  for (let i = 0; i < targetCount; i += 1) {
    const j = i + ((rnd[i] ?? i) % (indices.length - i));
    const tmp = indices[i]!;
    indices[i] = indices[j]!;
    indices[j] = tmp;
  }
  return indices.slice(0, targetCount).sort((a, b) => a - b);
}

/** Return a shuffled copy of the 12 words for full 12-box confirmation during account creation. */
export function shuffleWords(phrase: string[]): string[] {
  const copy = [...phrase];
  const rnd = randomUint32Array(copy.length);
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = (rnd[i] ?? i) % (i + 1);
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Build a shuffled selection tray containing the required words plus decoy words
 * so the user can either pick words cleanly or type them directly into the boxes.
 */
export function buildChallengeWordBank(
  phrase: string[],
  challengeIndices: number[],
  decoyCount = 4,
): string[] {
  const required = challengeIndices
    .map((idx) => phrase[idx])
    .filter((w): w is string => Boolean(w));

  const phraseSet = new Set(phrase.map((w) => w.toLowerCase()));
  const decoys = ATTESTATION_WORDS.filter((w) => !phraseSet.has(w));
  const rnd = randomUint32Array(decoys.length + required.length);

  for (let i = 0; i < decoyCount && i < decoys.length; i += 1) {
    const j = i + ((rnd[i] ?? i) % (decoys.length - i));
    const tmp = decoys[i]!;
    decoys[i] = decoys[j]!;
    decoys[j] = tmp;
  }

  const combined = [...required, ...decoys.slice(0, decoyCount)];
  for (let i = 0; i < combined.length; i += 1) {
    const j = i + ((rnd[i] ?? i) % (combined.length - i));
    const tmp = combined[i]!;
    combined[i] = combined[j]!;
    combined[j] = tmp;
  }
  return combined;
}

export function normalizeUsernameSlug(username: string): string {
  const cleaned = username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'officer';
}

export interface DerivedAttestationCredentials {
  slug: string;
  normalizedPhrase: string;
  fingerprint: string;
  authEmail: string;
  authSecret: string;
}

/**
 * Deterministically derive the internal Supabase auth handle and cryptographic
 * secret from `(username, 12-word phrase)` without showing an email/password to the user.
 */
export async function deriveAttestationCredentials(
  username: string,
  words: string[],
): Promise<DerivedAttestationCredentials> {
  const slug = normalizeUsernameSlug(username);
  const normalizedPhrase = words.map((w) => w.trim().toLowerCase()).join(' ');
  const material = `trinetra-attestation-v1:${slug}:${normalizedPhrase}`;

  let hex = '';
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(material),
    );
    hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } else {
    let acc = 0x811c9dc5;
    for (let i = 0; i < material.length; i += 1) {
      acc ^= material.charCodeAt(i);
      acc = Math.imul(acc, 0x01000193);
    }
    hex = (acc >>> 0).toString(16).padStart(64, '0');
  }

  return {
    slug,
    normalizedPhrase,
    fingerprint: `0x${hex.slice(0, 16)}`,
    authEmail: `officer.${slug.slice(0, 24)}.${hex.slice(0, 10)}@trinetra.internal`,
    authSecret: `trinetra-${hex.slice(0, 48)}`,
  };
}
