import { jsPDF } from 'jspdf';
import DOMPurify from 'dompurify';
import { normalizeUsernameSlug } from './attestationAuth';

export interface AttestationPdfInput {
  username: string;
  roleLabel: string;
  fingerprint: string;
  phrase: string[];
  pdfPassword: string;
}

/**
 * Sanitizes a string for safe inclusion in PDF content.
 * Uses DOMPurify to remove any potentially dangerous HTML/scripts.
 */
function sanitizeForPdf(input: string): string {
  // DOMPurify requires a DOM environment; for Node/JS environments without DOM,
  // we do a simple sanitization by removing HTML tags and escaping special chars
  if (typeof window !== 'undefined' && window.DOMParser) {
    return DOMPurify.sanitize(input, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
  }
  // Fallback for non-browser environments (tests, SSR)
  return input
    .replace(/[<>]/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();
}

/**
 * Generate a password-protected PDF document containing the officer's
 * 12-word key attestation and account fingerprint.
 */
export function buildAttestationPdfBytes(input: AttestationPdfInput): Uint8Array {
  const userPassword = input.pdfPassword.trim();
  if (userPassword.length < 4) {
    throw new Error('Set a PDF key of at least 4 characters before exporting.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    encryption: {
      userPassword,
      ownerPassword: `${userPassword}-trinetra-ap`,
      userPermissions: ['print', 'copy'],
    },
  });

  // Header band
  doc.setFillColor(18, 19, 24);
  doc.rect(0, 0, 210, 38, 'F');
  doc.setFillColor(255, 208, 47);
  doc.rect(14, 10, 4, 18, 'F');

  doc.setTextColor(250, 245, 235);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('TRINETRA — 12-WORD KEY ATTESTATION', 24, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(210, 204, 192);
  doc.text('Andhra Pradesh State Disaster Command Centre · Protected Key Recovery Sheet', 24, 26);

  // Account summary card
  doc.setDrawColor(215, 210, 200);
  doc.setFillColor(250, 247, 240);
  doc.roundedRect(14, 46, 182, 34, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(70, 68, 64);
  doc.text('OFFICER USERNAME', 20, 55);
  doc.text('ASSIGNED ROLE', 110, 55);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(20, 20, 20);
  doc.text(sanitizeForPdf(input.username.trim()), 20, 62);
  doc.text(sanitizeForPdf(input.roleLabel), 110, 62);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(95, 92, 86);
  doc.text(`Key Fingerprint: ${input.fingerprint}`, 20, 73);
  doc.text(`Generated (UTC): ${new Date().toISOString()}`, 110, 73);

  // 12-word boxed grid (3 columns x 4 rows)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 20, 20);
  doc.text('12-WORD RECOVERY & AUTHENTICATION ATTESTATION', 14, 93);

  const startX = 14;
  const startY = 100;
  const boxW = 58;
  const boxH = 18;
  const gapX = 4;
  const gapY = 5;

  input.phrase.slice(0, 12).forEach((word, index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const x = startX + col * (boxW + gapX);
    const y = startY + row * (boxH + gapY);

    doc.setDrawColor(200, 194, 184);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, boxW, boxH, 2.5, 2.5, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(180, 115, 0);
    doc.text(String(index + 1).padStart(2, '0'), x + 4, y + 7);

    doc.setFont('courier', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(18, 19, 24);
    doc.text(word, x + 4, y + 13.5);
  });

  // Footer warning notice
  const footerY = 198;
  doc.setDrawColor(250, 80, 15);
  doc.setFillColor(255, 245, 240);
  doc.roundedRect(14, footerY, 182, 24, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(180, 48, 10);
  doc.text('AUTHENTICATION & SECURITY NOTICE', 20, footerY + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(65, 58, 54);
  doc.text(
    'This PDF is encrypted with your custom opening key. Use these 12 words in order during',
    20,
    footerY + 14.5,
  );
  doc.text(
    '12-box verification or future officer sign-ins to access TRINETRA Command Centre.',
    20,
    footerY + 19.5,
  );

  const arrayBuffer = doc.output('arraybuffer');
  return new Uint8Array(arrayBuffer);
}

export function downloadProtectedAttestationPdf(input: AttestationPdfInput): string {
  const bytes = buildAttestationPdfBytes(input);
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const filename = `trinetra-${normalizeUsernameSlug(input.username)}-attestation.pdf`;
  const blob = new Blob([safeCopy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
