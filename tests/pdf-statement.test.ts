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

// Layout with a leading serial-number column and month-name dates, synthetic data.
const SERIAL_MONTH_LINES = [
  'National Bank',
  'Statement of Account',
  'Statement Period: 01 Dec 2026 to 31 Dec 2026',
  'Date Description Chq./Ref. No. Withdrawal (Dr.) Deposit (Cr.) Balance',
  '# Date Description Chq./Ref. No. Withdrawal (Dr.) Deposit (Cr.) Balance',
  '- - Opening Balance - - 40,000.00',
  '1 01 Dec 2026 UPI/SYNTHETIC CAFE PAY/REF/011226 501122334455 450.00 39,550.00',
  '2 01 Dec 2026 NEFT/SYNTHETIC PAYROLL IN/778899 700112233445 20,000.00 59,550.00',
  '3 02 Dec 2026 CARD/SYNTHETIC BOOKS STORE 700223344556 1,250.00 58,300.00',
  'BRANCH/021226/10:15',
  '4 03 Dec 2026 REF-SYNTHETIC SHOP/AIRP/778899/Pay 991122334455 99.00 58,399.00',
  'Via Ra',
  'Closing Balance 58,399.00',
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

  it('parses rows that start with a serial-number column and month-name dates', () => {
    const layout = detectPdfLayout(SERIAL_MONTH_LINES);
    expect(layout.amountStyle).toBe('debit-credit');
    expect(layout.hasBalance).toBe(true);
    expect(layout.header).toContain('Withdrawal (Dr.)');

    const result = parsePdfStatement(SERIAL_MONTH_LINES, {
      dateOrder: layout.dateOrder,
      amountStyle: layout.amountStyle,
      hasBalance: layout.hasBalance,
    });
    expect(result.warnings).toEqual([]);
    expect(result.rows).toHaveLength(4);
    expect(result.rows.map((row) => row.amount)).toEqual([-45000, 2000000, -125000, 9900]);
    expect(result.rows.map((row) => row.date)).toEqual(['2026-12-01', '2026-12-01', '2026-12-02', '2026-12-03']);
    expect(result.rows[0]).toMatchObject({
      direction: 'debit',
      directionSource: 'balance',
      description: 'UPI/SYNTHETIC CAFE PAY/REF/011226 501122334455',
    });
    expect(result.rows[1]).toMatchObject({ direction: 'credit', balance: 5955000 });
    // Wrapped narration lines (no date, no money) are folded into the row above.
    expect(result.rows[2]!.description).toBe('CARD/SYNTHETIC BOOKS STORE 700223344556 BRANCH/021226/10:15');
    expect(result.rows[3]!.description).toContain('Via Ra');
    expect(result.rows[3]!.direction).toBe('credit');
    expect(result.facts).toMatchObject({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      openingBalance: 4000000,
      closingBalance: 5839900,
    });
  });

  it('auto-detects month-first dates and a signed/balance layout on other banks', () => {
    const lines = [
      'US Bank',
      'Checking Account Statement',
      'Statement Period: 11/01/2026 to 11/30/2026',
      'Date Description Withdrawal Deposit Balance',
      '12/25/2026 COFFEE SHOP 5.50 1,000.00',
      '12/26/2026 PAYROLL 2,500.00 3,500.00',
    ];
    const layout = detectPdfLayout(lines);
    expect(layout.dateOrder).toBe('mdy');
    expect(layout.amountStyle).toBe('debit-credit');
    expect(layout.hasBalance).toBe(true);
    const result = parsePdfStatement(lines, layout);
    expect(result.rows.map((row) => row.date)).toEqual(['2026-12-25', '2026-12-26']);
    expect(result.rows.map((row) => row.amount)).toEqual([-550, 250000]);
    expect(result.rows[1]).toMatchObject({ direction: 'credit', directionSource: 'balance' });
    expect(result.warnings.join(' ')).toMatch(/no debit\/credit hint/i);
  });

  it('assembles transactions whose amount/balance landed on a continuation line', () => {
    const lines = [
      'Another Bank',
      'Statement Period: 01/10/2026 to 31/10/2026',
      'Date Description Amount Balance',
      '01/10/2026 UPI-SYNTHETIC MERCHANT REF 998877',
      '1,212.04 88,787.96',
      '02/10/2026 SALARY SYNTHETIC 20,000.00 1,08,787.96',
    ];
    const result = parsePdfStatement(lines, { dateOrder: 'dmy', amountStyle: 'signed', hasBalance: true });
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      date: '2026-10-01',
      amount: -121204,
      description: 'UPI-SYNTHETIC MERCHANT REF 998877',
      balance: 8878796,
    });
    expect(result.rows[1]).toMatchObject({ amount: 2000000, direction: 'credit', directionSource: 'balance' });
  });

  it('skips dated opening/closing balance rows and keeps the balance facts accurate', () => {
    const lines = [
      'Some Bank',
      'Statement Period: 01/10/2026 to 31/10/2026',
      'Date Description Amount Balance',
      '01/10/2026 Opening Balance 50,000.00',
      '02/10/2026 UPI-SYNTHETIC SHOP 1,250.00 48,750.00',
      '03/10/2026 SALARY SYNTHETIC 25,000.00 73,750.00',
      '31/10/2026 Closing Balance 73,750.00',
    ];
    const result = parsePdfStatement(lines, { dateOrder: 'dmy', amountStyle: 'signed', hasBalance: true });
    expect(result.rows).toHaveLength(2);
    expect(result.rows.map((row) => row.amount)).toEqual([-125000, 2500000]);
    expect(result.rows.map((row) => row.directionSource)).toEqual(['balance', 'balance']);
    expect(result.facts).toMatchObject({ openingBalance: 5000000, closingBalance: 7375000 });
  });

  it('keeps the saved-layout signature stable across months, addresses and weekday wording', () => {
    const january = [
      'HDFC Bank',
      'Customer Name: SYNTHETIC USER',
      'Flat 1, Synthetic Residency, Bengaluru',
      'Statement Period: 01 Jan 2027 to 31 Jan 2027',
      'Date Narration Chq./Ref.No. Withdrawal Amt. Deposit Amt. Closing Balance',
      '01/01/2027 UPI-SYNTHETIC 100.00 9,900.00',
    ];
    const february = [
      'HDFC Bank',
      'Customer Name: SYNTHETIC USER',
      'Flat 1, Synthetic Residency, Bengaluru',
      'Statement Period: 01 Feb 2027 to 28 Feb 2027',
      'Date Narration Chq./Ref.No. Withdrawal Amt. Deposit Amt. Closing Balance',
      '01/02/2027 UPI-SYNTHETIC 200.00 9,800.00',
    ];
    expect(pdfHeaderSignature(january)).toBe(pdfHeaderSignature(february));
    expect(pdfHeaderSignature(january)).toBe(pdfHeaderSignature(HDFC_LINES));
    expect(pdfHeaderSignature(january)).not.toBe(pdfHeaderSignature(SIGNED_LINES));
    expect(findMatchingTemplate([], pdfHeaderSignature(january))).toBeNull();
    // Missing header/brand text never becomes a reusable auto-match signature.
    expect(pdfHeaderSignature(['Some text with no table'])).toMatch(/^pdf-statement#/);
  });

  it('parses month-name date separators and compact dates', () => {
    expect(parsePdfDateToken('01/DEC/2026')).toBe('2026-12-01');
    expect(parsePdfDateToken('01Dec2026')).toBe('2026-12-01');
    expect(parsePdfDateToken('Dec. 01, 2026')).toBe('2026-12-01');
    expect(parsePdfMoneyToken('1,212.04Dr.')).toEqual({ minor: 121204, explicit: 'debit' });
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
