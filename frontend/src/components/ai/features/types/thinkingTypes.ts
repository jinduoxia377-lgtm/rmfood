export type ThinkingStepType =
  | 'analysis'
  | 'decomposition'
  | 'retrieval'
  | 'reasoning'
  | 'hypothesis'
  | 'validation'
  | 'decision'
  | 'synthesis'
  | 'generation'

export type ThinkingDimension =
  | 'semantic'
  | 'domain'
  | 'regulatory'
  | 'technical'
  | 'process'
  | 'efficacy'
  | 'safety'
  | 'market'
  | 'cost'

export interface ThinkingEvidence {
  id: string
  type: 'document' | 'knowledge' | 'formula' | 'research' | 'regulation' | 'patent' | 'standard' | 'case_study'
  title: string
  snippet?: string
  source?: string
  credibility: number
  relevance: number
}

export interface ThinkingBranch {
  id: string
  label: string
  hypothesis: string
  steps: string[]
  outcome?: 'accepted' | 'rejected' | 'pending' | 'merged'
  confidence: number
}

export interface ThinkingStepV3 {
  id: string
  type: ThinkingStepType
  dimension: ThinkingDimension
  title: string
  description: string
  confidence: number
  status: 'pending' | 'processing' | 'completed' | 'error' | 'skipped' | 'revised'

  parentId: string | null
  childrenIds: string[]
  branchId: string | null

  details?: string
  evidence?: ThinkingEvidence[]
  relatedData?: {
    type: 'document' | 'knowledge' | 'formula' | 'research'
    title: string
    snippet?: string
    source?: string
  }[]

  metadata: {
    timestamp: number
    durationMs?: number
    retryCount?: number
    userFeedback?: 'approved' | 'rejected' | 'revised' | null
    revisionNote?: string
    tags: string[]
  }
}

export interface DecomposedSubProblem {
  id: string
  title: string
  description: string
  priority: 'critical' | 'high' | 'medium' | 'low'
  dimension: ThinkingDimension
  dependencies: string[]
  estimatedComplexity: number
  status: 'pending' | 'analyzing' | 'completed' | 'blocked'
  output?: string
}

export interface ProblemDecompositionResult {
  originalQuestion: string
  subProblems: DecomposedSubProblem[]
  dependencyGraph: { from: string; to: string; relation: 'requires' | 'informs' | 'conflicts_with' }[]
  executionOrder: string[]
  totalEstimatedComplexity: number
  domainContext: string
}

export interface ThinkingSessionMetadata {
  sessionId: string
  startTime: number
  endTime?: number
  question: string
  totalSteps: number
  completedSteps: number
  branchesExplored: number
  dimensionsCovered: ThinkingDimension[]
  finalConfidence: number
  userInteractions: {
    timestamp: number
    action: 'approve' | 'reject' | 'revise' | 'branch' | 'skip'
    stepId: string
    detail?: string
  }[]
}

export const STEP_TYPE_CONFIG: Record<ThinkingStepType, {
  icon: string
  label: string
  color: string
  bgColor: string
  borderColor: string
  textColor: string
  description: string
}> = {
  analysis: {
    icon: 'Brain',
    label: 'ai.thinking.stepType.analysis.label',
    color: 'text-secondary-600 dark:text-secondary-700',
    bgColor: 'bg-secondary-50 dark:bg-secondary-300/20',
    borderColor: 'border-secondary-200 dark:border-secondary-800',
    textColor: 'text-secondary-700 dark:text-secondary-700',
    description: 'ai.thinking.stepType.analysis.description',
  },
  decomposition: {
    icon: 'GitFork',
    label: 'ai.thinking.stepType.decomposition.label',
    color: 'text-accent-600 dark:text-accent-700',
    bgColor: 'bg-accent-50 dark:bg-accent-300/20',
    borderColor: 'border-accent-200 dark:border-accent-800',
    textColor: 'text-accent-700 dark:text-accent-700',
    description: 'ai.thinking.stepType.decomposition.description',
  },
  retrieval: {
    icon: 'Search',
    label: 'ai.thinking.stepType.retrieval.label',
    color: 'text-success-600 dark:text-success-600',
    bgColor: 'bg-success-50 dark:bg-success-300/20',
    borderColor: 'border-success-200 dark:border-success-800',
    textColor: 'text-success-700 dark:text-success-600',
    description: 'ai.thinking.stepType.retrieval.description',
  },
  reasoning: {
    icon: 'GitBranch',
    label: 'ai.thinking.stepType.reasoning.label',
    color: 'text-accent-600 dark:text-accent-700',
    bgColor: 'bg-accent-50 dark:bg-accent-300/20',
    borderColor: 'border-accent-200 dark:border-accent-800',
    textColor: 'text-accent-700 dark:text-accent-700',
    description: 'ai.thinking.stepType.reasoning.description',
  },
  hypothesis: {
    icon: 'Lightbulb',
    label: 'ai.thinking.stepType.hypothesis.label',
    color: 'text-warning-600 dark:text-warning-700',
    bgColor: 'bg-warning-50 dark:bg-warning-300/20',
    borderColor: 'border-warning-200 dark:border-warning-800',
    textColor: 'text-warning-700 dark:text-warning-700',
    description: 'ai.thinking.stepType.hypothesis.description',
  },
  validation: {
    icon: 'ShieldCheck',
    label: 'ai.thinking.stepType.validation.label',
    color: 'text-primary-700 dark:text-primary-700',
    bgColor: 'bg-primary-50 dark:bg-primary-300/20',
    borderColor: 'border-success-200 dark:border-success-800',
    textColor: 'text-primary-700 dark:text-primary-700',
    description: 'ai.thinking.stepType.validation.description',
  },
  decision: {
    icon: 'Target',
    label: 'ai.thinking.stepType.decision.label',
    color: 'text-warning-600 dark:text-warning-700',
    bgColor: 'bg-warning-50 dark:bg-warning-300/20',
    borderColor: 'border-warning-200 dark:border-warning-800',
    textColor: 'text-warning-700 dark:text-warning-700',
    description: 'ai.thinking.stepType.decision.description',
  },
  synthesis: {
    icon: 'Layers',
    label: 'ai.thinking.stepType.synthesis.label',
    color: 'text-info-600 dark:text-info-700',
    bgColor: 'bg-info-50 dark:bg-info-300/20',
    borderColor: 'border-info-200 dark:border-info-800',
    textColor: 'text-info-700 dark:text-info-700',
    description: 'ai.thinking.stepType.synthesis.description',
  },
  generation: {
    icon: 'Sparkles',
    label: 'ai.thinking.stepType.generation.label',
    color: 'text-danger-600 dark:text-danger-700',
    bgColor: 'bg-danger-50 dark:bg-danger-300/20',
    borderColor: 'border-danger-200 dark:border-danger-800',
    textColor: 'text-danger-700 dark:text-danger-700',
    description: 'ai.thinking.stepType.generation.description',
  },
}

export const DIMENSION_CONFIG: Record<ThinkingDimension, {
  icon: string
  label: string
  color: string
  bgColor: string
  priority: number
}> = {
  semantic: { icon: 'MessageSquare', label: 'ai.thinking.dim.semantic', color: 'text-secondary-500', bgColor: 'bg-secondary-50 dark:bg-secondary-300/20', priority: 1 },
  domain: { icon: 'FlaskConical', label: 'ai.thinking.dim.domain', color: 'text-accent-500', bgColor: 'bg-accent-50 dark:bg-accent-300/20', priority: 2 },
  regulatory: { icon: 'Scale', label: 'ai.thinking.dim.regulatory', color: 'text-error-500', bgColor: 'bg-error-50 dark:bg-error-300/20', priority: 3 },
  technical: { icon: 'Microscope', label: 'ai.thinking.dim.technical', color: 'text-success-500', bgColor: 'bg-success-50 dark:bg-success-300/20', priority: 4 },
  process: { icon: 'Cog', label: 'ai.thinking.dim.process', color: 'text-neutral-500', bgColor: 'bg-neutral-50 dark:bg-neutral-900/20', priority: 5 },
  efficacy: { icon: 'TrendingUp', label: 'ai.thinking.dim.efficacy', color: 'text-success-500', bgColor: 'bg-success-50 dark:bg-success-300/20', priority: 6 },
  safety: { icon: 'ShieldAlert', label: 'ai.thinking.dim.safety', color: 'text-warning-500', bgColor: 'bg-warning-50 dark:bg-warning-300/20', priority: 7 },
  market: { icon: 'BarChart3', label: 'ai.thinking.dim.market', color: 'text-accent-500', bgColor: 'bg-accent-50 dark:bg-accent-300/20', priority: 8 },
  cost: { icon: 'DollarSign', label: 'ai.thinking.dim.cost', color: 'text-warning-500', bgColor: 'bg-warning-50 dark:bg-warning-300/20', priority: 9 },
}
