import React, { useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { resetDatabaseCaches, useQuery } from '@/hooks/useQuery';
import { PRIVACY_MASK, useMoney } from '@/hooks/useMoney';
import { useTheme } from '@/theme/theme';
import {
  Card,
  Divider,
  IconName,
  KeyValueRow,
  ListGroup,
  ListRow,
  ScreenHeader,
  ScrollScreen,
  SectionHeader,
} from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, SegmentedControl } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner } from '@/components/ui/feedback';
import { Section, StatusLabel, Field as InputField } from '@/components/ui/primitives';
import { BottomSheet, DatePickerSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import { ACCOUNT_TYPE_LABELS, listAccounts } from '@/services/accounts.service';
import { listCategories } from '@/services/categories.service';
import {
  OFX_MAPPING,
  PDF_MAPPING,
  autoDetectMapping,
  commitImport,
  parseOfx,
  previewCsv,
  previewOfx,
  previewPdfRows,
  statementMetaFromOfx,
  type ImportContext,
  type StatementMeta,
} from '@/services/import';
import { extractPdfLines } from '@/services/import/pdfText';
import { maskAccountNumber } from '@/utils/ofx';
import {
  detectPdfLayout,
  findMatchingTemplate,
  parsePdfStatement,
  statementMetaFromPdf,
  upsertPdfTemplate,
  type PdfDetectedLayout,
  type PdfParseOptions,
  type PdfParseResult,
  type PdfStatementTemplate,
} from '@/utils/pdf-statement';
import { listStagedImportBatches, stageImportPreview } from '@/services/import/staging.service';
import type { BackupFile, ExportOptions } from '@/services/import/export.service';
import type { ImportMapping, ImportPreview } from '@/services/import/pipeline';
import { clearAllData, isDatabaseEmpty, seedDemoData } from '@/services/seed.service';
import { saveAndShareFile } from '@/utils/files';
import { formatCount } from '@/utils/format';
import { addDays, formatDayMonth, fromISODate, getPeriodRange, toISODate } from '@/utils/date';

/**
 * Import, export, backup and restore — Preferences home and §06 Wizard for
 * the import steps. Every import runs through the shared pipeline:
 * raw → normalise → validate → duplicate-detect → stage → confirm.
 * A file never writes to the ledger from the mapping or preview step.
 */

type ExportAction = 'transactions' | 'summary' | 'backup';

type ExportFeedback =
  | { tone: 'success'; title: string; message: string }
  | { tone: 'warning' | 'error'; title: string; message: string; retry: ExportAction }
  | null;

type WizardBusyKind = 'preview' | 'stage' | 'import' | null;

type BusyKind =
  | 'exportTransactions'
  | 'exportSummary'
  | 'exportBackup'
  | 'restore'
  | 'wipe'
  | 'sample'
  | 'pdf'
  | WizardBusyKind;

interface RestorePreview {
  backup: BackupFile;
  summary: Awaited<ReturnType<typeof import('@/services/import/export.service')['describeBackup']>>;
  dateLabel: string;
}

export default function DataScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();

  const [mode, setMode] = useState<'home' | 'map' | 'preview' | 'done'>('home');
  const [source, setSource] = useState<'csv' | 'ofx' | 'pdf'>('csv');
  const [fileName, setFileName] = useState<string | null>(null);
  const [statementMeta, setStatementMeta] = useState<StatementMeta | null>(null);
  const [csvText, setCsvText] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [pdfLines, setPdfLines] = useState<string[]>([]);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfDetected, setPdfDetected] = useState<PdfDetectedLayout | null>(null);
  const [pdfOptions, setPdfOptions] = useState<PdfParseOptions | null>(null);
  const [pdfLayoutName, setPdfLayoutName] = useState('');
  const [pdfTemplateId, setPdfTemplateId] = useState<string | null>(null);
  const [pdfAppliedTemplate, setPdfAppliedTemplate] = useState<PdfStatementTemplate | null>(null);
  const [pdfPassword, setPdfPassword] = useState<{
    uri: string;
    bytes?: Uint8Array;
    fileName: string;
    error: string | null;
  } | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [defaultCategoryId, setDefaultCategoryId] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<{ inserted: number; skippedDuplicates: number; skippedInvalid: number } | null>(null);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [busyKind, setBusyKind] = useState<BusyKind>(null);
  const [sheet, setSheet] = useState<'none' | 'account' | 'category' | 'mapping'>('none');
  const busyRef = useRef(false);
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const busy = busyKind !== null;

  const importSamples = useMemo(() => parseCsvSample(csvText, headers), [csvText, headers]);
  const pdfParsed = useMemo<PdfParseResult | null>(() => {
    if (source !== 'pdf' || !pdfOptions || pdfLines.length === 0) return null;
    return parsePdfStatement(pdfLines, pdfOptions);
  }, [source, pdfOptions, pdfLines]);

  /* ------------------------------- Export setup ------------------------------ */
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('csv');
  const [exportRange, setExportRange] = useState<'all' | 'thisMonth' | 'lastMonth' | '30d' | 'custom'>('all');
  const [customFrom, setCustomFrom] = useState(() => toISODate(addDays(new Date(), -29)));
  const [customTo, setCustomTo] = useState(() => toISODate(new Date()));
  const [datePicker, setDatePicker] = useState<'none' | 'from' | 'to'>('none');
  const [transactionFeedback, setTransactionFeedback] = useState<ExportFeedback>(null);
  const [otherFeedback, setOtherFeedback] = useState<ExportFeedback>(null);

  /* ------------------------------- Restore setup ----------------------------- */
  const [restorePreview, setRestorePreview] = useState<RestorePreview | null>(null);
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const exportOptions = useMemo<ExportOptions>(() => {
    if (exportRange === 'custom') {
      return { from: customFrom, to: customTo, includeTransfers: true };
    }
    if (exportRange === 'all') return { includeTransfers: true };
    const range = getPeriodRange(exportRange, { monthStartDay });
    return { from: toISODate(range.start), to: toISODate(range.end), includeTransfers: true };
  }, [exportRange, customFrom, customTo, monthStartDay]);

  const exportCount = useQuery(
    async () => (await import('@/services/import/export.service')).countTransactionExportRows(exportOptions),
    [JSON.stringify(exportOptions)],
  );

  const accounts = useQuery(() => listAccounts(), []);
  const categories = useQuery(() => listCategories(), []);
  const staged = useQuery(() => listStagedImportBatches(), []);

  const selectedAccount = accounts.data?.find((entry) => entry.id === accountId) ?? null;
  const selectedCategory = categories.data?.find((entry) => entry.id === defaultCategoryId) ?? null;

  const storage = useQuery(async () => {
    const empty = await isDatabaseEmpty();
    return { empty };
  }, []);

  const exportRangeInvalid = exportRange === 'custom' && customFrom > customTo;
  const exportRangeLabel = useMemo(() => {
    if (exportRange === 'all') return 'All dates';
    const fromDate = exportOptions.from ? fromISODate(exportOptions.from) : null;
    const toDate = exportOptions.to ? fromISODate(exportOptions.to) : null;
    if (fromDate && toDate) return `${formatDayMonth(fromDate)} – ${formatDayMonth(toDate)}`;
    return 'Selected range';
  }, [exportRange, exportOptions]);

  /* --------------------------------- Export -------------------------------- */

  const exportTransactions = async () => {
    if (busyRef.current) return;
    const count = exportCount.data ?? 0;
    if (count === 0) {
      toast.show('No transactions in the selected range. Choose another range or add a transaction first.', 'neutral', {
        title: 'Nothing to export',
      });
      return;
    }
    busyRef.current = true;
    setBusyKind('exportTransactions');
    setTransactionFeedback(null);
    try {
      const exportService = await import('@/services/import/export.service');
      const content =
        exportFormat === 'csv'
          ? await exportService.exportTransactionsCsv(exportOptions)
          : await exportService.exportTransactionsJson(exportOptions);
      const filename = `wallnut-transactions-${toISODate(new Date())}.${exportFormat}`;
      const saved = await saveAndShareFile(
        filename,
        content,
        exportFormat === 'csv' ? 'text/csv' : 'application/json',
        exportFormat === 'csv' ? 'Export transactions as CSV' : 'Export transactions as JSON',
      );
      if (!saved.shared) {
        const message = 'The file is ready on this device, but this platform has no share sheet.';
        toast.show(message, 'neutral', { title: 'Export ready' });
        setTransactionFeedback({ tone: 'warning', title: 'Export ready', message, retry: 'transactions' });
      } else {
        const message = `${count} transaction${count === 1 ? '' : 's'} · ${fileSize(saved.bytes)} written`;
        toast.success(message, { title: 'Export ready' });
        setTransactionFeedback({ tone: 'success', title: 'Export ready', message });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Export failed';
      toast.error(message, { title: 'Export failed' });
      setTransactionFeedback({
        tone: 'error',
        title: 'Export failed',
        message: `${message} Nothing was shared.`,
        retry: 'transactions',
      });
    } finally {
      busyRef.current = false;
      setBusyKind(null);
    }
  };

  const exportSummary = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyKind('exportSummary');
    setOtherFeedback(null);
    try {
      const { exportMonthlySummaryCsv } = await import('@/services/import/export.service');
      const csv = await exportMonthlySummaryCsv(monthStartDay, money.currency);
      const saved = await saveAndShareFile(
        `wallnut-monthly-summary-${toISODate(new Date())}.csv`,
        csv,
        'text/csv',
        'Export summary',
      );
      const message = `Monthly summary · ${fileSize(saved.bytes)} written`;
      toast.success('Monthly summary is ready', { title: 'Export ready' });
      setOtherFeedback({ tone: 'success', title: 'Export ready', message });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Export failed';
      toast.error(message, { title: 'Export failed' });
      setOtherFeedback({
        tone: 'error',
        title: 'Export failed',
        message: `${message} Nothing was shared.`,
        retry: 'summary',
      });
    } finally {
      busyRef.current = false;
      setBusyKind(null);
    }
  };

  const exportBackup = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyKind('exportBackup');
    setOtherFeedback(null);
    try {
      const { createBackup } = await import('@/services/import/export.service');
      const backup = await createBackup();
      const saved = await saveAndShareFile(
        `wallnut-backup-${toISODate(new Date())}.json`,
        JSON.stringify(backup, null, 2),
        'application/json',
        'Save backup',
      );
      const message = `${fileSize(saved.bytes)} backup is ready`;
      toast.success(message, { title: 'Backup ready' });
      setOtherFeedback({ tone: 'success', title: 'Backup ready', message });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Backup failed';
      toast.error(message, { title: 'Backup failed' });
      setOtherFeedback({
        tone: 'error',
        title: 'Backup failed',
        message: `${message} Nothing was shared.`,
        retry: 'backup',
      });
    } finally {
      busyRef.current = false;
      setBusyKind(null);
    }
  };

  const retryExport = (action: ExportAction) => {
    if (busyRef.current) return;
    if (action === 'transactions') void exportTransactions();
    else if (action === 'summary') void exportSummary();
    else void exportBackup();
  };

  /* --------------------------------- Import -------------------------------- */

  const readPickedFile = async (): Promise<{ text: string; name: string } | null> => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'application/csv', 'application/json', 'text/plain', 'application/pdf', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets[0]) return null;
    const asset = result.assets[0];
    const name = asset.name ?? 'file';
    // Web provides the File object directly; native needs the filesystem.
    const file = (asset as unknown as { file?: File }).file;
    if (file && typeof file.text === 'function') return { text: await file.text(), name };
    const { File } = await import('expo-file-system');
    const handle = new File(asset.uri);
    return { text: await handle.text(), name };
  };

  const beginPdfImport = (name: string, lines: string[], pageCount: number) => {
    const detected = detectPdfLayout(lines);
    const templates = useSettingsStore.getState().statements?.pdfTemplates ?? [];
    const match = findMatchingTemplate(templates, detected.signature);
    setSource('pdf');
    setFileName(name);
    setStatementMeta(null);
    setCsvText('');
    setHeaders([]);
    setMapping({});
    setPdfLines(lines);
    setPdfPageCount(pageCount);
    setPdfDetected(detected);
    setPdfOptions(
      match
        ? { dateOrder: match.dateOrder, amountStyle: match.amountStyle, hasBalance: match.hasBalance }
        : { dateOrder: detected.dateOrder, amountStyle: detected.amountStyle, hasBalance: detected.hasBalance },
    );
    setPdfLayoutName(match?.name ?? detected.suggestedName);
    setPdfTemplateId(match?.id ?? null);
    setPdfAppliedTemplate(match);
    setAccountId(accounts.data?.[0]?.id ?? null);
    setIncludeDuplicates(false);
    setPreview(null);
    setMode('map');
  };

  const handlePdfPicked = async (asset: {
    uri: string;
    name?: string | null;
    mimeType?: string | null;
    file?: File | null;
  }) => {
    const name = asset.name ?? 'statement.pdf';
    let bytes: Uint8Array | undefined;
    try {
      const file = asset.file ?? null;
      if (file && typeof file.arrayBuffer === 'function') bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      bytes = undefined;
    }
    setPdfPassword(null);
    setBusyKind('pdf');
    try {
      const result = await extractPdfLines({ uri: asset.uri, bytes });
      if (!result.ok) {
        if (result.code === 'password_required' || result.code === 'incorrect_password') {
          setPdfPassword({
            uri: asset.uri,
            bytes,
            fileName: name,
            error: result.code === 'incorrect_password' ? result.message : null,
          });
        } else {
          toast.error(result.message, { title: 'Could not read PDF' });
        }
        return;
      }
      beginPdfImport(name, result.lines, result.pageCount);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read that PDF');
    } finally {
      setBusyKind(null);
    }
  };

  const pickPdf = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      await handlePdfPicked({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
        file: (asset as unknown as { file?: File }).file ?? null,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not open the file picker');
    }
  };

  const submitPdfPassword = async (password: string) => {
    if (!pdfPassword || busyRef.current) return;
    busyRef.current = true;
    setBusyKind('pdf');
    try {
      const current = pdfPassword;
      const result = await extractPdfLines({ uri: current.uri, bytes: current.bytes, password });
      if (!result.ok) {
        if (result.code === 'password_required' || result.code === 'incorrect_password') {
          setPdfPassword({ ...current, error: result.message });
        } else {
          setPdfPassword(null);
          toast.error(result.message, { title: 'Could not read PDF' });
        }
        return;
      }
      setPdfPassword(null);
      beginPdfImport(current.fileName, result.lines, result.pageCount);
    } catch (error) {
      setPdfPassword((state) => (state ? { ...state, error: error instanceof Error ? error.message : 'Could not read that PDF' } : state));
    } finally {
      busyRef.current = false;
      setBusyKind(null);
    }
  };

  const pickCsv = async () => {
    try {
      const picker = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/csv', 'application/json', 'text/plain', 'application/pdf', 'application/vnd.ms-excel', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picker.canceled || !picker.assets[0]) return;
      const pickedAsset = picker.assets[0];
      if (/\.pdf$/i.test(pickedAsset.name ?? '') || pickedAsset.mimeType === 'application/pdf') {
        await handlePdfPicked({
          uri: pickedAsset.uri,
          name: pickedAsset.name,
          mimeType: pickedAsset.mimeType,
          file: (pickedAsset as unknown as { file?: File }).file ?? null,
        });
        return;
      }
      const assetFile = (pickedAsset as unknown as { file?: File }).file;
      let text: string;
      const name = pickedAsset.name ?? 'file';
      if (assetFile && typeof assetFile.text === 'function') {
        text = await assetFile.text();
      } else {
        const { File } = await import('expo-file-system');
        const handle = new File(pickedAsset.uri);
        text = await handle.text();
      }
      if (text.trim().startsWith('{')) {
        toast.error('That looks like a JSON backup — use Restore instead.');
        return;
      }
      const looksOfx =
        /\.(ofx|qfx)$/i.test(name) || /OFXHEADER\s*:|<\?OFX|<OFX>/i.test(text);
      if (looksOfx) {
        const parsed = parseOfx(text, name);
        if (!parsed.ok) {
          toast.error(parsed.error, { title: 'Could not read statement' });
          return;
        }
        setSource('ofx');
        setFileName(name);
        setStatementMeta(statementMetaFromOfx(parsed.statement, name));
        setCsvText(text);
        setHeaders([]);
        setMapping(OFX_MAPPING as ImportMapping);
        setAccountId(accounts.data?.[0]?.id ?? null);
        setIncludeDuplicates(false);
        setPreview(null);
        setMode('map');
        return;
      }
      const parsedHeaders = Object.keys(parseCsvHeader(text));
      setSource('csv');
      setFileName(name);
      setStatementMeta(null);
      setCsvText(text);
      setHeaders(parsedHeaders);
      setMapping(autoDetectMapping(parsedHeaders));
      setAccountId(accounts.data?.[0]?.id ?? null);
      setIncludeDuplicates(false);
      setPreview(null);
      setMode('map');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read that file');
    }
  };

  const buildPreview = async () => {
    if (!accountId) {
      toast.error('Choose the account these transactions belong to.');
      return;
    }
    if (source === 'pdf' && (!pdfParsed || !pdfOptions || !pdfDetected)) {
      toast.error('This PDF has not been read yet. Pick it again.');
      return;
    }
    if (source === 'pdf' && pdfParsed && pdfParsed.rows.length === 0) {
      toast.error('No transaction rows were recognised. Adjust the columns or pick another statement.');
      return;
    }
    setBusyKind('preview');
    try {
      if (source === 'pdf' && pdfParsed && pdfOptions && pdfDetected) {
        // Confirming the columns is the moment the per-bank layout is saved.
        const store = useSettingsStore.getState();
        const nextTemplates = upsertPdfTemplate(store.statements?.pdfTemplates ?? [], {
          id: pdfTemplateId,
          name: pdfLayoutName.trim() || pdfDetected.suggestedName || 'Statement layout',
          signature: pdfDetected.signature,
          header: pdfParsed.header,
          options: pdfOptions,
        });
        store.update('statements', { pdfTemplates: nextTemplates });
        setPdfTemplateId(nextTemplates[0]?.id ?? pdfTemplateId);
        setStatementMeta(statementMetaFromPdf(pdfParsed, fileName));
        const next = await previewPdfRows(pdfParsed.rows, { accountId, defaultCategoryId });
        setPreview(next);
      } else if (source === 'ofx') {
        const parsed = await previewOfx(csvText, { accountId, defaultCategoryId, fileName });
        setPreview(parsed.preview);
        setStatementMeta(parsed.meta);
      } else {
        const context: ImportContext = { mapping, accountId, defaultCategoryId, source: 'csv' };
        const { preview: next } = await previewCsv(csvText, context);
        setPreview(next);
      }
      setMode('preview');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not parse the file');
    } finally {
      setBusyKind(null);
    }
  };

  /** Stages the preview for row-by-row review — nothing reaches the ledger yet. */
  const stageForReview = async () => {
    if (!preview || !accountId) return;
    setBusyKind('stage');
    try {
      const stagedBatch = await stageImportPreview(preview, {
        source,
        accountId,
        defaultCategoryId,
        fileName,
        statement: source === 'ofx' || source === 'pdf' ? statementMeta : null,
      });
      toast.show(`${stagedBatch.staged} rows staged for review`);
      setMode('home');
      setPreview(null);
      router.replace(`/import/${stagedBatch.batchId}` as never);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not stage the file');
    } finally {
      setBusyKind(null);
    }
  };

  const runImport = async () => {
    if (!preview || !accountId) return;
    setBusyKind('import');
    try {
      const mappingForSource =
        source === 'ofx' ? (OFX_MAPPING as ImportMapping) : source === 'pdf' ? PDF_MAPPING : mapping;
      const outcome = await commitImport(
        preview,
        { mapping: mappingForSource, accountId, defaultCategoryId, source },
        { includeDuplicates },
      );
      setResult(outcome);
      setMode('done');
      toast.success(`${outcome.inserted} transactions imported`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Import failed');
    } finally {
      setBusyKind(null);
    }
  };

  /* -------------------------------- Restore -------------------------------- */

  const restore = async () => {
    try {
      const picked = await readPickedFile();
      if (!picked) return;
      const text = picked.text;
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        toast.error('That file is not valid JSON.');
        return;
      }
      const { describeBackup, validateBackup } = await import('@/services/import/export.service');
      const validation = validateBackup(json);
      if (!validation.valid) {
        toast.error(validation.error ?? 'Not a Wallnut backup');
        return;
      }
      const backup = json as BackupFile;
      const summary = describeBackup(backup);
      const backupDate = new Date(backup.exportedAt);
      const dateLabel = Number.isNaN(backupDate.getTime()) ? 'an unknown date' : backupDate.toLocaleDateString();
      setRestoreError(null);
      setRestoreConfirmed(false);
      setRestorePreview({ backup, summary, dateLabel });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Restore failed');
    }
  };

  const confirmRestore = async () => {
    if (!restorePreview || busyRef.current) return;
    busyRef.current = true;
    setBusyKind('restore');
    setRestoreError(null);
    try {
      const { restoreBackup } = await import('@/services/import/export.service');
      const outcome = await restoreBackup(restorePreview.backup, 'replace');
      resetDatabaseCaches();
      toast.success(`Restored ${formatCount(outcome.inserted)} rows — balances recomputed`);
      setRestorePreview(null);
      setRestoreConfirmed(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Restore failed';
      setRestoreError(message);
      toast.error(message);
    } finally {
      busyRef.current = false;
      setBusyKind(null);
    }
  };

  const closeRestorePreview = () => {
    if (busy) return;
    setRestorePreview(null);
    setRestoreConfirmed(false);
    setRestoreError(null);
  };

  const wipe = async () => {
    const ok = await confirm({
      title: 'Delete all data?',
      message: 'Every account, transaction, budget, goal and debt is removed. This cannot be undone — export a backup first.',
      confirmLabel: 'Delete everything',
      tone: 'danger',
    });
    if (!ok) return;
    setBusyKind('wipe');
    try {
      await clearAllData();
      resetDatabaseCaches();
      toast.show('All data deleted');
      storage.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete your data');
    } finally {
      setBusyKind(null);
    }
  };

  const loadSample = async () => {
    const ok = await confirm({
      title: 'Load sample data?',
      message: 'About 350 realistic transactions across 6 months, with budgets, goals and debts — great for exploring Wallnut.',
      confirmLabel: 'Load sample data',
    });
    if (!ok) return;
    setBusyKind('sample');
    try {
      await seedDemoData();
      resetDatabaseCaches();
      toast.success('Sample data loaded');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load sample data');
    } finally {
      setBusyKind(null);
    }
  };

  /* ---------------------------------- UI ----------------------------------- */

  if (mode === 'map' || mode === 'preview' || mode === 'done') {
    return (
      <ImportWizard
        mode={mode}
        source={source}
        fileName={fileName}
        statementMeta={statementMeta}
        headers={headers}
        mapping={mapping}
        onMapping={setMapping}
        samples={importSamples}
        accountName={selectedAccount?.name ?? 'Choose account'}
        onPickAccount={() => setSheet('account')}
        categoryName={selectedCategory?.name ?? 'None'}
        onPickCategory={() => setSheet('category')}
        preview={preview}
        result={result}
        includeDuplicates={includeDuplicates}
        onIncludeDuplicates={setIncludeDuplicates}
        busyKind={busyKind === 'preview' || busyKind === 'stage' || busyKind === 'import' ? busyKind : null}
        onBack={() => setMode(mode === 'map' ? 'home' : 'map')}
        onPreview={buildPreview}
        onReview={stageForReview}
        onImport={runImport}
        onDone={() => {
          setMode('home');
          setPreview(null);
          setResult(null);
          setSource('csv');
          setStatementMeta(null);
          setFileName(null);
          setPdfLines([]);
          setPdfPageCount(0);
          setPdfDetected(null);
          setPdfOptions(null);
          setPdfLayoutName('');
          setPdfTemplateId(null);
          setPdfAppliedTemplate(null);
        }}
        pdf={
          source === 'pdf' && pdfParsed && pdfDetected && pdfOptions
            ? {
                parsed: pdfParsed,
                detected: pdfDetected,
                options: pdfOptions,
                onOptions: setPdfOptions,
                layoutName: pdfLayoutName,
                onLayoutName: setPdfLayoutName,
                appliedTemplateName: pdfAppliedTemplate?.name ?? null,
                pageCount: pdfPageCount,
                lineCount: pdfLines.length,
              }
            : null
        }
        sheet={sheet}
        onSheet={setSheet}
        accounts={accounts.data ?? []}
        accountsError={accounts.error}
        categoriesError={categories.error}
        onRetryReferenceData={() => {
          accounts.refresh();
          categories.refresh();
        }}
        onPickAccountId={(id) => {
          setAccountId(id);
          setSheet('none');
        }}
        categories={(categories.data ?? []).map((category) => ({ id: category.id, label: category.name }))}
        onPickCategoryId={(id) => {
          setDefaultCategoryId(id);
          setSheet('none');
        }}
        money={money}
      />
    );
  }

  const pendingRows = staged.data?.reduce((sum, batch) => sum + batch.pending, 0) ?? 0;

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Import & export"
        subtitle="CSV, OFX/QFX, PDF statements, JSON backup and restore — all processed on this device"
      />

      <View style={{ gap: layout.sectionGap }}>
        {/* Export transactions */}
        <Card>
          <View style={{ gap: d.space.block }}>
            <View style={{ gap: d.space.tight }}>
              <AppText variant="section" style={{ color: d.color.ink }}>
                Export transactions
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Choose a format and range. Amounts stay signed; transfers are included but never counted as spending.
              </AppText>
            </View>

            <View style={{ gap: d.space.related }}>
              <SegmentedControl
                options={[
                  { value: 'csv', label: 'CSV' },
                  { value: 'json', label: 'JSON' },
                ]}
                value={exportFormat}
                onChange={(value) => {
                  setExportFormat(value);
                  setTransactionFeedback(null);
                }}
              />
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {exportFormat === 'csv'
                  ? 'Columns: date, type, amount, account, category, merchant, notes and tags.'
                  : 'Structured records with split allocations and minor-unit amounts.'}
              </AppText>
            </View>

            <View style={{ gap: d.space.related }}>
              <AppText variant="action" style={{ color: d.color.ink }}>
                Date range
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
                {(
                  [
                    ['all', 'All time'],
                    ['thisMonth', 'This month'],
                    ['lastMonth', 'Last month'],
                    ['30d', 'Last 30 days'],
                    ['custom', 'Custom'],
                  ] as const
                ).map(([value, label]) => (
                  <Chip
                    key={value}
                    label={label}
                    selected={exportRange === value}
                    onPress={() => {
                      setExportRange(value);
                      setTransactionFeedback(null);
                    }}
                  />
                ))}
              </View>
              {exportRange === 'custom' ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related, alignItems: 'center' }}>
                  <Chip
                    label={`From ${formatDayMonth(fromISODate(customFrom) ?? new Date())}`}
                    onPress={() => setDatePicker('from')}
                  />
                  <Chip
                    label={`To ${formatDayMonth(fromISODate(customTo) ?? new Date())}`}
                    onPress={() => setDatePicker('to')}
                  />
                </View>
              ) : null}
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {`Dates: ${exportRangeLabel} · Scope: all accounts, transfers included`}
              </AppText>
            </View>

            {exportRangeInvalid ? (
              <InfoBanner
                tone="negative"
                icon="alert-circle-outline"
                message="The start date is after the end date. Choose a valid range before exporting."
              />
            ) : null}

            {exportCount.error ? (
              <ErrorBlock message={exportCount.error.message} onRetry={exportCount.refresh} />
            ) : (
              <View style={{ gap: d.space.tight }}>
                <View style={{ gap: d.space.micro }}>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Records in range
                  </AppText>
                  <AppText variant="section" style={{ color: d.color.ink }}>
                    {exportCount.loading && exportCount.data === null
                      ? 'Counting…'
                      : `${formatCount(exportCount.data ?? 0)} transaction${(exportCount.data ?? 0) === 1 ? '' : 's'}`}
                  </AppText>
                </View>
                {!exportCount.loading && (exportCount.data ?? 0) === 0 && !exportRangeInvalid ? (
                  <InfoBanner
                    tone="warning"
                    icon="information-circle-outline"
                    title="Nothing to export"
                    message="No transactions in the selected range. Choose another range or add a transaction first."
                  />
                ) : null}
              </View>
            )}

            <InfoBanner
              tone="warning"
              icon="lock-closed-outline"
              title="Exported files contain real values"
              message="Exports include real amounts, merchant names and notes. Share them only with people you trust. Files are created on this device; nothing is uploaded."
            />

            <View style={{ gap: d.space.tight }}>
              <Button
                label={
                  exportRangeInvalid
                    ? 'Choose a valid range'
                    : `Export ${formatCount(exportCount.data ?? 0)} transactions`
                }
                icon="share-outline"
                size="lg"
                fullWidth
                loading={busyKind === 'exportTransactions'}
                disabled={busy || exportRangeInvalid || exportCount.loading || (exportCount.data ?? 0) === 0}
                onPress={() => void exportTransactions()}
              />
              {busyKind === 'exportTransactions' ? (
                <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
                  {`Writing the ${exportFormat === 'csv' ? 'CSV' : 'JSON'} file on this device…`}
                </AppText>
              ) : (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Success is reported only after the file has been written to this device.
                </AppText>
              )}
            </View>

            <ExportFeedbackBlock feedback={transactionFeedback} onRetry={retryExport} />
          </View>
        </Card>

        {/* Summaries and backup */}
        <ListGroup
          title="Other exports"
          footer={
            <View style={{ marginTop: d.space.item, gap: d.space.item }}>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Backups include every local data table except staged statement review drafts, which never leave this device.
                Restoring replaces current data with the backup's tables in one step; a failure rolls back completely.
              </AppText>
              {busyKind === 'exportSummary' ? (
                <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
                  Building the monthly summary…
                </AppText>
              ) : null}
              {busyKind === 'exportBackup' ? (
                <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
                  Creating your backup…
                </AppText>
              ) : null}
              <ExportFeedbackBlock feedback={otherFeedback} onRetry={retryExport} />
            </View>
          }>
          <ListRow
            title="Monthly summary (CSV)"
            subtitle="Income, expenses, refunds and net savings per month"
            icon="stats-chart-outline"
            onPress={() => void exportSummary()}
            disabled={busy}
            chevron
          />
          <ListRow
            title="Full backup (JSON)"
            subtitle="Everything: accounts, transactions, splits, budgets, goals, debts, rules, settings"
            icon="cloud-download-outline"
            onPress={() => void exportBackup()}
            disabled={busy}
            chevron
          />
        </ListGroup>

        {/* Import, review and restore */}
        <View style={{ gap: d.space.item }}>
          <ListGroup
            title="Import"
            footer={
              <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.item }}>
                Import runs in four steps: choose a file, confirm details, preview rows, then review and confirm. Nothing
                is saved before you confirm. OFX/QFX statements are read automatically — PDF statements get a column
                check you can save per bank. Original files are never kept.
              </AppText>
            }>
            <ListRow
              title="Import CSV"
              subtitle="Choose a file, map columns, preview, then review before saving"
              icon="cloud-upload-outline"
              onPress={() => void pickCsv()}
              disabled={busy}
              chevron
            />
            <ListRow
              title="Import OFX / QFX statement"
              subtitle="Bank or card statement — balances are checked against your ledger"
              icon="document-text-outline"
              onPress={() => void pickCsv()}
              disabled={busy}
              chevron
            />
            <ListRow
              title="Import PDF statement"
              subtitle="Text-based bank or card statement — check the columns, then review before saving"
              icon="document-attach-outline"
              onPress={() => void pickPdf()}
              disabled={busy}
              chevron
            />
            <ListRow
              title="Restore JSON backup"
              subtitle="Preview what is replaced before anything changes"
              icon="refresh-circle-outline"
              onPress={() => void restore()}
              disabled={busy}
              chevron
            />
            <ListRow
              title="Bank SMS (Android, future)"
              subtitle="Wired into the same pipeline when it ships — no data is read today"
              icon="chatbubble-ellipses-outline"
              disabled
            />
          </ListGroup>

          {busyKind === 'pdf' ? (
            <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
              Reading the statement on this device…
            </AppText>
          ) : null}

          {staged.error ? <ErrorBlock message={staged.error.message} onRetry={staged.refresh} /> : null}

          {(staged.data?.length ?? 0) > 0 ? (
            <InfoBanner
              icon="file-tray-full-outline"
              title="Statement review waiting"
              message={`${formatCount(pendingRows)} row${pendingRows === 1 ? '' : 's'} staged — confirm them before they reach the ledger. Nothing is saved until you confirm.`}
              actionLabel="Resume review"
              onAction={() => router.push(`/import/${staged.data![0]!.id}` as never)}
            />
          ) : null}

          {busyKind === 'restore' ? (
            <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
              Restoring your backup in one step…
            </AppText>
          ) : null}
        </View>

        {/* Sample data */}
        <Section title="Sample data" gap="related">
          <AppText variant="body" style={{ color: d.color.mutedInk }}>
            Adds about 350 realistic Indian transactions across 6 months, with budgets, goals and debts, for exploring
            Wallnut. Keep a backup first if you already have records you want to keep.
          </AppText>
          <ListRow
            title="Load 6 months of sample data"
            subtitle="Realistic Indian transactions, budgets, goals and debts for exploring the app"
            icon="flask-outline"
            onPress={() => void loadSample()}
            disabled={busy}
          />
          {busyKind === 'sample' ? (
            <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
              Loading sample data…
            </AppText>
          ) : null}
        </Section>

        {/* Danger zone */}
        <Section title="Danger zone" gap="related">
          <AppText variant="body" style={{ color: d.color.mutedInk }}>
            Deleting all data removes every account, transaction, budget, goal, debt, rule and setting from this device.
            This cannot be undone — export a backup first.
          </AppText>
          <Button
            label="Delete all data"
            variant="danger"
            icon="trash-outline"
            fullWidth
            loading={busyKind === 'wipe'}
            disabled={busy}
            onPress={() => void wipe()}
          />
          {busyKind === 'wipe' ? (
            <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
              Deleting all data…
            </AppText>
          ) : null}
        </Section>

        <InfoBanner
          icon="lock-closed-outline"
          message="Files are generated locally. On Android they go through the share sheet; in the browser they download directly. Nothing is uploaded."
        />
      </View>

      <DatePickerSheet
        visible={datePicker === 'from'}
        onClose={() => setDatePicker('none')}
        value={fromISODate(customFrom) ?? new Date()}
        title="Export from"
        onSelect={(date) => {
          setCustomFrom(toISODate(date));
          setDatePicker('none');
          setTransactionFeedback(null);
        }}
      />
      <DatePickerSheet
        visible={datePicker === 'to'}
        onClose={() => setDatePicker('none')}
        value={fromISODate(customTo) ?? new Date()}
        title="Export to"
        onSelect={(date) => {
          setCustomTo(toISODate(date));
          setDatePicker('none');
          setTransactionFeedback(null);
        }}
      />

      {/* Restore preview: replacement scope, consequences and explicit confirmation */}
      <BottomSheet
        visible={restorePreview !== null}
        onClose={closeRestorePreview}
        title="Restore preview"
        footer={
          <View style={{ flexDirection: 'row', gap: d.space.related, flexWrap: 'wrap' }}>
            <Button
              label="Cancel"
              variant="secondary"
              onPress={closeRestorePreview}
              disabled={busy}
              style={{ flexGrow: 1, flexBasis: 120 }}
            />
            <Button
              label="Replace & restore"
              variant="danger"
              onPress={() => void confirmRestore()}
              loading={busyKind === 'restore'}
              disabled={!restoreConfirmed || busy}
              style={{ flexGrow: 1, flexBasis: 160 }}
            />
          </View>
        }>
        {restorePreview ? (
          <View style={{ gap: d.space.section, paddingBottom: d.space.related }}>
            <View style={{ gap: d.space.tight }}>
              <AppText variant="section" style={{ color: d.color.ink }}>
                {`Backup from ${restorePreview.dateLabel}`}
              </AppText>
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                {`This backup contains ${formatCount(restorePreview.summary.totalRows)} rows. Restoring replaces everything currently on this device with these tables.`}
              </AppText>
            </View>

            {restorePreview.summary.rows.length > 0 ? (
              <View>
                {restorePreview.summary.rows.map((row, index) => (
                  <React.Fragment key={row.table}>
                    {index > 0 ? <Divider /> : null}
                    <KeyValueRow
                      label={row.label}
                      value={`${formatCount(row.rows)} row${row.rows === 1 ? '' : 's'}`}
                    />
                  </React.Fragment>
                ))}
              </View>
            ) : (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                This backup has no data rows to restore.
              </AppText>
            )}

            <InfoBanner
              tone="warning"
              icon="alert-circle-outline"
              title="Replaces all current data"
              message="Accounts, transactions, categories, budgets, recurring payments, rules, goals, debts, people, templates, receipts, dashboard layout and settings on this device are wiped, then replaced by the backup in one step. If restoring fails, it rolls back completely and current data stays untouched."
            />

            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Staged statement review data is not stored in backups. Its batches and drafts are cleared on restore so old
              raw statement text cannot linger.
            </AppText>

            {restoreError ? (
              <InfoBanner
                tone="negative"
                icon="alert-circle-outline"
                title="Restore failed"
                message={`${restoreError} Nothing was changed; current data is still here.`}
                actionLabel="Try again"
                onAction={() => void confirmRestore()}
              />
            ) : null}

            <Pressable
              onPress={() => setRestoreConfirmed((value) => !value)}
              accessibilityRole="checkbox"
              accessibilityLabel="I understand this replaces all current data"
              accessibilityState={{ checked: restoreConfirmed }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: d.space.item,
                minHeight: 56,
                paddingVertical: d.space.item,
                paddingHorizontal: d.space.related,
                marginHorizontal: -d.space.related,
                borderRadius: d.shape.input,
                backgroundColor: pressed ? d.color.pressed : 'transparent',
              })}>
              <Ionicons
                name={restoreConfirmed ? 'checkbox-outline' : 'square-outline'}
                size={d.size.iconRow}
                color={restoreConfirmed ? d.color.primary : d.color.mutedInk}
                accessible={false}
                style={{ marginTop: 2 }}
              />
              <View style={{ flex: 1, gap: d.space.micro }}>
                <AppText variant="row" style={{ color: d.color.ink }}>
                  I understand this replaces all current data
                </AppText>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Keep a backup first if you might need what is on this device now.
                </AppText>
              </View>
            </Pressable>

            {busyKind === 'restore' ? (
              <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
                Restoring the backup in one step…
              </AppText>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>

      {pdfPassword ? (
        <PdfPasswordSheet
          state={pdfPassword}
          busy={busyKind === 'pdf'}
          onClose={() => {
            if (busyKind !== 'pdf') setPdfPassword(null);
          }}
          onSubmit={(password) => void submitPdfPassword(password)}
        />
      ) : null}
    </ScrollScreen>
  );
}

/* --------------------------- Password-protected PDF -------------------------- */

/**
 * Asks for a PDF password for this one read. The value stays in this sheet's
 * local state only, is never logged or persisted, and is discarded as soon as
 * the sheet closes or the document is unlocked.
 */
function PdfPasswordSheet({
  state,
  busy,
  onClose,
  onSubmit,
}: {
  state: { fileName: string; error: string | null };
  busy: boolean;
  onClose: () => void;
  onSubmit: (password: string) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [password, setPassword] = useState('');

  return (
    <BottomSheet
      visible
      onClose={onClose}
      title="Password-protected PDF"
      footer={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
          <Button
            label="Cancel"
            variant="secondary"
            disabled={busy}
            onPress={onClose}
            style={{ flexGrow: 1, flexBasis: 120 }}
          />
          <Button
            label="Unlock & read"
            loading={busy}
            disabled={busy || password.trim().length === 0}
            onPress={() => onSubmit(password)}
            style={{ flexGrow: 2, flexBasis: 160 }}
          />
        </View>
      }>
      <View style={{ gap: d.space.block, paddingBottom: d.space.related }}>
        <AppText variant="body" style={{ color: d.color.mutedInk }}>
          {state.fileName} is locked. The password is used only to read it now — it is never stored, logged or sent
          anywhere, and the PDF itself is not saved.
        </AppText>
        <InputField
          label="PDF password"
          value={password}
          onChangeText={(value) => setPassword(value)}
          placeholder="Enter the statement password"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="PDF password"
          error={state.error}
          editable={!busy}
        />
      </View>
    </BottomSheet>
  );
}

/* ------------------------------ Import wizard ------------------------------ */

const MAPPING_FIELDS: { key: keyof ImportMapping; label: string; required?: boolean }[] = [
  { key: 'date', label: 'Date', required: true },
  { key: 'amount', label: 'Amount', required: true },
  { key: 'debit', label: 'Debit (money out)' },
  { key: 'credit', label: 'Credit (money in)' },
  { key: 'type', label: 'Type column' },
  { key: 'merchant', label: 'Merchant' },
  { key: 'description', label: 'Description' },
  { key: 'category', label: 'Category' },
  { key: 'reference', label: 'Reference' },
  { key: 'notes', label: 'Notes' },
];

function ImportWizard({
  mode,
  source,
  fileName,
  statementMeta,
  headers,
  mapping,
  onMapping,
  samples,
  accountName,
  onPickAccount,
  categoryName,
  onPickCategory,
  preview,
  result,
  includeDuplicates,
  onIncludeDuplicates,
  busyKind,
  onBack,
  onPreview,
  onReview,
  onImport,
  onDone,
  sheet,
  onSheet,
  pdf,
  accounts,
  accountsError,
  categoriesError,
  onRetryReferenceData,
  onPickAccountId,
  categories,
  onPickCategoryId,
  money,
}: {
  mode: 'map' | 'preview' | 'done';
  source: 'csv' | 'ofx' | 'pdf';
  fileName: string | null;
  statementMeta: StatementMeta | null;
  headers: string[];
  mapping: ImportMapping;
  onMapping: (mapping: ImportMapping) => void;
  samples: Record<string, string>;
  accountName: string;
  onPickAccount: () => void;
  categoryName: string;
  onPickCategory: () => void;
  preview: ImportPreview | null;
  result: { inserted: number; skippedDuplicates: number; skippedInvalid: number } | null;
  includeDuplicates: boolean;
  onIncludeDuplicates: (value: boolean) => void;
  busyKind: WizardBusyKind;
  onBack: () => void;
  onPreview: () => void;
  onReview: () => void;
  onImport: () => void;
  onDone: () => void;
  sheet: 'none' | 'account' | 'category' | 'mapping';
  onSheet: (sheet: 'none' | 'account' | 'category' | 'mapping') => void;
  pdf: {
    parsed: PdfParseResult;
    detected: PdfDetectedLayout;
    options: PdfParseOptions;
    onOptions: (options: PdfParseOptions) => void;
    layoutName: string;
    onLayoutName: (name: string) => void;
    appliedTemplateName: string | null;
    pageCount: number;
    lineCount: number;
  } | null;
  accounts: { id: string; name: string; type: keyof typeof ACCOUNT_TYPE_LABELS }[];
  accountsError: Error | null;
  categoriesError: Error | null;
  onRetryReferenceData: () => void;
  onPickAccountId: (id: string) => void;
  categories: { id: string; label: string }[];
  onPickCategoryId: (id: string) => void;
  money: ReturnType<typeof useMoney>;
}) {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const [editingField, setEditingField] = useState<keyof ImportMapping>('date');
  const busy = busyKind !== null;

  const sampleFor = (header: string | undefined, fieldKey: keyof ImportMapping): string | null => {
    if (!header) return null;
    const raw = samples[header];
    if (!raw) return null;
    const sensitive = fieldKey === 'amount' || fieldKey === 'debit' || fieldKey === 'credit';
    return sensitive && money.hidden ? PRIVACY_MASK : raw;
  };

  const currentMapping = mapping[editingField];
  const selectedHeader = typeof currentMapping === 'string' && currentMapping ? currentMapping : undefined;
  const editingIsSensitive =
    editingField === 'amount' || editingField === 'debit' || editingField === 'credit';

  const stageableCount = preview
    ? preview.counts.new + (includeDuplicates ? preview.counts.duplicate : 0)
    : 0;
  const skippedDuplicates = preview ? (includeDuplicates ? 0 : preview.counts.duplicate) : 0;
  const skippedInvalid = preview ? preview.counts.invalid : 0;

  const handleImportWithoutReview = async () => {
    if (!preview || stageableCount === 0) return;
    const parts = [`This saves ${stageableCount} transaction${stageableCount === 1 ? '' : 's'} straight to your ledger, skipping staged review.`];
    if (skippedDuplicates > 0) parts.push(`${skippedDuplicates} possible duplicate${skippedDuplicates === 1 ? '' : 's'} stay out.`);
    if (skippedInvalid > 0) parts.push(`${skippedInvalid} invalid row${skippedInvalid === 1 ? '' : 's'} are never staged.`);
    parts.push('You can still edit or delete the saved rows afterwards in Records.');
    const ok = await confirm({
      title: `Import ${stageableCount} transaction${stageableCount === 1 ? '' : 's'} without review?`,
      message: parts.join(' '),
      confirmLabel: 'Import without review',
    });
    if (ok) onImport();
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title={
          mode === 'map'
            ? source === 'ofx'
              ? 'Statement details'
              : source === 'pdf'
                ? 'Confirm PDF columns'
                : 'Map columns'
            : mode === 'preview'
              ? 'Preview import'
              : 'Import complete'
        }
        subtitle={
          mode === 'map'
            ? source === 'ofx'
              ? `Step 2 of 4 · ${fileName ?? 'OFX / QFX statement'}`
              : source === 'pdf'
                ? `Step 2 of 4 · ${fileName ?? 'PDF statement'}`
                : `Step 2 of 4 · ${headers.length} columns detected`
            : mode === 'preview'
              ? 'Step 3 of 4 · Nothing is saved yet'
              : 'Your ledger has been updated'
        }
        onBack={onBack}
      />

      {mode === 'map' ? (
        <View style={{ gap: layout.sectionGap }}>
          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.primary }}>
              Step 2 of 4
            </AppText>
            <AppText variant="body" style={{ color: d.color.mutedInk }}>
              {source === 'ofx'
                ? 'OFX and QFX statements are structured, so there are no columns to match. Check the statement details, choose the account it belongs to, then preview the rows.'
                : source === 'pdf'
                  ? 'The PDF was read on this device. Check the columns Wallnut recognised against the sample rows — adjust the options if something looks off, then preview the rows. Nothing is saved yet.'
                  : 'Match each Wallnut field to a column from your file. Wallnut pre-filled the matches it recognised - adjust anything that looks wrong before continuing.'}
            </AppText>
          </View>

          {accountsError || categoriesError ? (
            <ErrorBlock
              message={(accountsError ?? categoriesError)?.message ?? 'Could not load accounts or categories.'}
              onRetry={onRetryReferenceData}
            />
          ) : null}

          <ListGroup title="Destination">
            <ListRow
              title="Account"
              subtitle={`${accountName} · imported rows are added here`}
              onPress={onPickAccount}
              disabled={busy}
              chevron
            />
            <ListRow
              title="Default category"
              subtitle={
                categoryName === 'None'
                  ? 'None · rows without a category stay uncategorised'
                  : `${categoryName} · used when a row has no category`
              }
              onPress={onPickCategory}
              disabled={busy}
              chevron
            />
          </ListGroup>

          {source === 'ofx' ? (
            <>
              <OfxStatementSummary meta={statementMeta} fileName={fileName} money={money} />
              <InfoBanner
                message="Rows, dates and amounts are read from the statement automatically. Nothing is saved until you confirm in the review screen. The statement's closing balance is compared with your ledger."
              />
            </>
          ) : source === 'pdf' && pdf ? (
            <PdfColumnsPanel pdf={pdf} />
          ) : (
            <>
              <View style={{ gap: d.space.related }}>
                <SectionHeader title="Column mapping" />
                <View>
                  {MAPPING_FIELDS.map((field, index) => {
                    const mappedRaw = mapping[field.key];
                    const mapped = typeof mappedRaw === 'string' && mappedRaw ? mappedRaw : undefined;
                    const sample = sampleFor(mapped, field.key);
                    return (
                      <React.Fragment key={field.key}>
                        {index > 0 ? <Divider /> : null}
                        <Pressable
                          onPress={() => {
                            setEditingField(field.key);
                            onSheet('mapping');
                          }}
                          disabled={busy}
                          accessibilityRole="button"
                          accessibilityLabel={`${field.label}${field.required ? ', required' : ''}: ${
                            mapped ? `mapped to ${mapped}${sample ? `, sample ${sample}` : ''}` : 'not mapped'
                          }. ${mapped ? 'Change column' : 'Choose column'}`}
                          accessibilityState={{ disabled: busy }}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: d.space.item,
                            minHeight: 56,
                            paddingVertical: d.space.item,
                            opacity: busy ? 0.5 : 1,
                            backgroundColor: pressed ? d.color.pressed : 'transparent',
                          })}>
                          <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: d.space.related }}>
                              <AppText variant="row" style={{ color: d.color.ink }}>
                                {field.label}
                              </AppText>
                              {field.required ? (
                                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                                  Required
                                </AppText>
                              ) : null}
                            </View>
                            <AppText variant="meta" style={{ color: d.color.mutedInk }} numberOfLines={2}>
                              {mapped
                                ? `Column: ${mapped}${sample ? ` · Sample: ${sample}` : ''}`
                                : 'Not mapped'}
                            </AppText>
                          </View>
                          <AppText variant="action" style={{ color: d.color.primary }}>
                            {mapped ? 'Change' : 'Choose'}
                          </AppText>
                        </Pressable>
                      </React.Fragment>
                    );
                  })}
                </View>
              </View>

              <InfoBanner
                message="Wallnut auto-detected these columns from your file's headers. Adjust anything that looks wrong before continuing — the preview shows exactly what would be imported."
              />
            </>
          )}

          <View style={{ gap: d.space.tight }}>
            <Button
              label="Preview import"
              size="lg"
              fullWidth
              onPress={onPreview}
              loading={busyKind === 'preview'}
              disabled={busy}
            />
            {busyKind === 'preview' ? (
              <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
                Reading and validating rows on this device…
              </AppText>
            ) : (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Preview only reads the file. No records saved yet.
              </AppText>
            )}
          </View>
        </View>
      ) : null}

      {mode === 'preview' && preview ? (
        <View style={{ gap: layout.sectionGap }}>
          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.primary }}>
              Step 3 of 4
            </AppText>
            <AppText variant="body" style={{ color: d.color.mutedInk }}>
              Check these rows before anything is saved. Decide whether to stage them for review or import them
              directly.
            </AppText>
          </View>

          <InfoBanner
            icon="information-circle-outline"
            title="No records saved yet"
            message="Nothing from this file is in your ledger. Review stages rows for you to confirm; importing without review saves them only after a confirmation."
          />

          {statementMeta ? <OfxStatementSummary meta={statementMeta} fileName={fileName} money={money} /> : null}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.item }}>
            <PreviewStat label="New" value={preview.counts.new} tone="ink" />
            <PreviewStat label="Duplicates" value={preview.counts.duplicate} tone="warning" />
            <PreviewStat label="Invalid" value={preview.counts.invalid} tone="negative" />
          </View>

          {preview.counts.invalid > 0 ? (
            <AppText variant="meta" style={{ color: d.color.expense }}>
              {`${preview.counts.invalid} invalid row${preview.counts.invalid === 1 ? '' : 's'} counted but never staged. Fix the file or continue without them.`}
            </AppText>
          ) : null}

          {preview.counts.duplicate > 0 ? (
            <Pressable
              onPress={() => onIncludeDuplicates(!includeDuplicates)}
              accessibilityRole="checkbox"
              accessibilityLabel={`Import ${preview.counts.duplicate} possible duplicate${preview.counts.duplicate === 1 ? '' : 's'} too`}
              accessibilityState={{ checked: includeDuplicates }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: d.space.item,
                minHeight: 56,
                paddingVertical: d.space.item,
                paddingHorizontal: d.space.related,
                marginHorizontal: -d.space.related,
                borderRadius: d.shape.input,
                backgroundColor: includeDuplicates
                  ? d.color.warningSoft
                  : pressed
                    ? d.color.pressed
                    : 'transparent',
              })}>
              <Ionicons
                name={includeDuplicates ? 'checkbox-outline' : 'square-outline'}
                size={d.size.iconRow}
                color={includeDuplicates ? d.color.warning : d.color.mutedInk}
                accessible={false}
                style={{ marginTop: 2 }}
              />
              <View style={{ flex: 1, gap: d.space.micro }}>
                <AppText variant="row" style={{ color: d.color.ink }}>
                  Import possible duplicates too
                </AppText>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {`Off by default. ${preview.counts.duplicate} row${preview.counts.duplicate === 1 ? '' : 's'} look${preview.counts.duplicate === 1 ? 's' : ''} like records already in your ledger or earlier in this file, matched by date, amount, merchant and account.`}
                </AppText>
              </View>
            </Pressable>
          ) : null}

          <View style={{ gap: d.space.related }}>
            <SectionHeader title="File rows" />
            <View>
              {preview.items.slice(0, 40).map((item, index) => (
                <React.Fragment key={item.row}>
                  {index > 0 ? <Divider /> : null}
                  <PreviewRow item={item} />
                </React.Fragment>
              ))}
            </View>
            {preview.items.length > 40 ? (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {`and ${preview.items.length - 40} more row${preview.items.length - 40 === 1 ? '' : 's'} not shown.`}
              </AppText>
            ) : null}
          </View>

          <View style={{ gap: d.space.block }}>
            <View style={{ gap: d.space.tight }}>
              <Button
                label={stageableCount === 0 ? 'Nothing to import' : `Review ${stageableCount} transactions`}
                size="lg"
                fullWidth
                loading={busyKind === 'stage'}
                disabled={busy || stageableCount === 0}
                onPress={onReview}
              />
              {busyKind === 'stage' ? (
                <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
                  Staging rows for review…
                </AppText>
              ) : (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Stages rows for review — no records saved yet. Step 4 of 4 is confirming each row in the review
                  screen; nothing reaches your ledger until then.
                </AppText>
              )}
            </View>

            <View style={{ gap: d.space.tight }}>
              <Button
                label="Import without review"
                variant="secondary"
                fullWidth
                loading={busyKind === 'import'}
                disabled={busy || stageableCount === 0}
                onPress={() => void handleImportWithoutReview()}
              />
              {busyKind === 'import' ? (
                <AppText variant="meta" accessibilityLiveRegion="polite" style={{ color: d.color.mutedInk }}>
                  Saving transactions to your ledger…
                </AppText>
              ) : (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {`Saves ${stageableCount} transaction${stageableCount === 1 ? '' : 's'} straight to your ledger, skipping review.${
                    skippedDuplicates > 0
                      ? ` ${skippedDuplicates} possible duplicate${skippedDuplicates === 1 ? '' : 's'} stay out.`
                      : ''
                  }${skippedInvalid > 0 ? ` ${skippedInvalid} invalid row${skippedInvalid === 1 ? '' : 's'} are never staged.` : ''}`}
                </AppText>
              )}
            </View>
          </View>
        </View>
      ) : null}

      {mode === 'done' && result ? (
        <View style={{ gap: layout.sectionGap }}>
          <EmptyState
            title={`${formatCount(result.inserted)} transaction${result.inserted === 1 ? '' : 's'} imported`}
            message="Your ledger has been updated. Imported rows are marked as imported so you can find them again later."
            actionLabel="Back to import & export"
            onAction={onDone}
          />

          <View>
            <KeyValueRow label="Saved to ledger" value={formatCount(result.inserted)} tone="positive" />
            <Divider />
            <KeyValueRow label="Possible duplicates skipped" value={formatCount(result.skippedDuplicates)} />
            <Divider />
            <KeyValueRow label="Invalid rows skipped" value={formatCount(result.skippedInvalid)} />
          </View>

          <Button
            label="Review imported transactions"
            variant="secondary"
            fullWidth
            onPress={() => {
              onDone();
              router.push('/review');
            }}
          />
        </View>
      ) : null}

      <BottomSheet visible={sheet === 'mapping'} onClose={() => onSheet('none')} title="Choose column">
        <View style={{ paddingBottom: d.space.related }}>
          <MappingOption
            title="Not mapped"
            subtitle="Leave this field empty"
            selected={!selectedHeader}
            onPress={() => {
              onMapping({ ...mapping, [editingField]: undefined });
              onSheet('none');
            }}
          />
          {headers.map((header) => {
            const rawSample = samples[header];
            const sample = rawSample
              ? editingIsSensitive && money.hidden
                ? PRIVACY_MASK
                : rawSample
              : null;
            return (
              <React.Fragment key={header}>
                <Divider />
                <MappingOption
                  title={header}
                  subtitle={sample ? `Sample: ${sample}` : 'No sample value in the first row'}
                  selected={selectedHeader === header}
                  onPress={() => {
                    onMapping({ ...mapping, [editingField]: header });
                    onSheet('none');
                  }}
                />
              </React.Fragment>
            );
          })}
        </View>
      </BottomSheet>

      <PickerSheet
        visible={sheet === 'account'}
        onClose={() => onSheet('none')}
        title="Import into account"
        items={accounts.map((account) => ({
          id: account.id,
          label: account.name,
          subtitle: ACCOUNT_TYPE_LABELS[account.type],
          icon: 'wallet-outline' as IconName,
        }))}
        onSelect={(item) => onPickAccountId(item.id)}
      />
      <PickerSheet
        visible={sheet === 'category'}
        onClose={() => onSheet('none')}
        title="Default category"
        items={categories.map((category) => ({ id: category.id, label: category.label, icon: 'pricetag-outline' as IconName }))}
        onSelect={(item) => onPickCategoryId(item.id)}
      />
    </ScrollScreen>
  );
}

/* ------------------------------ Small pieces ------------------------------- */

function ExportFeedbackBlock({
  feedback,
  onRetry,
}: {
  feedback: ExportFeedback;
  onRetry: (action: ExportAction) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  if (!feedback) return null;
  if (feedback.tone === 'error') {
    return (
      <InfoBanner
        tone="negative"
        icon="alert-circle-outline"
        title={feedback.title}
        message={feedback.message}
        actionLabel="Try again"
        onAction={() => onRetry(feedback.retry)}
      />
    );
  }
  if (feedback.tone === 'warning') {
    return (
      <InfoBanner
        tone="warning"
        icon="alert-circle-outline"
        title={feedback.title}
        message={feedback.message}
        actionLabel="Try again"
        onAction={() => onRetry(feedback.retry)}
      />
    );
  }
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: d.space.tight }}>
      <StatusLabel label={feedback.title} tone="positive" icon="checkmark-circle-outline" />
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        {feedback.message}
      </AppText>
    </View>
  );
}

const OFX_ACCOUNT_TYPE_NAMES: Record<string, string> = {
  CHECKING: 'Checking',
  SAVINGS: 'Savings',
  CREDITCARD: 'Credit card',
  MONEYMRKT: 'Money market',
  CREDITLINE: 'Credit line',
  CD: 'Certificate of deposit',
};

/**
 * PDF column confirmation (DESIGN.md §08 Wizard template). Shows what the
 * on-device text extraction found, lets the user adjust the column reading,
 * and previews the rows live before anything is staged.
 */
function PdfColumnsPanel({
  pdf,
}: {
  pdf: {
    parsed: PdfParseResult;
    detected: PdfDetectedLayout;
    options: PdfParseOptions;
    onOptions: (options: PdfParseOptions) => void;
    layoutName: string;
    onLayoutName: (name: string) => void;
    appliedTemplateName: string | null;
    pageCount: number;
    lineCount: number;
  };
}) {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const { parsed, detected, options, onOptions, layoutName, onLayoutName, appliedTemplateName, pageCount, lineCount } = pdf;
  const sample = parsed.rows.slice(0, 6);
  const columns = detected.columns;

  return (
    <View style={{ gap: layout.sectionGap }}>
      {appliedTemplateName ? (
        <InfoBanner
          icon="bookmark-outline"
          title={`Saved layout applied — ${appliedTemplateName}`}
          message="Wallnut recognised this bank's header and reused the confirmed columns. You can still change the options below for this statement."
        />
      ) : null}

      <Card>
        <View style={{ gap: d.space.block }}>
          <View style={{ gap: d.space.tight }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              Detected columns
            </AppText>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Read {lineCount} text line{lineCount === 1 ? '' : 's'} from {pageCount} page{pageCount === 1 ? '' : 's'} on this device.
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              {columns.map((label, index) => (
                <View
                  key={`${label}-${index}`}
                  style={{
                    paddingHorizontal: d.space.related,
                    paddingVertical: d.space.micro,
                    borderRadius: d.shape.chip,
                    borderWidth: 1,
                    borderColor: d.color.outline,
                    backgroundColor: d.color.mutedSurface,
                  }}>
                  <AppText variant="meta" style={{ color: d.color.ink }}>
                    {label}
                  </AppText>
                </View>
              ))}
            </View>
            {parsed.header ? (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Header: “{parsed.header}”
              </AppText>
            ) : (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                No table header was recognised — rows were matched by date and amount.
              </AppText>
            )}
          </View>

          <InputField
            label="Layout name"
            value={layoutName}
            onChangeText={onLayoutName}
            placeholder="e.g. HDFC Bank savings"
          />

          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Date order
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              {(
                [
                  ['dmy', 'Day / Month / Year'],
                  ['mdy', 'Month / Day / Year'],
                  ['ymd', 'Year / Month / Day'],
                ] as const
              ).map(([value, label]) => (
                <Chip
                  key={value}
                  label={label}
                  size="sm"
                  selected={options.dateOrder === value}
                  onPress={() => onOptions({ ...options, dateOrder: value })}
                />
              ))}
            </View>
          </View>

          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Amount columns
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              <Chip
                label="Separate debit & credit"
                size="sm"
                selected={options.amountStyle === 'debit-credit'}
                onPress={() => onOptions({ ...options, amountStyle: 'debit-credit' })}
              />
              <Chip
                label="One signed amount"
                size="sm"
                selected={options.amountStyle === 'signed'}
                onPress={() => onOptions({ ...options, amountStyle: 'signed' })}
              />
            </View>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              With a running balance, Wallnut also checks the balance change on each row to tell debits from credits.
            </AppText>
          </View>

          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Balance column
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              <Chip
                label="Statement has a running balance column"
                size="sm"
                selected={options.hasBalance}
                onPress={() => onOptions({ ...options, hasBalance: !options.hasBalance })}
              />
            </View>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Used to confirm debit vs credit and to reconcile the closing balance with your ledger.
            </AppText>
          </View>
        </View>
      </Card>

      {parsed.warnings.length > 0 ? (
        <InfoBanner
          tone="warning"
          icon="alert-circle-outline"
          title="Check these rows"
          message={parsed.warnings.join(' ')}
        />
      ) : null}

      <View style={{ gap: d.space.related }}>
        <SectionHeader title={`Recognised rows (${parsed.rows.length})`} />
        {sample.length === 0 ? (
          <InfoBanner
            tone="warning"
            icon="information-circle-outline"
            title="No transaction rows recognised"
            message="Try changing the date order or amount columns above, or pick another PDF."
          />
        ) : (
          <View>
            {sample.map((row, index) => (
              <React.Fragment key={`${row.line}-${index}`}>
                {index > 0 ? <Divider /> : null}
                <View style={{ paddingVertical: d.space.item }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item }}>
                    <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                      <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
                        {row.description}
                      </AppText>
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        {formatDayMonth(fromISODate(row.date) ?? new Date(row.date))} ·{' '}
                        {row.direction === 'debit' ? 'Money out' : 'Money in'}
                      </AppText>
                    </View>
                    <MoneyText amount={row.amount} variant="money" showSign tone="auto" />
                  </View>
                </View>
              </React.Fragment>
            ))}
            {parsed.rows.length > sample.length ? (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                and {parsed.rows.length - sample.length} more row{parsed.rows.length - sample.length === 1 ? '' : 's'}.
              </AppText>
            ) : null}
          </View>
        )}
      </View>

      <InfoBanner
        icon="lock-closed-outline"
        message="The PDF is read on this device and the original file is never kept. Confirming the layout with Preview import saves it for this bank's next statement."
      />
    </View>
  );
}

/** Factual summary of a statement file (account number masked to last 4). */
function OfxStatementSummary({
  meta,
  fileName,
  money,
}: {
  meta: StatementMeta | null;
  fileName: string | null;
  money: ReturnType<typeof useMoney>;
}) {
  const theme = useTheme();
  const d = theme.design;
  if (!meta) return null;

  const formatDate = (iso?: string | null) => {
    const parsed = iso ? fromISODate(iso) : null;
    return parsed ? formatDayMonth(parsed) : null;
  };
  const currency = meta.currency ?? money.currency;
  const formatAmount = (minor: number) => money.format(minor, { currency });
  const accountType = meta.accountType
    ? (OFX_ACCOUNT_TYPE_NAMES[meta.accountType.toUpperCase()] ?? meta.accountType)
    : null;
  const accountLabel =
    [maskAccountNumber(meta.accountNumber), accountType].filter(Boolean).join(' · ') || 'Not stated in file';
  const periodLabel =
    meta.periodStart && meta.periodEnd
      ? `${formatDate(meta.periodStart)} – ${formatDate(meta.periodEnd)}`
      : meta.periodStart
        ? `From ${formatDate(meta.periodStart)}`
        : meta.periodEnd
          ? `Until ${formatDate(meta.periodEnd)}`
          : 'Not stated in file';
  const hasClosing = meta.closingBalance !== null && meta.closingBalance !== undefined;
  const closingQualifier = hasClosing && meta.closingAsOf ? `as of ${formatDate(meta.closingAsOf)}` : null;
  const hasAvailable = meta.availableBalance !== null && meta.availableBalance !== undefined;

  return (
    <Card>
      <SectionHeader
        title={`${meta.format === 'pdf' ? 'PDF' : meta.format === 'qfx' ? 'QFX' : 'OFX'} statement`}
        style={{ marginBottom: d.space.tight }}
      />
      {fileName ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {fileName}
        </AppText>
      ) : null}
      <View style={{ marginTop: d.space.related }}>
        <KeyValueRow
          label="Institution"
          value={meta.institution ?? meta.bankId ?? 'Not stated in file'}
        />
        <Divider />
        <KeyValueRow label="Account in file" value={accountLabel} />
        <Divider />
        <KeyValueRow label="Period covered" value={periodLabel} />
        <Divider />
        <KeyValueRow
          label="Closing balance"
          value={
            <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
              <AppText variant="money" style={{ color: d.color.ink }}>
                {hasClosing ? formatAmount(meta.closingBalance!) : 'Not included'}
              </AppText>
              {closingQualifier ? (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {closingQualifier}
                </AppText>
              ) : null}
            </View>
          }
        />
        {hasAvailable ? (
          <>
            <Divider />
            <KeyValueRow label="Available balance" value={formatAmount(meta.availableBalance!)} />
          </>
        ) : null}
        <Divider />
        <KeyValueRow label="Transactions in file" value={String(meta.transactionCount ?? 0)} />
      </View>
    </Card>
  );
}

function MappingOption({
  title,
  subtitle,
  selected,
  onPress,
}: {
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, selected ? 'selected' : null].filter(Boolean).join(', ')}
      accessibilityState={{ selected }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.space.item,
        minHeight: 56,
        paddingVertical: d.space.item,
        paddingHorizontal: d.space.related,
        marginHorizontal: -d.space.related,
        borderRadius: d.shape.input,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
        <AppText variant="row" style={{ color: d.color.ink }} numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" style={{ color: d.color.mutedInk }} numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {selected ? (
        <Ionicons name="checkmark" size={d.size.iconRow} color={d.color.primary} accessible={false} />
      ) : null}
    </Pressable>
  );
}

function PreviewStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'ink' | 'warning' | 'negative';
}) {
  const theme = useTheme();
  const d = theme.design;
  const color = tone === 'warning' ? d.color.warning : tone === 'negative' ? d.color.expense : d.color.ink;
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{ flexGrow: 1, flexBasis: 84, gap: d.space.micro }}>
      <AppText variant="metric" style={{ color }}>
        {String(value)}
      </AppText>
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        {label}
      </AppText>
    </View>
  );
}

function PreviewRow({ item }: { item: ImportPreview['items'][number] }) {
  const theme = useTheme();
  const d = theme.design;
  const title = item.draft.merchant || item.draft.description || 'Statement row';
  const dateLabel = item.draft.date ?? 'No date';
  const categoryLabel = item.draft.categoryName ? ` · ${item.draft.categoryName}` : '';
  const invalid = item.status === 'invalid';
  const duplicate = item.status === 'duplicate';

  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.tight }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item }}>
        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
          <AppText variant="row" style={{ color: d.color.ink }}>
            {title}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {`${dateLabel}${categoryLabel}`}
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
          {item.draft.amount !== null ? (
            <MoneyText
              amount={item.draft.amount}
              variant="money"
              showSign
              tone={invalid ? 'muted' : 'auto'}
            />
          ) : (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              No amount
            </AppText>
          )}
        </View>
      </View>
      {invalid || duplicate ? (
        <StatusLabel
          label={invalid ? 'Invalid — not staged' : 'Possible duplicate'}
          tone={invalid ? 'negative' : 'warning'}
        />
      ) : null}
      {item.errors.length > 0 ? (
        <AppText variant="meta" style={{ color: d.color.expense }}>
          {item.errors.join(' · ')}
        </AppText>
      ) : null}
    </View>
  );
}

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Parses just the header row so the wizard can offer column choices. */
function parseCsvHeader(text: string): Record<string, true> {
  const firstLine = text.split(/\r?\n/)[0] ?? '';
  const headers = firstLine
    .split(',')
    .map((cell) => cell.replace(/^"|"$/g, '').trim())
    .filter(Boolean);
  const record: Record<string, true> = {};
  for (const header of headers) record[header] = true;
  return record;
}

/** Splits one CSV line, respecting quoted cells, for mapping sample values only. */
function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (inQuotes) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index++;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

/** First data row values keyed by header, so mapping rows can show samples. */
function parseCsvSample(text: string, headers: string[]): Record<string, string> {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) return {};
  const headerCells = (lines[0] ?? '')
    .split(',')
    .map((cell) => cell.replace(/^"|"$/g, '').trim())
    .filter(Boolean);
  const dataCells = parseCsvRow(lines[1] ?? '');
  const samples: Record<string, string> = {};
  for (const header of headers) {
    const index = headerCells.indexOf(header);
    if (index < 0) continue;
    const value = (dataCells[index] ?? '').trim();
    if (value) samples[header] = value;
  }
  return samples;
}
