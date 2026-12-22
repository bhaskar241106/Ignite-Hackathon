import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LoginScreen } from '../src/components/LoginScreen';
import {
  deriveAttestationCredentials,
  drawPhrase,
  pickChallengeIndices,
  shuffleWords,
} from '../src/utils/attestationAuth';
import { buildAttestationPdfBytes } from '../src/utils/protectedPdf';

const mockRegisterWithAttestation = vi.fn().mockResolvedValue(null);
const mockSignInWithAttestation = vi.fn().mockResolvedValue(null);

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    status: 'unauthenticated',
    user: null,
    apiClient: null,
    authError: null,
    signIn: vi.fn(),
    signUp: vi.fn(),
    registerWithAttestation: mockRegisterWithAttestation,
    signInWithAttestation: mockSignInWithAttestation,
    signOut: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  mockRegisterWithAttestation.mockClear();
  mockSignInWithAttestation.mockClear();
});

describe('Attestation crypto, 5-6 sign-in selection & encrypted PDF export', () => {
  it('draws 12 unique words and deterministic credentials per username + phrase', async () => {
    const words = drawPhrase();
    expect(words).toHaveLength(12);
    expect(new Set(words).size).toBe(12);
    expect(shuffleWords(words).sort()).toEqual([...words].sort());

    const a = await deriveAttestationCredentials('venkat_rao', words);
    const b = await deriveAttestationCredentials('venkat_rao', words);
    const c = await deriveAttestationCredentials('other_user', words);

    expect(a.authEmail).toBe(b.authEmail);
    expect(a.authSecret).toBe(b.authSecret);
    expect(a.authSecret.length).toBeLessThanOrEqual(72);
    expect(a.authSecret.length).toBeGreaterThanOrEqual(16);
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.authEmail).not.toBe(c.authEmail);
  });

  it('generates an encrypted PDF protected by the user-set password', () => {
    const words = drawPhrase();
    expect(() =>
      buildAttestationPdfBytes({
        username: 'venkat_rao',
        roleLabel: 'Command Operator',
        fingerprint: '0x1234567890abcdef',
        phrase: words,
        pdfPassword: '123',
      }),
    ).toThrow(/at least 4 characters/i);

    const pdfBytes = buildAttestationPdfBytes({
      username: 'venkat_rao',
      roleLabel: 'Command Operator',
      fingerprint: '0x1234567890abcdef',
      phrase: words,
      pdfPassword: 'my-secret-pdf-key',
    });

    const latin1 = Buffer.from(pdfBytes).toString('latin1');
    expect(latin1.startsWith('%PDF-')).toBe(true);
    expect(latin1.includes('/Encrypt')).toBe(true);
  });

  it('picks 5 or 6 unique box indices for returning sign-in', () => {
    for (let i = 0; i < 10; i += 1) {
      const challenge = pickChallengeIndices();
      expect(challenge.length).toBeGreaterThanOrEqual(5);
      expect(challenge.length).toBeLessThanOrEqual(6);
      expect(new Set(challenge).size).toBe(challenge.length);
    }
  });
});

describe('LoginScreen Create Account (all 12 boxes) & Sign In (5-6 random boxes)', () => {
  it('requires confirming ALL 12 words in order during Create New Account without email or supervisor UI', () => {
    render(<LoginScreen />);

    expect(screen.queryByLabelText(/email/i)).toBeNull();
    expect(screen.queryByText(/supervisor/i)).toBeNull();

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'venkat_rao' } });
    fireEvent.click(screen.getByRole('button', { name: /Field Officer/i }));
    fireEvent.click(screen.getByRole('button', { name: /Generate 12-Word Key Attestation/i }));

    expect(screen.getByRole('heading', { name: '12-Word Key Attestation' })).toBeTruthy();
    const wordBoxes = Array.from({ length: 12 }, (_, idx) =>
      screen.getByText(String(idx + 1).padStart(2, '0')).nextElementSibling?.textContent ?? '',
    );
    expect(wordBoxes.every((w) => w.length > 0)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Confirm All 12 Words/i }));

    expect(screen.getByRole('heading', { name: 'Confirm All 12 Key Boxes' })).toBeTruthy();
    const allInputs = screen.getAllByPlaceholderText(/Word #\d+/i) as HTMLInputElement[];
    expect(allInputs).toHaveLength(12);

    // Fill all 12 boxes in exact order
    allInputs.forEach((input, idx) => {
      fireEvent.change(input, { target: { value: wordBoxes[idx]! } });
    });

    fireEvent.click(screen.getByRole('button', { name: /Verify All 12 & Create Account/i }));

    expect(mockRegisterWithAttestation).toHaveBeenCalledTimes(1);
    expect(mockRegisterWithAttestation).toHaveBeenCalledWith(
      'venkat_rao',
      'field_officer',
      wordBoxes,
    );
  });

  it('asks ONLY 5-6 randomly selected boxes on Officer Sign In', () => {
    render(<LoginScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'venkat_rao' } });

    const signInInputs = screen.getAllByPlaceholderText(/Word #\d+/i) as HTMLInputElement[];
    expect(signInInputs.length).toBeGreaterThanOrEqual(5);
    expect(signInInputs.length).toBeLessThanOrEqual(6);

    const sample12 = drawPhrase();
    const expectedAnswers = signInInputs.map((input) => {
      const idx = Number(input.id.replace('signin-box-', ''));
      const word = sample12[idx]!;
      fireEvent.change(input, { target: { value: word } });
      return { index: idx, word };
    });

    fireEvent.click(screen.getByRole('button', { name: /Sign In to Command Centre/i }));
    expect(mockSignInWithAttestation).toHaveBeenCalledWith('venkat_rao', expectedAnswers);
  });
});
