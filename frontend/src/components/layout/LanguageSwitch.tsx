/**
 * LanguageSwitch — 三语切换按钮组（公开页 + 应用壳共用）
 *
 * 切换 i18n 语言并跳转到带语言前缀的同路径（localePath），
 * 语言持久化由 i18n.ts 的 languageChanged 监听写入 localStorage，本组件不重复处理。
 *
 * ⚠️ 在无语言变体的路由（/dashboard、/login、/about 等不在 localePath 白名单里）上，
 * `localePath` 原样返回当前路径 —— 此时切换器只调用 `changeLanguage`，
 * 页面原地换语言，不产生跳转。这正是应用壳需要的行为。
 *
 * 2026-12：样式改由本组件自行 import（原住在 catalog.css，随目录路由 chunk 加载，
 * 挂到 MainLayout 时会缺失 —— 见 styles/components/language-switch.css 顶部说明）。
 */
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { localePath } from '@/i18n/localePath';
import { LOCALE_CODES, normalizeLocale, type LocaleCode } from '@/i18n/localePrefixes';
import '@/styles/components/language-switch.css';

/**
 * 按钮文案（语言的自称，按惯例不翻译）。
 * 语言清单本身来自 LOCALE_CODES，新增语言时只需补这一处标签。
 */
const LANGUAGE_LABELS: Record<LocaleCode, string> = {
  'zh-CN': '中文',
  'en-US': 'EN',
  'de-DE': 'DE',
};

export interface LanguageSwitchProps {
  /** 无障碍组名（由调用方传入已本地化的文案） */
  label: string;
  /** 紧凑变体：用于应用壳顶栏（按钮更小，整组不超过 44px 触控行高） */
  compact?: boolean;
}

export default function LanguageSwitch({ label, compact = false }: LanguageSwitchProps) {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const current = normalizeLocale(i18n.language);

  return (
    <div
      className={compact ? 'public-lang public-lang--compact' : 'public-lang'}
      role="group"
      aria-label={label}
    >
      {LOCALE_CODES.map((code) => {
        const active = code === current;
        return (
          <button
            key={code}
            type="button"
            className="public-lang__button"
            aria-pressed={active}
            lang={code}
            onClick={() => {
              void i18n.changeLanguage(code);
              // 只有白名单内（localePath 认得）的路径才会真的带上前缀；
              // 已带前缀的路径会先剥旧前缀再拼新前缀（三种语言之间来回切都正确）
              navigate(localePath(location.pathname, code), { replace: true });
            }}
          >
            {LANGUAGE_LABELS[code]}
          </button>
        );
      })}
    </div>
  );
}
