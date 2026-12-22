import { describe, expect, it } from 'vitest';

import { normalizeRecords, validateDrafts, type ImportMapping } from '@/services/import/pipeline';
import {
  detectPdfLayout,
  findMatchingTemplate,
  parsePdfDateToken,
  parsePdfMoneyToken,
  parsePdfStatement,
  pdfHeaderSignature,
  pdfRowsToRecords,
  statementMetaFromPdf,
  upsertPdfTemplate,
} from '@/utils/pdf-statement';

const HDFC_LINES = [
  'HDFC Bank',
  'Savings Account Statement',
  'Statement Period: 01/10/2026 to 31/10/2026',
  'Account No: XXXXXX7890',
  'Opening Balance 1,25,000.00',
  'Date Narration Chq./Ref.No. Withdrawal Amt. Deposit Amt. Closing Balance',
  '01/10/2026 UPI-SWIGGY-BANDRA UTR123456 1,249.00 1,23,751.00',
  '02/10/2026 SALARY ACME PAYROLL 45,000.00 1,68,751.00',
  '03/10/2026 ATM CASH WDL 2,000.00 1,66,751.00',
  '04/10/2026 UPI-RAMESH-KUMAR 500.00 1,66,251.00',
  'Closing Balance 1,66,751.00',
  'This is a computer generated statement',
];

const SIGNED_LINES = [
  'ACME Credit Card',
  'Statement period 01-11-2026 to 30-11-2026',
  'Date Description Amount Balance',
  '03/11/2026 NETFLIX SUBSCRIPTION -649.00 12,000.00',
  '05/11/2026 PAYMENT RECEIVED +5,000.00 17,000.00',
  '07/11/2026 AMAZON REFUND (499.00) 16,501.00',
];

describe('PDF line tokens', () => {
  it('parses common statement date formats with a selectable day/month order', () => {
    expect(parsePdfDateToken('01/10/2026', 'dmy')).toBe('2026-10-01');
    expect(parsePdfDateToken('01/10/2026', 'mdy')).toBe('2026-01-10');
    expect(parsePdfDateToken('2026-10-01')).toBe('2026-10-01');
    expect(parsePdfDateToken('01-Oct-2026')).toBe('2026-10-01');
    expect(parsePdfDateToken('01 Oct 2026')).toBe('2026-10-01');
    expect(parsePdfDateToken('Oct 01, 2026')).toBe('2026-10-01');
    expect(parsePdfDateToken('31/02/2026')).toBeNull();
    expect(parsePdfDateToken('not-a-date')).toBeNull();
  });

  it('parses money tokens with currency, parentheses, signs and Dr/Cr markers', () => {
    expect(parsePdfMoneyToken('1,249.00')).toEqual({ minor: 124900, explicit: null });
    expect(parsePdfMoneyToken('(1,249.00)')).toEqual({ minor: 124900, explicit: 'debit' });
    expect(parsePdfMoneyToken('-1,249.00')).toEqual({ minor: 124900, explicit: 'debit' });
    expect(parsePdfMoneyToken('+45,000.00')).toEqual({ minor: 4500000, explicit: 'credit' });
    expect(parsePdfMoneyToken('₹1,249.00Dr')).toEqual({ minor: 124900, explicit: 'debit' });
    expect(parsePdfMoneyToken('45,000.00 CR')).toEqual({ minor: 4500000, explicit: 'credit' });
    expect(parsePdfMoneyToken('1234567890')).toBeNull();
    expect(parsePdfMoneyToken('UPI-SWIGGY')).toBeNull();
  });
});

describe('PDF statement parsing', () => {
  it('detects the debit/credit/balance layout and header signature', () => {
    const layout = detectPdfLayout(HDFC_LINES);
    expect(layout.amountStyle).toBe('debit-credit');
    expect(layout.hasBalance).toBe(true);
    expect(layout.dateOrder).toBe('dmy');
    expect(layout.header).toContain('Withdrawal');
    expect(layout.columns).toEqual(['Date', 'Description', 'Reference', 'Withdrawal', 'Deposit', 'Balance']);
    expect(layout.suggestedName).toBe('HDFC Bank');

    // A different month with the same header produces the same signature.
    const nextMonth = HDFC_LINES.map((line) => line.replace(/01\/10\/2026/g, '01/11/2026').replace(/31\/10\/2026/g, '30\/11\/2026'));
    expect(pdfHeaderSignature(nextMonth)).toBe(layout.signature);
  });

  it('parses bank statement rows using the running balance for direction', () => {
    const layout = detectPdfLayout(HDFC_LINES);
    const result = parsePdfStatement(HDFC_LINES, layout);
    expect(result.warnings).toEqual([]);
    expect(result.rows).toHaveLength(4);
    expect(result.rows[0]).toMatchObject({
      date: '2026-10-01',
      amount: -124900,
      direction: 'debit',
      directionSource: 'balance',
      balance: 12375100,
      description: 'UPI-SWIGGY-BANDRA UTR123456',
    });
    expect(result.rows[1]).toMatchObject({
      date: '2026-10-02',
      amount: 4500000,
      direction: 'credit',
      directionSource: 'balance',
      balance: 16875100,
      description: 'SALARY ACME PAYROLL',
    });
    expect(result.rows[2]).toMatchObject({ date: '2026-10-03', amount: -200000, description: 'ATM CASH WDL' });
    expect(result.rows[3]).toMatchObject({ date: '2026-10-04', amount: -50000, description: 'UPI-RAMESH-KUMAR' });

    expect(result.facts).toMatchObject({
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      openingBalance: 12500000,
      closingBalance: 16675100,
      closingAsOf: '2026-10-31',
      currency: null,
    });

    const meta = statementMetaFromPdf(result, 'hdfc-oct.pdf');
    expect(meta).toMatchObject({
      format: 'pdf',
      fileName: 'hdfc-oct.pdf',
      currency: null,
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      closingBalance: 16675100,
      closingAsOf: '2026-10-31',
      transactionCount: 4,
      netMovement: -124900 + 4500000 - 200000 - 50000,
    });
    expect(meta.accountNumber).toBeNull();
  });

  it('parses signed amount columns with explicit markers and parentheses', () => {
    const layout = detectPdfLayout(SIGNED_LINES);
    expect(layout.amountStyle).toBe('signed');
    expect(layout.hasBalance).toBe(true);
    const result = parsePdfStatement(SIGNED_LINES, { ...layout, dateOrder: 'dmy' });
    expect(result.rows).toHaveLength(3);
    expect(result.rows[0]).toMatchObject({ amount: -64900, direction: 'debit', directionSource: 'explicit', description: 'NETFLIX SUBSCRIPTION' });
    expect(result.rows[1]).toMatchObject({ amount: 500000, direction: 'credit', directionSource: 'explicit', description: 'PAYMENT RECEIVED' });
    expect(result.rows[2]).toMatchObject({ amount: -49900, direction: 'debit', directionSource: 'explicit', description: 'AMAZON REFUND' });
    expect(result.facts.closingBalance).toBeNull();
  });

  it('handles amounts without a balance column and no explicit markers honestly', () => {
    const lines = [
      'My Bank',
      'Date Description Amount',
      '01/10/2026 SWIGGY ORDER 1,249.00',
      '02/10/2026 SALARY CREDIT 45,000.00',
    ];
    const result = parsePdfStatement(lines, { dateOrder: 'dmy', amountStyle: 'signed', hasBalance: false });
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ amount: -124900, direction: 'debit', directionSource: 'default' });
    expect(result.rows[1]).toMatchObject({ amount: -4500000, direction: 'debit', directionSource: 'default' });
    expect(result.warnings.join(' ')).toMatch(/no debit\/credit hint/i);
  });

  it('appends wrapped narration lines to the transaction above them', () => {
    const lines = [
      'HDFC Bank',
      'Date Narration Withdrawal Amt. Deposit Amt. Closing Balance',
      '01/10/2026 UPI-SWIGGY-BANDRA 1,249.00 1,23,751.00',
      'REF UTR123456 BANDRA WEST',
      '02/10/2026 SALARY ACME PAYROLL 45,000.00 1,68,751.00',
      'Closing Balance 1,68,751.00',
    ];
    const result = parsePdfStatement(lines, { dateOrder: 'dmy', amountStyle: 'debit-credit', hasBalance: true });
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]!.description).toBe('UPI-SWIGGY-BANDRA REF UTR123456 BANDRA WEST');
    expect(result.rows[1]!.description).toBe('SALARY ACME PAYROLL');
  });

  it('respects month-first dates when the layout says so', () => {
    const lines = ['US Bank', 'Date Description Amount Balance', '10/01/2026 COFFEE SHOP -5.50 1,000.00', '10/02/2026 PAYROLL +2,000.00 3,000.00'];
    const result = parsePdfStatement(lines, { dateOrder: 'mdy', amountStyle: 'signed', hasBalance: true });
    expect(result.rows.map((row) => row.date)).toEqual(['2026-10-01', '2026-10-02']);
  });

  it('feeds the shared import normalizer and validates as clean drafts', () => {
    const layout = detectPdfLayout(HDFC_LINES);
    const result = parsePdfStatement(HDFC_LINES, layout);
    const records = pdfRowsToRecords(result.rows);
    const mapping: ImportMapping = { date: 'date', amount: 'amount', merchant: 'merchant', description: 'description', positiveIsIncome: true };
    const drafts = validateDrafts(normalizeRecords(records as unknown as Record<string, string>[], mapping));
    expect(drafts).toHaveLength(4);
    expect(drafts.every((draft) => draft.errors.length === 0)).toBe(true);
    expect(drafts[0]).toMatchObject({ date: '2026-10-01', amount: -124900, type: 'expense', merchant: 'UPI-SWIGGY-BANDRA UTR123456' });
    expect(drafts[1]).toMatchObject({ date: '2026-10-02', amount: 4500000, type: 'income', merchant: 'SALARY ACME PAYROLL' });
  });

  it('warns honestly when no rows are recognised', () => {
    const result = parsePdfStatement(['Some bank', 'No transactions here at all'], { dateOrder: 'dmy', amountStyle: 'signed', hasBalance: true });
    expect(result.rows).toHaveLength(0);
    expect(result.warnings.join(' ')).toMatch(/No transaction rows/i);
  });
});

describe('PDF statement layout templates', () => {
  it('creates, reuses and matches templates by header signature', () => {
    const layout = detectPdfLayout(HDFC_LINES);
    const options = { dateOrder: layout.dateOrder, amountStyle: layout.amountStyle, hasBalance: layout.hasBalance };
    const first = upsertPdfTemplate([], {
      name: 'HDFC Bank',
      signature: layout.signature,
      header: layout.header,
      options,
      now: 1000,
    });
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ name: 'HDFC Bank', useCount: 1, createdAt: 1000, lastUsedAt: 1000 });
    expect(findMatchingTemplate(first, layout.signature)?.name).toBe('HDFC Bank');
    expect(findMatchingTemplate(first, 'other-signature')).toBeNull();
    expect(findMatchingTemplate(first, 'pdf-statement')).toBeNull();

    const second = upsertPdfTemplate(first, {
      name: 'HDFC Savings',
      signature: layout.signature,
      options: { ...options, dateOrder: 'dmy' },
      now: 2000,
    });
    expect(second).toHaveLength(1);
    expect(second[0]).toMatchObject({ id: first[0]!.id, name: 'HDFC Savings', useCount: 2, createdAt: 1000, lastUsedAt: 2000 });
  });
});
