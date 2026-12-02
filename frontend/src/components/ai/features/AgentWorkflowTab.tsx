/**
 * Agent 工作流 Tab 组件 v3.0
 *
 * 基于 DeepSeek Harness 核心算法完整实现：
 * - Turn/Step 细粒度状态追踪
 * - Waterfall 事件拦截 (6 Waterfall + 1 Serial)
 * - 有界并行工具调度 (maxParallel=10)
 * - 事件溯源会话日志 (IndexedDB)
 * - CompactionLock 防并发压缩
 * - Token 实时统计
 * - 真实 Agent API 集成
 */
'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  Bot, Send, Brain, FlaskConical, FileText,
  Loader2, Circle, CheckCircle2, XCircle, Activity, Trash2,
  Maximize2, Minimize2,
} from 'lucide-react';
import { AgentMessageList, ToolCallDisplay } from '@/components/ai/shared';
import { WorkflowNodeVisualizer } from './components/pro/WorkflowNodeVisualizer';
import { useUnifiedAgent } from './hooks/useUnifiedAgent';
import { useAgentSmartRouter } from './hooks/useAgentSmartRouter';

// ── 默认工作流模板 ──────────────────────────────────────────

const DEFAULT_WORKFLOW_TEMPLATES = [
  { id: 'formula_design', labelKey: 'workflowTemplateFormula', descKey: 'workflowTemplateFormulaDesc' },
  { id: 'compliance_check', labelKey: 'workflowTemplateCompliance', descKey: 'workflowTemplateComplianceDesc' },
  { id: 'experiment_plan', labelKey: 'workflowTemplateExperiment', descKey: 'workflowTemplateExperimentDesc' },
  { id: 'ingredient_lookup', labelKey: 'workflowTemplateIngredient', descKey: 'workflowTemplateIngredientDesc' },
  { id: 'full_pipeline', labelKey: 'workflowTemplateFull', descKey: 'workflowTemplateFullDesc' },
] as const;

/** 工作流类型 → pages.agent.workflowTemplate* 的 key 后缀（智能路由推荐徽标用） */
const WORKFLOW_TYPE_LABEL_KEY: Record<string, string> = {
  formula_design: 'workflowTemplateFormula',
  compliance_check: 'workflowTemplateCompliance',
  experiment_plan: 'workflowTemplateExperiment',
  ingredient_lookup: 'workflowTemplateIngredient',
  full_pipeline: 'workflowTemplateFull',
};

/** 快捷提示：工作流类型 → pages.agent.workflowQuick* 的 key 后缀列表 */
const QUICK_PROMPT_KEYS: Record<string, string[]> = {
  formula_design: ['workflowQuickFormula1', 'workflowQuickFormula2'],
  compliance_check: ['workflowQuickCompliance1', 'workflowQuickCompliance2'],
  experiment_plan: ['workflowQuickExperiment1', 'workflowQuickExperiment2'],
  ingredient_lookup: ['workflowQuickIngredient1', 'workflowQuickIngredient2'],
  full_pipeline: ['workflowQuickFull1'],
};

// ── Token 预算常量（P3-33）：上下文窗口预算与告警/危险阈值，避免魔法数散落 ──
const TOKEN_BUDGET = 128_000;
const TOKEN_WARN_RATIO = 0.8;
const TOKEN_DANGER_RATIO = 0.95;

// ── Step 状态徽章 ────────────────────────────────────────────

function StepBadge({ step }: { step: import('@/components/ai/shared/types').StepState }) {
  const { t } = useTranslation();
  const iconMap = {
    running: <Loader2 className="w-3 h-3 animate-spin" />,
    success: <CheckCircle2 className="w-3 h-3 text-success-500" />,
    failed: <XCircle className="w-3 h-3 text-error-500" />,
    pending: <Circle className="w-3 h-3 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />,
  };

  const colorMap = {
    running: 'bg-secondary-50 dark:bg-secondary-300/20 text-secondary-700 dark:text-secondary-700 border-secondary-200 dark:border-secondary-800',
    success: 'bg-success-50 dark:bg-success-300/20 text-success-600 dark:text-success-700 border-success-200 dark:border-success-800',
    failed: 'bg-error-50 dark:bg-error-300/20 text-error-600 dark:text-error-700 border-error-200 dark:border-error-800',
    pending: 'bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700',
  };

  const labelMap: Record<string, string> = {
    llm_request: t('pages.agent.workflowStepLLM'),
    tool_call: step.toolName ?? t('pages.agent.workflowStepTool'),
    compaction: t('pages.agent.workflowStepCompaction'),
    final_response: t('pages.agent.workflowStepFinal'),
  };

  return (
    <div className={`flex items-center gap-1 px-2 py-1 rounded-md border text-xs ${colorMap[step.status]}`}>
      {iconMap[step.status]}
      <span>{labelMap[step.type]}</span>
      {step.latencyMs > 0 && <span className="opacity-60">{step.latencyMs}ms</span>}
    </div>
  );
}

// ── 组件 ────────────────────────────────────────────────────

export function AgentWorkflowTab() {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const [showCompactionInfo, setShowCompactionInfo] = useState(false);
  // 放大/全屏状态：内容较多时铺满视口，减少上下翻动
  const [expanded, setExpanded] = useState(false);

  // 智能路由
  const { route, previewMode } = useAgentSmartRouter();

  // 统一 Agent Hook (v3.0)
  const {
    messages,
    tools,
    stages,
    isRunning,
    executedCount,
    workflowType,
    workflowTemplates,
    currentTurn,
    tokenCount,
    setWorkflowType,
    sendMessage,
    clearMessages,
  } = useUnifiedAgent({ initialWorkflowType: 'formula_design' });

  // 根据输入预览推荐模式，点击可切换工作流类型
  const recommendedRoute = previewMode(input) === 'workflow' ? route(input) : null;
  const handleRecommendedRouteClick = useCallback(() => {
    if (recommendedRoute?.workflowType) {
      setWorkflowType(recommendedRoute.workflowType);
    }
  }, [recommendedRoute, setWorkflowType]);

  // Token 比例
  const tokenRatio = tokenCount / TOKEN_BUDGET;

  // 键盘事件处理
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !isRunning) {
        // P1-F2 修复：将智能路由推荐类型直接作为 workflowTypeParam 传入 execute，
        // 避免 setWorkflowType 异步更新未生效导致提交旧类型（stale-closure）。
        const result = route(input.trim());
        if (result.workflowType) setWorkflowType(result.workflowType);
        sendMessage(input.trim(), result.workflowType);
        setInput('');
      }
    }
  };

  // 自动滚动（jsdom 无 scrollIntoView，用可选调用）
  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages, tools, stages]);

  // 获取模板信息
  const selectedTemplate = DEFAULT_WORKFLOW_TEMPLATES.find((t) => t.id === workflowType)
    ?? workflowTemplates.find((t) => t.id === workflowType)
    ?? DEFAULT_WORKFLOW_TEMPLATES[0];

  // 模板展示解析：DEFAULT 用 labelKey/descKey，hook 返回用 label/name/desc/description
  const templateLabel = (tpl: unknown) => {
    const o = tpl as { labelKey?: string; label?: string; name?: string } | null | undefined;
    return o ? (o.labelKey ? t(`pages.agent.${o.labelKey}`) : o.label ?? o.name ?? '') : '';
  };
  const templateDesc = (tpl: unknown) => {
    const o = tpl as { descKey?: string; desc?: string; description?: string } | null | undefined;
    return o ? (o.descKey ? t(`pages.agent.${o.descKey}`) : o.desc ?? o.description ?? '') : '';
  };

  // 清空对话
  const handleClear = useCallback(() => {
    clearMessages();
    setInput('');
  }, [clearMessages]);

  const content = (
    <div className="flex flex-col h-full bg-card" data-testid="agent-workflow-tab">
      {/* Header（对齐页面：bg-card / border-border / text-foreground） */}
      <div className="flex items-center gap-4 px-6 py-4 border-b border-border bg-card">
        <div className="w-10 h-10 rounded-[var(--radius-Apple-md)] bg-[var(--color-primary)] flex items-center justify-center text-white">
          <Bot size={20} />
        </div>
        <div className="flex-1">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            {t('pages.agent.workflowTitle')}
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300">
              {t('pages.agent.workflowBadge')}
            </span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t('pages.agent.workflowSubtitle')}
          </p>
        </div>

        {/* 智能模式指示器 — 可点击切换 */}
        {recommendedRoute && (
          <button
            onClick={handleRecommendedRouteClick}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 hover:bg-primary-100 dark:hover:bg-primary-900/40 transition-colors cursor-pointer"
            title={t('pages.agent.workflowSwitchMode')}
          >
            <Brain className="w-3.5 h-3.5 text-primary-600 dark:text-primary-300" />
            <span className="text-xs text-primary-700 dark:text-primary-300">
              {recommendedRoute.workflowType && WORKFLOW_TYPE_LABEL_KEY[recommendedRoute.workflowType]
                ? t(`pages.agent.${WORKFLOW_TYPE_LABEL_KEY[recommendedRoute.workflowType]}`)
                : recommendedRoute.workflowType}
            </span>
          </button>
        )}

        {/* 统计信息 */}
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {executedCount > 0 && (
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-muted">
              <CheckCircle2 size={12} />
              <span>{t('pages.agent.workflowExecuted', { count: executedCount })}</span>
            </div>
          )}
          <button
            onClick={() => setShowCompactionInfo(!showCompactionInfo)}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-muted transition-colors"
            title={t('pages.agent.workflowTokenTitle')}
            data-testid="token-indicator"
          >
            <Activity size={12} />
            <span>{t('pages.agent.workflowTokens', { count: tokenCount.toLocaleString() })}</span>
          </button>
          <button
            onClick={handleClear}
            disabled={isRunning}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50"
            title={t('pages.agent.workflowClearTitle')}
            aria-label={t('pages.agent.workflowClearTitle')}
          >
            <Trash2 size={12} />
          </button>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-muted text-muted-foreground transition-colors"
            title={expanded ? t('pages.agent.workflowExitFullscreen') : t('pages.agent.workflowExpandTitle')}
            aria-label={expanded ? t('pages.agent.workflowExitFullscreen') : t('pages.agent.workflowExpandTitle')}
            data-testid="workflow-expand"
          >
            {expanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            <span>{expanded ? t('pages.agent.workflowExitFullscreen') : t('pages.agent.workflowExpand')}</span>
          </button>
        </div>
      </div>

      {/* Token 使用详情 */}
      {showCompactionInfo && (
        <div className="px-6 py-2 bg-muted/40 border-b border-border">
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span>{t('pages.agent.workflowUsed', { count: tokenCount.toLocaleString() })}</span>
            <span>{t('pages.agent.workflowMsgCount', { count: messages.length })}</span>
            <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  tokenRatio >= TOKEN_DANGER_RATIO ? 'bg-error-500' :
                  tokenRatio >= TOKEN_WARN_RATIO ? 'bg-warning-500' : 'bg-success-500'
                }`}
                style={{ width: `${Math.min(tokenRatio * 100, 100)}%` }}
              />
            </div>
            <span>{t('pages.agent.workflowThreshold')}</span>
          </div>
        </div>
      )}

      {/* Message list */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 rounded-2xl bg-[var(--color-primary)] flex items-center justify-center mb-4">
              <FlaskConical className="w-8 h-8 text-white" />
            </div>
            <p className="text-sm text-foreground font-medium mb-2">
              {t('pages.agent.workflowReadyTitle')}
            </p>
            <p className="text-xs text-muted-foreground max-w-md mb-6">
              {t('pages.agent.workflowReadyDesc')}
            </p>
            <div className="flex flex-wrap gap-2 justify-center max-w-lg">
              {(QUICK_PROMPT_KEYS[workflowType] || QUICK_PROMPT_KEYS.formula_design).map((key) => (
                <button
                  key={key}
                  onClick={() => { setInput(t(`pages.agent.${key}`)); inputRef.current?.focus(); }}
                  className="text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:border-primary-400 hover:text-primary-600 dark:hover:border-primary-500 dark:hover:text-primary-300 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-all"
                >
                  {t(`pages.agent.${key}`)}
                </button>
              ))}
            </div>

            {/* 模板说明 */}
            {selectedTemplate && (
              <div className="mt-8 p-4 rounded-[var(--radius-Apple-md)] bg-card border border-border max-w-md">
                <div className="flex items-start gap-3">
                  <FileText className="w-6 h-6 text-primary-600 dark:text-primary-300" />
                  <div className="text-left">
                    <p className="text-sm font-medium text-foreground">
                      {templateLabel(selectedTemplate)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {templateDesc(selectedTemplate)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <AgentMessageList messages={messages} isRunning={isRunning} executedCount={executedCount} data-testid="message-list" />
        )}

        {/* 当前 Turn 详情 */}
        {currentTurn && (
          <div className="mt-4 p-3 rounded-[var(--radius-Apple-md)] bg-primary-50 dark:bg-primary-900/15 border border-primary-200 dark:border-primary-800">
            <div className="flex items-center gap-2 text-xs text-primary-700 dark:text-primary-300 mb-2">
              <Activity className="w-3 h-3 animate-pulse" />
              <span>{t('pages.agent.workflowTurn', { id: currentTurn.turnId.slice(-8) })}</span>
              <span className="ml-auto">{currentTurn.status}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {currentTurn.steps.map((step) => (
                <StepBadge key={step.stepId} step={step} />
              ))}
            </div>
          </div>
        )}

        {/* Workflow node visualizer */}
        <WorkflowNodeVisualizer stages={stages} isRunning={isRunning} workflowType={workflowType} />

        {/* Tool call animation */}
        {isRunning && tools.length > 0 && (
          <ToolCallDisplay tools={tools} isLoading={false} />
        )}

        {/* Running indicator */}
        {isRunning && tools.length === 0 && !currentTurn && (
          <div className="flex justify-start mt-4">
            <div className="max-w-[75%] rounded-2xl px-4 py-3 bg-card border border-border text-sm text-muted-foreground shadow-sm">
              <span className="inline-block w-2 h-2 rounded-full bg-primary-500 mr-2 animate-pulse" />
              {t('pages.agent.workflowThinking')}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="border-t border-border bg-card px-6 py-4">
        <div className="flex items-end gap-3">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('pages.agent.workflowPlaceholder')}
            rows={2}
            aria-label={t('pages.agent.workflowPlaceholder')}
            className="flex-1 resize-none rounded-[var(--radius-Apple-md)] border border-border bg-background px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
            disabled={isRunning}
            data-testid="agent-input"
          />
          <button
            onClick={() => {
              // P1-F2：发送按钮与 Enter 行为一致，将智能路由推荐类型作为
              // workflowTypeParam 传入 execute，避免读到旧类型。
              // P1-5：按钮路径补 setInput('')，与 Enter 路径行为一致（清空输入框）。
              const trimmed = input.trim();
              const result = route(trimmed);
              if (result.workflowType) setWorkflowType(result.workflowType);
              sendMessage(trimmed, result.workflowType);
              setInput('');
            }}
            disabled={isRunning || !input.trim()}
            className="px-4 py-3 rounded-[var(--radius-Apple-md)] bg-[var(--color-primary)] hover:opacity-90 disabled:bg-muted disabled:text-muted-foreground text-white text-sm font-medium transition-all disabled:cursor-not-allowed flex items-center gap-2"
          >
            <Send size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{t('pages.agent.workflowSend')}</span>
          </button>
        </div>
        <p className="text-xs text-muted-foreground mt-2 text-center">
          {t('pages.agent.workflowHint')}
        </p>
      </div>
    </div>
  );

  // 放大/全屏：通过 Portal 渲染到 body，逃出 main 的堆叠上下文，覆盖整个视口
  if (expanded) {
    return createPortal(
      <div className="fixed inset-0 z-[2000] flex flex-col bg-[var(--bg-canvas)]" data-testid="workflow-expanded">
        {content}
      </div>,
      document.body,
    );
  }
  return content;
}
