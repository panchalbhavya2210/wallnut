/**
 * PDF statement text → parsed rows + reusable per-bank layout templates.
 *
 * Pure and deterministic: extraction happens elsewhere (pdfjs-dist on web,
 * native PDFBox / PDFKit on device) and hands this module plain text lines.
 * Nothing here touches the database, logs text, or keeps passwords.
 *
 * Designed to be forgiving about how different banks lay out a statement:
 *
 *   - optional leading serial-number column (`1  01 Dec 2026 …`)
 *   - day-first, month-first, ISO, named-month and compact dates
 *   - separate debit/credit columns, one signed amount column, Dr/Cr/DB
 *     markers, parentheses, currency prefixes
 *   - rows split across several text lines (wrapped description / reference /
 *     amount cells are assembled into one transaction block)
 *   - running-balance inference so direction can be recovered even when a
 *     debit/credit column loses its column position during text extraction
 *   - optional opening/closing balance and statement period facts for
 *     reconciliation
 *
 * Direction (debit vs credit) is resolved from the clearest evidence first:
 *   1. an explicit sign, parentheses, or Dr/Cr marker on the amount
 *   2. the running balance (balance delta equals ±amount)
 *   3. a conservative fallback to expense, recorded as a warning
 *
 * A confirmed column setup is saved as a per-bank template keyed by a stable
 * header signature (brand text + table column shape, with dates/periods/
 * account details stripped), so the next statement from the same bank skips
 * the confirmation step — and a different bank starts fresh automatically.
 */

import { toISODate } from '@/utils/date';

export type PdfDateOrder = 'dmy' | 'mdy' | 'ymd';
export type PdfAmountStyle = 'debit-credit' | 'signed';

export interface PdfParseOptions {
  /** How `01/02/2026` is read. Ambiguous numeric dates use this order. */
  dateOrder: PdfDateOrder;
  /** Separate debit + credit columns, or one signed amount column. */
  amountStyle: PdfAmountStyle;
  /** Whether the table has a trailing running-balance column. */
  hasBalance: boolean;
}

export interface PdfStatementTemplate extends PdfParseOptions {
  id: string;
  /** User-facing layout name, e.g. "HDFC Bank". */
  name: string;
  /** Normalised brand + column-shape signature used to auto-match future files. */
  signature: string;
  /** Detected table header in plain words (kept for display only). */
  header: string | null;
  createdAt: number;
  lastUsedAt: number;
  useCount: number;
}

export interface PdfDetectedLayout extends PdfParseOptions {
  signature: string;
  suggestedName: string;
  header: string | null;
  /** Human-readable columns in left-to-right order, e.g. ['Date', 'Description', ...]. */
  columns: string[];
  rowCount: number;
}

export interface PdfParsedRow {
  /** 1-based source line number where the transaction starts. */
  line: number;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  /** Signed integer minor units: debits negative, credits positive. */
  amount: number;
  description: string;
  raw: string;
  direction: 'debit' | 'credit';
  balance: number | null;
  directionSource: 'explicit' | 'balance' | 'default';
}

export interface PdfStatementFacts {
  periodStart: string | null;
  periodEnd: string | null;
  closingBalance: number | null;
  closingAsOf: string | null;
  openingBalance: number | null;
  currency: string | null;
}

export interface PdfParseResult {
  rows: PdfParsedRow[];
  warnings: string[];
  facts: PdfStatementFacts;
  header: string | null;
}

/* --------------------------------- Tokens --------------------------------- */

export function tokenizePdfLine(line: string): string[] {
  return line.replace(/\u00a0/g, ' ').trim().split(/\s+/).filter(Boolean);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function monthIndex(name: string): number {
  const clean = name.toLowerCase().replace(/\./g, '');
  if (clean.length < 3) return -1;
  return MONTHS.findIndex((month) => clean.startsWith(month));
}

function isoFromParts(year: number, month: number, day: number): string | null {
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const year4 = year < 100 ? (year >= 70 ? 1900 + year : 2000 + year) : year;
  if (year4 < 1900 || year4 > 2200) return null;
  const date = new Date(Date.UTC(year4, month - 1, day));
  if (date.getUTCFullYear() !== year4 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year4}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parses one date token. Accepts `dd/mm/yyyy`, `dd-mm-yyyy`, `dd.mm.yyyy`,
 * `dd/mm/yy`, `yyyy-mm-dd`, `dd Mon yyyy`, `dd-Mon-25`, `dd/Mon/yyyy`,
 * `Mon dd, yyyy` and compact `01Dec2026`.
 */
export function parsePdfDateToken(raw: string, order: PdfDateOrder = 'dmy'): string | null {
  const token = raw.trim().replace(/,$/, '');
  if (!token) return null;

  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(token);
  if (iso) return isoFromParts(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const numeric = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(token);
  if (numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    const year = Number(numeric[3]);
    if (order === 'mdy') return isoFromParts(year, a, b);
    return isoFromParts(year, b, a);
  }

  const compact = /^(\d{1,2})([A-Za-z]{3,9})(\d{2,4})$/.exec(token);
  if (compact) {
    const month = monthIndex(compact[2]!);
    if (month >= 0) return isoFromParts(Number(compact[3]), month + 1, Number(compact[1]));
  }

  const dmyNamed = /^(\d{1,2})[-/\s]([A-Za-z]{3,9})\.?[-/\s](\d{2,4})$/.exec(token);
  if (dmyNamed) {
    const month = monthIndex(dmyNamed[2]!);
    if (month >= 0) return isoFromParts(Number(dmyNamed[3]), month + 1, Number(dmyNamed[1]));
  }

  const mdyNamed = /^([A-Za-z]{3,9})\.?[-/\s](\d{1,2}),?[-/\s](\d{2,4})$/.exec(token);
  if (mdyNamed) {
    const month = monthIndex(mdyNamed[1]!);
    if (month >= 0) return isoFromParts(Number(mdyNamed[3]), month + 1, Number(mdyNamed[2]));
  }

  return null;
}

/** Matches a date at the start of a token list (1 or 3 tokens), e.g. `01 Oct 2026`. */
function matchDateAtStart(tokens: string[], order: PdfDateOrder): { iso: string; consumed: number } | null {
  if (tokens.length === 0) return null;
  const first = tokens[0]!;
  if (/\d/.test(first)) {
    const iso = parsePdfDateToken(first, order);
    if (iso) return { iso, consumed: 1 };
  }
  if (tokens.length >= 3) {
    const joined = `${tokens[0]} ${tokens[1]} ${tokens[2]}`;
    if (/\d/.test(joined)) {
      const iso = parsePdfDateToken(joined, order);
      if (iso) return { iso, consumed: 3 };
    }
  }
  return null;
}

/** A token like `1,249.00`, `(1,249.00)`, `₹1,249.00 Dr`, `45,000.00CR`, `-500`. */
export interface ParsedMoneyToken {
  minor: number;
  /** Sign carried by the token itself (minus, parentheses, Dr = debit; plus, Cr = credit). */
  explicit: 'debit' | 'credit' | null;
}

export function parsePdfMoneyToken(raw: string): ParsedMoneyToken | null {
  let text = raw.trim();
  if (!text) return null;

  let explicit: 'debit' | 'credit' | null = null;

  // Parentheses around the whole amount mean negative in accounting.
  if (/^\(.*\)$/.test(text)) {
    explicit = 'debit';
    text = text.slice(1, -1);
  }

  // Currency prefix/suffix.
  text = text.replace(/^(?:₹|rs\.?|inr|\$|£|€)\s*/i, '');
  text = text.replace(/\s*(?:₹|rs\.?|inr)$/i, '');

  // Attached or spaced Dr / Cr / DB marker (optional trailing dot).
  const suffix = /\s*(dr|cr|db)\.?\s*$/i.exec(text);
  if (suffix) {
    const marker = suffix[1]!.toLowerCase();
    explicit = explicit ?? (marker === 'cr' ? 'credit' : 'debit');
    text = text.slice(0, suffix.index).trim();
  }

  // Prefix sign.
  if (text.startsWith('-') || text.startsWith('−')) {
    explicit = 'debit';
    text = text.slice(1).trim();
  } else if (text.startsWith('+')) {
    explicit = 'credit';
    text = text.slice(1).trim();
  }

  if (text.endsWith('-')) {
    explicit = explicit ?? 'debit';
    text = text.slice(0, -1).trim();
  }
  if (text.endsWith('+')) {
    explicit = explicit ?? 'credit';
    text = text.slice(0, -1).trim();
  }

  // Require a decimal, or an explicit sign/marker, so plain reference numbers
  // are never mistaken for money (`1234567890` is a UTR, `1,249.00` is money).
  const hasDecimal = /\.\d{1,2}$/.test(text);
  const looksNumeric = /^\d[\d,]*(?:\.\d{1,2})?$/.test(text);
  if (!looksNumeric) return null;
  if (!hasDecimal && explicit === null) return null;

  const cleaned = text.replace(/,/g, '');
  const major = Number(cleaned);
  if (!Number.isFinite(major)) return null;
  const minor = Math.round(major * 100);
  if (minor === 0) return { minor: 0, explicit };
  return { minor: Math.abs(minor), explicit };
}

function directionMarker(token: string): 'debit' | 'credit' | null {
  const lower = token.toLowerCase().replace(/[.,]/g, '');
  if (lower === 'dr' || lower === 'db') return 'debit';
  if (lower === 'cr') return 'credit';
  return null;
}

function isCurrencyToken(token: string): boolean {
  return /^(?:₹|rs\.?|inr|\$|£|€)$/i.test(token.trim());
}

/** Signed minor units from a money token with an explicit hint (for balances). */
function signedBalance(token: string): number | null {
  const parsed = parsePdfMoneyToken(token);
  if (!parsed) return null;
  return parsed.explicit === 'debit' ? -parsed.minor : parsed.minor;
}

/* ------------------------------- Header/layout ----------------------------- */

type ColumnKey = 'date' | 'description' | 'debit' | 'credit' | 'balance' | 'reference' | 'amount';

const COLUMN_KEYWORDS: { key: ColumnKey; label: string; patterns: RegExp[] }[] = [
  {
    key: 'date',
    label: 'Date',
    patterns: [/\b(?:txn|transaction|tran|value|post|posting)\s+date\b/i, /\bdate\b/i],
  },
  {
    key: 'description',
    label: 'Description',
    patterns: [
      /\btransaction\s+(?:remarks|details|description)\b/i,
      /\bnarration\b/i,
      /\bparticulars\b/i,
      /\bdescription\b/i,
      /\bremarks\b/i,
      /\bdetails\b/i,
      /\bpayee\b/i,
    ],
  },
  {
    key: 'debit',
    label: 'Withdrawal',
    patterns: [
      /\bwithdrawals?\s*(?:amt\.?|amount)?\b/i,
      /\bdebits?\s*(?:amt\.?|amount)?\b/i,
      /\bpaid\s+out\b/i,
      /\bdr\.?\b/i,
    ],
  },
  {
    key: 'credit',
    label: 'Deposit',
    patterns: [
      /\bcredits?\s*(?:amt\.?|amount)?\b/i,
      /\bdeposits?\s*(?:amt\.?|amount)?\b/i,
      /\bpaid\s+in\b/i,
      /\bcr\.?\b/i,
    ],
  },
  {
    key: 'balance',
    label: 'Balance',
    patterns: [/\bclosing\s+balance\b/i, /\brunning\s+balance\b/i, /\bbalance\b/i, /\bbal\.?\b/i],
  },
  {
    key: 'reference',
    label: 'Reference',
    patterns: [
      /\bchq\.?\s*\/?\s*ref\.?\s*no\.?\b/i,
      /\bcheque\s+no\.?\b/i,
      /\bref\.?\s*no\.?\b/i,
      /\breference\b/i,
    ],
  },
  {
    key: 'amount',
    label: 'Amount',
    patterns: [/\bamount\s*\(?\s*inr\s*\)?/i, /\bamount\b/i, /\bamt\.?\b/i],
  },
];

interface HeaderMatch {
  lineIndex: number;
  line: string;
  columns: { key: ColumnKey; label: string; index: number }[];
  amountStyle: PdfAmountStyle;
  hasBalance: boolean;
}

function findHeader(lines: string[]): HeaderMatch | null {
  let best: HeaderMatch | null = null;
  let bestScore = 0;
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]!.trim();
    if (!line || line.length > 200) continue;
    const matched: { key: ColumnKey; label: string; index: number }[] = [];
    for (const column of COLUMN_KEYWORDS) {
      let matchIndex = -1;
      for (const pattern of column.patterns) {
        const result = pattern.exec(line);
        if (result && (matchIndex === -1 || result.index < matchIndex)) matchIndex = result.index;
      }
      if (matchIndex >= 0) matched.push({ key: column.key, label: column.label, index: matchIndex });
    }
    const keys = new Set(matched.map((entry) => entry.key));
    if (!keys.has('date')) continue;
    const hasDebit = keys.has('debit');
    const hasCredit = keys.has('credit');
    const hasAmount = keys.has('amount');
    const hasBalance = keys.has('balance');
    const hasDescription = keys.has('description');
    const kinds = [hasDebit || hasCredit || hasAmount, hasBalance, hasDescription].filter(Boolean).length;
    if (kinds < 2) continue;
    const score = matched.length + (hasDescription ? 1 : 0) + (hasBalance ? 1 : 0);
    if (score > bestScore) {
      const amountStyle: PdfAmountStyle = hasDebit && hasCredit ? 'debit-credit' : 'signed';
      bestScore = score;
      best = {
        lineIndex,
        line: line.replace(/\s+/g, ' '),
        columns: matched
          .filter((entry) => !(entry.key === 'amount' && (hasDebit || hasCredit)))
          .sort((a, b) => a.index - b.index),
        amountStyle,
        hasBalance,
      };
    }
  }
  return best;
}

/** Digit- and date-stripped normal form for stable header signatures. */
function normalizedSignatureLine(line: string): string {
  return line
    .replace(/\d+/g, ' ')
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, ' ')
    .replace(/[^A-Za-z]+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Stable header signature: brand/title lines before the table header (dates,
 * periods, account numbers and addresses removed) plus the table's column
 * shape. Stays the same month-to-month for one bank and differs across banks.
 */
export function pdfHeaderSignature(lines: string[]): string {
  const header = findHeader(lines);
  const windowEnd = header?.lineIndex ?? Math.min(lines.length, 12);
  const metadata = /\b(?:period|date|account|acct|page|customer|address|branch|ifsc|micr|email|phone|mobile|registered|corporate|office|gstin|cin|opening|closing|balance|brought|carried|from|to)\b/i;
  const candidates: string[] = [];
  for (let index = 0; index < windowEnd; index += 1) {
    const raw = lines[index]!.replace(/\s+/g, ' ').trim();
    if (!raw || metadata.test(raw)) continue;
    const normalized = normalizedSignatureLine(raw);
    if (!normalized || candidates.includes(normalized)) continue;
    candidates.push(normalized);
  }
  // Prefer the institution/title line(s); an address or customer line that
  // slipped past the metadata filter never changes the bank signature.
  const branded = candidates.filter((line) => /\b(?:bank|credit\s+card|card|statement|finance|financial|payments?)\b/.test(line));
  const chosen = (branded.length > 0 ? branded : candidates).slice(0, 3);
  if (!header) return 'pdf-statement#none';
  const columnShape = header.columns.map((column) => column.key).join('|');
  const base = chosen.join(' ').slice(0, 120) || 'pdf-statement';
  return `${base}#${columnShape}`;
}

function suggestedLayoutName(lines: string[]): string {
  const header = findHeader(lines);
  const windowEnd = header?.lineIndex ?? Math.min(lines.length, 8);
  for (let index = 0; index < windowEnd; index += 1) {
    const clean = lines[index]!.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    if (/^\d+$/.test(clean)) continue;
    if (/\b(?:statement|account\s+no|account\s+number|period|page)\b/i.test(clean) && index > 0) break;
    if (/^[A-Za-z][A-Za-z&.,' -]{2,40}$/.test(clean)) return clean.slice(0, 40);
    if (/^[A-Za-z]/.test(clean)) return clean.replace(/\d+/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Statement layout';
  }
  return 'Statement layout';
}

/** Uses unambiguous dates in the file (e.g. 12/25/2026 → mdy) to pick the order. */
function inferDateOrder(lines: string[]): PdfDateOrder {
  let dmyStrong = 0;
  let mdyStrong = 0;
  let ymdStrong = 0;
  for (const line of lines.slice(0, 250)) {
    const tokens = tokenizePdfLine(line);
    for (let index = 0; index < Math.min(tokens.length, 4); index += 1) {
      const token = tokens[index]!;
      if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(token)) {
        ymdStrong += 1;
        break;
      }
      const numeric = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(token);
      if (numeric) {
        const a = Number(numeric[1]);
        const b = Number(numeric[2]);
        if (a > 12 && b <= 12) dmyStrong += 1;
        else if (b > 12 && a <= 12) mdyStrong += 1;
        break;
      }
      if (!/^#?\(?\d{1,4}[.)]?$/.test(token)) break;
    }
  }
  if (mdyStrong > dmyStrong && mdyStrong >= ymdStrong) return 'mdy';
  if (ymdStrong > dmyStrong && ymdStrong > mdyStrong) return 'ymd';
  return 'dmy';
}

/** Infers table shape from the rows when a header line was not recognised. */
function inferShapeFromRows(lines: string[]): { amountStyle: PdfAmountStyle; hasBalance: boolean } {
  let twoMoneyRows = 0;
  let signedRows = 0;
  let rowsSeen = 0;
  for (const line of lines.slice(0, 250)) {
    const tokens = tokenizePdfLine(line);
    if (tokens.length < 4) continue;
    const start = matchDatedStart(tokens, 'dmy') ?? matchDatedStart(tokens, 'mdy');
    if (!start) continue;
    const money = tokens.slice(start.consumed).map((token) => parsePdfMoneyToken(token)).filter(Boolean);
    if (money.length === 0) continue;
    rowsSeen += 1;
    if (money.length >= 2) twoMoneyRows += 1;
    if (money.some((entry) => entry!.explicit !== null)) signedRows += 1;
  }
  if (rowsSeen === 0) return { amountStyle: 'signed', hasBalance: true };
  return {
    amountStyle: signedRows > 0 && twoMoneyRows === 0 ? 'signed' : twoMoneyRows > 0 ? 'debit-credit' : 'signed',
    hasBalance: twoMoneyRows > 0,
  };
}

export function detectPdfLayout(lines: string[]): PdfDetectedLayout {
  const header = findHeader(lines);
  const signature = pdfHeaderSignature(lines);
  const suggestedName = suggestedLayoutName(lines);
  const dateOrder = inferDateOrder(lines);
  const authoritativeDateOrder = dateOrder;
  const inferredShape = header ? null : inferShapeFromRows(lines);
  const options: PdfParseOptions = header
    ? { dateOrder: authoritativeDateOrder, amountStyle: header.amountStyle, hasBalance: header.hasBalance }
    : {
        dateOrder: authoritativeDateOrder,
        amountStyle: inferredShape?.amountStyle ?? 'signed',
        hasBalance: inferredShape?.hasBalance ?? true,
      };
  return {
    ...options,
    signature,
    suggestedName,
    header: header?.line ?? null,
    columns: header ? header.columns.map((column) => column.label) : ['Date', 'Description', 'Amount'],
    rowCount: 0,
  };
}

export function findMatchingTemplate(
  templates: PdfStatementTemplate[],
  signature: string,
): PdfStatementTemplate | null {
  if (!signature || signature.startsWith('pdf-statement')) return null;
  return templates.find((template) => template.signature === signature) ?? null;
}

/** Adds or updates a layout template keyed by signature; returns the next list. */
export function upsertPdfTemplate(
  templates: PdfStatementTemplate[],
  input: {
    id?: string | null;
    name: string;
    signature: string;
    header?: string | null;
    options: PdfParseOptions;
    now?: number;
  },
): PdfStatementTemplate[] {
  const now = input.now ?? Date.now();
  const name = input.name.trim() || 'Statement layout';
  const existingIndex = templates.findIndex(
    (template) => (input.id && template.id === input.id) || template.signature === input.signature,
  );
  const existing = existingIndex >= 0 ? templates[existingIndex]! : null;
  const next: PdfStatementTemplate = {
    id: existing?.id ?? input.id ?? `pdft_${Math.random().toString(36).slice(2, 10)}`,
    name,
    signature: input.signature,
    header: input.header ?? existing?.header ?? null,
    ...input.options,
    createdAt: existing?.createdAt ?? now,
    lastUsedAt: now,
    useCount: (existing?.useCount ?? 0) + 1,
  };
  if (existingIndex >= 0) {
    return templates.map((template, index) => (index === existingIndex ? next : template));
  }
  return [next, ...templates].slice(0, 20);
}

/* --------------------------------- Parsing -------------------------------- */

const PERIOD_DATE_RE =
  /(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}[-\s][A-Za-z]{3,9}\.?,?[-\s]\d{2,4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{2,4})/g;

function detectCurrency(lines: string[]): string | null {
  const sample = lines.slice(0, 40).join(' ');
  if (/₹|\bINR\b|\bRs\.?\b/i.test(sample)) return 'INR';
  if (/€|\bEUR\b/.test(sample)) return 'EUR';
  if (/£|\bGBP\b/.test(sample)) return 'GBP';
  if (/\$|\bUSD\b/.test(sample)) return 'USD';
  return null;
}

function detectPeriod(lines: string[], order: PdfDateOrder): { start: string | null; end: string | null } {
  for (const line of lines) {
    if (!/\b(?:period|cycle|from|between)\b/i.test(line)) continue;
    const matches: string[] = [];
    PERIOD_DATE_RE.lastIndex = 0;
    let result: RegExpExecArray | null;
    while ((result = PERIOD_DATE_RE.exec(line)) !== null) {
      const iso = parsePdfDateToken(result[0], order);
      if (iso) matches.push(iso);
      if (matches.length >= 2) break;
    }
    if (matches.length >= 2) {
      const [a, b] = matches;
      return a! <= b! ? { start: a!, end: b! } : { start: b!, end: a! };
    }
  }
  return { start: null, end: null };
}

function detectBalanceLine(lines: string[], keyword: RegExp): number | null {
  for (const line of lines) {
    if (!keyword.test(line)) continue;
    const tokens = tokenizePdfLine(line);
    for (let index = tokens.length - 1; index >= 0; index -= 1) {
      const signed = signedBalance(tokens[index]!);
      if (signed !== null) return signed;
    }
  }
  return null;
}

function isOpeningClosingLine(line: string): boolean {
  return /\b(?:opening\s+bal(?:ance)?|closing\s+bal(?:ance)?|brought\s+forward|carried\s+forward)\b|\bb\/f\b|\bc\/f\b/i.test(
    line,
  );
}

function isBlockBoundary(line: string): boolean {
  return (
    isOpeningClosingLine(line) ||
    /\b(?:total|subtotal|statement|page|generated|computer|registered|corporate|office|address|www\.|https?:|email|phone|mobile|gstin|disclaimer|terms|conditions|end\s+of|thank|continued)\b/i.test(
      line,
    )
  );
}

interface DatedStart {
  iso: string;
  /** Tokens consumed at the start of the line (serial number + date + value date). */
  consumed: number;
}

/** Matches an optional serial number column followed by a date (and value date). */
function matchDatedStart(tokens: string[], order: PdfDateOrder): DatedStart | null {
  let startIndex = 0;
  let dateMatch = matchDateAtStart(tokens, order);
  while (
    !dateMatch &&
    startIndex < 2 &&
    tokens.length - startIndex >= 4 &&
    /^(?:#|no\.?|\(?\d{1,4}[.)]?)$/i.test(tokens[startIndex]!)
  ) {
    startIndex += 1;
    dateMatch = matchDateAtStart(tokens.slice(startIndex), order);
  }
  if (!dateMatch) return null;
  let consumed = startIndex + dateMatch.consumed;
  if (consumed < tokens.length) {
    const second = matchDateAtStart(tokens.slice(consumed), order);
    if (second) consumed += second.consumed;
  }
  return { iso: dateMatch.iso, consumed };
}

interface TrailingEntry {
  index: number;
  kind: 'money' | 'marker';
  money?: ParsedMoneyToken;
  marker?: 'debit' | 'credit';
}

interface TransactionBlock {
  line: number;
  date: string;
  lines: { tokens: string[]; consumed: number }[];
  rawLines: string[];
}

function formatMinorForWarning(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  const absolute = Math.abs(Math.round(minor));
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

/**
 * Parses statement lines into typed rows. Never throws on unexpected lines —
 * lines that do not look like transactions are ignored, blocks split across
 * several lines are reassembled, and anything ambiguous is reported in
 * `warnings` instead of guessed silently.
 */
export function parsePdfStatement(lines: string[], options: PdfParseOptions): PdfParseResult {
  const header = findHeader(lines);
  const cleanedLines = lines.map((line) => line.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim());
  const period = detectPeriod(cleanedLines, options.dateOrder);
  const openingBalance = detectBalanceLine(cleanedLines, /\b(?:opening\s+bal(?:ance)?|brought\s+forward)\b|\bb\/f\b/i);
  const closingBalance = detectBalanceLine(cleanedLines, /\b(?:closing\s+bal(?:ance)?|carried\s+forward)\b|\bc\/f\b/i);
  const currency = detectCurrency(cleanedLines);

  const rows: PdfParsedRow[] = [];
  const warnings: string[] = [];
  let prevBalance: number | null = openingBalance;
  let directionFallbacks = 0;

  const flushBlock = (block: TransactionBlock): void => {
    const entries: TrailingEntry[] = [];
    const descriptionParts: string[] = [];

    for (const blockLine of block.lines) {
      const { tokens } = blockLine;
      let cursor = tokens.length - 1;
      const localEntries: Omit<TrailingEntry, 'index'>[] = [];
      while (cursor >= blockLine.consumed) {
        const token = tokens[cursor]!;
        const marker = directionMarker(token);
        if (marker) {
          localEntries.unshift({ kind: 'marker', marker });
          cursor -= 1;
          continue;
        }
        const money = parsePdfMoneyToken(token);
        if (money) {
          localEntries.unshift({ kind: 'money', money });
          cursor -= 1;
          continue;
        }
        if (isCurrencyToken(token) && localEntries.some((entry) => entry.kind === 'money')) {
          cursor -= 1;
          continue;
        }
        break;
      }
      // A direction marker written just before the amount (`Dr 1,249.00`).
      if (cursor >= blockLine.consumed) {
        const marker = directionMarker(tokens[cursor]!);
        if (marker && localEntries.some((entry) => entry.kind === 'money')) {
          localEntries.unshift({ kind: 'marker', marker });
          cursor -= 1;
        }
      }
      for (const entry of localEntries) {
        entries.push({ ...entry, index: entries.length });
      }
      const description = tokens.slice(blockLine.consumed, cursor + 1).join(' ').replace(/\s+/g, ' ').trim();
      if (description) descriptionParts.push(description);
    }

    const moneyEntries = entries.filter((entry) => entry.kind === 'money');
    if (moneyEntries.length === 0) return;

    // Attach each marker to the nearest money token before it (else after it).
    const markerByMoneyIndex = new Map<number, 'debit' | 'credit'>();
    for (const entry of entries) {
      if (entry.kind !== 'marker' || !entry.marker) continue;
      const before = [...moneyEntries].reverse().find((money) => money.index < entry.index);
      const target = before ?? moneyEntries.find((money) => money.index > entry.index);
      if (target) markerByMoneyIndex.set(target.index, entry.marker);
    }

    const useBalance = options.hasBalance && moneyEntries.length >= 2;
    const balanceEntry = useBalance ? moneyEntries[moneyEntries.length - 1]! : null;
    const amountEntry = useBalance ? moneyEntries[moneyEntries.length - 2]! : moneyEntries[moneyEntries.length - 1]!;

    const amountToken = amountEntry.money!;
    if (amountToken.minor === 0) return;
    const balanceValue = balanceEntry
      ? balanceEntry.money!.explicit === 'debit'
        ? -balanceEntry.money!.minor
        : balanceEntry.money!.minor
      : null;
    const attachedMarker = markerByMoneyIndex.get(amountEntry.index) ?? null;
    const explicit = amountToken.explicit ?? attachedMarker;

    let direction: 'debit' | 'credit' | null = explicit;
    let directionSource: PdfParsedRow['directionSource'] = 'explicit';
    if (!direction) {
      if (balanceValue !== null && prevBalance !== null) {
        const delta = balanceValue - prevBalance;
        if (delta < 0) direction = 'debit';
        else if (delta > 0) direction = 'credit';
        directionSource = 'balance';
        if (direction && Math.abs(Math.abs(delta) - amountToken.minor) > 1) {
          warnings.push(
            `Line ${block.line}: balance moved by ${formatMinorForWarning(delta)} but the row amount is ${formatMinorForWarning(amountToken.minor)}.`,
          );
        }
      } else {
        direction = 'debit';
        directionSource = 'default';
        directionFallbacks += 1;
      }
    }

    const resolvedDirection: 'debit' | 'credit' = direction ?? 'debit';
    const signedAmount = resolvedDirection === 'debit' ? -amountToken.minor : amountToken.minor;
    const description = descriptionParts.join(' ').replace(/\s+/g, ' ').trim() || 'Statement row';

    rows.push({
      line: block.line,
      date: block.date,
      amount: signedAmount,
      description,
      raw: block.rawLines.join(' ').replace(/\s+/g, ' ').trim(),
      direction: resolvedDirection,
      balance: balanceValue,
      directionSource,
    });

    if (balanceValue !== null) prevBalance = balanceValue;
  };

  let pending: TransactionBlock | null = null;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const raw = lines[lineIndex] ?? '';
    const line = cleanedLines[lineIndex]!;
    if (!line) continue;
    const tokens = tokenizePdfLine(raw);
    if (tokens.length === 0) continue;

    // Summary rows carry balances/totals, not transactions — even when a date
    // precedes them in some bank layouts.
    if (isOpeningClosingLine(line)) {
      if (pending) flushBlock(pending);
      pending = null;
      continue;
    }

    const dated = isBlockBoundary(line) ? null : matchDatedStart(tokens, options.dateOrder);
    if (dated) {
      if (pending) flushBlock(pending);
      pending = {
        line: lineIndex + 1,
        date: dated.iso,
        lines: [{ tokens, consumed: dated.consumed }],
        rawLines: [line],
      };
      continue;
    }

    if (pending && !isBlockBoundary(line)) {
      pending.lines.push({ tokens, consumed: 0 });
      pending.rawLines.push(line);
      continue;
    }

    if (pending) flushBlock(pending);
    pending = null;
  }
  if (pending) flushBlock(pending);

  if (directionFallbacks > 0) {
    warnings.push(
      `${directionFallbacks} row${directionFallbacks === 1 ? '' : 's'} had no debit/credit hint — saved as expenses. Check them in review.`,
    );
  }
  if (rows.length === 0) {
    warnings.push('No transaction rows were recognised. Try re-uploading a text-based statement PDF.');
  }

  const lastRowDate = rows.length > 0 ? rows.reduce((max, row) => (row.date > max ? row.date : max), rows[0]!.date) : null;
  const closingAsOf = period.end ?? lastRowDate;

  return {
    rows,
    warnings,
    header: header?.line ?? null,
    facts: {
      periodStart: period.start,
      periodEnd: period.end,
      closingBalance,
      closingAsOf: closingBalance !== null ? closingAsOf : null,
      openingBalance,
      currency,
    },
  };
}

/* ------------------------------ Record mapping ----------------------------- */

export const PDF_MAPPING_KEYS = ['date', 'amount', 'merchant', 'description'] as const;

export interface PdfRawRecord {
  date: string;
  amount: string;
  merchant: string;
  description: string;
}

/** Turns parsed rows into raw records for the shared import pipeline. */
export function pdfRowsToRecords(rows: PdfParsedRow[]): PdfRawRecord[] {
  return rows.map((row) => ({
    date: row.date,
    amount: (row.amount / 100).toFixed(2),
    merchant: row.description,
    description: row.description,
  }));
}

export interface PdfStatementMetadata {
  format: 'pdf';
  fileName: string | null;
  institution: null;
  bankId: null;
  accountNumber: null;
  accountType: null;
  currency: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  closingBalance: number | null;
  closingAsOf: string | null;
  availableBalance: null;
  netMovement: number | null;
  transactionCount: number;
}

/** Statement facts persisted on the batch for reconciliation. */
export function statementMetaFromPdf(result: PdfParseResult, fileName?: string | null): PdfStatementMetadata {
  const netMovement = result.rows.reduce((sum, row) => sum + row.amount, 0);
  return {
    format: 'pdf',
    fileName: fileName?.trim() || null,
    institution: null,
    bankId: null,
    accountNumber: null,
    accountType: null,
    currency: result.facts.currency,
    periodStart:
      result.facts.periodStart ??
      (result.rows.length > 0 ? result.rows.reduce((min, row) => (row.date < min ? row.date : min), result.rows[0]!.date) : null),
    periodEnd: result.facts.periodEnd ?? result.facts.closingAsOf,
    closingBalance: result.facts.closingBalance,
    closingAsOf: result.facts.closingAsOf,
    availableBalance: null,
    netMovement: result.rows.length > 0 ? netMovement : null,
    transactionCount: result.rows.length,
  };
}

/** Human date range helper for tests/UI; `toISODate` is re-exported for callers. */
export function pdfToday(): string {
  return toISODate(new Date());
}
