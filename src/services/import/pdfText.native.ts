import {
  PDF_INVALID_MESSAGE,
  PDF_NO_TEXT_MESSAGE,
  PDF_PASSWORD_REQUIRED_MESSAGE,
  type PdfTextInput,
  type PdfTextResult,
} from './pdfText';

/**
 * Native PDF text extraction via `expo-pdf-text-extract` (PDFBox on Android,
 * PDFKit on iOS). The picked cache URI is read in place; the app never copies
 * the original file into its own storage. Passwords are passed for this read
 * only and are never stored.
 */
export async function extractPdfLines(input: PdfTextInput): Promise<PdfTextResult> {
  try {
    const pdf = await import('expo-pdf-text-extract');
    if (!pdf.isAvailable()) {
      return {
        ok: false,
        code: 'unavailable',
        message: 'PDF reading needs the installed Android/iOS app build, not a browser preview or Expo Go.',
      };
    }
    const result = await pdf.extractTextWithInfo(input.uri, input.password || undefined);
    if (!result.success) {
      switch (result.errorCode) {
        case 'PASSWORD_REQUIRED':
          return { ok: false, code: 'password_required', message: PDF_PASSWORD_REQUIRED_MESSAGE };
        case 'INCORRECT_PASSWORD':
          return {
            ok: false,
            code: 'incorrect_password',
            message: 'That password did not unlock the PDF. Check it and try again.',
          };
        case 'FILE_NOT_FOUND':
          return { ok: false, code: 'unavailable', message: 'The picked PDF could not be opened. Try picking it again.' };
        default:
          return { ok: false, code: 'invalid', message: PDF_INVALID_MESSAGE };
      }
    }
    const lines = result.text
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const hasLetters = lines.some((line) => /[A-Za-z0-9]/.test(line));
    if (lines.length === 0 || !hasLetters) {
      return { ok: false, code: 'no_text', message: PDF_NO_TEXT_MESSAGE };
    }
    return { ok: true, lines, pageCount: Math.max(1, result.pageCount) };
  } catch (error) {
    const candidate = error as { code?: string; message?: string };
    if (candidate?.code === 'PASSWORD_REQUIRED') {
      return { ok: false, code: 'password_required', message: PDF_PASSWORD_REQUIRED_MESSAGE };
    }
    if (candidate?.code === 'INCORRECT_PASSWORD') {
      return { ok: false, code: 'incorrect_password', message: 'That password did not unlock the PDF. Check it and try again.' };
    }
    return { ok: false, code: 'invalid', message: PDF_INVALID_MESSAGE };
  }
}
