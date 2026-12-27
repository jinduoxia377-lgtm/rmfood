/**
 * 门禁凭据解析（GATE-15/07 等需要登录的渲染断言共用）
 *
 * 权威来源：backend/.env 的 DEV_TEST_PASSWORD（后端 init_db 在非生产环境启动时会把
 * admin 账号密码 upsert 成该值）。优先级：
 *   THEME_GATE_PASS → DEV_TEST_PASSWORD → backend/.env 的 DEV_TEST_PASSWORD
 *
 * 不提供任何硬编码密码兜底：三者都取不到时直接抛错，由门禁如实失败，
 * 避免「脚本里的密码与开发库漂移」再次掩盖真实故障。
 * theme-gate.mjs 与 g1518.mjs 必须共用本模块，禁止各自复制解析逻辑。
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// scripts/theme-audit → 仓库根 → backend/.env
const HERE = dirname(fileURLToPath(import.meta.url));
export const BACKEND_ENV_PATH = join(HERE, '..', '..', '..', 'backend', '.env');

/** 极简 .env 解析：KEY=VALUE，忽略 # 注释与空行，去掉包裹引号；找不到返回 undefined */
export function readEnvKey(filePath, key) {
  if (!existsSync(filePath)) return undefined;
  for (const raw of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(raw);
    if (!m || m[1] !== key) continue;
    const v = m[2].trim();
    const q = v[0];
    return (q === '"' || q === "'") && v.length >= 2 && v.endsWith(q) ? v.slice(1, -1) : v;
  }
  return undefined;
}

/** 解析门禁登录密码；取不到时抛出明确错误（绝不静默回落） */
export function resolveGatePassword() {
  const pass =
    process.env.THEME_GATE_PASS ||
    process.env.DEV_TEST_PASSWORD ||
    readEnvKey(BACKEND_ENV_PATH, 'DEV_TEST_PASSWORD');
  if (!pass) {
    throw new Error(
      `未找到 DEV_TEST_PASSWORD：请设置环境变量 THEME_GATE_PASS 或 DEV_TEST_PASSWORD，` +
      `或检查 backend/.env（期望路径：${BACKEND_ENV_PATH}）`,
    );
  }
  return pass;
}
