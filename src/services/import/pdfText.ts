/**
 * PDF text extraction bridge.
 *
 * Statement files are read on-device and their text is handed to the pure
 * parser (`utils/pdf-statement`). Nothing here writes the original file,
 * logs its contents, or stores a password.
 *
 * Platform implementations:
 *  - `pdfText.web.ts`    — pdfjs-dist (legacy build) in the browser bundle
 *  - `pdfText.native.ts` — `expo-pdf-text-extract` (PDFBox on Android,
 *                          PDFKit on iOS) in development/release builds
 *
 * This base module is the honest fallback used on any other platform/runtime.
 */

export interface PdfTextInput {
  /** Picked file URI (file://…, content://… or blob:…). */
  uri: string;
  /** Raw bytes when the picker provided them (web). */
  bytes?: Uint8Array;
  /** Optional password supplied by the user for this read only. */
  password?: string;
}

export type PdfTextFailureCode = 'password_required' | 'incorrect_password' | 'no_text' | 'unavailable' | 'invalid';

export type PdfTextResult =
  | { ok: true; lines: string[]; pageCount: number }
  | { ok: false; code: PdfTextFailureCode; message: string };

export const PDF_PASSWORD_REQUIRED_MESSAGE = 'This PDF is password-protected. Enter its password to read it.';
export const PDF_NO_TEXT_MESSAGE =
  'This PDF has no selectable text — it may be a scanned image. Scanned statements aren’t supported yet.';
export const PDF_INVALID_MESSAGE = 'This file could not be read as a PDF statement. It may be damaged or not a PDF.';

export async function extractPdfLines(_input: PdfTextInput): Promise<PdfTextResult> {
  return {
    ok: false,
    code: 'unavailable',
    message: 'PDF statements are read on device — use the Android or web app build to import a PDF.',
  };
}
