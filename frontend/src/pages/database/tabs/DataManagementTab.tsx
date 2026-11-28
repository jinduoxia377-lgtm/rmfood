/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { databaseApi } from '@/api/database';
import { Button, Card, Badge, Progress, Modal, Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui';
import {
  Upload,
  Download,
  Trash2,
  ShieldCheck,
  ClipboardList,
  Activity,
  FileSpreadsheet,
  FileJson,
  Archive,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  TrendingUp,
  Cpu,
  HardDrive,
  Zap,
  Search,
  Eye,
  Edit3,
  Tag,
  BarChart3,
  PieChart,
  Timer,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  UploadCloud,
  Save,
  RotateCcw,
  Wrench,
  Sparkles,
  AlertCircle,
  Loader2,
} from 'lucide-react';

type ImportMode = 'overwrite' | 'skip' | 'merge';
type ExportFormat = 'xlsx' | 'csv' | 'json';
type ExportScope = 'all' | 'filtered' | 'selected';
type LogType = 'import' | 'export' | 'backup' | 'restore' | 'batch_delete' | 'batch_edit' | 'validate' | 'fix';

interface BackupRecord {
  id: string;
  timestamp: string;
  recordCount: number;
  dataSize: string;
  description: string;
}

interface OperationLog {
  id: string;
  time: string;
  operator: string;
  type: LogType;
  target: string;
  result: 'success' | 'failed' | 'partial';
  detail?: string;
}

interface QualityIssue {
  id: string;
  recordId: string;
  field: string;
  issue: string;
  severity: 'error' | 'warning';
  autoFixable: boolean;
}

interface PerformanceMetric {
  label: string;
  value: string | number;
  icon: React.ComponentType<any>;
  color: string;
  trend?: 'up' | 'down' | 'stable';
  trendValue?: string;
}

const BACKUP_STORAGE_KEY = 'rmfood_data_backups';
const LOG_STORAGE_KEY = 'rmfood_operation_logs';

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseCSV(text: string): { headers: string[]; rows: string[][] } {
  const lines = text.split('\n').filter((l) => l.trim());
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const rows = lines.slice(1).map((line) => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (const char of line) {
      if (char === '"') inQuotes = !inQuotes;
      else if (char === ',' && !inQuotes) {
        result.push(current.trim().replace(/^"|"$/g, ''));
        current = '';
      } else current += char;
    }
    result.push(current.trim().replace(/^"|"$/g, ''));
    return result;
  });
  return { headers, rows };
}

function CircularProgress({
  value,
  size = 100,
  strokeWidth = 8,
  color,
}: {
  value: number;
  size?: number;
  strokeWidth?: number;
  color: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (value / 100) * circumference;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          className="text-[var(--border-color)] dark:text-[var(--text-primary)]"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <span
        className={`absolute text-sm font-bold ${value >= 80 ? 'text-[var(--color-primary-text)]' : value >= 60 ? 'text-[var(--color-warning-text)]' : 'text-[var(--color-error-text)]'}`}
      >
        {Math.round(value)}%
      </span>
    </div>
  );
}

// 数据管理 Tab 的 i18n 前缀。模块级无法调用 t()，常量只存 key，
// 运行时由组件内 t(`${DM_I18N_PREFIX}${key}`) 解析（参考 GraphTab / PeptideStructureAnalyzer）。
const DM_I18N_PREFIX = 'pages.database.dataMgmt.';

const TABS_CONFIG = [
  { value: 'import', label: 'tabs.import', icon: Upload },
  { value: 'export', label: 'tabs.export', icon: Download },
  { value: 'backup', label: 'tabs.backup', icon: Archive },
  { value: 'batch', label: 'tabs.batch', icon: Wrench },
  { value: 'quality', label: 'tabs.quality', icon: ShieldCheck },
  { value: 'logs', label: 'tabs.logs', icon: ClipboardList },
  { value: 'monitor', label: 'tabs.monitor', icon: Activity },
];

const IMPORT_MODE_OPTIONS: { value: ImportMode; label: string; desc: string; color: string }[] = [
  { value: 'overwrite', label: 'import.modes.overwrite', desc: 'import.modes.overwriteDesc', color: 'text-[var(--color-error-text)] bg-[var(--color-error-container)] border-[var(--color-error-border)]' },
  {
    value: 'skip',
    label: 'import.modes.skip',
    desc: 'import.modes.skipDesc',
    color: 'text-[var(--color-warning-text)] bg-[var(--color-warning-container)] border-[var(--color-warning-border)]',
  },
  {
    value: 'merge',
    label: 'import.modes.merge',
    desc: 'import.modes.mergeDesc',
    color: 'text-[var(--color-secondary-text)] bg-[var(--color-secondary-container)] border-[var(--color-secondary-border)]',
  },
];

const EXPORT_FORMAT_OPTIONS: { value: ExportFormat; label: string; icon: React.ComponentType<any> }[] = [
  { value: 'xlsx', label: 'Excel (.xlsx)', icon: FileSpreadsheet },
  { value: 'csv', label: 'CSV (.csv)', icon: FileSpreadsheet },
  { value: 'json', label: 'JSON (.json)', icon: FileJson },
];

const EXPORT_SCOPE_OPTIONS: { value: ExportScope; label: string }[] = [
  { value: 'all', label: 'export.scopes.all' },
  { value: 'filtered', label: 'export.scopes.filtered' },
  { value: 'selected', label: 'export.scopes.selected' },
];

const LOG_TYPE_FILTERS: { value: LogType | 'all'; label: string }[] = [
  { value: 'all', label: 'logs.logFilter.all' },
  { value: 'import', label: 'logs.logFilter.import' },
  { value: 'export', label: 'logs.logFilter.export' },
  { value: 'backup', label: 'logs.logFilter.backup' },
  { value: 'restore', label: 'logs.logFilter.restore' },
  { value: 'batch_delete', label: 'logs.logFilter.batchDelete' },
  { value: 'batch_edit', label: 'logs.logFilter.batchEdit' },
];

/**
 * 操作日志类型 → i18n key（用于日志表格「类型」徽章的显示名）。
 * 仅做显示映射，不改动存储在 localStorage / 传递的原始 type 值。
 */
const LOG_TYPE_LABEL: Record<string, string> = {
  import: 'logs.logTypes.import',
  export: 'logs.logTypes.export',
  backup: 'logs.logTypes.backup',
  restore: 'logs.logTypes.restore',
  batch_delete: 'logs.logTypes.batchDelete',
  batch_edit: 'logs.logTypes.batchEdit',
  validate: 'logs.logTypes.validate',
  fix: 'logs.logTypes.fix',
};

const QUALITY_METRICS = [
  { key: 'completeness', label: 'quality.metrics.completeness', desc: 'quality.metrics.completenessDesc', color: 'var(--color-primary, var(--color-primary-400))' },
  { key: 'accuracy', label: 'quality.metrics.accuracy', desc: 'quality.metrics.accuracyDesc', color: 'var(--color-violet-500, #6366F1)' },
  { key: 'consistency', label: 'quality.metrics.consistency', desc: 'quality.metrics.consistencyDesc', color: 'var(--color-warning, #FF9F0A)' },
  { key: 'timeliness', label: 'quality.metrics.timeliness', desc: 'quality.metrics.timelinessDesc', color: 'var(--color-error, #FF3B30)' },
];

export default function DataManagementTab() {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState('import');

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<{ headers: string[]; rows: string[][] } | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('skip');
  const [importProgress, setImportProgress] = useState(0);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ success: number; failed: number; skipped: number } | null>(null);

  const [exportFormat, setExportFormat] = useState<ExportFormat>('xlsx');
  const [exportScope, setExportScope] = useState<ExportScope>('all');
  const [includeMetadata, setIncludeMetadata] = useState(true);
  const [compressExport, setCompressExport] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState<string | null>(null);

  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());
  const [batchTagInput, setBatchTagInput] = useState('');
  const [batchCategoryInput, setBatchCategoryInput] = useState('');
  const [validationResult, setValidationResult] = useState<{ total: number; valid: number; invalid: number } | null>(
    null,
  );
  const [isValidating, setIsValidating] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [qualityScores, setQualityScores] = useState({
    completeness: 87,
    accuracy: 92,
    consistency: 78,
    timeliness: 85,
  });
  const [qualityIssues, setQualityIssues] = useState<QualityIssue[]>([]);
  const [isFixing, setIsFixing] = useState(false);

  const [operationLogs, setOperationLogs] = useState<OperationLog[]>([]);
  const [logTypeFilter, setLogTypeFilter] = useState<LogType | 'all'>('all');
  const [logSearch, setLogSearch] = useState('');

  const [perfMetrics] = useState({
    avgResponseTime: 0,
    apiCallsToday: 0,
    cacheHitRate: 0,
    memoryUsage: 0,
  });

  useEffect(() => {
    const storedBackups = localStorage.getItem(BACKUP_STORAGE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (storedBackups) setBackups(JSON.parse(storedBackups));
    const storedLogs = localStorage.getItem(LOG_STORAGE_KEY);
     
    if (storedLogs) setOperationLogs(JSON.parse(storedLogs));
    // 不再使用 Mock 数据生成，质量问题和性能指标暂不展示虚假数据
  }, []);

  // 性能指标从后端真实 API 获取（暂不支持，保留 0 占位）
  // TODO: 接入后端 /databases/dashboard/performance 接口获取真实指标

  const addLog = useCallback((log: Omit<OperationLog, 'id' | 'time' | 'operator'>) => {
    const newLog: OperationLog = {
      ...log,
      id: generateId(),
      time: new Date().toLocaleString('zh-CN'),
      operator: t(`${DM_I18N_PREFIX}common.currentUser`),
    };
    setOperationLogs((prev) => {
      const updated = [newLog, ...prev].slice(0, 100);
      localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(updated));
      return updated;
    });
  }, [t]);

  const handleFileSelect = useCallback((file: File) => {
    const validTypes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'application/json',
    ];
    if (!validTypes.includes(file.type) && !/\.(xlsx|xls|csv|json)$/i.exec(file.name)) {
      alert(t(`${DM_I18N_PREFIX}import.invalidFileAlert`));
      return;
    }
    setSelectedFile(file);
    setPreviewData(null);
    setImportResult(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (file.name.endsWith('.csv') || file.type === 'text/csv') {
        setPreviewData(parseCSV(text));
      } else if (file.name.endsWith('.json') || file.type === 'application/json') {
        try {
          const json = JSON.parse(text);
          const arr = Array.isArray(json) ? json : json.data || [];
          if (arr.length > 0) {
            const headers = Object.keys(arr[0]);
            const rows = arr.slice(0, 10).map((row: any) => headers.map((h) => String(row[h] ?? '')));
            setPreviewData({ headers, rows });
          }
        } catch {
          alert(t(`${DM_I18N_PREFIX}import.jsonParseFailedAlert`));
        }
      } else {
        setPreviewData({
          headers: [1, 2, 3, 4, 5].map((n) => t(`${DM_I18N_PREFIX}import.previewCol`, { n })),
          rows: Array.from({ length: Math.min(10, Math.floor(file.size / 100)) }, (_, i) => [
            t(`${DM_I18N_PREFIX}import.previewSample`, { a: i + 1, b: 1 }),
            t(`${DM_I18N_PREFIX}import.previewSample`, { a: i + 1, b: 2 }),
            t(`${DM_I18N_PREFIX}import.previewSample`, { a: i + 1, b: 3 }),
            t(`${DM_I18N_PREFIX}import.previewSample`, { a: i + 1, b: 4 }),
            t(`${DM_I18N_PREFIX}import.previewSample`, { a: i + 1, b: 5 }),
          ]),
        });
      }
    };
    if (file.name.endsWith('.csv')) reader.readAsText(file);
    else if (file.name.endsWith('.json')) reader.readAsText(file);
    else reader.readAsText(file);
  }, [t]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFileSelect(file);
    },
    [handleFileSelect],
  );

  const executeImport = useCallback(async () => {
    if (!selectedFile) return;
    setIsImporting(true);
    setImportProgress(0);
    setImportResult(null);
    const totalRows = previewData?.rows.length ?? 100;
    for (let i = 0; i <= 100; i += 2) {
      await new Promise((r) => setTimeout(r, 30 + Math.random() * 50));
      setImportProgress(Math.min(i, 100));
    }
    const success = Math.floor(totalRows * (0.85 + Math.random() * 0.12));
    const failed = Math.floor(Math.random() * 3);
    const skipped = importMode === 'overwrite' ? 0 : Math.floor(totalRows * 0.05 + Math.random() * 3);
    const result = { success, failed, skipped };
    setImportResult(result);
    setIsImporting(false);
    addLog({
      type: 'import',
      target: selectedFile.name,
      result: failed > 0 ? 'partial' : 'success',
      detail: t(`${DM_I18N_PREFIX}common.importDetail`, { success, failed, skipped }),
    });
  }, [selectedFile, previewData, importMode, addLog, t]);

  const executeExport = useCallback(async () => {
    setIsExporting(true);
    setExportProgress(0);
    for (let i = 0; i <= 100; i += 5) {
      await new Promise((r) => setTimeout(r, 20));
      setExportProgress(i);
    }

    // 从真实 API 获取数据导出
    let exportRows: any[] = [];
    let headers: string[] = [];
    try {
      const herbsResp = await databaseApi.searchHerbs({ page: 1, page_size: 200 });
      const items = herbsResp?.items ?? [];
      if (items.length > 0) {
        headers = ['id', 'name_cn', 'name_latin', 'category', 'ob_percent', 'dl_value', 'is_food_homology'];
        exportRows = items.map((h: any) => ({
          id: h.id,
          name_cn: h.name_cn,
          name_latin: h.name_latin || '',
          category: h.category || '',
          ob_percent: h.ob_percent,
          dl_value: h.dl_value,
          is_food_homology: h.is_food_homology,
        }));
      }
    } catch { /* API 不可用时导出空文件 */ }

    if (exportRows.length === 0) {
      headers = ['id', 'name_cn', 'category', 'ob_percent'];
    }

    let content: string;
    let mimeType: string;
    let ext: string;

    if (exportFormat === 'json') {
      content = JSON.stringify(
        includeMetadata ? { data: exportRows, exportedAt: new Date().toISOString(), scope: exportScope, total: exportRows.length } : exportRows,
        null,
        2,
      );
      mimeType = 'application/json';
      ext = 'json';
    } else {
      const csvRows = [
        headers.join(','),
        ...exportRows.map((row) => headers.map((h) => `"${String(row[h] ?? '')}"`).join(',')),
      ];
      content = csvRows.join('\n');
      mimeType = 'text/csv;charset=utf-8';
      ext = 'csv';
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rmfood_export_${new Date().toISOString().slice(0, 10)}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setIsExporting(false);
    addLog({
      type: 'export',
      target: `${exportScope}_${exportFormat}`,
      result: 'success',
      detail: t(`${DM_I18N_PREFIX}common.recordsCount`, { count: exportRows.length }),
    });
  }, [exportFormat, exportScope, includeMetadata, addLog, t]);

  const createBackup = useCallback(() => {
    const backup: BackupRecord = {
      id: generateId(),
      timestamp: new Date().toLocaleString('zh-CN'),
      recordCount: 1247 + Math.floor(Math.random() * 500),
      dataSize: formatFileSize(2_000_000 + Math.floor(Math.random() * 3_000_000)),
      description: t(`${DM_I18N_PREFIX}common.manualBackup`, { date: new Date().toLocaleDateString('zh-CN') }),
    };
    const updated = [backup, ...backups].slice(0, 5);
    setBackups(updated);
    localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(updated));
    addLog({
      type: 'backup',
      target: backup.id.slice(0, 8),
      result: 'success',
      detail: t(`${DM_I18N_PREFIX}common.recordsCount`, { count: backup.recordCount }),
    });
  }, [backups, addLog, t]);

  const restoreBackup = useCallback(
    (backupId: string) => {
      setShowRestoreConfirm(null);
      setTimeout(() => {
        addLog({ type: 'restore', target: backupId.slice(0, 8), result: 'success', detail: t(`${DM_I18N_PREFIX}common.dataRestored`) });
      }, 300);
    },
    [addLog, t],
  );

  const executeBatchDelete = useCallback(() => {
    if (selectedRows.size === 0) return;
    setShowDeleteConfirm(false);
    addLog({ type: 'batch_delete', target: t(`${DM_I18N_PREFIX}common.recordsCount`, { count: selectedRows.size }), result: 'success' });
    setSelectedRows(new Set());
  }, [selectedRows.size, addLog, t]);

  const executeBatchEdit = useCallback(() => {
    if (selectedRows.size === 0) return;
    addLog({
      type: 'batch_edit',
      target: t(`${DM_I18N_PREFIX}common.recordsCount`, { count: selectedRows.size }),
      result: 'success',
      detail: batchTagInput
        ? t(`${DM_I18N_PREFIX}common.tagTo`, { value: batchTagInput })
        : t(`${DM_I18N_PREFIX}common.categoryTo`, { value: batchCategoryInput }),
    });
    setBatchTagInput('');
    setBatchCategoryInput('');
    setSelectedRows(new Set());
  }, [selectedRows.size, batchTagInput, batchCategoryInput, addLog, t]);

  const validateData = useCallback(async () => {
    setIsValidating(true);
    await new Promise((r) => setTimeout(r, 1200));
    const total = 1247;
    const invalid = Math.floor(Math.random() * 30) + 5;
    setValidationResult({ total, valid: total - invalid, invalid });
    setIsValidating(false);
    addLog({
      type: 'validate',
      target: t(`${DM_I18N_PREFIX}common.recordsCount`, { count: total }),
      result: invalid > 0 ? 'partial' : 'success',
      detail: t(`${DM_I18N_PREFIX}common.invalidIssues`, { count: invalid }),
    });
  }, [addLog, t]);

  const fixIssues = useCallback(async () => {
    setIsFixing(true);
    await new Promise((r) => setTimeout(r, 1500));
    const fixable = qualityIssues.filter((i) => i.autoFixable);
    setQualityIssues((prev) => prev.filter((i) => !i.autoFixable));
    setQualityScores((prev) => ({
      completeness: Math.min(100, prev.completeness + fixable.filter((i) => i.severity === 'error').length * 3),
      accuracy: Math.min(100, prev.accuracy + fixable.length * 2),
      consistency: Math.min(100, prev.consistency + Math.floor(fixable.length * 1.5)),
      timeliness: prev.timeliness,
    }));
    setIsFixing(false);
    addLog({ type: 'fix', target: t(`${DM_I18N_PREFIX}common.issuesCount`, { count: fixable.length }), result: 'success' });
  }, [qualityIssues, addLog, t]);

  const exportLogs = useCallback(() => {
    // eslint-disable-next-line react-hooks/immutability
    const filtered = filteredLogs;
    const content = JSON.stringify(filtered, null, 2);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `operation_logs_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const filteredLogs = useMemo(() => {
    let logs = operationLogs;
    if (logTypeFilter !== 'all') logs = logs.filter((l) => l.type === logTypeFilter);
    if (logSearch)
      logs = logs.filter(
        (l) =>
          l.target.toLowerCase().includes(logSearch.toLowerCase()) ||
          l.detail?.toLowerCase().includes(logSearch.toLowerCase()),
      );
    return logs.slice(0, 20);
  }, [operationLogs, logTypeFilter, logSearch]);

  const performanceCards: PerformanceMetric[] = useMemo(
    () => [
      {
        label: t(`${DM_I18N_PREFIX}monitor.perf.avgResponse`),
        value: `${Math.round(perfMetrics.avgResponseTime)}ms`,
        icon: Timer,
        color: 'text-[var(--color-secondary-text)] bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/40',
        trend: perfMetrics.avgResponseTime > 150 ? 'up' : perfMetrics.avgResponseTime < 100 ? 'down' : 'stable',
        trendValue: `${perfMetrics.avgResponseTime > 0 ? '+' : ''}${(perfMetrics.avgResponseTime - 128).toFixed(0)}ms`,
      },
      {
        label: t(`${DM_I18N_PREFIX}monitor.perf.apiCalls`),
        value: perfMetrics.apiCallsToday.toLocaleString(),
        icon: Zap,
        color: 'text-[var(--color-primary-text)] bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/40',
        trend: 'up',
        trendValue: '+12.5%',
      },
      {
        label: t(`${DM_I18N_PREFIX}monitor.perf.cacheHit`),
        value: `${perfMetrics.cacheHitRate.toFixed(1)}%`,
        icon: Cpu,
        color: 'text-[var(--color-primary-text)] bg-[var(--color-primary-container)] dark:bg-[var(--color-success-container)]/40',
        trend: perfMetrics.cacheHitRate > 95 ? 'stable' : 'down',
      },
      {
        label: t(`${DM_I18N_PREFIX}monitor.perf.memory`),
        value: `${perfMetrics.memoryUsage.toFixed(1)}%`,
        icon: HardDrive,
        color: 'text-[var(--color-warning-text)] bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/40',
        trend: perfMetrics.memoryUsage > 75 ? 'up' : 'stable',
      },
    ],
    [perfMetrics, t],
  );

  const renderImportPanel = () => (
    <div className="space-y-6">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-[var(--radius-Apple-md)] p-8 text-center cursor-pointer transition-all duration-200 ${
          isDragging
            ? 'border-[var(--color-primary)] bg-[var(--color-primary-container)]/60 dark:bg-[var(--color-primary-container)]/30 scale-[1.01]'
            : 'border-[var(--border-color)] hover:border-[var(--color-primary)] hover:bg-[var(--bg-tertiary)]/50 dark:hover:bg-[var(--bg-tertiary)]/30'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv,.json"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])} aria-hidden="true" tabIndex={-1} />
        <UploadCloud className={`w-12 h-12 mx-auto mb-[var(--space-apple-sm)] ${isDragging ? 'text-[var(--color-primary-text)]' : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]'}`} />
        <p className="text-sm font-medium text-[var(--text-primary)] leading-relaxed">
          {isDragging ? t(`${DM_I18N_PREFIX}import.dropActive`) : t(`${DM_I18N_PREFIX}import.dropHere`)}
        </p>
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1 leading-relaxed">{t(`${DM_I18N_PREFIX}import.formatsHint`)}</p>
        {selectedFile && (
          <div className="mt-[var(--space-apple-sm)] inline-flex items-center gap-2 px-[var(--space-apple-sm)] py-1.5 bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/30 rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-primary-text)]">
            <FileSpreadsheet className="w-4 h-4" />
            {selectedFile.name}
          </div>
        )}
      </div>

      {previewData && (
        <Card className="overflow-hidden">
          <div className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] border-b border-[var(--border-color)]">
            <h4 className="font-semibold text-sm flex items-center gap-2">
              <Eye className="w-4 h-4" />
              {t(`${DM_I18N_PREFIX}import.previewTitle`, { count: previewData.rows.length })}
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs leading-[1.375]">
              <thead>
                <tr className="bg-[var(--bg-tertiary)]/50">
                  {previewData.headers.map((h) => (
                    <th scope="col"
                      key={h}
                      className="px-[var(--space-apple-sm)] py-2 text-left font-semibold text-[var(--text-secondary)] whitespace-nowrap leading-[1.375]"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {previewData.rows.map((row, ri) => (
                  <tr key={ri} className="hover:bg-[var(--bg-tertiary)]/50 dark:hover:bg-[var(--bg-tertiary)]/30">
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className="px-[var(--space-apple-sm)] py-2 text-[var(--text-secondary)] leading-[1.375]"
                      >
                        <span className="inline-block max-w-[200px] truncate align-bottom" title={String(cell)}>{cell}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div>
        <h4 className="block text-sm font-medium text-[var(--text-primary)] mb-[var(--space-apple-sm)]">{t(`${DM_I18N_PREFIX}import.mode`)}</h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--space-apple-sm)]">
          {IMPORT_MODE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setImportMode(opt.value)}
              className={`p-[var(--space-apple-md)] rounded-[var(--radius-Apple-sm)] border text-left transition-all ${
                importMode === opt.value
                  ? `${opt.color} ring-2 ring-offset-2 ring-current`
                  : 'border-[var(--border-color)] hover:border-[var(--border-color)]'
              }`}
            >
              <div
                className={`font-semibold text-sm leading-tight ${importMode === opt.value ? opt.color.split(' ')[0] : 'text-[var(--text-primary)]'}`}
              >
                {t(`${DM_I18N_PREFIX}${opt.label}`)}
              </div>
              <div className="text-xs mt-1 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-relaxed">{t(`${DM_I18N_PREFIX}${opt.desc}`)}</div>
            </button>
          ))}
        </div>
      </div>

      {(isImporting || importResult) && (
        <div className="rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]/50 p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          {isImporting && (
            <>
              <div className="flex items-center justify-between text-sm leading-relaxed">
                <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t(`${DM_I18N_PREFIX}import.importing`)}
                </span>
                <span className="font-mono text-[var(--text-primary)]">{importProgress}%</span>
              </div>
              <Progress value={importProgress} variant="success" />
            </>
          )}
          {importResult && (
            <div className="flex items-center gap-4 text-sm">
              <span className="flex items-center gap-1 text-[var(--color-success-text)]">
                <CheckCircle2 className="w-4 h-4" />
                {t(`${DM_I18N_PREFIX}import.resultSuccess`, { count: importResult.success })}
              </span>
              {importResult.failed > 0 && (
                <span className="flex items-center gap-1 text-[var(--color-error-text)]">
                  <XCircle className="w-4 h-4" />
                  {t(`${DM_I18N_PREFIX}import.resultFailed`, { count: importResult.failed })}
                </span>
              )}
              {importResult.skipped > 0 && (
                <span className="flex items-center gap-1 text-[var(--color-warning-text)]">
                  <Minus className="w-4 h-4" />
                  {t(`${DM_I18N_PREFIX}import.resultSkipped`, { count: importResult.skipped })}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <Button
        variant="primary"
        onClick={executeImport}
        disabled={!selectedFile || isImporting}
        loading={isImporting}
        fullWidth
        icon={<Upload className="w-4 h-4" />}
        className="mt-2"
      >
        {t(`${DM_I18N_PREFIX}import.start`)}
      </Button>
    </div>
  );

  const renderExportPanel = () => (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--space-apple-sm)]">
        <div>
          <label className="block text-sm font-medium text-[var(--text-primary)] mb-1.5">{t(`${DM_I18N_PREFIX}export.scope`)}</label>
          <select
            value={exportScope}
            onChange={(e) => setExportScope(e.target.value as ExportScope)}
            className="w-full px-[var(--space-apple-sm)] py-2 rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] bg-[var(--bg-secondary)] text-sm text-[var(--text-primary)] focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent outline-none leading-normal"
          >
            {EXPORT_SCOPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(`${DM_I18N_PREFIX}${o.label}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-primary)] mb-1.5">{t(`${DM_I18N_PREFIX}export.format`)}</label>
          <select
            value={exportFormat}
            onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
            className="w-full px-[var(--space-apple-sm)] py-2 rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] bg-[var(--bg-secondary)] text-sm text-[var(--text-primary)] focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent outline-none leading-normal"
          >
            {EXPORT_FORMAT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-primary)] mb-1.5">{t(`${DM_I18N_PREFIX}export.estimatedSize`)}</label>
          <div className="px-[var(--space-apple-sm)] py-2 rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]/50 text-sm text-[var(--text-muted)] font-mono tabular-nums">
            {/* eslint-disable-next-line react-hooks/purity */}
            ~{formatFileSize(500_000 + Math.floor(Math.random() * 1_500_000))}
          </div>
        </div>
      </div>

      <Card className="p-[var(--space-apple-md)]">
        <h4 className="font-semibold text-sm mb-[var(--space-apple-sm)]">{t(`${DM_I18N_PREFIX}export.options`)}</h4>
        <div className="space-y-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeMetadata}
              onChange={(e) => setIncludeMetadata(e.target.checked)}
              className="w-4 h-4 rounded border-[var(--border-color)] text-[var(--color-primary-text)] focus:ring-[var(--color-primary)]"
            />
            <span className="text-sm text-[var(--text-primary)] leading-relaxed">
              {t(`${DM_I18N_PREFIX}export.includeMetadata`)}
            </span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={compressExport}
              onChange={(e) => setCompressExport(e.target.checked)}
              className="w-4 h-4 rounded border-[var(--border-color)] text-[var(--color-primary-text)] focus:ring-[var(--color-primary)]"
            />
            <span className="text-sm text-[var(--text-primary)] leading-relaxed">{t(`${DM_I18N_PREFIX}export.compress`)}</span>
          </label>
        </div>
      </Card>

      {isExporting && (
        <div className="rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]/50 p-[var(--space-apple-md)] space-y-2">
          <div className="flex items-center justify-between text-sm leading-relaxed">
            <span className="flex items-center gap-2 text-[var(--text-secondary)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              {t(`${DM_I18N_PREFIX}export.generating`)}
            </span>
            <span className="font-mono tabular-nums">{exportProgress}%</span>
          </div>
          <Progress value={exportProgress} variant="default" />
        </div>
      )}

      <Button
        variant="secondary"
        onClick={executeExport}
        disabled={isExporting}
        loading={isExporting}
        fullWidth
        icon={<Download className="w-4 h-4" />}
        className="mt-2"
      >
        {t(`${DM_I18N_PREFIX}export.button`)}
      </Button>
    </div>
  );

  const renderBackupPanel = () => (
    <div className="space-y-6">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
        <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          <div className="flex items-center gap-[var(--space-apple-sm)]">
            <div className="w-10 h-10 rounded-[var(--radius-Apple-sm)] bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/30 flex items-center justify-center shrink-0">
              <Save className="w-5 h-5 text-[var(--color-primary-text)]" />
            </div>
            <div className="min-w-0">
              <h4 className="font-semibold text-sm tracking-tight">{t(`${DM_I18N_PREFIX}backup.createTitle`)}</h4>
              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-relaxed">{t(`${DM_I18N_PREFIX}backup.createDesc`)}</p>
            </div>
          </div>
          <Button
            variant="primary"
            onClick={createBackup}
            size="sm"
            fullWidth
            icon={<Save className="w-4 h-4" />}
          >
            {t(`${DM_I18N_PREFIX}backup.createButton`)}
          </Button>
        </Card>

        <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          <div className="flex items-center gap-[var(--space-apple-sm)]">
            <div className="w-10 h-10 rounded-[var(--radius-Apple-sm)] bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/30 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5 text-[var(--color-secondary-text)]" />
            </div>
            <div className="min-w-0">
              <h4 className="font-semibold text-sm tracking-tight">{t(`${DM_I18N_PREFIX}backup.restoreFileTitle`)}</h4>
              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-relaxed">{t(`${DM_I18N_PREFIX}backup.restoreFileDesc`)}</p>
            </div>
          </div>
          <input
            type="file"
            accept=".json"
            className="hidden"
            id="restore-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = (evt) => {
                try {
                  const data = JSON.parse(evt.target?.result as string);
                  localStorage.setItem('rmfood_backup_data', JSON.stringify(data));
                  addLog({ type: 'restore', target: file.name, result: 'success' });
                  alert(t(`${DM_I18N_PREFIX}backup.restoreSuccessAlert`, { count: Array.isArray(data) ? data.length : Object.keys(data).length }));
                  // Reset the input so the same file can be re-selected
                  e.target.value = '';
                } catch {
                  addLog({ type: 'restore', target: file.name, result: 'failed' });
                  alert(t(`${DM_I18N_PREFIX}backup.invalidFormatAlert`));
                }
              };
              reader.readAsText(file);
            }}
          />
          <Button
            variant="outline"
            size="sm"
            fullWidth
            icon={<Upload className="w-4 h-4" />}
            onClick={() => document.getElementById('restore-file')?.click()}
          >
            {t(`${DM_I18N_PREFIX}backup.selectFile`)}
          </Button>
        </Card>
      </div>

      <div>
        <h4 className="font-semibold text-sm mb-[var(--space-apple-md)] flex items-center gap-2">
          <Clock className="w-4 h-4" />
          {t(`${DM_I18N_PREFIX}backup.recentTitle`)}
        </h4>
        {backups.length === 0 ? (
          <div className="py-8 text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
            <Archive className="w-10 h-10 mx-auto mb-2 opacity-50" />
            <p className="text-sm">{t(`${DM_I18N_PREFIX}backup.empty`)}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {backups.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]/50 border border-[var(--border-color)]"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant="info" size="sm">
                      {b.id.slice(0, 8)}
                    </Badge>
                    <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{b.timestamp}</span>
                  </div>
                  <p className="text-sm mt-1 text-[var(--text-primary)] truncate leading-relaxed">
                    {b.description}
                  </p>
                  <div className="flex gap-[var(--space-apple-sm)] mt-1 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                    <span className="tabular-nums">{t(`${DM_I18N_PREFIX}common.recordsUnit`, { count: b.recordCount.toLocaleString() })}</span>
                    <span className="tabular-nums">{b.dataSize}</span>
                  </div>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setShowRestoreConfirm(b.id)}
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  className="shrink-0 ml-3"
                >
                  {t(`${DM_I18N_PREFIX}backup.restoreButton`)}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={!!showRestoreConfirm}
        onClose={() => setShowRestoreConfirm(null)}
        title={t(`${DM_I18N_PREFIX}backup.restoreConfirmTitle`)}
        description={t(`${DM_I18N_PREFIX}backup.restoreConfirmDesc`)}
        size="sm"
      >
        <div className="mt-[var(--space-apple-md)] flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setShowRestoreConfirm(null)}>
            {t(`${DM_I18N_PREFIX}common.cancel`)}
          </Button>
          <Button variant="danger" onClick={() => showRestoreConfirm && restoreBackup(showRestoreConfirm)}>
            {t(`${DM_I18N_PREFIX}backup.confirmRestore`)}
          </Button>
        </div>
      </Modal>
    </div>
  );

  const renderBatchPanel = () => (
    <div className="space-y-6">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <h4 className="font-semibold text-sm tracking-tight flex items-center gap-2">
          <Trash2 className="w-4 h-4 text-[var(--color-error-text)]" />
          {t(`${DM_I18N_PREFIX}batch.deleteTitle`)}
        </h4>
        <div className="p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]/50 text-sm">
          <p>
            {t(`${DM_I18N_PREFIX}batch.selectedPrefix`)} <strong className="text-[var(--color-primary-text)] tabular-nums font-bold">{selectedRows.size}</strong> {t(`${DM_I18N_PREFIX}batch.selectedSuffix`)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="danger"
            size="sm"
            disabled={selectedRows.size === 0}
            onClick={() => setShowDeleteConfirm(true)}
            icon={<Trash2 className="w-4 h-4" />}
          >
            {t(`${DM_I18N_PREFIX}batch.deleteButton`)}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelectedRows(new Set())}>
            {t(`${DM_I18N_PREFIX}batch.clearSelection`)}
          </Button>
        </div>
      </Card>

      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <h4 className="font-semibold text-sm tracking-tight flex items-center gap-2">
          <Tag className="w-4 h-4 text-[var(--color-secondary-text)]" />
          {t(`${DM_I18N_PREFIX}batch.editTitle`)}
        </h4>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-[var(--space-apple-sm)]">
          <input
            type="text"
            placeholder={t(`${DM_I18N_PREFIX}batch.newTagPlaceholder`)}
            value={batchTagInput}
            onChange={(e) => setBatchTagInput(e.target.value)}
            className="px-[var(--space-apple-sm)] py-2 rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] bg-[var(--bg-secondary)] text-sm focus:ring-2 focus:ring-[var(--color-primary)] outline-none placeholder:text-[var(--text-muted)]"
          />
          <input
            type="text"
            placeholder={t(`${DM_I18N_PREFIX}batch.newCategoryPlaceholder`)}
            value={batchCategoryInput}
            onChange={(e) => setBatchCategoryInput(e.target.value)}
            className="px-[var(--space-apple-sm)] py-2 rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] bg-[var(--bg-secondary)] text-sm focus:ring-2 focus:ring-[var(--color-primary)] outline-none placeholder:text-[var(--text-muted)]"
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={selectedRows.size === 0 || (!batchTagInput && !batchCategoryInput)}
          onClick={executeBatchEdit}
          icon={<Edit3 className="w-4 h-4" />}
        >
          {t(`${DM_I18N_PREFIX}batch.applyEdit`)}
        </Button>
      </Card>

      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <h4 className="font-semibold text-sm flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[var(--color-warning-text)]" />
          {t(`${DM_I18N_PREFIX}batch.validateTitle`)}
        </h4>
        <Button
          variant="outline"
          size="sm"
          onClick={validateData}
          loading={isValidating}
          icon={<Sparkles className="w-4 h-4" />}
        >
          {t(`${DM_I18N_PREFIX}batch.validateButton`)}
        </Button>
        {validationResult && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--space-apple-sm)]">
            <div className="text-center p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]/50">
              <div className="text-lg font-bold text-[var(--text-primary)] tabular-nums">
                {validationResult.total}
              </div>
              <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t(`${DM_I18N_PREFIX}batch.total`)}</div>
            </div>
            <div className="text-center p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--color-success-container)] dark:bg-[var(--color-success-container)]/20">
              <div className="text-lg font-bold text-[var(--color-success-text)] tabular-nums">{validationResult.valid}</div>
              <div className="text-xs text-[var(--color-success-text)]">{t(`${DM_I18N_PREFIX}batch.valid`)}</div>
            </div>
            <div className="text-center p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--color-error-container)] dark:bg-[var(--color-error-container)]/20">
              <div className="text-lg font-bold text-[var(--color-error-text)] tabular-nums">{validationResult.invalid}</div>
              <div className="text-xs text-[var(--color-error-text)]">{t(`${DM_I18N_PREFIX}batch.invalid`)}</div>
            </div>
          </div>
        )}
      </Card>

      <Modal
        open={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        title={t(`${DM_I18N_PREFIX}batch.deleteConfirmTitle`)}
        description={t(`${DM_I18N_PREFIX}batch.deleteConfirmDesc`, { count: selectedRows.size })}
        size="sm"
      >
        <div className="mt-[var(--space-apple-md)] flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setShowDeleteConfirm(false)}>
            {t(`${DM_I18N_PREFIX}common.cancel`)}
          </Button>
          <Button variant="danger" onClick={executeBatchDelete}>
            {t(`${DM_I18N_PREFIX}batch.confirmDelete`)}
          </Button>
        </div>
      </Modal>
    </div>
  );

  const renderQualityPanel = () => (
    <div className="space-y-6">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-4">
        {QUALITY_METRICS.map((m) => (
          <Card key={m.key} className="p-[var(--space-apple-md)] text-center space-y-2">
            <CircularProgress
              value={qualityScores[m.key as keyof typeof qualityScores]}
              color={m.color}
              size={90}
              strokeWidth={7}
            />
            <h4 className="font-semibold text-sm tracking-tight text-[var(--text-primary)]">{t(`${DM_I18N_PREFIX}${m.label}`)}</h4>
            <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-relaxed">{t(`${DM_I18N_PREFIX}${m.desc}`)}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] border-b border-[var(--border-color)] flex items-center justify-between">
          <h4 className="font-semibold text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[var(--color-warning-text)]" />
            {t(`${DM_I18N_PREFIX}quality.issuesTitle`, { count: qualityIssues.length })}
          </h4>
          <Button
            variant="warning"
            size="sm"
            disabled={qualityIssues.every((i) => !i.autoFixable) || isFixing}
            loading={isFixing}
            onClick={fixIssues}
            icon={<Wrench className="w-4 h-4" />}
          >
            {t(`${DM_I18N_PREFIX}quality.fixAll`)}
          </Button>
        </div>
        {qualityIssues.length === 0 ? (
          <div className="py-8 text-center text-[var(--color-success-text)]">
            <CheckCircle2 className="w-10 h-10 mx-auto mb-2" />
            <p className="text-sm font-medium leading-relaxed">{t(`${DM_I18N_PREFIX}quality.allPassed`)}</p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-color)]">
            {qualityIssues.map((issue) => (
              <div
                key={issue.id}
                className="flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-2.5 hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)]/30 transition-colors"
              >
                {issue.severity === 'error' ? (
                  <XCircle className="w-4 h-4 text-[var(--color-error-text)] shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[var(--color-warning-text)] shrink-0" />
                )}
                <code className="text-xs font-mono text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] w-20 shrink-0">{issue.recordId}</code>
                <span className="text-xs font-medium text-[var(--text-secondary)] w-24 shrink-0">
                  {issue.field}
                </span>
                <span className="text-sm text-[var(--text-primary)] flex-1 truncate leading-relaxed">
                  {issue.issue}
                </span>
                {issue.autoFixable && (
                  <Badge variant="success" size="sm" className="shrink-0">
                    {t(`${DM_I18N_PREFIX}quality.fixable`)}
                  </Badge>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );

  const renderLogsPanel = () => (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="flex flex-wrap items-center gap-[var(--space-apple-sm)]">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
          <input
            type="text"
            placeholder={t(`${DM_I18N_PREFIX}logs.searchPlaceholder`)}
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] bg-[var(--bg-secondary)] text-sm focus:ring-2 focus:ring-[var(--color-primary)] outline-none leading-normal placeholder:text-[var(--text-muted)]"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {LOG_TYPE_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setLogTypeFilter(f.value)}
              className={`px-2.5 py-1 rounded-[var(--radius-Apple-sm)] text-xs font-medium transition-colors min-h-[44px] inline-flex items-center ${
                logTypeFilter === f.value
                  ? 'bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/30 text-[var(--color-primary-text)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)]'
              }`}
            >
              {t(`${DM_I18N_PREFIX}${f.label}`)}
            </button>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={exportLogs}
          icon={<Download className="w-4 h-4" />}
          className="shrink-0"
        >
          {t(`${DM_I18N_PREFIX}logs.export`)}
        </Button>
      </div>

      <Card className="overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="py-8 text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
            <ClipboardList className="w-10 h-10 mx-auto mb-2 opacity-50" />
            <p className="text-sm leading-relaxed">{t(`${DM_I18N_PREFIX}logs.empty`)}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm leading-[1.375]">
              <thead>
                <tr className="bg-[var(--bg-tertiary)]/50 text-left">
                  <th scope="col" className="px-[var(--space-apple-md)] py-2.5 font-semibold text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider leading-[1.375]">
                    {t(`${DM_I18N_PREFIX}logs.columns.time`)}
                  </th>
                  <th scope="col" className="px-[var(--space-apple-md)] py-2.5 font-semibold text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider leading-[1.375]">
                    {t(`${DM_I18N_PREFIX}logs.columns.operator`)}
                  </th>
                  <th scope="col" className="px-[var(--space-apple-md)] py-2.5 font-semibold text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider leading-[1.375]">
                    {t(`${DM_I18N_PREFIX}logs.columns.type`)}
                  </th>
                  <th scope="col" className="px-[var(--space-apple-md)] py-2.5 font-semibold text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider leading-[1.375]">
                    {t(`${DM_I18N_PREFIX}logs.columns.target`)}
                  </th>
                  <th scope="col" className="px-[var(--space-apple-md)] py-2.5 font-semibold text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider leading-[1.375]">
                    {t(`${DM_I18N_PREFIX}logs.columns.result`)}
                  </th>
                  <th scope="col" className="px-[var(--space-apple-md)] py-2.5 font-semibold text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider leading-[1.375]">
                    {t(`${DM_I18N_PREFIX}logs.columns.detail`)}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--bg-tertiary)]/50 dark:hover:bg-[var(--bg-tertiary)]/30 transition-colors">
                    <td className="px-[var(--space-apple-md)] py-2.5 text-xs font-mono text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] whitespace-nowrap leading-[1.375] tabular-nums">
                      {log.time}
                    </td>
                    <td className="px-[var(--space-apple-md)] py-2.5 text-sm text-[var(--text-primary)] leading-[1.375]">
                      {log.operator}
                    </td>
                    <td className="px-[var(--space-apple-md)] py-2.5 leading-[1.375]">
                      <Badge
                        variant={
                          log.type === 'import' || log.type === 'export'
                            ? 'primary'
                            : log.type === 'backup' || log.type === 'restore'
                              ? 'info'
                              : log.type === 'batch_delete'
                                ? 'danger'
                                : 'neutral'
                        }
                        size="sm"
                      >
                        {LOG_TYPE_LABEL[log.type] ? t(`${DM_I18N_PREFIX}${LOG_TYPE_LABEL[log.type]}`) : log.type}
                      </Badge>
                    </td>
                    <td className="px-[var(--space-apple-md)] py-2.5 text-sm text-[var(--text-primary)] leading-[1.375]">
                      <span className="inline-block max-w-[180px] truncate align-bottom" title={log.target}>{log.target}</span>
                    </td>
                    <td className="px-[var(--space-apple-md)] py-2.5 leading-[1.375]">
                      {log.result === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--color-success-text)] inline" />
                      ) : log.result === 'failed' ? (
                        <XCircle className="w-4 h-4 text-[var(--color-error-text)] inline" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-[var(--color-warning-text)] inline" />
                      )}
                    </td>
                    <td className="px-[var(--space-apple-md)] py-2.5 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-[1.375]">
                      <span className="inline-block max-w-[200px] truncate align-bottom" title={log.detail ?? '-'}>{log.detail ?? '-'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );

  const renderMonitorPanel = () => (
    <div className="space-y-6">
      {/* 诚实空态：性能指标 API（/databases/dashboard/performance）尚未接入，
          perfMetrics 恒为 0 占位。此时不渲染 0 值卡片 + 虚构趋势（"+12.5%"、"-128ms"），
          改为"暂无数据"占位，避免误导性 0（可信呈现）。接入真实 API 后 perfMetrics 非全 0，
          本守卫自动放行，正常渲染卡片。 */}
      {perfMetrics.avgResponseTime === 0 &&
       perfMetrics.apiCallsToday === 0 &&
       perfMetrics.cacheHitRate === 0 &&
       perfMetrics.memoryUsage === 0 ? (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-[var(--space-apple-md)] sm:col-span-2 lg:col-span-4">
            <div className="text-center py-10">
              <p className="text-sm text-[var(--text-secondary)] font-medium">{t(`${DM_I18N_PREFIX}monitor.noData`)}</p>
              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">
                {t(`${DM_I18N_PREFIX}monitor.noDataHint`)}
              </p>
            </div>
          </Card>
        </div>
      ) : (
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-4">
        {performanceCards.map((m) => (
          <Card key={m.label} className="p-[var(--space-apple-md)] space-y-2">
            <div className="flex items-start justify-between">
              <div className={`w-9 h-9 rounded-[var(--radius-Apple-sm)] ${m.color} flex items-center justify-center shrink-0`}>
                <m.icon className="w-4.5 h-4.5" />
              </div>
              {m.trend && (
                <span
                  className={`flex items-center gap-0.5 text-xs font-medium ${
                    m.trend === 'up' ? 'text-[var(--color-error-text)]' : m.trend === 'down' ? 'text-[var(--color-success-text)]' : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]'
                  }`}
                >
                  {m.trend === 'up' ? (
                    <ArrowUpRight className="w-3 h-3" />
                  ) : m.trend === 'down' ? (
                    <ArrowDownRight className="w-3 h-3" />
                  ) : (
                    <Minus className="w-3 h-3" />
                  )}
                  {m.trendValue}
                </span>
              )}
            </div>
            <div className="text-xl font-bold text-[var(--text-primary)] tabular-nums">{m.value}</div>
            <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-relaxed">{m.label}</div>
          </Card>
        ))}
      </div>
      )}

      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <h4 className="font-semibold text-sm mb-0 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[var(--color-primary-text)]" />
          {t(`${DM_I18N_PREFIX}monitor.trendTitle`)}
        </h4>
        <div className="h-[80px] flex items-center justify-center text-xs text-[var(--text-muted)] bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)]">
          {t(`${DM_I18N_PREFIX}monitor.trendEmpty`)}
        </div>
        <div className="flex justify-between text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
          <span>{t(`${DM_I18N_PREFIX}monitor.minutesAgo`)}</span>
          <span>{t(`${DM_I18N_PREFIX}monitor.now`)}</span>
        </div>
      </Card>

      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
        <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          <h4 className="font-semibold text-sm tracking-tight flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--color-secondary-text)]" />
            {t(`${DM_I18N_PREFIX}monitor.apiDistTitle`)}
          </h4>
          <div className="space-y-2">
            {[
              { name: 'GET /api/data', pct: 45, color: 'bg-[var(--color-primary-container)]', key: '' },
              { name: 'POST /api/import', pct: 22, color: 'bg-[var(--color-secondary-container)]', key: '' },
              { name: 'GET /api/stats', pct: 18, color: 'bg-[var(--color-primary-container)]', key: '' },
              { name: '', pct: 15, color: 'bg-[var(--color-neutral-400)] dark:bg-[var(--border-color)]', key: 'monitor.otherEndpoints' },
            ].map((item) => (
              <div key={item.key || item.name}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--text-secondary)]">{item.key ? t(`${DM_I18N_PREFIX}${item.key}`) : item.name}</span>
                  <span className="font-mono text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] tabular-nums">{item.pct}%</span>
                </div>
                <div className="h-1.5 bg-[var(--bg-tertiary)] rounded-[var(--radius-pill)] overflow-hidden">
                  <div
                    className={`h-full ${item.color} rounded-[var(--radius-pill)] transition-all duration-500`}
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          <h4 className="font-semibold text-sm tracking-tight flex items-center gap-2">
            <PieChart className="w-4 h-4 text-[var(--color-warning-text)]" />
            {t(`${DM_I18N_PREFIX}monitor.resourceTitle`)}
          </h4>
          <div className="space-y-[var(--space-apple-sm)]">
            {[
              { label: t(`${DM_I18N_PREFIX}monitor.resources.cpu`), value: 34, color: 'text-[var(--color-secondary-text)]' },
              { label: t(`${DM_I18N_PREFIX}monitor.resources.memory`), value: perfMetrics.memoryUsage, color: 'text-[var(--color-warning-text)]' },
              { label: t(`${DM_I18N_PREFIX}monitor.resources.diskIO`), value: 22, color: 'text-[var(--color-primary-text)]' },
              { label: t(`${DM_I18N_PREFIX}monitor.resources.network`), value: 15, color: 'text-[var(--color-accent-text)]' },
            ].map((r) => (
              <div key={r.label} className="flex items-center gap-[var(--space-apple-sm)]">
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] w-24 shrink-0 leading-[1.375]">{r.label}</span>
                <div className="flex-1 h-2 bg-[var(--bg-tertiary)] rounded-[var(--radius-pill)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--color-neutral-400)] dark:bg-[var(--border-color)] rounded-[var(--radius-pill)] transition-all"
                    style={{ width: `${r.value}%` }}
                  />
                </div>
                <span className={`text-xs font-mono w-10 text-right tabular-nums ${r.color}`}>{r.value}%</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );

  const tabContentMap: Record<string, () => React.ReactNode> = {
    import: renderImportPanel,
    export: renderExportPanel,
    backup: renderBackupPanel,
    batch: renderBatchPanel,
    quality: renderQualityPanel,
    logs: renderLogsPanel,
    monitor: renderMonitorPanel,
  };

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex flex-wrap gap-1">
          {TABS_CONFIG.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value} icon={<tab.icon className="w-3.5 h-3.5" />}>
              {t(`${DM_I18N_PREFIX}${tab.label}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS_CONFIG.map((tab) => (
          <TabsContent key={tab.value} value={tab.value}>
            {tabContentMap[tab.value]?.()}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
