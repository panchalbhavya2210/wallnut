// Minimal declarations for the pdfjs-dist legacy build (text extraction only).

declare module 'pdfjs-dist/legacy/build/pdf.mjs' {
  export function getDocument(source: Record<string, unknown>): unknown;
}

declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs' {
  export const WorkerMessageHandler: unknown;
}
