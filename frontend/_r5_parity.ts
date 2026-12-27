/**
 * 第五轮：前端成分名解析 vs 后端 resolve_ingredient_name 的 parity 对拍。
 *
 * 目的：第四轮后端新增名称归一化（NFKC/去空白与分隔符/繁体→简体/剥形态后缀）
 * 后，前端本地计算器仍只做精确+别名两步匹配 → 「枸杞 子」「龍眼肉」「当归粉」
 * 在本地解析失败走未知兜底，而 AI 侧能解析出真实值，同一配方两个答案。
 *
 * 数据源：`tools/r5-backend-resolve.json`
 *   - `_snapshot`：后端进程内 `get_parameter_snapshot()`（当前代码下发给前端的快照）
 *   - `names`：后端 `resolve_ingredient_name` 对 60 个刁钻写法的解析结果
 *
 * 用法（cwd = D:\RMFOODFP\frontend）：
 *   1) cd ..\backend; .\venv\Scripts\python.exe -u -m scripts._r5_resolve_dump
 *   2) cd ..\frontend; npx tsx _r5_parity.ts
 */
import { readFileSync } from 'node:fs'
import { resolveIngredientNameInTable, buildNameNormalizationRules } from './src/services/stabilityIngredientName'
import type { StabilityParamsSnapshot } from './src/types/ai.api'

const API = 'http://127.0.0.1:8000/api/v1'
const DUMP = 'D:\\RMFOODFP\\tools\\r5-backend-resolve.json'

type Dump = {
  _snapshot: StabilityParamsSnapshot
  names: Record<string, { resolved: string; engine: string; known: boolean }>
}
const dump = JSON.parse(readFileSync(DUMP, 'utf8')) as Dump
const snap = dump._snapshot
const backend = dump.names

const nn = snap.name_normalization
const rules = buildNameNormalizationRules(snap)
console.log(
  `SNAPSHOT(进程内) params=${Object.keys(snap.params).length} aliases=${Object.keys(snap.aliases).length} ` +
    `nn.version=${nn?.version ?? '(缺失)'} separators=${nn?.separators?.chars?.length ?? '(缺失→兜底)'} ` +
    `maxStrips=${rules.maxSuffixStrips} suffix=${rules.stripSuffixes.length} tradMap=${Object.keys(rules.tradToSimp).length}`,
)

// 额外：线上（旧进程）快照是否已跟上 —— 需重启后端才会一致
try {
  const lr = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' }),
  })
  const lj = (await lr.json()) as { access_token?: string }
  if (lj.access_token) {
    const pr = await fetch(`${API}/stability/params`, { headers: { Authorization: `Bearer ${lj.access_token}` } })
    const pj = (await pr.json()) as { data?: StabilityParamsSnapshot }
    const live = pj.data
    const liveNn = live?.name_normalization
    const sameTrad = JSON.stringify(liveNn?.traditional_to_simplified) === JSON.stringify(nn?.traditional_to_simplified)
    const sameCounts =
      Object.keys(live?.params ?? {}).length === Object.keys(snap.params).length &&
      Object.keys(live?.aliases ?? {}).length === Object.keys(snap.aliases).length
    console.log(
      `SNAPSHOT(线上) nn.version=${liveNn?.version ?? '(缺失)'} separators=${liveNn?.separators?.chars?.length ?? '(缺失)'} ` +
        `params=${Object.keys(live?.params ?? {}).length} aliases=${Object.keys(live?.aliases ?? {}).length} ` +
        `=> ${sameTrad && sameCounts ? '与进程内一致（已生效）' : '与进程内不一致（需重启后端才生效）'}`,
    )
  }
} catch (e) {
  console.log(`SNAPSHOT(线上) 取用失败: ${String((e as Error)?.message ?? e).slice(0, 120)}`)
}

let mismatch = 0
const rows: string[] = []
for (const [name, expected] of Object.entries(backend)) {
  const got = resolveIngredientNameInTable(name, snap)
  const gotKnown = Object.prototype.hasOwnProperty.call(snap.params, got)
  const ok = got === expected.resolved && gotKnown === expected.known
  if (!ok) mismatch++
  rows.push(
    `${ok ? 'OK  ' : 'FAIL'} | ${JSON.stringify(name).padEnd(22)} | 后端=${expected.resolved.padEnd(8)} ` +
      `前端=${got.padEnd(8)} | known 后端=${expected.known ? 'Y' : 'N'} 前端=${gotKnown ? 'Y' : 'N'}`,
  )
}

console.log(rows.join('\n'))
const knownCount = Object.values(backend).filter((v) => v.known).length
console.log(`\nTOTAL ${Object.keys(backend).length} 条，后端已知命中 ${knownCount} 条，不一致 ${mismatch} 条`)
console.log(mismatch === 0 ? 'PARITY_PASS' : 'PARITY_FAIL')
process.exit(mismatch === 0 ? 0 : 1)
