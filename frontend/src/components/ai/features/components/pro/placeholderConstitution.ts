/**
 * 辨证体质倾向占位文本识别
 *
 * 后端/LLM 在信息不足时可能输出「待用户提供…」等占位 constitution。
 * 早期实现使用前缀黑名单整段剥离，误伤了「待用户提供更多信息，初步判断为…」
 * 这类含真实判断的半占位句（见审查报告 F7）。这里收紧为：
 * - 纯占位前缀（（未提供）/未提供）→ 直接判定占位
 * - 以「待用户提供」/「用户询问…非特定」开头时，仅当整段不含实质判断词才判定占位
 * - 含「初步判断/考虑/可能/多与/常见/建议」等实质结论词 → 保留
 */

const PLACEHOLDER_PREFIX_PATTERNS = [/^(（未提供）|未提供)/]

/** 实质判断词：出现任一即认为 constitution 携带真实信息，不应剥离。
 *  注意不要包含「倾向」——「体质倾向」是占位句的常见名词短语，
 *  并非实质判断（如「用户询问的体质倾向非特定单一类型」仍属占位）。 */
const SUBSTANTIVE_JUDGMENT_PATTERN = /初步判断|考虑|可能|多与|常见|建议/

/** 占位开头模式（需配合判断词守卫，避免误伤半占位句） */
const PENDING_OPENERS = [/^待用户提供.*$/, /^用户询问.*非特定.*$/]

/**
 * 判断 constitution 是否为纯占位文本（应隐藏）还是携带真实辨证信息（应保留）。
 */
export function isPlaceholderConstitution(raw: string | null | undefined): boolean {
	const text = raw?.trim() || ''
	if (!text) return true
	if (PLACEHOLDER_PREFIX_PATTERNS.some(p => p.test(text))) return true
	// 含实质判断词 → 视为真实信息，即使以「待用户提供」等开头也保留
	if (SUBSTANTIVE_JUDGMENT_PATTERN.test(text)) return false
	return PENDING_OPENERS.some(p => p.test(text))
}