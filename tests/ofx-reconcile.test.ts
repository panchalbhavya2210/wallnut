import { describe, expect, it } from 'vitest';

import { normalizeRecords, validateDrafts, type ImportMapping } from '@/services/import/pipeline';
import {
  OFX_MAPPING,
  maskAccountNumber,
  ofxRawRecords,
  parseOfx,
  parseOfxDate,
  statementMetaFromOfx,
} from '@/utils/ofx';
import { isReconciliationAvailable, reconcileImport } from '@/utils/reconcile';

const SGML_OFX = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<SIGNONMSGSRSV1>
<SONRS>
<STATUS><CODE>0<SEVERITY>INFO</STATUS>
<DTSERVER>20261101120000
<LANGUAGE>ENG
<FI><ORG>HDFC Bank<FID>501</FI>
</SONRS>
</SIGNONMSGSRSV1>
<BANKMSGSRSV1>
<STMTTRNRS>
<TRNUID>1001
<STATUS><CODE>0<SEVERITY>INFO</STATUS>
<STMTRS>
<CURDEF>INR
<BANKACCTFROM>
<BANKID>HDFC0001234
<ACCTID>1234567890
<ACCTTYPE>SAVINGS
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20261001000000
<DTEND>20261031235959
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261003120000
<TRNAMT>-1249.00
<FITID>HDFC-0001
<NAME>SWIGGY
<MEMO>SWIGGY BANGALORE
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261005103000[+5:30]
<TRNAMT>45000.00
<FITID>HDFC-0002
<CHECKNUM>001122
<NAME>ACME PAYROLL
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>125000.50
<DTASOF>20261031235959
</LEDGERBAL>
<AVAILBAL>
<BALAMT>124500.50
<DTASOF>20261031235959
</AVAILBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

const XML_OFX = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="220" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX>
  <SIGNONMSGSRSV1>
    <SONRS>
      <STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>
      <LANGUAGE>ENG</LANGUAGE>
      <FI><ORG>HDFC Credit Cards</ORG><FID>501</FID></FI>
    </SONRS>
  </SIGNONMSGSRSV1>
  <CREDITCARDMSGSRSV1>
    <CCSTMTTRNRS>
      <TRNUID>2001</TRNUID>
      <CCSTMTRS>
        <CURDEF>USD</CURDEF>
        <CCACCTFROM>
          <ACCTID>XXXX-4321</ACCTID>
        </CCACCTFROM>
        <BANKTRANLIST>
          <DTSTART>20261101</DTSTART>
          <DTEND>20261130</DTEND>
          <STMTTRN>
            <TRNTYPE>DEBIT</TRNTYPE>
            <DTPOSTED>20261103120000.000[-5:EST]</DTPOSTED>
            <TRNAMT>-120.50</TRNAMT>
            <FITID>CC-1</FITID>
            <NAME>NETFLIX</NAME>
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>CREDIT</TRNTYPE>
            <DTPOSTED>20261121</DTPOSTED>
            <TRNAMT>50.00</TRNAMT>
            <FITID>CC-2</FITID>
            <NAME>REFUND</NAME>
            <MEMO>MISSED DELIVERY</MEMO>
          </STMTTRN>
        </BANKTRANLIST>
        <LEDGERBAL>
          <BALAMT>-70.50</BALAMT>
          <DTASOF>20261130</DTASOF>
        </LEDGERBAL>
      </CCSTMTRS>
    </CCSTMTTRNRS>
  </CREDITCARDMSGSRSV1>
</OFX>`;

describe('OFX / QFX parser', () => {
  it('parses OFX 1.x SGML bank statements (unclosed leaf tags)', () => {
    const result = parseOfx(SGML_OFX);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const s = result.statement;
    expect(s.format).toBe('ofx');
    expect(s.version).toBe('1.x');
    expect(s.institution).toBe('HDFC Bank');
    expect(s.bankId).toBe('HDFC0001234');
    expect(s.accountId).toBe('1234567890');
    expect(s.accountType).toBe('SAVINGS');
    expect(s.currency).toBe('INR');
    expect(s.periodStart).toBe('2026-10-01');
    expect(s.periodEnd).toBe('2026-10-31');
    expect(s.closingBalance).toBe(12500050);
    expect(s.closingAsOf).toBe('2026-10-31');
    expect(s.availableBalance).toBe(12450050);
    expect(s.transactions).toHaveLength(2);
    expect(s.netMovement).toBe(-124900 + 4500000);
    const [debit, credit] = s.transactions;
    expect(debit).toMatchObject({
      fitId: 'HDFC-0001',
      date: '2026-10-03',
      amount: -124900,
      name: 'SWIGGY',
      memo: 'SWIGGY BANGALORE',
      reference: 'HDFC-0001',
    });
    expect(credit).toMatchObject({
      fitId: 'HDFC-0002',
      date: '2026-10-05',
      amount: 4500000,
      name: 'ACME PAYROLL',
      reference: 'HDFC-0002',
    });
  });

  it('parses OFX 2.x XML credit-card statements', () => {
    const result = parseOfx(XML_OFX);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const s = result.statement;
    expect(s.version).toBe('2.x');
    expect(s.accountType).toBe('CREDITCARD');
    expect(s.accountId).toBe('XXXX-4321');
    expect(s.currency).toBe('USD');
    expect(s.institution).toBe('HDFC Credit Cards');
    expect(s.periodStart).toBe('2026-11-01');
    expect(s.periodEnd).toBe('2026-11-30');
    expect(s.closingBalance).toBe(-7050);
    expect(s.availableBalance).toBeNull();
    expect(s.transactions).toHaveLength(2);
    expect(s.transactions[0]).toMatchObject({ date: '2026-11-03', amount: -12050, name: 'NETFLIX' });
    expect(s.transactions[1]).toMatchObject({ date: '2026-11-21', amount: 5000, name: 'REFUND', memo: 'MISSED DELIVERY' });
    expect(s.netMovement).toBe(-12050 + 5000);
  });

  it('labels QFX files and masks account numbers for display', () => {
    const result = parseOfx(SGML_OFX, 'statement.QFX');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.statement.format).toBe('qfx');
    expect(maskAccountNumber(result.statement.accountId)).toBe('••••7890');
    expect(maskAccountNumber('42')).toBe('••••42');
    expect(maskAccountNumber(null)).toBeNull();
  });

  it('rejects non-OFX files, empty files and investment statements honestly', () => {
    expect(parseOfx('date,amount\n2026-10-01,-100')).toMatchObject({ ok: false });
    expect(parseOfx('')).toMatchObject({ ok: false });
    const investment = '<OFX><INVSTMTMSGSRSV1><INVSTMTTRNRS><INVSTMTRS><INVTRANLIST></INVTRANLIST></INVSTMTRS></INVSTMTTRNRS></INVSTMTMSGSRSV1></OFX>';
    const inv = parseOfx(investment);
    expect(inv.ok).toBe(false);
    if (!inv.ok) expect(inv.error).toMatch(/Investment OFX/);
    const noStatement = parseOfx('<OFX><SIGNONMSGSRSV1></SIGNONMSGSRSV1></OFX>');
    expect(noStatement.ok).toBe(false);
  });

  it('normalizes OFX dates and rejects impossible days', () => {
    expect(parseOfxDate('20261003120000')).toBe('2026-10-03');
    expect(parseOfxDate('20261005103000[+5:30]')).toBe('2026-10-05');
    expect(parseOfxDate('20260230120000')).toBeNull();
    expect(parseOfxDate('not-a-date')).toBeNull();
    expect(parseOfxDate(null)).toBeNull();
  });

  it('feeds the shared import normalizer through the OFX mapping', () => {
    const parsed = parseOfx(SGML_OFX);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const records = ofxRawRecords(parsed.statement);
    expect(records[0]).toMatchObject({
      date: '2026-10-03',
      amount: '-1249.00',
      merchant: 'SWIGGY',
      description: 'SWIGGY BANGALORE',
      reference: 'HDFC-0001',
    });
    expect(records[1]).toMatchObject({
      date: '2026-10-05',
      amount: '45000.00',
      merchant: 'ACME PAYROLL',
      description: '',
      reference: 'HDFC-0002',
    });
    const drafts = normalizeRecords(records, OFX_MAPPING as ImportMapping);
    expect(drafts[0]).toMatchObject({
      date: '2026-10-03',
      amount: -124900,
      type: 'expense',
      merchant: 'SWIGGY',
      description: 'SWIGGY BANGALORE',
      reference: 'HDFC-0001',
    });
    expect(drafts[1]).toMatchObject({
      date: '2026-10-05',
      amount: 4500000,
      type: 'income',
      merchant: 'ACME PAYROLL',
      description: null,
    });
    expect(validateDrafts(drafts).every((draft) => draft.errors.length === 0)).toBe(true);
  });

  it('flags unreadable OFX dates and amounts as invalid rows instead of dropping them', () => {
    const bad = parseOfx(`<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>INR</CURDEF>
      <BANKACCTFROM><BANKID>X</BANKID><ACCTID>1</ACCTID></BANKACCTFROM>
      <BANKTRANLIST><DTSTART>20261001</DTSTART><DTEND>20261031</DTEND>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261399</DTPOSTED><TRNAMT>-50.00</TRNAMT><FITID>A</FITID><NAME>BAD DATE</NAME></STMTTRN>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261010</DTPOSTED><TRNAMT></TRNAMT><FITID>B</FITID><NAME>BAD AMOUNT</NAME></STMTTRN>
      </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`);
    expect(bad.ok).toBe(true);
    if (!bad.ok) return;
    const drafts = validateDrafts(normalizeRecords(ofxRawRecords(bad.statement), OFX_MAPPING as ImportMapping));
    expect(drafts).toHaveLength(2);
    expect(drafts[0]!.errors.join(' ')).toMatch(/date/i);
    expect(drafts[1]!.errors.join(' ')).toMatch(/amount/i);
  });

  it('builds persisted statement metadata from a parsed statement', () => {
    const result = parseOfx(SGML_OFX);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const meta = statementMetaFromOfx(result.statement, 'hdfc-oct.ofx');
    expect(meta).toMatchObject({
      format: 'ofx',
      fileName: 'hdfc-oct.ofx',
      currency: 'INR',
      accountNumber: '1234567890',
      closingBalance: 12500050,
      closingAsOf: '2026-10-31',
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      netMovement: -124900 + 4500000,
      transactionCount: 2,
    });
  });
});

describe('statement reconciliation', () => {
  const ledger = {
    accountId: 'acc_1',
    accountName: 'HDFC Savings',
    currency: 'INR',
    closingBalance: 12500050,
    closingAsOf: '2026-10-31',
    movementInPeriod: -124900 + 4500000,
    ledgerCountInPeriod: 2,
  };

  it('reports matched only when closing and movement are exact', () => {
    const result = reconcileImport({
      statement: {
        currency: 'INR',
        periodStart: '2026-10-01',
        periodEnd: '2026-10-31',
        closingBalance: 12500050,
        closingAsOf: '2026-10-31',
        netMovement: -124900 + 4500000,
      },
      ledger,
    });
    expect(result.status).toBe('matched');
    expect(result.closingDiff).toBe(0);
    expect(result.movementDiff).toBe(0);
    expect(result.closingMatches).toBe(true);
    expect(result.movementMatches).toBe(true);
    expect(result.headline).toMatch(/Matches your ledger/);
  });

  it('counts pending drafts the user is about to confirm', () => {
    const result = reconcileImport({
      statement: { currency: 'INR', closingBalance: 12500050, netMovement: -124900 + 4500000 },
      // Without the staged rows the ledger is still short by the statement movement.
      ledger: { ...ledger, closingBalance: 12500050 + 124900, movementInPeriod: 4500000 },
      planned: { netMovement: -124900, movementInPeriod: -124900, count: 1 },
    });
    expect(result.status).toBe('matched');
    expect(result.expectedClosing).toBe(12500050);
    expect(result.expectedMovement).toBe(-124900 + 4500000);
    expect(result.plannedCount).toBe(1);
  });

  it('reports a difference when the statement closing is above/below the ledger after planned rows', () => {
    const above = reconcileImport({
      statement: { currency: 'INR', closingBalance: 13000000, netMovement: 500000 },
      ledger,
    });
    expect(above.status).toBe('difference');
    expect(above.closingDiff).toBe(13000000 - 12500050);
    expect(above.movementDiff).not.toBe(0);
    expect(above.headline).toMatch(/above/);
    expect(above.closingMatches).toBe(false);

    const below = reconcileImport({
      statement: { currency: 'INR', closingBalance: 12000000, netMovement: -124900 + 4500000 },
      ledger,
    });
    expect(below.status).toBe('difference');
    expect(below.closingDiff).toBe(12000000 - 12500050);
    expect(below.headline).toMatch(/below/);
  });

  it('is unavailable (never a fake match) for CSV files with no statement balance', () => {
    const result = reconcileImport({ statement: null, ledger });
    expect(result.status).toBe('unavailable');
    expect(result.closingDiff).toBeNull();
    expect(result.reason).toMatch(/statement balance/i);
    expect(isReconciliationAvailable(null)).toBe(false);
    expect(isReconciliationAvailable({})).toBe(false);
    expect(isReconciliationAvailable({ closingBalance: 0 })).toBe(true);
  });

  it('refuses to compare across currencies', () => {
    const result = reconcileImport({
      statement: { currency: 'USD', closingBalance: 12500050 },
      ledger,
    });
    expect(result.status).toBe('unavailable');
    expect(result.currencyMismatch).toBe(true);
    expect(result.reason).toMatch(/USD/);
    expect(result.reason).toMatch(/INR/);
  });

  it('compares movement when only a movement figure exists', () => {
    const result = reconcileImport({
      statement: { currency: 'INR', netMovement: -124900 + 4500000 },
      ledger,
    });
    expect(result.status).toBe('matched');
    expect(result.closingDiff).toBeNull();
    expect(result.movementDiff).toBe(0);
  });
});
