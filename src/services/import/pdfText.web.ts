import {
  PDF_INVALID_MESSAGE,
  PDF_NO_TEXT_MESSAGE,
  PDF_PASSWORD_REQUIRED_MESSAGE,
  type PdfTextInput,
  type PdfTextResult,
} from './pdfText';

/**
 * Web PDF text extraction via pdfjs-dist's legacy build.
 *
 * The worker is loaded as an ordinary ES module and exposed on
 * `globalThis.pdfjsWorker`, which makes pdf.js run its "fake worker" on the
 * main thread. That keeps the bundle self-contained: no separate worker URL,
 * no CDN, and nothing fetched from the network. Text extraction (no canvas
 * rendering) is fast enough for statements on the main thread.
 */

interface PdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

function linesFromItems(items: PdfTextItem[]): string[] {
  interface Run {
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }
  const runs: Run[] = [];
  for (const item of items) {
    const text = typeof item.str === 'string' ? item.str : '';
    if (!text.trim()) continue;
    const transform = item.transform ?? [1, 0, 0, 1, 0, 0];
    const height = Math.abs(item.height ?? transform[3] ?? 10) || 10;
    runs.push({
      text,
      x: transform[4] ?? 0,
      y: transform[5] ?? 0,
      width: item.width ?? 0,
      height,
    });
  }
  if (runs.length === 0) return [];

  // PDF coordinates grow upwards: higher y is higher on the page.
  runs.sort((a, b) => (Math.abs(b.y - a.y) > 0.9 ? b.y - a.y : a.x - b.x));

  const lines: string[] = [];
  let current: Run[] = [];
  let currentY = runs[0]!.y;
  const flush = () => {
    if (current.length === 0) return;
    current.sort((a, b) => a.x - b.x);
    let text = '';
    let previous: Run | null = null;
    for (const run of current) {
      if (previous) {
        const gap = run.x - (previous.x + previous.width);
        const threshold = Math.max(0.8, Math.min(previous.height, run.height) * 0.16);
        const needsSpace =
          gap > threshold || (!/\s$/.test(previous.text) && !/^\s/.test(run.text) && gap > 0.2);
        if (needsSpace) text += ' ';
      }
      text += run.text;
      previous = run;
    }
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean) lines.push(clean);
    current = [];
  };

  for (const run of runs) {
    const tolerance = Math.max(2, Math.min(4, run.height * 0.35));
    if (current.length > 0 && Math.abs(run.y - currentY) > tolerance) {
      flush();
      currentY = run.y;
    }
    if (current.length === 0) currentY = run.y;
    current.push(run);
  }
  flush();
  return lines;
}

export async function extractPdfLines(input: PdfTextInput): Promise<PdfTextResult> {
  if (!input.bytes || input.bytes.length === 0) {
    return { ok: false, code: 'unavailable', message: 'Could not read the PDF bytes from the picked file.' };
  }
  let loadingTask: { promise: Promise<unknown>; destroy: () => Promise<void> } | null = null;
  try {
    const [pdfjs, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.mjs'),
    ]);
    const globals = globalThis as unknown as { pdfjsWorker?: unknown };
    if (!globals.pdfjsWorker) globals.pdfjsWorker = worker;

    loadingTask = pdfjs.getDocument({
      // Copy the bytes: pdf.js may transfer the underlying buffer.
      data: input.bytes.slice(),
      password: input.password || undefined,
      isEvalSupported: false,
      useWorkerFetch: false,
      disableFontFace: true,
      verbosity: 0,
    }) as unknown as { promise: Promise<unknown>; destroy: () => Promise<void> };
    const document = (await loadingTask.promise) as {
      numPages: number;
      getPage: (page: number) => Promise<{ getTextContent: () => Promise<{ items: PdfTextItem[] }> }>;
    };

    const lines: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      lines.push(...linesFromItems(content.items));
    }

    const hasLetters = lines.some((line) => /[A-Za-z0-9]/.test(line));
    if (lines.length === 0 || !hasLetters) {
      return { ok: false, code: 'no_text', message: PDF_NO_TEXT_MESSAGE };
    }
    return { ok: true, lines, pageCount: document.numPages };
  } catch (error) {
    const candidate = error as { name?: string; code?: number; message?: string };
    const message = candidate?.message ?? '';
    if (candidate?.name === 'PasswordException' || /password/i.test(message)) {
      const wrong = candidate?.code === 2 || /incorrect/i.test(message);
      return {
        ok: false,
        code: wrong ? 'incorrect_password' : 'password_required',
        message: wrong ? 'That password did not unlock the PDF. Check it and try again.' : PDF_PASSWORD_REQUIRED_MESSAGE,
      };
    }
    if (candidate?.name === 'InvalidPDFException' || /invalid pdf|format error|missing pdf/i.test(message)) {
      return { ok: false, code: 'invalid', message: PDF_INVALID_MESSAGE };
    }
    return { ok: false, code: 'invalid', message: PDF_INVALID_MESSAGE };
  } finally {
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {
        // Nothing to clean up beyond the in-memory document.
      }
    }
  }
}
