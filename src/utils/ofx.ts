import { parseMoney } from '@/utils/money';

/**
 * OFX / QFX statement parser (pure, no dependencies).
 *
 * Handles both OFX 1.x SGML (unclosed leaf tags under the header block) and
 * OFX 2.x XML, bank statements (`<STMTRS>`) and credit-card statements
 * (`<CCSTMTRS>`). It extracts the account identity, statement period, closing
 * balance and every `<STMTTRN>` as a raw row for the shared import pipeline
 * (normalize → validate → dedupe → stage → review) — this module never touches
 * the ledger or any storage.
 *
 * Investment/brokerage statements (`<INVSTMTRS>`) are honestly rejected for
 * now instead of silently importing nothing.
 */

export interface OfxTransaction {
  fitId: string | null;
  type: string | null;
  /** ISO YYYY-MM-DD, or null when DTPOSTED is missing/unreadable (row is then flagged invalid by the pipeline). */
  date: string | null;
  postedAt: string | null;
  /** Signed integer minor units; negative = money out. */
  amount: number | null;
  rawAmount: string | null;
  name: string | null;
  memo: string | null;
  checkNumber: string | null;
  reference: string | null;
}

export interface OfxStatement {
  format: 'ofx' | 'qfx';
  version: '1.x' | '2.x';
  institution: string | null;
  bankId: string | null;
  accountId: string | null;
  accountType: string | null;
  currency: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  closingBalance: number | null;
  closingAsOf: string | null;
  availableBalance: number | null;
  /** Sum of all parsed transaction amounts (null when no readable amounts). */
  netMovement: number | null;
  transactions: OfxTransaction[];
}

export type OfxParseResult = { ok: true; statement: OfxStatement } | { ok: false; error: string };

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => {
      const point = Number(code);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => {
      const point = Number.parseInt(code, 16);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    });
}

/** Extracts the first `<TAG>` leaf value (works for SGML unclosed and XML closed tags). */
function pick(block: string, tag: string): string | null {
  const match = new RegExp(`<${tag}>([^<]*)`, 'i').exec(block);
  if (!match) return null;
  const value = decodeEntities(match[1]!.trim());
  return value.length > 0 ? value : null;
}

/** Extracts the inner content of the first `<TAG>…</TAG>` pair (or to end if unclosed). */
function blockOf(text: string, tag: string): string | null {
  const open = new RegExp(`<${tag}>`, 'i').exec(text);
  if (!open) return null;
  const rest = text.slice(open.index + open[0].length);
  const close = new RegExp(`</${tag}>`, 'i').exec(rest);
  return close ? rest.slice(0, close.index) : rest;
}

/** Parses an OFX date (YYYYMMDD[HHMMSS[.XXX]][[±h:TZ]]) into an ISO day. */
export function parseOfxDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4})(\d{2})(\d{2})/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return iso;
}

function parseAmount(value: string | null): number | null {
  if (!value) return null;
  return parseMoney(value);
}

function parseTransaction(block: string): OfxTransaction {
  const postedAt = pick(block, 'DTPOSTED');
  const rawAmount = pick(block, 'TRNAMT');
  const fitId = pick(block, 'FITID');
  const checkNumber = pick(block, 'CHECKNUM');
  const refNum = pick(block, 'REFNUM');
  const name = pick(block, 'NAME');
  const memo = pick(block, 'MEMO');
  return {
    fitId,
    type: pick(block, 'TRNTYPE'),
    date: parseOfxDate(postedAt),
    postedAt,
    amount: parseAmount(rawAmount),
    rawAmount,
    name,
    memo,
    checkNumber,
    reference: fitId ?? refNum ?? checkNumber,
  };
}

export function parseOfx(text: string, fileName?: string | null): OfxParseResult {
  const cleaned = (text ?? '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) return { ok: false, error: 'That file is empty.' };

  const upper = cleaned.toUpperCase();
  const looksOfx =
    upper.includes('OFXHEADER') ||
    upper.includes('<OFX>') ||
    upper.includes('<STMTTRN>') ||
    upper.includes('<STMTRS>') ||
    upper.includes('<CCSTMTRS>');
  if (!looksOfx) {
    return { ok: false, error: 'This file is not an OFX or QFX statement.' };
  }

  const format: OfxStatement['format'] =
    /\.qfx$/i.test(fileName ?? '') || upper.includes('<QFX>') ? 'qfx' : 'ofx';
  const version: OfxStatement['version'] = upper.includes('<?XML') || /<OFX\s+[^>]*=/i.test(cleaned) ? '2.x' : '1.x';

  // Isolate the statement response that contains the transactions.
  const bank = blockOf(cleaned, 'STMTRS');
  const card = blockOf(cleaned, 'CCSTMTRS');
  let statementBlock: string | null = null;
  for (const candidate of [bank, card]) {
    if (candidate && /<STMTTRN>/i.test(candidate)) {
      statementBlock = candidate;
      break;
    }
  }
  if (!statementBlock) statementBlock = bank ?? card;

  if (!statementBlock) {
    if (/<INVSTMTRS>/i.test(cleaned) || /<INVSTMTMSGSRSV1>/i.test(cleaned)) {
      return {
        ok: false,
        error: 'Investment OFX statements aren’t supported yet. Export a CSV from your broker instead.',
      };
    }
    return { ok: false, error: 'No bank or credit-card statement was found in this OFX file.' };
  }

  const isCard = statementBlock === card && card !== bank;
  const accountBlock = blockOf(statementBlock, isCard ? 'CCACCTFROM' : 'BANKACCTFROM') ?? statementBlock;
  const signon = blockOf(cleaned, 'SIGNONMSGSRSV1') ?? cleaned;
  const institutionBlock = blockOf(signon, 'FI') ?? '';
  const organization = pick(institutionBlock, 'ORG') ?? pick(signon, 'ORG') ?? pick(institutionBlock, 'FID');

  const transactionList = blockOf(statementBlock, 'BANKTRANLIST') ?? statementBlock;
  const ledgerBlock = blockOf(statementBlock, 'LEDGERBAL') ?? '';
  const availableBlock = blockOf(statementBlock, 'AVAILBAL') ?? '';

  const transactionBlocks = Array.from(statementBlock.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)).map(
    (match) => match[1] ?? '',
  );
  const transactions = transactionBlocks.map(parseTransaction);

  const parsedAmounts = transactions.map((entry) => entry.amount).filter((amount): amount is number => amount !== null);
  const netMovement =
    parsedAmounts.length > 0
      ? parsedAmounts.reduce((sum, amount) => sum + amount, 0)
      : null;

  return {
    ok: true,
    statement: {
      format,
      version,
      institution: organization,
      bankId: pick(accountBlock, 'BANKID') ?? pick(accountBlock, 'ACCTKEY'),
      accountId: pick(accountBlock, 'ACCTID'),
      accountType: isCard ? 'CREDITCARD' : pick(accountBlock, 'ACCTTYPE'),
      currency: pick(statementBlock, 'CURDEF'),
      periodStart: parseOfxDate(pick(transactionList, 'DTSTART')),
      periodEnd: parseOfxDate(pick(transactionList, 'DTEND')),
      closingBalance: parseAmount(pick(ledgerBlock, 'BALAMT')),
      closingAsOf: parseOfxDate(pick(ledgerBlock, 'DTASOF')),
      availableBalance: parseAmount(pick(availableBlock, 'BALAMT')),
      netMovement,
      transactions,
    },
  };
}

/** Pipeline mapping for the raw records produced by `ofxRawRecords`. */
export const OFX_MAPPING = {
  date: 'date',
  amount: 'amount',
  merchant: 'merchant',
  description: 'description',
  reference: 'reference',
  positiveIsIncome: true,
} as const;

/**
 * Converts a parsed OFX statement into raw pipeline rows (plain string maps)
 * so the normalizer/validator/dedupe stages treat OFX exactly like CSV.
 */
export function ofxRawRecords(statement: OfxStatement): Record<string, string | undefined>[] {
  return statement.transactions.map((entry) => {
    const merchant = entry.name ?? entry.memo ?? '';
    const description = entry.name && entry.memo && entry.memo.toLowerCase() !== entry.name.toLowerCase() ? entry.memo : '';
    return {
      date: entry.date ?? '',
      amount: entry.rawAmount ?? '',
      merchant,
      description,
      reference: entry.reference ?? '',
    };
  });
}

/** Statement facts persisted on the staged batch for reconciliation. */
export interface StatementMeta {
  format: 'ofx' | 'qfx' | 'csv' | 'json' | 'pdf';
  fileName?: string | null;
  institution?: string | null;
  bankId?: string | null;
  accountNumber?: string | null;
  accountType?: string | null;
  currency?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  closingBalance?: number | null;
  closingAsOf?: string | null;
  availableBalance?: number | null;
  netMovement?: number | null;
  transactionCount?: number | null;
}

export function statementMetaFromOfx(statement: OfxStatement, fileName?: string | null): StatementMeta {
  return {
    format: statement.format,
    fileName: fileName ?? null,
    institution: statement.institution,
    bankId: statement.bankId,
    accountNumber: statement.accountId,
    accountType: statement.accountType,
    currency: statement.currency,
    periodStart: statement.periodStart,
    periodEnd: statement.periodEnd,
    closingBalance: statement.closingBalance,
    closingAsOf: statement.closingAsOf,
    availableBalance: statement.availableBalance,
    netMovement: statement.netMovement,
    transactionCount: statement.transactions.length,
  };
}

/** Hides all but the last four characters of a statement account number. */
export function maskAccountNumber(accountId: string | null | undefined): string | null {
  if (!accountId) return null;
  const trimmed = accountId.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 4) return `••••${trimmed}`;
  return `••••${trimmed.slice(-4)}`;
}
