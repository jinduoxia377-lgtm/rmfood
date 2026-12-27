// @ts-check
/**
 * ESLint 9 flat config — T-H2 / M4 治理
 *
 * 规则基线：@eslint/js 推荐 + typescript-eslint 推荐 + react-hooks +
 * react-refresh。主题系统额外启用 `no-irregular-whitespace` /
 * `no-redeclare` / `no-var` 等防御规则。
 *
 * ── 2026-12 治理：ignores 补齐（此前 `eslint .` 报 177140 errors）──
 * 审计发现 177140 个 error 里只有 76 个在 `src/`，其余全是 lint 在扫
 * 不该扫的东西。按性质分四类，全部移出 lint 范围：
 *
 *   1. 构建产物：dist / dist-* / build / landing-static / package
 *      （`dist-*` 有 411 个文件 140085 个 error，每次 build 还会变）
 *   2. 第三方 vendored：public/echarts（27255 个 error，别人的压缩包）
 *   3. 缓存与工具产物：node_modules / coverage / .turbo / .vite-cache
 *   4. 临时探针脚本：根目录 `_*.mjs` 等一次性调试文件（未纳入 git）
 *
 * 判据：lint 只针对**会发版的源码**（src / scripts / e2e / benchmarks
 * 与根目录构建配置）。产物、依赖、vendored、scratch 一律不算。
 *
 * 注意：
 *  - i18n 相关规则由 eslint-plugin-i18next 提供（仅注册，默认不强制）。
 *  - 硬编码 hex 色不在 ESLint 管，由 scripts/theme-validate.ts 专责。
 */
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import i18next from 'eslint-plugin-i18next';

export default tseslint.config(
  // 忽略的目录与文件（分类理由见文件头注释）
  {
    ignores: [
      // ── 1. 构建产物 ──
      'dist/**',
      'dist-*/**', // dist-agent / dist-ai / dist-final / dist-fix / dist-landing / dist-test / dist-v8 …
      'build/**',
      'landing-static/**', // 着陆页预渲染产物（含 .bak 与日志）
      'package/**', // 生成的分发产物（含 .d.ts 与 dist）
      'tests-reports/**',

      // ── 2. 第三方 vendored ──
      'public/echarts/**', // echarts 压缩包，不参与 lint（改动它等于改上游）
      // public/sw.js 是手写 Service Worker，仍纳入 lint（globals 见下方 SW 段）

      // ── 3. 缓存与工具产物 ──
      'node_modules/**',
      'coverage/**',
      '.turbo/**',
      '.vite-cache/**',

      // ── 4. 临时探针 / scratch ──
      'temp/**',
      'temp_files/**',
      '_*/**', // 下划线前缀目录 = scratch（如 _footer-audit/），非源码
      'scripts/theme-audit/**', // 审计工具脚本（.mjs），不在 lint 范围
      'scripts/tmp-*', // 临时 bundle 试验产物（未纳入 git）
      'src/utils/_test_parse.js', // 历史遗留的损坏 scratch 脚本（非源码、未被引用），保留但不参与 lint
      // 根目录一次性调试脚本（未纳入 git，命名带下划线前缀或 audit/tmp 语义）
      // 注：flat config 的 ignores 用 minimatch 且 matchBase=false，不带 `**` 的
      // 模式只匹配「根目录」同名文件，所以这里故意不加前导 `/`（加了反而不生效）。
      '_*.{js,cjs,mjs,ts}',
      'audit-*.{js,cjs,mjs,ts}',
      'i18n-audit-*.{js,cjs,mjs,ts}',
      'charts-harness.js',
      'clear-storage.js',
      'ux-audit-login.cjs',
      'rhine-loader-harness.html',
      'chat-test.html',
      'page-output.html',
      // 历史 lint 战役留下的 300+ 个 JSON 报告与截图（不参与 lint，也无需删除）
      'lint-*.json',
      'eslint-report*.json',
      'playwright-results.json',
      '*.png',
    ],
  },

  // JS 推荐
  js.configs.recommended,

  // TypeScript 推荐（含 type-aware 关闭态）
  ...tseslint.configs.recommended,

  // 全局规则
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
    },
    rules: {
      // ── 防御性规则（主题系统 / 生产代码健壮性）──
      'no-var': 'error',
      'no-redeclare': 'error',
      'no-irregular-whitespace': 'error',
      'no-undef': 'off', // 由 tsc 管（flat config 下 typescript 解析器接管）
      'no-unused-vars': 'off', // 由 tsc 管
      // 主题系统特有：禁止硬编码 hex 色（L4 组合层除外，由 theme-validate 管）
      // 这里不开硬性 ESLint 规则，避免误报；改由 scripts/theme-validate.ts 专责。
      // 关闭对 .mjs 脚本的 react 规则误伤
      'react/prop-types': 'off',
      // 关闭 import 顺序（项目未统一）
      'import/order': 'off',
      // 允许 console（开发工具需要），但禁止 debug
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      'no-debugger': 'error',
      // Zustand persist 的 migrate 回调与旧数据反序列化边界使用 `any`
      // 属类型化债（待 TS 严格化清理），此处降为 warn 不阻断 lint
      '@typescript-eslint/no-explicit-any': 'warn',
      // 下划线前缀约定：`_` 开头的未使用变量/参数/捕获异常视为有意忽略
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },

  // React Hooks 规则（仅 .tsx / .jsx）
  {
    files: ['**/*.{tsx,jsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,

      /**
       * ── React Compiler 就绪度规则：降级为 warn ──
       *
       * eslint-plugin-react-hooks 升到 v7 后，把 5 条 React Compiler 规则
       * 一并塞进 `recommended` 并设为 error。但本仓库**没有启用 React
       * Compiler**，这些规则衡量的是「代码能否被编译器优化」，不是正确性：
       *
       *   set-state-in-effect (26)  —— effect 内同步 setState 会多一次渲染。
       *       数据加载后回填 state、props 变化时重置 state 都是这个写法，
       *       是 React 官方文档里长期推荐的模式，属性能提示而非 bug。
       *   refs (5)                  —— 渲染期读 ref。
       *   immutability (4)          —— 修改了编译器认为不可变的值。
       *   globals (1)               —— 测试里给外部变量赋值。
       *   preserve-manual-memoization (1) —— 已有 memo 无法保留，编译跳过。
       *
       * 拿编译器就绪度卡 CI，等于让 lint 永久红、把真正的 39 个
       * no-unused-vars / no-irregular-whitespace 淹没掉。故降为 warn：
       * 债务仍然可见（每次 lint 都会列出来），但不阻断合并。
       *
       * 迁移路径：引入 React Compiler 时，把这 5 条改回 error 并逐条消化。
       */
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/globals': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/set-state-in-render': 'warn',

      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },

  // i18next（注册，按需启用）
  {
    plugins: { i18next },
    // 不强制 enforce-pluralization（项目已有大量既有用法，先注册再逐步收紧）
  },

  // Cordis 插件目录（theme-pro）：以 CommonJS 形式加载，`require` / `module.exports` 为合法用法
  {
    files: ['src/theme-pro/**/*.js'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },

  // Service Worker（public/sw.js）：运行在 Worker 全局，无 window/document
  {
    files: ['public/sw.js'],
    languageOptions: {
      globals: {
        self: 'readonly',
        caches: 'readonly',
        clients: 'readonly',
        importScripts: 'readonly',
        skipWaiting: 'readonly',
        fetch: 'readonly',
        Response: 'readonly',
        Request: 'readonly',
        URL: 'readonly',
      },
    },
    rules: {
      'no-undef': 'off',
    },
  },

  // Node 脚本（scripts/ / e2e/ / benchmarks/ / 根配置）：允许 console 与 CommonJS
  {
    files: ['scripts/**/*.{js,cjs,mjs,ts}', 'e2e/**/*.{js,cjs,mjs,ts}', 'benchmarks/**/*.js', '*.config.{js,ts}'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        require: 'readonly',
        module: 'writable',
      },
    },
    rules: {
      'no-console': 'off', // CLI 脚本的输出就是 console
      '@typescript-eslint/no-require-imports': 'off',
      // 探针脚本常写 `try { … } catch {}` 静默忽略探测失败，属有意为之
      'no-empty': ['error', { allowEmptyCatch: true }],
      // 一次性诊断脚本里留几个未用的中间变量很常见，不阻断（保留为 warn 可见）
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'no-useless-escape': 'warn',
    },
  },
);
