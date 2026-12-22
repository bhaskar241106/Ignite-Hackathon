import { useEffect, useMemo, useState, type ClipboardEvent, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileKey2,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import {
  deriveAttestationCredentials,
  drawPhrase,
  pickChallengeIndices,
  ROLE_OPTIONS,
  shuffleWords,
  type SelfRegisterRoleCode,
} from '../utils/attestationAuth';
import { downloadProtectedAttestationPdf } from '../utils/protectedPdf';

type PortalTab = 'create' | 'signin' | 'email';
type CreateStep = 1 | 2 | 3;

export function LoginScreen() {
  const { registerWithAttestation, signInWithAttestation, signIn, authError } = useAuth();

  const [tab, setTab] = useState<PortalTab>('create');
  const [step, setStep] = useState<CreateStep>(1);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showEmailPassword, setShowEmailPassword] = useState(false);

  // Step 1: Username & Role
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<SelfRegisterRoleCode>('command_operator');

  // Step 2: 12-word attestation + password-protected PDF
  const [phrase, setPhrase] = useState<string[]>(() => drawPhrase());
  const [fingerprint, setFingerprint] = useState<string>('0x...');
  const [pdfPassword, setPdfPassword] = useState('');
  const [showPdfPassword, setShowPdfPassword] = useState(false);
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const [copiedPhrase, setCopiedPhrase] = useState(false);

  // Step 3 (Create Account): Confirm ALL 12 boxes
  const [confirmBoxes, setConfirmBoxes] = useState<string[]>(() => Array(12).fill(''));
  const [activeCreateBox, setActiveCreateBox] = useState<number>(0);

  // Sign In tab: Username + 5–6 random boxes out of 12
  const [signInUsername, setSignInUsername] = useState('');
  const [signInChallengeIndices, setSignInChallengeIndices] = useState<number[]>(() =>
    pickChallengeIndices(),
  );
  const [signInAnswers, setSignInAnswers] = useState<Record<number, string>>({});
  const [showSignInWords, setShowSignInWords] = useState(false);

  // Shared status
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(authError);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void deriveAttestationCredentials(username || 'officer', phrase).then((derived) => {
      if (!cancelled) {
        setFingerprint(derived.fingerprint);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [username, phrase]);

  const roleLabel = useMemo(
    () => ROLE_OPTIONS.find((opt) => opt.code === role)?.label ?? role,
    [role],
  );

  // Shuffled 12-word bank for Create Account Step 3 full-phrase confirmation
  const shuffledAllWords = useMemo(() => shuffleWords(phrase), [phrase]);

  const rerollSignInBoxes = () => {
    setSignInChallengeIndices(pickChallengeIndices());
    setSignInAnswers({});
    setErrorMsg(null);
  };

  const handleStep1Continue = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = username.trim();
    if (cleaned.length < 2) {
      setErrorMsg('Enter a username (at least 2 characters).');
      return;
    }
    setErrorMsg(null);
    setInfoMsg(null);
    setStep(2);
  };

  const handleCopyPhrase = async () => {
    try {
      await navigator.clipboard.writeText(phrase.join(' '));
      setCopiedPhrase(true);
      setTimeout(() => setCopiedPhrase(false), 1800);
    } catch {
      setErrorMsg('Clipboard access unavailable in this browser.');
    }
  };

  const handleDownloadPdf = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (pdfPassword.trim().length < 4) {
      setErrorMsg('Set a PDF opening key (minimum 4 characters) to lock and download your PDF.');
      return;
    }
    try {
      const filename = downloadProtectedAttestationPdf({
        username: username.trim() || 'officer',
        roleLabel,
        fingerprint,
        phrase,
        pdfPassword,
      });
      setDownloadedFile(filename);
      setInfoMsg(
        `Encrypted PDF "${filename}" downloaded. Use your custom key to open it, then confirm all 12 boxes next.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF generation failed.');
    }
  };

  const handleGoToFullConfirm = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setConfirmBoxes(Array(12).fill(''));
    setActiveCreateBox(0);
    setStep(3);
  };

  const handleCreateChipClick = (word: string) => {
    const existingIdx = confirmBoxes.findIndex((w) => w.trim().toLowerCase() === word);
    if (existingIdx !== -1) {
      const next = [...confirmBoxes];
      next[existingIdx] = '';
      setConfirmBoxes(next);
      setActiveCreateBox(existingIdx);
      setErrorMsg(null);
      return;
    }

    const targetIdx =
      !confirmBoxes[activeCreateBox]?.trim()
        ? activeCreateBox
        : confirmBoxes.findIndex((w) => !w.trim());
    if (targetIdx === -1) return;

    const next = [...confirmBoxes];
    next[targetIdx] = word;
    setConfirmBoxes(next);
    const nextEmpty = next.findIndex((w) => !w.trim());
    if (nextEmpty !== -1) {
      setActiveCreateBox(nextEmpty);
    }
    setErrorMsg(null);
  };

  const handleConfirmPaste = (e: ClipboardEvent<HTMLInputElement>, startIdx: number) => {
    const text = e.clipboardData.getData('text').trim();
    const parts = text.split(/[\s,]+/).filter(Boolean);
    if (parts.length > 1) {
      e.preventDefault();
      const next = [...confirmBoxes];
      for (let i = 0; i < parts.length && startIdx + i < 12; i += 1) {
        next[startIdx + i] = parts[i]!.toLowerCase();
      }
      setConfirmBoxes(next);
      setErrorMsg(null);
    }
  };

  const handleVerifyAllAndRegister = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const mismatches: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      if ((confirmBoxes[i] ?? '').trim().toLowerCase() !== phrase[i]?.toLowerCase()) {
        mismatches.push(i);
      }
    }

    if (mismatches.length > 0) {
      const firstIdx = mismatches[0]!;
      setErrorMsg(
        `Box #${String(firstIdx + 1).padStart(2, '0')} does not match word ${firstIdx + 1} of your 12-word attestation.`,
      );
      setActiveCreateBox(firstIdx);
      return;
    }

    setSubmitting(true);
    const err = await registerWithAttestation(username.trim(), role, phrase);
    if (err) {
      setErrorMsg(err);
    }
    setSubmitting(false);
  };

  const handleSignInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanedUser = signInUsername.trim();
    if (cleanedUser.length < 2) {
      setErrorMsg('Enter your account username.');
      return;
    }

    const missing = signInChallengeIndices.find((idx) => !(signInAnswers[idx] ?? '').trim());
    if (missing !== undefined) {
      setErrorMsg(
        `Enter your attestation word for Box #${String(missing + 1).padStart(2, '0')}.`,
      );
      return;
    }

    setSubmitting(true);
    const payloadAnswers = signInChallengeIndices.map((idx) => ({
      index: idx,
      word: (signInAnswers[idx] ?? '').trim().toLowerCase(),
    }));
    const err = await signInWithAttestation(cleanedUser, payloadAnswers);
    if (err) {
      setErrorMsg(err);
    }
    setSubmitting(false);
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-clip bg-[#121318] text-[#FAF5EB]">
      {/* Atmospheric Cartographic + Warm Editorial Backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <img
          src="/landing/assets/hero-coastal-topo.png"
          alt=""
          className="h-full w-full object-cover opacity-20 grayscale-[25%] contrast-105"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(18, 19, 24, 0.35) 0%, rgba(18, 19, 24, 0.90) 82%)',
          }}
        />
        <div className="absolute -left-16 -top-16 h-[42vw] max-h-[520px] w-[42vw] max-w-[520px] rounded-full bg-[#FFD02F] opacity-20 blur-[110px]" />
        <div className="absolute -bottom-20 -right-16 h-[38vw] max-h-[480px] w-[38vw] max-w-[480px] rounded-full bg-[#FA500F] opacity-20 blur-[110px]" />
      </div>

      {/* Top Navigation */}
      <header className="relative z-40 flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-10">
        <a
          href="/landing/index.html"
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 font-mono text-xs text-[#FAF5EB] backdrop-blur-md transition hover:border-white/30 hover:bg-white/10"
        >
          ← TriNetra Portal
        </a>

        <div className="inline-flex items-center gap-2.5">
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect width="32" height="32" fill="#1D1D1D" stroke="rgba(255,255,255,0.22)" />
            <rect x="4" y="5" width="24" height="4" fill="#FFD02F" />
            <rect x="13" y="9" width="6" height="4" fill="#FFAF00" />
            <rect x="13" y="13" width="6" height="4" fill="#FF8205" />
            <rect x="13" y="17" width="6" height="4" fill="#FA500F" />
            <rect x="13" y="21" width="6" height="5" fill="#E10500" />
          </svg>
          <span className="text-base font-bold tracking-tight text-[#FAF5EB]">TriNetra</span>
        </div>

        <span className="hidden rounded-full border border-[#FFE47A]/30 bg-[#FFE47A]/10 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-[#FFE47A] sm:inline-block">
          12-Word Key Auth
        </span>
      </header>

      {/* Centered Frosted Glassmorphism Card */}
      <main className="relative z-40 flex flex-1 items-center justify-center px-4 pb-10 pt-2">
        <div className="w-full max-w-[540px] rounded-[22px] border border-white/20 bg-white/[0.08] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_32px_64px_-20px_rgba(0,0,0,0.65)] backdrop-blur-2xl sm:p-8">
          {/* Mode Tabs */}
          <div className="mb-6 grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-black/35 p-1">
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'create'
                  ? 'bg-[#FFE47A] text-[#3B2B00]'
                  : 'text-[#B6B0A6] hover:text-[#FAF5EB]'
              }`}
            >
              Create New Account
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signin');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'signin'
                  ? 'bg-[#FFE47A] text-[#3B2B00]'
                  : 'text-[#B6B0A6] hover:text-[#FAF5EB]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('email');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'email'
                  ? 'bg-[#FFE47A] text-[#3B2B00]'
                  : 'text-[#B6B0A6] hover:text-[#FAF5EB]'
              }`}
            >
              Email Login
            </button>
          </div>

          {tab === 'create' && (
            <>
              {/* 3-Step Indicator */}
              <div className="mb-5 grid grid-cols-3 gap-2 font-mono text-[10px]">
                {[
                  { n: 1 as const, label: 'Username & Role' },
                  { n: 2 as const, label: 'Key & Locked PDF' },
                  { n: 3 as const, label: 'Confirm All 12' },
                ].map((item) => {
                  const isDone = step > item.n;
                  const isActive = step === item.n;
                  return (
                    <div
                      key={item.n}
                      className={`rounded-lg border px-2.5 py-2 transition ${
                        isActive
                          ? 'border-[#FFD02F]/60 bg-[#FFD02F]/15 text-[#FFE47A]'
                          : isDone
                            ? 'border-[#8ED2B5]/45 bg-[#8ED2B5]/15 text-[#8ED2B5]'
                            : 'border-white/10 bg-white/[0.04] text-[#9E9990]'
                      }`}
                    >
                      <div className="uppercase opacity-75">Step 0{item.n}</div>
                      <div className="mt-0.5 truncate font-semibold text-[#FAF5EB]">
                        {item.label}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* STEP 1: Username + Role */}
              {step === 1 && (
                <form onSubmit={handleStep1Continue} className="space-y-5">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-[#FAF5EB]">
                      Create Account
                    </h1>
                    <p className="mt-1 text-sm text-[#B6B0A6]">
                      Choose a username and operational role to generate your 12-word key attestation.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="create-username" className="block text-xs font-medium text-[#E8E3D9]">
                      Username
                    </label>
                    <input
                      id="create-username"
                      type="text"
                      required
                      minLength={2}
                      maxLength={64}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g. venkat_rao"
                      className="mt-1.5 w-full rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-[#FAF5EB] placeholder:text-[#7E7972] focus:border-[#FFD02F] focus:outline-none"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#E8E3D9]">Role</span>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {ROLE_OPTIONS.map((opt) => {
                        const selected = role === opt.code;
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            onClick={() => setRole(opt.code)}
                            aria-pressed={selected}
                            className={`rounded-xl border p-3 text-left transition ${
                              selected
                                ? 'border-[#FFD02F] bg-[#FFD02F]/15 text-[#FAF5EB]'
                                : 'border-white/10 bg-black/30 text-[#B6B0A6] hover:border-white/25 hover:text-[#FAF5EB]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-[#FAF5EB]">{opt.label}</span>
                              {selected && <Check className="h-3.5 w-3.5 text-[#FFD02F]" />}
                            </div>
                            <p className="mt-1 text-[11px] leading-snug text-[#9E9990]">
                              {opt.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-lg border border-[#FA500F]/40 bg-[#FA500F]/15 px-3 py-2 text-xs text-[#FFD5C8]"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full rounded-lg bg-gradient-to-r from-[#FFE47A] via-[#FFD02F] to-[#FF8205] px-4 py-3 text-sm font-bold text-[#1A1404] transition hover:brightness-105"
                  >
                    Generate 12-Word Key Attestation →
                  </button>
                </form>
              )}

              {/* STEP 2: 12-Word Attestation + Password-Protected PDF Download */}
              {step === 2 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h1 className="text-xl font-bold tracking-tight text-[#FAF5EB]">
                        12-Word Key Attestation
                      </h1>
                      <p className="mt-1 text-xs text-[#B6B0A6]">
                        Officer <span className="font-mono text-[#FFE47A]">{username.trim()}</span> ·{' '}
                        {roleLabel} · <span className="font-mono">{fingerprint}</span>
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPhrase(drawPhrase());
                          setDownloadedFile(null);
                          setErrorMsg(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 font-mono text-[11px] text-[#E8E3D9] hover:border-white/30"
                      >
                        <RefreshCw className="h-3 w-3" /> New Key
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyPhrase()}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 font-mono text-[11px] text-[#E8E3D9] hover:border-white/30"
                      >
                        {copiedPhrase ? (
                          <>
                            <Check className="h-3 w-3 text-[#8ED2B5]" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 12 Generated Word Boxes */}
                  <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                    {phrase.map((word, idx) => (
                      <div
                        key={`${idx}-${word}`}
                        className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/45 px-2.5 py-2"
                      >
                        <span className="text-[10px] text-[#7E7972]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="truncate font-semibold text-[#FAF5EB]">{word}</span>
                      </div>
                    ))}
                  </div>

                  {/* Password-Protected PDF Download Box */}
                  <div className="rounded-xl border border-[#FFD02F]/35 bg-[#FFD02F]/[0.07] p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <FileKey2 className="h-4 w-4 text-[#FFD02F]" />
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-[#FFE47A]">
                        Download Password-Protected PDF Key
                      </h2>
                    </div>
                    <p className="text-xs text-[#C7C1B7]">
                      Set your own opening key below. Anyone opening the downloaded PDF must enter
                      this key.
                    </p>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <input
                          id="pdf-open-key"
                          type={showPdfPassword ? 'text' : 'password'}
                          value={pdfPassword}
                          onChange={(e) => {
                            setPdfPassword(e.target.value);
                            setErrorMsg(null);
                          }}
                          placeholder="Set PDF opening key (min 4 chars)"
                          className="w-full rounded-lg border border-white/20 bg-black/50 px-3 py-2 pr-9 text-xs text-[#FAF5EB] placeholder:text-[#7E7972] focus:border-[#FFD02F] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPdfPassword((s) => !s)}
                          aria-label={showPdfPassword ? 'Hide PDF key' : 'Show PDF key'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#B6B0A6] hover:text-[#FAF5EB]"
                        >
                          {showPdfPassword ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleDownloadPdf}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#FFE47A]/50 bg-[#FFE47A] px-3.5 py-2 text-xs font-bold text-[#2D2000] transition hover:brightness-105"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {downloadedFile ? 'Download Again' : 'Download PDF'}
                      </button>
                    </div>

                    {downloadedFile && (
                      <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#8ED2B5]">
                        <Lock className="h-3 w-3" />
                        Saved encrypted key sheet: {downloadedFile}
                      </div>
                    )}
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-lg border border-[#FA500F]/40 bg-[#FA500F]/15 px-3 py-2 text-xs text-[#FFD5C8]"
                    >
                      {errorMsg}
                    </div>
                  )}

                  {infoMsg && (
                    <div
                      role="status"
                      className="rounded-lg border border-[#8ED2B5]/40 bg-[#8ED2B5]/15 px-3 py-2 text-xs text-[#8ED2B5]"
                    >
                      {infoMsg}
                    </div>
                  )}

                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setStep(1);
                      }}
                      className="rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-[#FAF5EB] hover:bg-white/10"
                    >
                      ← Back
                    </button>
                    <button
                      type="button"
                      onClick={handleGoToFullConfirm}
                      className="flex-1 rounded-lg bg-gradient-to-r from-[#FFE47A] via-[#FFD02F] to-[#FF8205] px-4 py-2.5 text-sm font-bold text-[#1A1404] transition hover:brightness-105"
                    >
                      Confirm All 12 Words →
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3 (Create Account): Confirm ALL 12 boxes in order */}
              {step === 3 && (
                <form onSubmit={handleVerifyAllAndRegister} className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h1 className="text-xl font-bold tracking-tight text-[#FAF5EB]">
                        Confirm All 12 Key Boxes
                      </h1>
                      <p className="mt-1 text-xs text-[#B6B0A6]">
                        Enter or click all 12 words in exact order (#01–#12) to activate your account.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmBoxes(Array(12).fill(''));
                        setActiveCreateBox(0);
                        setErrorMsg(null);
                      }}
                      className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 font-mono text-[11px] text-[#E8E3D9] hover:border-white/30"
                    >
                      Clear All
                    </button>
                  </div>

                  {/* All 12 Editable Boxes */}
                  <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                    {confirmBoxes.map((val, idx) => {
                      const boxNum = String(idx + 1).padStart(2, '0');
                      const isFocused = activeCreateBox === idx;
                      return (
                        <div
                          key={idx}
                          className={`rounded-lg border px-2 py-1.5 transition ${
                            isFocused
                              ? 'border-[#FFD02F] bg-[#FFD02F]/15 ring-1 ring-[#FFD02F]/40'
                              : 'border-white/15 bg-black/50'
                          }`}
                        >
                          <label
                            htmlFor={`confirm-box-${idx}`}
                            className="block text-[10px] font-semibold text-[#FFE47A]"
                          >
                            BOX {boxNum}
                          </label>
                          <input
                            id={`confirm-box-${idx}`}
                            type="text"
                            autoComplete="off"
                            spellCheck={false}
                            value={val}
                            onFocus={() => setActiveCreateBox(idx)}
                            onPaste={(e) => handleConfirmPaste(e, idx)}
                            onChange={(e) => {
                              const next = [...confirmBoxes];
                              next[idx] = e.target.value.toLowerCase();
                              setConfirmBoxes(next);
                              setErrorMsg(null);
                            }}
                            placeholder={`Word #${boxNum}`}
                            className="mt-0.5 w-full bg-transparent text-xs font-semibold text-[#FAF5EB] placeholder:text-[#6B665F] focus:outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* Shuffled 12-Word Picker */}
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[#B6B0A6]">
                      Click Words in Order (or type/paste directly into boxes 01–12)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {shuffledAllWords.map((word) => {
                        const used = confirmBoxes.some((w) => w.trim().toLowerCase() === word);
                        return (
                          <button
                            key={word}
                            type="button"
                            onClick={() => handleCreateChipClick(word)}
                            className={`rounded-md border px-2.5 py-1 font-mono text-xs transition ${
                              used
                                ? 'border-[#8ED2B5]/50 bg-[#8ED2B5]/15 text-[#8ED2B5]'
                                : 'border-white/15 bg-white/5 text-[#FAF5EB] hover:border-[#FFD02F]/60 hover:bg-white/10'
                            }`}
                          >
                            {word}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-lg border border-[#FA500F]/40 bg-[#FA500F]/15 px-3 py-2 text-xs text-[#FFD5C8]"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setStep(2);
                      }}
                      className="rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-[#FAF5EB] hover:bg-white/10"
                    >
                      ← Back to Key PDF
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#FFE47A] via-[#FFD02F] to-[#FF8205] px-4 py-2.5 text-sm font-bold text-[#1A1404] transition hover:brightness-105 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      {submitting
                        ? 'Creating Account...'
                        : 'Verify All 12 & Create Account →'}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {/* SIGN IN TAB (Returning Officer: Username + 5–6 randomly chosen boxes out of 12) */}
          {tab === 'signin' && (
            <form onSubmit={handleSignInSubmit} className="space-y-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-[#FAF5EB]">
                  Officer Sign In
                </h1>
                <p className="mt-1 text-sm text-[#B6B0A6]">
                  Enter your username and just the{' '}
                  <span className="font-semibold text-[#FFE47A]">
                    {signInChallengeIndices.length} highlighted boxes
                  </span>{' '}
                  from your 12-word attestation PDF.
                </p>
              </div>

              <div>
                <label htmlFor="signin-username" className="block text-xs font-medium text-[#E8E3D9]">
                  Username
                </label>
                <input
                  id="signin-username"
                  type="text"
                  required
                  value={signInUsername}
                  onChange={(e) => setSignInUsername(e.target.value)}
                  placeholder="e.g. venkat_rao"
                  className="mt-1.5 w-full rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-[#FAF5EB] placeholder:text-[#7E7972] focus:border-[#FFD02F] focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E8E3D9]">
                    <KeyRound className="h-3.5 w-3.5 text-[#FFD02F]" />
                    Enter Boxes{' '}
                    <span className="font-mono text-[#FFE47A]">
                      {signInChallengeIndices
                        .map((idx) => `#${String(idx + 1).padStart(2, '0')}`)
                        .join(', ')}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={rerollSignInBoxes}
                      className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 font-mono text-[10px] text-[#B6B0A6] hover:text-[#FAF5EB]"
                    >
                      <RefreshCw className="h-2.5 w-2.5" /> New Boxes
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSignInWords((s) => !s)}
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-[#B6B0A6] hover:text-[#FAF5EB]"
                    >
                      {showSignInWords ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      {showSignInWords ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                {/* 12-Box Layout with ONLY 5–6 randomly chosen boxes active */}
                <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                  {Array.from({ length: 12 }, (_, idx) => {
                    const boxNum = String(idx + 1).padStart(2, '0');
                    const isRequired = signInChallengeIndices.includes(idx);

                    if (!isRequired) {
                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between rounded-lg border border-white/10 bg-black/25 px-2.5 py-2 text-[#5E5A54]"
                        >
                          <span className="text-[10px]">{boxNum}</span>
                          <span className="text-[10px] tracking-widest">•••••</span>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={idx}
                        className="rounded-lg border border-[#FFE47A]/55 bg-[#FFD02F]/10 px-2.5 py-1.5 focus-within:border-[#FFD02F]"
                      >
                        <label
                          htmlFor={`signin-box-${idx}`}
                          className="block text-[10px] font-semibold text-[#FFE47A]"
                        >
                          BOX {boxNum}
                        </label>
                        <input
                          id={`signin-box-${idx}`}
                          type={showSignInWords ? 'text' : 'password'}
                          autoComplete="off"
                          spellCheck={false}
                          value={signInAnswers[idx] ?? ''}
                          onChange={(e) => {
                            setSignInAnswers((prev) => ({
                              ...prev,
                              [idx]: e.target.value.toLowerCase(),
                            }));
                            setErrorMsg(null);
                          }}
                          placeholder={`Word #${boxNum}`}
                          className="mt-0.5 w-full min-w-0 bg-transparent text-xs font-semibold text-[#FAF5EB] placeholder:text-[#7E7972] focus:outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#FA500F]/40 bg-[#FA500F]/15 px-3 py-2 text-xs text-[#FFD5C8]"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-gradient-to-r from-[#FFE47A] via-[#FFD02F] to-[#FF8205] px-4 py-3 text-sm font-bold text-[#1A1404] transition hover:brightness-105 disabled:opacity-50"
              >
                {submitting ? 'Verifying Key Boxes...' : 'Sign In to Command Centre →'}
              </button>
            </form>
          )}

          {tab === 'email' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                setInfoMsg(null);
                if (!emailInput.trim() || !passwordInput) {
                  setErrorMsg('Enter your official email and password.');
                  return;
                }
                setSubmitting(true);
                const err = await signIn(emailInput.trim(), passwordInput);
                setSubmitting(false);
                if (err) setErrorMsg(err);
              }}
              className="space-y-4"
            >
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[#FAF5EB]">
                  Officer Email Login
                </h2>
                <p className="mt-0.5 text-xs text-[#C7C1B8]">
                  Sign in with your Supabase email &amp; password credentials.
                </p>
              </div>

              <div>
                <label
                  htmlFor="login-official-email"
                  className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[#C7C1B8]"
                >
                  Official Email
                </label>
                <input
                  id="login-official-email"
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="officer@ap.gov.in"
                  className="w-full rounded-lg border border-white/15 bg-black/35 px-3.5 py-2.5 text-sm text-[#FAF5EB] placeholder:text-[#7E786E] focus:border-[#FFE47A] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="login-official-password"
                  className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[#C7C1B8]"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-official-password"
                    type={showEmailPassword ? 'text' : 'password'}
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-lg border border-white/15 bg-black/35 px-3.5 py-2.5 pr-10 text-sm text-[#FAF5EB] placeholder:text-[#7E786E] focus:border-[#FFE47A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEmailPassword((v) => !v)}
                    aria-label="Toggle password visibility"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#C7C1B8] hover:text-[#FAF5EB]"
                  >
                    {showEmailPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#FA500F]/40 bg-[#FA500F]/15 px-3 py-2 text-xs text-[#FFD5C8]"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-gradient-to-r from-[#FFE47A] via-[#FFD02F] to-[#FF8205] px-4 py-3 text-sm font-bold text-[#1A1404] transition hover:brightness-105 disabled:opacity-50"
              >
                {submitting ? 'Signing In...' : 'Sign In with Email →'}
              </button>
            </form>
          )}

          <p className="mt-4 text-center font-mono text-[11px] text-[#9E9990]">
            Encrypted 12-word attestation · Governed by Supabase Auth &amp; PostgreSQL RLS
          </p>
        </div>
      </main>

      {/* Bottom Mistral 5-Stop Pixel Horizon */}
      <div className="relative z-40 grid h-2.5 w-full grid-rows-5" aria-hidden="true">
        <span className="bg-[#FFE47A]" />
        <span className="bg-[#FFD02F]" />
        <span className="bg-[#FF8205]" />
        <span className="bg-[#FA500F]" />
        <span className="bg-[#E10500]" />
      </div>
    </div>
  );
}
