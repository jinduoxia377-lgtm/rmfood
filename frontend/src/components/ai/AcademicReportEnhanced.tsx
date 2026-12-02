/**
 * 增强版学术报告组件
 * 完整支持模块化结构、模板切换、多格式导出、进度反馈、正文预览，
 * 并支持将报告联动写入学术报告库（/academic-report）后继续编辑完善。
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { AICandidate as APIAICandidate } from '@/api/ai';
import type { AICandidate as TypesAICandidate } from '@/types';
import type { ModuleConfig, ModuleData, ReportMetadata } from '@/types/academicReportModules';
import { ReportModuleType, MODULE_TITLE_MAP } from '@/types/academicReportModules';
import AcademicReportV2, { REPORT_TEMPLATES } from '@/services/academicReportServiceV2';
import type { ExportFormat } from '@/services/academicReportServiceV2';
import { errorHandler, ErrorCategory } from '@/services/errorHandler';
import { feedbackService } from '@/services/feedbackService';
import { useAcademicReportStore } from '@/stores/academicReportStore';
import { v2ReportToReportItemData } from '@/utils/academicReportLinkage';
import MarkdownRenderer from '@/components/ai/features/components/pro/MarkdownRenderer';
import { SyndromeReasoningSummary } from '@/components/ai/SyndromeReasoningSummary';

import {
  FileDown,
  Settings,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeftRight,
  Sparkles,
  ExternalLink,
} from 'lucide-react';

interface AcademicReportEnhancedProps {
  candidate: APIAICandidate;
  effects: string[];
  onClose?: () => void;
}

// 导出选项（label 存 key，渲染时 t()）
const EXPORT_OPTIONS: { value: ExportFormat; label: string; icon: React.ReactNode }[] = [
  { value: 'markdown', label: 'ai.academic.export.markdown', icon: <FileDown className="w-4 h-4" /> },
  { value: 'html', label: 'ai.academic.export.html', icon: <FileDown className="w-4 h-4" /> },
  { value: 'word', label: 'ai.academic.export.word', icon: <FileDown className="w-4 h-4" /> },
  { value: 'pdf', label: 'ai.academic.export.pdf', icon: <FileDown className="w-4 h-4" /> },
];

export const AcademicReportEnhanced: React.FC<AcademicReportEnhancedProps> = ({ candidate, effects, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const reportRef = useRef<AcademicReportV2 | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [currentTemplate, setCurrentTemplate] = useState('research_report');
  const [reportGenerated, setReportGenerated] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentStage, setCurrentStage] = useState<string>('');
  const [enabledModules, setEnabledModules] = useState<ReportModuleType[]>([]);
  const [moduleConfigs, setModuleConfigs] = useState<Partial<Record<ReportModuleType, ModuleConfig>>>({});
  const [metadata, setMetadata] = useState<Partial<ReportMetadata>>({});
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [generatedModules, setGeneratedModules] = useState<{ type: ReportModuleType; data: ModuleData }[]>([]);

  // 导出菜单外部点击关闭
  useEffect(() => {
    if (!showExportMenu) return;
    const handler = () => setShowExportMenu(false);
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [showExportMenu]);

  // 初始化报告
  const initializeReport = useCallback(() => {
    try {
      if (!candidate) {
        errorHandler.validationError(t('ai.academic.invalidFormulaData'));
        return undefined;
      }

      // 创建报告实例
      const report = new AcademicReportV2(candidate as TypesAICandidate, effects, currentTemplate);
      reportRef.current = report;

      // 获取默认配置
      const config = report.getConfig();
      setMetadata({ ...config.metadata });
      setModuleConfigs({ ...config.modules });
      setEnabledModules(report.getEnabledModules());
      setGeneratedModules([]);

      // 监听状态变化
      const removeListener = report.addStateListener((state) => {
        setProgress(state.progress);
        if (state.currentModule) {
          setCurrentStage(MODULE_TITLE_MAP[state.currentModule]);
        }
        if (state.status === 'success') {
          setReportGenerated(true);
          setEnabledModules(report.getEnabledModules());
          setGeneratedModules(report.getGeneratedModules());
        }
      });

      return () => removeListener();
    } catch (error: any) {
      errorHandler.handleError(error as Error, {
        category: ErrorCategory.RUNTIME,
        context: { operation: 'initializeReport' },
      });
      return undefined;
    }
  }, [candidate, effects, currentTemplate]);

  // 初始化报告
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    return initializeReport();
  }, [candidate, effects, initializeReport]);

  // 生成报告
  const handleGenerateReport = useCallback(async () => {
    if (!reportRef.current || isGenerating) return;

    setIsGenerating(true);
    try {
      // 更新元数据和模块配置
      const report = reportRef.current;
      if (Object.keys(metadata).length > 0) {
        report.updateMetadata(metadata);
      }
      Object.entries(moduleConfigs).forEach(([type, config]) => {
        if (config) {
          report.updateModuleConfig(type as ReportModuleType, config);
        }
      });

      const success = await report.generateReport();
      if (success) {
        feedbackService.showSuccess(t('ai.academic.toast.generateSuccessTitle'), t('ai.academic.toast.generateSuccessMessage'));
      }
    } catch (error: any) {
      errorHandler.handleError(error as Error, {
        category: ErrorCategory.RUNTIME,
        context: { operation: 'generateReport' },
        userFriendlyMessage: t('ai.academic.toast.generateFailedMessage'),
      });
    } finally {
      setIsGenerating(false);
    }
  }, [isGenerating, metadata, moduleConfigs, t]);

  // 导出报告
  const handleExport = useCallback(
    async (format: ExportFormat) => {
      if (!reportRef.current || isExporting) return;

      setIsExporting(true);
      try {
        const success = await reportRef.current.exportReport(format);
        if (!success) {
          feedbackService.showError(t('ai.academic.toast.exportFailedTitle'), t('ai.academic.toast.exportFailedMessage'));
        }
      } catch (error: any) {
        errorHandler.handleError(error as Error, {
          category: ErrorCategory.RUNTIME,
          context: { operation: 'exportReport', format },
          userFriendlyMessage: t('ai.academic.toast.exportFailedMessage'),
        });
      } finally {
        setIsExporting(false);
        setShowExportMenu(false);
      }
    },
    [isExporting],
  );

  // 切换模板
  const handleSwitchTemplate = useCallback(
    (templateType: string) => {
      if (templateType === currentTemplate) return;

      setCurrentTemplate(templateType);
      setReportGenerated(false);
      setGeneratedModules([]);

      if (reportRef.current) {
        reportRef.current.switchTemplate(templateType);
        const config = reportRef.current.getConfig();
        setMetadata({ ...config.metadata });
        setModuleConfigs({ ...config.modules });
        setEnabledModules(reportRef.current.getEnabledModules());
        feedbackService.showInfo(t('ai.academic.toast.templateSwitchedTitle'), t('ai.academic.toast.templateSwitchedMessage', { name: REPORT_TEMPLATES[templateType]?.name }));
      }
    },
    [currentTemplate, t],
  );

  // 切换模块启用状态
  const toggleModule = useCallback(
    (type: ReportModuleType) => {
      setModuleConfigs((prev) => {
        const config = prev[type];
        return {
          ...prev,
          [type]: {
            ...config,
            enabled: !config?.enabled,
          },
        };
      });

      if (reportRef.current) {
        const currentConfig = moduleConfigs[type];
        reportRef.current.updateModuleConfig(type, {
          enabled: !currentConfig?.enabled,
        });
      }
    },
    [moduleConfigs],
  );

  // 更新元数据
  const updateMetadataField = useCallback((field: keyof ReportMetadata, value: string | string[]) => {
    setMetadata((prev) => ({
      ...prev,
      [field]: value,
    }));
  }, []);

  // 保存设置后自动重新生成
  const handleSaveSettings = useCallback(() => {
    // eslint-disable-next-line react-hooks/refs
    if (reportRef.current) {
      const report = reportRef.current;
      report.updateMetadata(metadata);
      Object.entries(moduleConfigs).forEach(([type, config]) => {
        if (config) {
          report.updateModuleConfig(type as ReportModuleType, config);
        }
      });
    }
    setShowSettings(false);
    feedbackService.showInfo(t('ai.academic.toast.settingsSavedTitle'), t('ai.academic.toast.settingsSavedMessage'));
    void handleGenerateReport();
  }, [metadata, moduleConfigs, handleGenerateReport, t]);

  // 联动：将报告写入学术报告库并跳转 /academic-report 编辑
  const handleLinkToAcademicReport = useCallback(async () => {
    if (!reportRef.current || !reportGenerated || isLinking) return;

    const report = reportRef.current;
    const modules = report.getGeneratedModules();
    if (modules.length === 0) {
      feedbackService.showError(t('ai.academic.toast.linkUnavailableTitle'), t('ai.academic.toast.linkUnavailableMessage'));
      return;
    }

    setIsLinking(true);
    try {
      const data = v2ReportToReportItemData({
        metadata: report.getMetadata(),
        modules,
        candidate: candidate as TypesAICandidate,
        templateId: currentTemplate,
      });
      const reportId = await useAcademicReportStore.getState().syncReport(data);
      onClose?.();
      navigate(`/academic-report?reportId=${reportId}`);
    } catch (error: any) {
      errorHandler.handleError(error as Error, {
        category: ErrorCategory.RUNTIME,
        context: { operation: 'linkToAcademicReport' },
        userFriendlyMessage: t('ai.academic.toast.linkFailedMessage'),
      });
      feedbackService.showError(t('ai.academic.toast.linkFailedTitle'), t('ai.academic.toast.linkFailedMessage'));
    } finally {
      setIsLinking(false);
    }
  }, [candidate, currentTemplate, navigate, onClose, reportGenerated, isLinking, t]);

  // 渲染设置面板
  const renderSettingsPanel = () => (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90dvh] overflow-hidden flex flex-col">
        <div className="p-6 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Settings className="w-6 h-6 text-primary-700" />
            {t('ai.academic.settingsTitle')}
          </h2>
          <button
            onClick={() => setShowSettings(false)}
            className="p-2 hover:bg-neutral-100 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg transition-colors"
          >
            <ArrowLeftRight className="w-5 h-5 rotate-90" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          {/* 元数据设置 */}
          <section>
            <h3 className="text-lg font-semibold mb-4 text-neutral-800 dark:text-neutral-200">{t('ai.academic.reportInfo')}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">{t('ai.academic.titleLabel')}</label>
                <input
                  type="text"
                  value={metadata.title || ''}
                  onChange={(e) => updateMetadataField('title', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:ring-2 focus:ring-primary-500 dark:bg-neutral-700 dark:border-neutral-600"
                  aria-label={t('ai.academic.titleLabel')}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">{t('ai.academic.authorLabel')}</label>
                <input
                  type="text"
                  value={Array.isArray(metadata.authors) ? metadata.authors.join('、') : metadata.authors || ''}
                  onChange={(e) => updateMetadataField('authors', e.target.value.split('、'))}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:ring-2 focus:ring-primary-500 dark:bg-neutral-700 dark:border-neutral-600"
                  aria-label={t('ai.academic.authorLabel')}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">{t('ai.academic.institutionLabel')}</label>
                <input
                  type="text"
                  value={metadata.institution || ''}
                  onChange={(e) => updateMetadataField('institution', e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:ring-2 focus:ring-primary-500 dark:bg-neutral-700 dark:border-neutral-600"
                  aria-label={t('ai.academic.institutionLabel')}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">{t('ai.academic.keywordsLabel')}</label>
                <input
                  type="text"
                  value={Array.isArray(metadata.keywords) ? metadata.keywords.join('、') : metadata.keywords || ''}
                  onChange={(e) => updateMetadataField('keywords', e.target.value.split('、'))}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:ring-2 focus:ring-primary-500 dark:bg-neutral-700 dark:border-neutral-600"
                  aria-label={t('ai.academic.keywordsLabel')}
                />
              </div>
            </div>
          </section>

          {/* 模板选择 */}
          <section>
            <h3 className="text-lg font-semibold mb-4 text-neutral-800 dark:text-neutral-200">{t('ai.academic.reportTemplate')}</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {Object.entries(REPORT_TEMPLATES).map(([key, template]) => (
                <button
                  key={key}
                  onClick={() => handleSwitchTemplate(key)}
                  className={`p-4 rounded-xl border-2 text-left transition-all hover:shadow-md ${
                    currentTemplate === key
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-500/10'
                      : 'border-neutral-200 dark:border-neutral-600'
                  }`}
                >
                  <div className="font-semibold mb-1">{template.name}</div>
                  <div className="text-sm text-neutral-600 dark:text-neutral-400">{template.description}</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-2">{t('ai.academic.sectionCount', { count: template.modules.length })}</div>
                </button>
              ))}
            </div>
          </section>

          {/* 模块设置：仅展示当前模板启用的模块 */}
          <section>
            <h3 className="text-lg font-semibold mb-4 text-neutral-800 dark:text-neutral-200">{t('ai.academic.sectionManagement')}</h3>
            <div className="space-y-2">
              {enabledModules.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('ai.academic.noEnabledSections')}</p>
              ) : (
                enabledModules.map((type) => {
                  const config = moduleConfigs[type];
                  const isEnabled = config?.enabled !== false;
                  return (
                    <div
                      key={type}
                      className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-700 rounded-lg"
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isEnabled}
                          onChange={() => toggleModule(type)}
                          className="w-4 h-4 text-primary-700 rounded focus:ring-primary-500"
                        />
                        <span className="font-medium">{MODULE_TITLE_MAP[type]}</span>
                      </div>
                      <span className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{config?.priority || '-'}</span>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        <div className="p-6 border-t border-neutral-200 dark:border-neutral-700 flex justify-end gap-3">
          <button
            onClick={() => setShowSettings(false)}
            className="px-4 py-2 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg transition-colors"
          >
            {t('ai.academic.close')}
          </button>
          <button
            onClick={handleSaveSettings}
            className="px-4 py-2 bg-primary-container text-primary-main rounded-lg hover:bg-primary-container transition-colors"
          >
            {t('ai.academic.saveSettings')}
          </button>
        </div>
      </div>
    </div>
  );

  // 渲染进度指示器
  const renderProgressIndicator = () => (
    <div className="bg-gradient-to-r from-primary-50 to-accent-50 border border-primary-200 rounded-2xl p-6 mb-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-primary-700" />
          {t('ai.academic.generatingReport')}
        </h3>
        <span className="text-2xl font-bold text-primary-700">{progress}%</span>
      </div>
      <div className="w-full bg-neutral-200 rounded-full h-2 mb-3">
        <div
          className="bg-gradient-to-r from-primary-600 to-accent-600 h-2 rounded-full transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>
      {currentStage && (
        <div className="flex items-center gap-2 text-primary-700">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{t('ai.academic.currentStage', { stage: currentStage })}</span>
        </div>
      )}
    </div>
  );

  // 渲染报告正文（Markdown 预览）
  const renderReportBody = () => (
    <div className="bg-neutral-50 dark:bg-neutral-700 rounded-xl p-6">
      <h3 className="text-lg font-semibold mb-4 text-neutral-800 dark:text-neutral-200">{t('ai.academic.reportPreview')}</h3>
      {generatedModules.length === 0 ? (
        <div className="text-center py-8 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
          <FileDown className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>{t('ai.academic.emptyContent')}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {generatedModules.map(({ type, data }) => (
            <div key={type} className="bg-white dark:bg-neutral-800 rounded-lg p-5 shadow-sm border border-neutral-200 dark:border-neutral-600">
              <h4 className="text-base font-semibold mb-3 text-neutral-900 dark:text-neutral-100 border-b border-neutral-200 dark:border-neutral-600 pb-2">
                {data.title}
              </h4>
              <MarkdownRenderer content={data.content} />
              {data.tables && data.tables.length > 0 && (
                <div className="mt-4 space-y-4">
                  {data.tables.map((table, i) => (
                    <div key={i} className="overflow-x-auto">
                      <h5 className="text-sm font-semibold mb-2 text-neutral-700 dark:text-neutral-300">{table.title}</h5>
                      <table className="w-full text-sm border-collapse">
                        <thead>
                          <tr>
                            {table.headers.map((h, hi) => (
                              <th key={hi} className="border border-neutral-300 dark:border-neutral-600 px-2 py-1.5 bg-neutral-100 dark:bg-neutral-700 text-left font-medium">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {table.rows.map((row, ri) => (
                            <tr key={ri}>
                              {row.map((cell, ci) => (
                                <td key={ci} className="border border-neutral-300 dark:border-neutral-600 px-2 py-1.5 text-neutral-700 dark:text-neutral-300">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl overflow-hidden">
      {/* 标题栏 */}
      <div className="bg-gradient-to-r from-[var(--color-primary-surface)] via-[var(--color-primary-surface)] to-[var(--color-accent-surface-deep)] p-6 text-white">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold mb-1">{t('ai.academic.generatorTitle')}</h1>
            <p className="text-primary-100">{t('ai.academic.formulaLabel', { name: candidate?.name || t('ai.academic.aiFormulaFallback') })}</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShowSettings(true)}
              className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-900/20 hover:bg-white dark:bg-neutral-900/30 rounded-lg transition-colors"
            >
              <Settings className="w-5 h-5" />
              {t('ai.academic.settings')}
            </button>
            {onClose && (
              <button onClick={onClose} className="p-2 bg-white dark:bg-neutral-900/20 hover:bg-white dark:bg-neutral-900/30 rounded-lg transition-colors">
                <ArrowLeftRight className="w-5 h-5 rotate-90" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 操作栏 */}
      <div className="p-6 border-b border-neutral-200 dark:border-neutral-700">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* 重新生成 */}
            <button
              onClick={handleGenerateReport}
              disabled={isGenerating || isExporting}
              className="flex items-center gap-2 px-6 py-3 bg-primary-container text-primary-main rounded-xl hover:bg-primary-container disabled:opacity-50 transition-all"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  {t('ai.academic.generating')}
                </>
              ) : (
                <>
                  <RefreshCw className="w-5 h-5" />
                  {reportGenerated ? t('ai.academic.regenerate') : t('ai.academic.generateReport')}
                </>
              )}
            </button>

            {/* 导出菜单 */}
            <div className="relative">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowExportMenu(!showExportMenu);
                }}
                disabled={!reportGenerated || isGenerating || isExporting}
                className="flex items-center gap-2 px-6 py-3 bg-success-600 text-white rounded-xl hover:bg-success-700 disabled:opacity-50 transition-all"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    {t('ai.academic.exporting')}
                  </>
                ) : (
                  <>
                    <FileDown className="w-5 h-5" />
                    {t('ai.academic.exportReport')}
                  </>
                )}
              </button>

              {showExportMenu && (
                <div
                  className="absolute top-full left-0 mt-2 w-48 bg-white dark:bg-neutral-700 rounded-xl shadow-xl border border-neutral-200 dark:border-neutral-600 z-40"
                  onClick={(e) => e.stopPropagation()}
                >
                  {EXPORT_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      onClick={() => handleExport(option.value)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-neutral-100 dark:bg-neutral-800 dark:hover:bg-neutral-600 transition-colors first:rounded-t-xl last:rounded-b-xl"
                    >
                      {option.icon}
                      <span>{t(option.label)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 联动：在学术报告中修改完善 */}
            <button
              onClick={handleLinkToAcademicReport}
              disabled={!reportGenerated || isGenerating || isExporting || isLinking}
              className="flex items-center gap-2 px-4 py-3 surface-secondary rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              title={t('ai.academic.linkTooltip')}
            >
              {isLinking ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  {t('ai.academic.linking')}
                </>
              ) : (
                <>
                  <ExternalLink className="w-5 h-5" />
                  {t('ai.academic.refineInReport')}
                </>
              )}
            </button>
          </div>

          {/* 状态指示 */}
          <div className="flex items-center gap-2">
            {reportGenerated && (
              <span className="flex items-center gap-1 text-success-600 bg-success-50 px-3 py-1 rounded-full text-sm font-medium">
                <CheckCircle2 className="w-4 h-4" />
                {t('ai.academic.generated')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 进度显示 */}
      {isGenerating && renderProgressIndicator()}

      {/* P0-5 辨证推理透明化（报告弹窗）：candidate.syndrome_reasoning 是后端
          SyndromeInductionEngine 归纳的推理链真值；缺失（降级/兜底路径）→ 整段不渲染，
          绝不编造证型/治法/骨架。独立于 reportGenerated 常显。 */}
      {candidate?.syndrome_reasoning && (
        <div className="px-6 pb-4">
          <SyndromeReasoningSummary syndromeReasoning={candidate.syndrome_reasoning} />
        </div>
      )}

      {/* 报告预览 */}
      <div className="p-6">
        {!reportGenerated ? (
          <div className="text-center py-16 bg-neutral-50 dark:bg-neutral-700 rounded-xl">
            <AlertCircle className="w-16 h-16 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-neutral-700 dark:text-neutral-300 mb-2">{t('ai.academic.emptyTitle')}</h3>
            <p className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-4">{t('ai.academic.emptyDesc')}</p>
            <button
              onClick={handleGenerateReport}
              className="px-6 py-3 bg-primary-container text-primary-main rounded-lg hover:bg-primary-container transition-colors"
            >
              {t('ai.academic.generateNow')}
            </button>
          </div>
        ) : (
          renderReportBody()
        )}
      </div>

      {/* 设置面板 */}
      {showSettings && renderSettingsPanel()}
    </div>
  );
};

export default AcademicReportEnhanced;