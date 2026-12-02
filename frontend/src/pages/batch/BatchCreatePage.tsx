/**
 * 新建批记录页面（/batches/new）
 *
 * task-33：修复审计 P1-7 —— /batches/new 之前被 /batches/:id 路由捕获
 * （batchId=NaN → "批记录不可用"错误态）。本页提供创建入口：
 *   选择配方（下拉加载 /api/v1/formulas）+ 目标产量 + 配制人员 + 备注
 *   + 可选原料批号分配；提交 POST /api/v1/batches，成功后跳转 /batches/:id 详情。
 */
import { useMemo, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FlaskConical, Plus, Trash2, ArrowLeft } from 'lucide-react'
import { Button, Input, Textarea, Card, CardContent, CardHeader, CardTitle, CardDescription, Skeleton } from '@/components/ui'
import { formulaApi } from '@/api/formula'
import { batchApi, type CreateBatchRequest } from '@/api/batch'

/** 原料批号分配编辑行（字符串输入，提交时转 number） */
interface LotAssignRow {
  key: string
  ingredientId: string
  lotId: string
}

let rowSeq = 0

export default function BatchCreatePage() {
  const navigate = useNavigate()

  // ── 表单状态 ──────────────────────────────────────────────
  const [formulaId, setFormulaId] = useState<string>('')
  const [targetWeight, setTargetWeight] = useState<string>('')
  const [preparerId, setPreparerId] = useState<string>('')
  const [notes, setNotes] = useState<string>('')
  const [lotRows, setLotRows] = useState<LotAssignRow[]>([])
  const [error, setError] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)

  // ── 配方下拉数据（/api/v1/formulas） ───────────────────────
  const { data: formulaData, isLoading: formulasLoading } = useQuery({
    queryKey: ['formulas', 'batch-create-options'],
    queryFn: () => formulaApi.list({ page: 1, page_size: 100 }),
    staleTime: 60_000,
  })

  const formulas = formulaData?.items ?? []
  const formulaById = useMemo(() => {
    const m = new Map<number, { name: string; code?: string }>()
    for (const f of formulas) m.set(f.id, { name: f.name, code: f.code })
    return m
  }, [formulas])

  const addLotRow = () => {
    setLotRows(prev => [...prev, { key: `lot-${rowSeq++}`, ingredientId: '', lotId: '' }])
  }

  const updateLotRow = (key: string, patch: Partial<LotAssignRow>) => {
    setLotRows(prev => prev.map(r => (r.key === key ? { ...r, ...patch } : r)))
  }

  const removeLotRow = (key: string) => {
    setLotRows(prev => prev.filter(r => r.key !== key))
  }

  const handleSubmit = async () => {
    setError('')

    // ── 校验 ────────────────────────────────────────────────
    if (!formulaId) {
      setError('请选择配方')
      return
    }
    const weight = Number(targetWeight)
    if (!targetWeight || Number.isNaN(weight) || weight <= 0) {
      setError('目标产量必须为大于 0 的数值（单位：kg）')
      return
    }
    let preparer: number | undefined
    if (preparerId.trim()) {
      preparer = Number(preparerId)
      if (Number.isNaN(preparer) || preparer <= 0) {
        setError('配制人员 ID 必须为正整数')
        return
      }
    }
    // 原料批号分配：仅保留 ingredient_id 与 lot_id 均填写的行
    const assignments: Record<number, number> = {}
    for (const row of lotRows) {
      const ing = Number(row.ingredientId)
      const lot = Number(row.lotId)
      const hasIng = row.ingredientId.trim() !== ''
      const hasLot = row.lotId.trim() !== ''
      if (!hasIng && !hasLot) continue // 空行忽略
      if (hasIng && hasLot && !Number.isNaN(ing) && ing > 0 && !Number.isNaN(lot) && lot > 0) {
        assignments[ing] = lot
      } else {
        setError('原料批号分配需同时填写有效的原料 ID 与批号 ID（正整数）')
        return
      }
    }

    const payload: CreateBatchRequest = {
      formula_id: Number(formulaId),
      target_weight_kg: weight,
    }
    if (preparer !== undefined) payload.preparer_id = preparer
    if (notes.trim()) payload.notes = notes.trim()
    if (Object.keys(assignments).length > 0) payload.ingredient_lot_assignments = assignments

    setSubmitting(true)
    try {
      const batch = await batchApi.create(payload)
      navigate(`/batches/${batch.id}`)
    } catch (e: any) {
      const detail = e?.response?.data?.detail
      const msg = typeof detail === 'string'
        ? detail
        : e?.response?.data?.message || e?.message || '创建批记录失败，请稍后重试'
      setError(String(msg))
      setSubmitting(false)
    }
  }

  const inputCls =
    'flex min-h-[44px] w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-[color:var(--text-muted)] dark:placeholder:text-[color:var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <div className="min-h-screen">
      <div className="max-w-[1600px] mx-auto space-y-6 py-[var(--space-apple-lg)] px-4 sm:px-5 lg:px-[var(--space-apple-lg)]">
        {/* 页头横幅 — 对齐 BatchListPage 品牌横幅规范 */}
        <div className="surface-primary rounded-[var(--radius-Apple-md)] p-[var(--space-apple-lg)] shadow-sm">
          <div className="flex items-start gap-4">
            <div className="flex-1">
              <h1 className="text-xl font-semibold leading-snug tracking-tight flex items-center gap-2">
                <FlaskConical size={20} className="text-white/80 shrink-0" />
                新建批记录
              </h1>
              <p className="mt-1 text-sm text-white/70">
                从配方创建批记录，按比例放大各成分用量，追踪原料→批次→样品链路
              </p>
            </div>
            <Link
              to="/batches"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-Apple-sm)] bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/20 transition-colors min-h-[44px]"
            >
              <ArrowLeft size={16} />
              返回列表
            </Link>
          </div>
        </div>

        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>批记录信息</CardTitle>
            <CardDescription>配方、目标产量与配制信息（* 为必填项）</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* 配方 */}
            <div>
              <label htmlFor="batch-formula" className="block text-sm font-medium mb-1.5">
                配方 <span className="text-destructive">*</span>
              </label>
              {formulasLoading ? (
                <Skeleton className="h-[44px] w-full rounded-md" />
              ) : (
                <select
                  id="batch-formula"
                  value={formulaId}
                  onChange={e => setFormulaId(e.target.value)}
                  className={inputCls}
                  aria-label="选择配方"
                >
                  <option value="">请选择配方…</option>
                  {formulas.map(f => (
                    <option key={f.id} value={String(f.id)}>
                      {f.code ? `[${f.code}] ` : ''}{f.name}
                    </option>
                  ))}
                </select>
              )}
              {formulas.length === 0 && !formulasLoading && (
                <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                  暂无可选配方，请先在配方模块创建配方。
                </p>
              )}
            </div>

            {/* 目标产量 */}
            <div>
              <label htmlFor="batch-weight" className="block text-sm font-medium mb-1.5">
                目标产量 (kg) <span className="text-destructive">*</span>
              </label>
              <Input
                id="batch-weight"
                type="number"
                min={0}
                step="0.01"
                placeholder="例如：50"
                value={targetWeight}
                onChange={e => setTargetWeight(e.target.value)}
                aria-label="目标产量 kg"
              />
            </div>

            {/* 配制人员 */}
            <div>
              <label htmlFor="batch-preparer" className="block text-sm font-medium mb-1.5">
                配制人员 ID（选填）
              </label>
              <Input
                id="batch-preparer"
                type="number"
                min={1}
                step="1"
                placeholder="配制人员 ID"
                value={preparerId}
                onChange={e => setPreparerId(e.target.value)}
                aria-label="配制人员 ID"
              />
            </div>

            {/* 备注 */}
            <div>
              <label htmlFor="batch-notes" className="block text-sm font-medium mb-1.5">
                备注（选填）
              </label>
              <Textarea
                id="batch-notes"
                placeholder="批记录备注，例如生产环境、批间说明等"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                aria-label="备注"
                rows={3}
              />
            </div>

            {/* 原料批号分配（可选） */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-medium">原料批号分配（选填）</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addLotRow}
                  className="min-h-[36px]"
                >
                  <Plus size={14} className="mr-1" />
                  添加原料批号
                </Button>
              </div>
              <p className="text-xs text-[color:var(--text-muted)] mb-2">
                将配方中原料（ingredient_id）与具体原料批号（lot_id）绑定；留空表示不指定。
              </p>
              {lotRows.length === 0 ? (
                <div className="rounded-md border border-dashed border-[var(--border-color)] p-4 text-center text-xs text-[color:var(--text-muted)]">
                  尚未添加原料批号分配
                </div>
              ) : (
                <div className="space-y-2">
                  {lotRows.map(row => (
                    <div key={row.key} className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={1}
                        step="1"
                        placeholder="原料 ID"
                        value={row.ingredientId}
                        onChange={e => updateLotRow(row.key, { ingredientId: e.target.value })}
                        aria-label="原料 ID"
                        className="flex-1"
                      />
                      <span className="text-[color:var(--text-muted)] text-sm">→</span>
                      <Input
                        type="number"
                        min={1}
                        step="1"
                        placeholder="原料批号 ID"
                        value={row.lotId}
                        onChange={e => updateLotRow(row.key, { lotId: e.target.value })}
                        aria-label="原料批号 ID"
                        className="flex-1"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removeLotRow(row.key)}
                        aria-label="删除该原料批号分配行"
                      >
                        <Trash2 size={16} className="text-destructive" />
                      </Button>
                    </div>
                  ))}
                  {(() => {
                    const recognized = lotRows
                      .map(r => formulaById.get(Number(r.ingredientId))?.name)
                      .filter((n): n is string => !!n)
                    return recognized.length > 0 ? (
                      <p className="text-xs text-[color:var(--text-muted)]">已识别原料：{recognized.join('、')}</p>
                    ) : null
                  })()}
                </div>
              )}
            </div>

            {/* 错误提示 */}
            {error && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                {error}
              </div>
            )}

            {/* 操作 */}
            <div className="flex items-center gap-3 pt-2">
              <Button onClick={handleSubmit} disabled={submitting || formulasLoading} className="min-h-[44px]">
                {submitting ? '创建中…' : '创建批记录'}
              </Button>
              <Button variant="outline" onClick={() => navigate('/batches')} disabled={submitting} className="min-h-[44px]">
                取消
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
