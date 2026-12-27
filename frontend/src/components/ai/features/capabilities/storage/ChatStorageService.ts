/**
 * ChatStorageCapability — 统一存储能力
 *
 * 参照 DeepSeek Harness Session 持久化设计：
 * - IndexedDB 作为主存储（大容量、结构化查询）
 * - localStorage 作为性能缓存（快速读取，带版本号校验）
 * - 后端 API 作为跨设备同步层
 *
 * 统一接口替代现有的散乱存储逻辑
 *
 * @version 1.0.0
 */

import { logger } from '@/utils/safeLogger'
import type { ChatMessage } from '../../types'
import { chatHistoryStorage } from '../../services/chatHistoryStorage'
import { storageService } from '../../services/storageService'
import { ensureCsrfToken } from '../../services/chatService'
import { ChatTopic } from '../../types/chatHistory.types'
import i18n from '@/i18n'

export interface ChatStorageCapability {
  /** 保存指定会话的所有消息 */
  saveMessages(sessionId: string, messages: ChatMessage[]): Promise<void>

  /** 加载指定会话的所有消息 */
  loadMessages(sessionId: string): Promise<ChatMessage[]>

  /** 删除指定会话的消息 */
  deleteMessages(sessionId: string): Promise<void>

  /** 更新单条消息 */
  updateMessage(sessionId: string, messageId: string, updates: Partial<ChatMessage>): Promise<void>

  /** 删除单条消息 */
  deleteMessage(sessionId: string, messageId: string): Promise<void>

  /** 保存会话元数据 */
  saveSessionMeta(sessionId: string, meta: SessionMeta): Promise<void>

  /** 加载会话元数据 */
  loadSessionMeta(sessionId: string): Promise<SessionMeta | null>

  /** 列出所有会话摘要 */
  listSessions(): Promise<SessionSummary[]>

  /** 同步到后端 */
  syncToServer(sessionId: string): Promise<void>

  /** 从后端加载 */
  fetchFromServer(sessionId: string): Promise<ChatMessage[]>

  /** 从云端恢复全部会话快照（跨设备） */
  restoreFromServer(): Promise<number>

  /**
   * 批量同步本地全部会话到云端（R5）。
   *
   * 按「单批估算 ≤4MB、单条 ≤256KB」分批多次 POST /chat/sync（后端按 session id upsert，
   * 多次分批安全）。单条超 256KB 的会话先裁剪（保留最近消息 + metadata.truncated 标记），
   * 裁剪后仍超限/被后端拒绝/被 200 条上限淘汰的会话记入本地「未同步列表」并广播事件。
   *
   * @param options.force 为 true 时忽略增量水位，同步全部本地会话
   */
  syncAllToServer(options?: { force?: boolean }): Promise<SyncAllResult>

  /** 读取本地「未同步列表」（云端备份缺失的会话，UI 可据此展示提示条） */
  getUnsyncedSessions(): UnsyncedSession[]

  /**
   * 订阅同步完整性事件（服务层不直接依赖 UI/toast，由 UI 层决定 toast 或提示条）。
   * 返回取消订阅函数。
   */
  onSyncNotice(listener: (notice: SyncNotice) => void): () => void

  /** 记录删除墓碑：标记会话 id 已被本地删除（restoreFromServer 据此跳过，防云快照复活） */
  recordDeletedSession(sessionId: string): void

  /** 判断会话 id 是否在删除墓碑中 */
  isDeletedSession(sessionId: string): boolean

  /** 存量会话标题迁移：把旧30字自动标题精炼为≤5字（幂等，已≤5字自动跳过） */
  migrateLegacySessionTitles(onRetitle: (id: string, newTitle: string) => void): Promise<number>
}

export interface SessionMeta {
  title: string
  topic?: string
  tags: string[]
  /** 置顶标记；缺省视为未置顶（向后兼容旧记录） */
  pinned?: boolean
  createdAt: number
  updatedAt: number
  messageCount: number
}

export interface SessionSummary {
  id: string
  meta: SessionMeta
  messageCount: number
  /** 末条消息摘要（≤50 字，供侧栏预览/正文搜索；无消息为 ''） */
  lastMessage: string
}

/**
 * 同步拒绝原因（与后端 backend/app/api/chat.py 的 _SYNC_REJECT_* 稳定枚举对齐）。
 * `client_too_large` 为前端本地裁剪后仍超单条上限、未上传的本地原因。
 */
export type SyncRejectReason =
  | 'too_large_single'
  | 'snapshot_total_limit'
  | 'snapshot_session_limit'
  | 'invalid'
  | 'inactive_deleted'
  | 'client_too_large'

/** 一条被拒绝/跳过的会话（后端 rejected 明细同构：id/reason/bytes） */
export interface SyncRejection {
  id: string | null
  reason: SyncRejectReason | string
  bytes?: number
}

/** 本地「未同步列表」条目：会话仍保存在本设备，但云端备份缺失 */
export interface UnsyncedSession {
  id: string
  title: string
  reason: SyncRejectReason | string
  bytes?: number
  /** 记录时间戳（ms），用于淘汰最旧条目 */
  at: number
}

/** 批量同步结果 */
export interface SyncAllResult {
  /** 本次确认写入云端的会话数 */
  synced: number
  /** 被拒绝/跳过的会话（后端 rejected + 本地 client_too_large） */
  rejected: SyncRejection[]
  /** 实际发出的 POST 批次数 */
  batches: number
  /** 同步结束后的未同步列表快照 */
  unsynced: UnsyncedSession[]
}

/** 同步完整性事件（服务层 → UI 层的轻量事件，避免服务层直接 import toast/UI） */
export type SyncNotice =
  | {
    type: 'restore_incomplete'
    /** 未能恢复的会话数（= rejected.length，兼容旧 dropped 字段） */
    dropped: number
    /** 本地实际恢复的会话数 */
    restored: number
    rejected: SyncRejection[]
    /** 恢复的会话中「只恢复了最近消息」的条数（快照 metadata.truncated 标记） */
    truncated: number
  }
  | {
    type: 'sync_skipped'
    unsynced: UnsyncedSession[]
  }

/** 单会话快照构建结果（裁剪前后计数用于日志/诊断） */
interface BuiltSessionSnapshot {
  title: string
  snapshot: Record<string, unknown>
  bytes: number
  trimmed: boolean
  originalMessageCount: number
  keptMessageCount: number
}

/** 待分批上传的快照 */
interface PendingSnapshot {
  summary: SessionSummary
  snapshot: Record<string, unknown>
  bytes: number
}

const CACHE_TTL_MS = 5 * 60 * 1000 // 5分钟缓存有效期
// P0-8 删除墓碑：记录「本地已删除」的会话 id，restoreFromServer 据此跳过，
// 防止云端 /chat/sync 快照把用户已删会话复活（后端 is_active 过滤由后端任务负责，此处前端防御）。
const DELETED_SESSIONS_KEY = 'rmfood_chat_deleted_sessions_v1'
// 墓碑上限：防止无限膨胀（超出按删除时间淘汰最旧）
const MAX_DELETED_TOMBSTONES = 1000

// ===== R5 云端快照完整性（分批上传 + 未同步列表）=====
/** 后端单条会话快照上限，与 backend/app/api/chat.py `_SYNC_SNAPSHOT_MAX_SESSION_BYTES` 对齐 */
export const SYNC_SNAPSHOT_MAX_SESSION_BYTES = 256 * 1024
/**
 * 单批上传估算上限 4MB：后端对「单次请求」整体上限 5MB，留 1MB 余量给 JSON 包装与字段差异。
 * 后端按 session id upsert，多批 POST 安全；不再把所有会话塞进一次请求。
 */
export const SYNC_SNAPSHOT_BATCH_BYTES = 4 * 1024 * 1024
/** 本地「未同步列表」持久化键（只存元数据，不存消息内容） */
const UNSYNCED_SESSIONS_KEY = 'rmfood_chat_unsynced_sessions_v1'
/** 未同步列表上限：防止 localStorage 无限膨胀（超出按记录时间淘汰最旧） */
const MAX_UNSYNCED_SESSIONS = 200
/** 批量同步增量水位（上次全量/增量同步完成时间） */
const FULL_SYNC_AT_KEY = 'rmfood_chat_full_sync_at_v1'
/** 单条消息内容被裁剪时追加的可见标记 */
const CONTENT_TRUNCATED_MARKER = '\n…（内容过大，已截断）'

/**
 * 末条消息预览：先剥 Markdown 语法 + 折叠换行为空格，再截断。
 *
 * P2 修复：此前 `content.slice(0, 50)` 裸切，长公式/表格预览会出现 `###`/`|`/半截语法
 * （如 `### 方解`、`| 成分 | 克重 |`、未闭合 `` ` ``）。先剥离再截断，预览才是可读纯文本。
 */
function buildMessagePreview(content: string | undefined, maxLen: number): string {
  if (!content) return ''
  const text = content
    .replace(/```[\s\S]*?```/g, ' ')   // 围栏代码块 → 空格（保留可读，不留半截 ```）
    .replace(/`([^`]*)`/g, '$1')        // 行内代码 `x` → x
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // 链接/图片 [text](url) → text
    .replace(/^[ \t]{0,3}(#{1,6}|>|[-*+]|\d+[.)])[ \t]+/gm, '') // 标题#/引用>/列表-*/1. 前缀
    .replace(/^[ \t]{0,3}(?:[-*_][ \t]*){3,}$/gm, '') // 水平线 --- / ***
    .replace(/\|/g, ' ')                // 表格管道符
    .replace(/(\*\*|__|\*|_|~~)/g, '')  // 强调 **b** __b__ *i* _i_ ~~s~~
    .replace(/[ \t]*\n+[ \t]*/g, ' ')   // 折叠换行为空格
    .replace(/[ \t]{2,}/g, ' ')         // 折叠多空格
    .trim()
  return text.slice(0, maxLen)
}

/**
 * 各语言「新对话」默认占位标题（与 i18n `ai.chat.history.newConversation` 三语值一致）。
 * 自动命名时用于判断「当前标题是否仍是占位」——是占位才允许用首条 user 消息覆盖。
 */
export const DEFAULT_SESSION_TITLES = ['新对话', 'New Chat', 'Neuer Chat']

/**
 * 「会话/Session/Sitzung + 空格 + id 尾巴」占位模式。
 *
 * 后端 create_session 兜底生成 `会话 ${id.slice(-8)}`（如 `会话 56083270`），
 * 这类标题是**纯 id 占位、无任何内容语义**，必须识别为默认占位：
 * - 自动命名守卫据此允许覆盖（只命名一次不被它挡死）；
 * - 存量迁移据此走「占位救援」分支，用消息内容重算真实标题。
 *
 * 正则说明：`[0-9a-z]{6,}` 覆盖 8 位纯数字尾巴（`56083270`）与十六进制尾巴
 * （`a3f2b1c9`）；`/i` 让 `Session`/`Sitzung` 大小写不敏感；`[\s-]*` 容忍
 * 空格/连字符分隔。≥6 位（而非 4）避免误伤恰好 4~5 字的真实短标题。
 */
const PLACEHOLDER_ID_TAIL_RE = /^(?:会话|session|sitzung)[\s-]*[0-9a-z]{6,}$/i

/** 分支/branch 占位模式（`分支-a3f2b1` / `branch @a3f2b1` 等）。 */
const PLACEHOLDER_BRANCH_RE = /^(?:分支|branch|zweig)[\s@-]*[0-9a-z]{4,}$/i

/**
 * 判断会话标题是否仍为「默认占位」，是则允许自动命名覆盖 / 存量迁移救援。
 *
 * 占位包括：空/空白、各语言「新对话」、以及历史遗留的 id 兜底
 * （`会话 56083270` / `会话 a3f2b1c9` / `分支-a3f2b1` 等）。一旦标题是有意义内容
 * （含用户手动 rename、或已自动命名），返回 false → 不再自动覆盖（只命名一次）。
 */
export function isDefaultSessionTitle(title: string | undefined | null): boolean {
  if (!title) return true
  const t = title.trim()
  if (!t) return true
  if (DEFAULT_SESSION_TITLES.includes(t)) return true
  // 当前 i18n 语言的默认值（防未来新增语言/值未同步进 DEFAULT_SESSION_TITLES）
  const localized = i18n.t('ai.chat.history.newConversation')
  if (typeof localized === 'string' && localized && localized !== 'ai.chat.history.newConversation' && localized.trim() === t) return true
  // id 兜底形态：会话/Session/Sitzung + 空格/连字符 + id 尾巴（含「会话 56083270」纯数字尾巴）
  if (PLACEHOLDER_ID_TAIL_RE.test(t)) return true
  // 分支/branch/zweig + 可选 @/空格/连字符 + id 尾巴
  if (PLACEHOLDER_BRANCH_RE.test(t)) return true
  return false
}

/**
 * 判断是否为「id 尾巴占位」——即后端 create_session 兜底生成的 `会话 ${id.slice(-8)}`
 * （或 `分支-xxxxxx` 等裸 id 兜底）。这类标题**纯 id、无内容语义**，是存量迁移要救援的对象。
 *
 * 与 isDefaultSessionTitle 的区别：后者还包含「新对话」等语言占位；本函数**只认 id 尾巴形态**。
 * 之所以要区分：「新对话」空会话应交给正常自动命名逻辑（发首条消息时 isDefaultSessionTitle
 * 守卫放行覆盖）；而「会话 xxxxxxxx」绕过了前端自动命名（后端兜底直写 title），存量会话永不
 * 触发再命名，必须由迁移主动用消息内容重算。用户真实数据确证：15 个会话里 11 个是
 * 「会话 xxxxxxxx」，被旧逻辑当成「有意义标题」永久卡死。
 */
export function isIdTailPlaceholderTitle(title: string | undefined | null): boolean {
  if (!title) return false
  const t = title.trim()
  if (!t) return false
  return PLACEHOLDER_ID_TAIL_RE.test(t) || PLACEHOLDER_BRANCH_RE.test(t)
}

/**
 * 从消息内容派生会话标题：复用 buildMessagePreview 的剥 Markdown 逻辑（P2-D5），
 * 截断到 maxLen（默认 30）并 trim。空内容返回 ''。
 */
export function buildSessionTitle(content: string | undefined, maxLen = 30): string {
  return buildMessagePreview(content, maxLen).trim()
}

/**
 * 纯寒暄/客套词（整句去标点后等于其中之一 → 无实质内容）。
 * 用词表而非长度阈值判定，避免误伤有意义的短提问（如"失眠怎么办"）。
 */
const PURE_GREETINGS = new Set([
  '你好', '您好', 'hi', 'hello', 'hey', '嗨', '哈喽', '谢谢', '感谢', '多谢',
  'thanks', 'thank you', 'ok', '好', '嗯', '哦', '好的', '再见', '拜拜', '6', '66', '666',
])

/** 单条用户消息是否含"实质内容"（可作会话命名来源）。
 * 判定：整句去标点后若为纯寒暄词则无实质；否则只要有内容即算有实质（短提问"失眠怎么办"也算），
 * 避免旧长度阈值误伤有意义的短问题。 */
function hasSubstance(content: string | undefined): boolean {
  const core = (content ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*`>|]/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/[，。？！、,.?!；;：:～~\-—…?？]/g, '')
    .trim()
  if (!core) return false
  return !PURE_GREETINGS.has(core.toLowerCase())
}

/** 剥掉开头的寒暄/客套前缀（"你好，我想咨询…"→"咨询…"）。
 * 仅剥多字礼貌前缀；裸单字"想/请"不剥（防"想不起来"→"不起来"过度剥）。 */
function stripGreetingPrefix(content: string): string {
  return content
    .replace(/^\s*(你好|您好|hi|hello|hey|嗨|哈喽)[\s,，。.!！?？、~～\-—]*(:|：)?\s*/i, '')
    .replace(/^\s*(我想|我要|帮我|请帮我|麻烦|请问|我想问问|想问问)[\s,，]?/i, '')
    .trim() || content.trim()
}

// ===== 自动命名：领域关键词映射 + 语义兜底截断（≤5 字精炼标题）=====

/** 自动命名标题硬上限（含兜底路径）。映射标题天然 ≤5 字，兜底也截到此上限。 */
const HARD_TITLE_LEN = 5

/**
 * 药食同源领域关键词 → 精炼标题（≤5 字）词典。
 * 用户问题高度集中在「体质 / 症状 / 功效 / 食材 / 配方」，按词典顺序匹配，
 * **长词/具体词优先于泛词**（如"降尿酸"先于"尿酸"、"高血糖"先于"血糖"、
 * 具体健康主题先于末尾的泛化"配方/食材"），命中即返回映射的精炼标题。
 * 每个映射标题都必须 ≤ HARD_TITLE_LEN 字。
 */
const TOPIC_KEYWORDS: Array<[string, string]> = [
  // — 代谢 / 体检指标（具体动词+指标优先于裸指标）—
  ['降尿酸', '降尿酸'], ['尿酸', '降尿酸'], ['痛风', '降尿酸'],
  ['降血糖', '降血糖'], ['高血糖', '降血糖'], ['血糖', '降血糖'], ['糖尿病', '降血糖'], ['消渴', '降血糖'],
  ['降血压', '降血压'], ['高血压', '降血压'], ['血压', '降血压'],
  ['降血脂', '降血脂'], ['高血脂', '降血脂'], ['血脂', '降血脂'], ['降脂', '降血脂'], ['胆固醇', '降血脂'],
  // — 睡眠 / 神志 —
  ['失眠', '失眠调理'], ['睡不着', '失眠调理'], ['助眠', '失眠调理'], ['睡眠', '失眠调理'], ['安神', '失眠调理'], ['多梦', '失眠调理'],
  // — 体质 / 虚证 —
  ['湿热', '湿热体质'], ['湿气', '湿热体质'], ['祛湿', '湿热体质'], ['痰湿', '湿热体质'],
  ['气血', '气血调理'], ['气虚', '气血调理'], ['补气', '气血调理'], ['贫血', '气血调理'], ['血虚', '气血调理'],
  ['上火', '上火调理'], ['去火', '上火调理'], ['降火', '上火调理'], ['肝火', '上火调理'], ['实火', '上火调理'], ['虚火', '上火调理'],
  ['肾虚', '肾虚调理'], ['补肾', '肾虚调理'], ['腰膝酸软', '肾虚调理'],
  ['脾胃', '脾胃调理'], ['消化', '脾胃调理'], ['健脾', '脾胃调理'], ['肠胃', '脾胃调理'], ['积食', '脾胃调理'],
  ['腹胀', '脾胃调理'], ['胃痛', '脾胃调理'], ['反酸', '脾胃调理'], ['食欲不振', '脾胃调理'], ['胃', '脾胃调理'],
  ['便秘', '便秘调理'], ['排便', '便秘调理'],
  ['阳虚', '阳虚调理'], ['畏寒', '阳虚调理'], ['怕冷', '阳虚调理'], ['手脚冰凉', '阳虚调理'],
  ['阴虚', '阴虚调理'], ['盗汗', '阴虚调理'], ['五心烦热', '阴虚调理'], ['口干舌燥', '阴虚调理'],
  ['气郁', '气郁调理'], ['肝郁', '气郁调理'], ['疏肝', '疏肝理气'], ['护肝', '护肝'], ['脂肪肝', '护肝'], ['解酒', '护肝'],
  ['血瘀', '活血化瘀'], ['活血', '活血化瘀'], ['气滞', '理气'],
  // — 体重 —
  ['减肥', '减肥'], ['减重', '减肥'], ['瘦身', '减肥'], ['肥胖', '减肥'], ['燃脂', '减肥'], ['体重', '减肥'],
  // — 免疫 / 疲劳 —
  ['免疫', '免疫力'], ['免疫力', '免疫力'], ['抵抗力', '免疫力'],
  ['疲劳', '抗疲劳'], ['疲惫', '抗疲劳'], ['乏力', '抗疲劳'], ['精力', '抗疲劳'], ['提神', '抗疲劳'], ['体力', '抗疲劳'],
  // — 五官 —
  ['熬夜', '熬夜调理'], ['眼睛干涩', '明目'], ['眼干', '明目'], ['干眼', '明目'], ['明目', '明目'], ['护眼', '明目'], ['视力', '明目'],
  ['脱发', '脱发'], ['掉发', '脱发'], ['生发', '脱发'], ['白发', '乌发'],
  // — 呼吸 / 外感 —
  ['感冒', '感冒调理'], ['咳嗽', '感冒调理'], ['咽痛', '感冒调理'], ['喉咙痛', '感冒调理'], ['发烧', '感冒调理'],
  ['发热', '感冒调理'], ['流感', '感冒调理'], ['鼻塞', '感冒调理'], ['风寒', '感冒调理'], ['风热', '感冒调理'],
  ['止咳', '感冒调理'], ['化痰', '感冒调理'], ['咽炎', '感冒调理'],
  ['过敏', '过敏'], ['鼻炎', '过敏'], ['荨麻疹', '过敏'],
  // — 妇科 / 儿科 / 孕产 —
  ['月经', '调经'], ['经期', '调经'], ['痛经', '痛经'], ['妇科', '妇科调理'], ['更年期', '更年期'],
  ['备孕', '备孕'], ['孕期', '孕期调理'], ['孕妇', '孕期调理'], ['哺乳', '哺乳调理'],
  ['儿童', '儿童调理'], ['孩子', '儿童调理'], ['宝宝', '儿童调理'], ['小儿', '儿童调理'], ['小孩', '儿童调理'],
  // — 其他慢病 / 部位 —
  ['甲状腺', '甲状腺'], ['甲亢', '甲状腺'], ['结节', '结节调理'],
  ['肾结石', '排石'], ['胆结石', '排石'], ['结石', '排石'],
  ['心悸', '养心'], ['心血管', '护心'], ['冠心病', '护心'],
  ['骨质疏松', '补钙'], ['补钙', '补钙'], ['关节', '强筋骨'],
  // — 皮肤 / 美容 / 衰老 —
  ['美容', '美容养颜'], ['美白', '美容养颜'], ['养颜', '美容养颜'], ['痘痘', '祛痘'], ['痤疮', '祛痘'],
  ['皮肤', '养颜'], ['抗衰老', '抗衰老'], ['衰老', '抗衰老'], ['抗氧化', '抗衰老'],
  // — 情志 / 记忆 —
  ['焦虑', '情绪调理'], ['抑郁', '情绪调理'], ['压力', '情绪调理'], ['烦躁', '情绪调理'], ['情绪', '情绪调理'],
  ['记忆', '益智健脑'], ['健忘', '益智健脑'], ['益智', '益智健脑'], ['补脑', '益智健脑'],
  // — 泛化主题（放最后，确保具体健康主题优先命中）—
  ['药食同源', '食材功效'], ['药膳', '食材功效'], ['食疗', '食材功效'], ['食材', '食材功效'],
  ['功效', '食材功效'], ['性味', '食材功效'],
  ['配方', '配方设计'], ['方子', '配方设计'], ['配伍', '配方设计'], ['君臣佐使', '配方设计'],
  ['组方', '配方设计'], ['开方', '配方设计'],
]

/** 英文关键词 → 中文精炼标题（兜住英文提问，避免兜底截断成 "insomn" 这类半截词）。 */
const EN_TOPIC_KEYWORDS: Array<[string, string]> = [
  ['insomnia', '失眠调理'], ['sleep', '失眠调理'],
  ['gout', '降尿酸'], ['uric acid', '降尿酸'],
  ['diabet', '降血糖'], ['blood sugar', '降血糖'],
  ['blood pressure', '降血压'], ['hypertens', '降血压'],
  ['cholesterol', '降血脂'], ['lipid', '降血脂'], ['triglycerid', '降血脂'],
  ['weight loss', '减肥'], ['lose weight', '减肥'], ['obesity', '减肥'],
  ['immun', '免疫力'],
  ['cold', '感冒调理'], ['cough', '感冒调理'], ['fever', '感冒调理'], ['flu', '感冒调理'], ['sore throat', '感冒调理'],
  ['allerg', '过敏'], ['rhinitis', '过敏'],
  ['hair loss', '脱发'], ['alopecia', '脱发'],
  ['digest', '脾胃调理'], ['stomach', '脾胃调理'], ['spleen', '脾胃调理'], ['constipat', '便秘调理'],
  ['kidney', '肾虚调理'],
  ['dry eye', '明目'], ['eyesight', '明目'],
  ['skin', '养颜'], ['anti-aging', '抗衰老'], ['aging', '抗衰老'],
  ['anxiet', '情绪调理'], ['stress', '情绪调理'], ['depress', '情绪调理'],
  ['menstrual', '调经'], ['period pain', '痛经'],
  ['formula', '配方设计'], ['recipe', '配方设计'], ['compatibility', '配方设计'],
  ['food therapy', '食材功效'], ['medicinal food', '食材功效'],
]

/** 全部主题关键词（中文优先，英文兜底）。顺序即优先级。 */
const ALL_TOPIC_KEYWORDS = [...TOPIC_KEYWORDS, ...EN_TOPIC_KEYWORDS]

/** 归一化用于关键词匹配：剥 markdown、标点转空格、折叠空白、小写（保留空格以支持英文短语）。 */
function normalizeForMatch(content: string): string {
  return content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*>|_~`]/g, ' ')
    .replace(/[，。？！、；：—…·（）()【】[\]{}"'“”‘’]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** 在归一化文本里按优先级找第一个命中的主题词，返回精炼标题；未命中返回 null。 */
function matchTopicTitle(normalized: string): string | null {
  for (const [kw, title] of ALL_TOPIC_KEYWORDS) {
    if (normalized.includes(kw)) return title
  }
  return null
}

/** 兜底语义截断到 maxLen：截断点若落在英文/数字单词中间，回退到最近空格边界（避免 "insomn"）。 */
function truncateSemantic(text: string, maxLen: number): string {
  const t = text.trim()
  if (t.length <= maxLen) return t
  const cut = t.slice(0, maxLen)
  if (/[a-z0-9]$/i.test(cut) && /[a-z0-9]/i.test(t[maxLen] ?? '')) {
    const sp = cut.lastIndexOf(' ')
    if (sp > 0) return cut.slice(0, sp)
  }
  return cut
}

// 兜底去标点：剥离 CJK/英文标点与括号引号等，仅保留可读字符（用于截断前清理）。
const FALLBACK_PUNCT_RE = /[，。？！、；：,?!;:~`\-—…·（）()【】[\]{}"'“”‘’|/\\<>#*@&$%^+=\s]/g

/**
 * 从消息列表提取会话标题（≤5 字精炼标题）：
 * 1. 跳过寒暄/极短闲聊句，找第一条「有实质内容」的 user 消息（hasSubstance）；
 * 2. 剥掉开头寒暄前缀（stripGreetingPrefix）；
 * 3. **领域关键词映射**：对实质句做归一化后按优先级匹配 TOPIC/EN 词典，命中返回 ≤5 字精炼标题
 *    （如"…失眠怎么调理"→"失眠调理"、"…降尿酸…配方"→"降尿酸"）；
 * 4. **兜底语义截断**：全未命中时，剥 markdown + 去标点后截到 ≤5 字（尽量在语义边界截）。
 * 若所有 user 消息都无实质内容（纯寒暄会话），回退到第一条 user 消息（同样 ≤5 字）。
 */
export function extractSessionTitleFromMessages(
  messages: Array<{ role: string; content: string }>,
  maxLen = 30,
): string {
  const userMsgs = messages.filter(m => m.role === 'user')
  if (userMsgs.length === 0) return ''
  const substantive = userMsgs.find(m => hasSubstance(m.content))
  const source = substantive ?? userMsgs[0]
  const cleaned = substantive ? stripGreetingPrefix(source.content) : source.content

  // 1) 领域关键词映射（仅对有实质内容的句做，避免把纯寒暄误映射）
  if (substantive) {
    const topic = matchTopicTitle(normalizeForMatch(cleaned))
    if (topic) return topic
  }

  // 2) 兜底：剥 markdown → 去标点 → 语义截断到 ≤5 字（maxLen 仍作上限，但不超过硬上限）
  const cap = Math.min(maxLen, HARD_TITLE_LEN)
  const preview = buildMessagePreview(cleaned, cap)
  const noPunct = preview.replace(FALLBACK_PUNCT_RE, '')
  return truncateSemantic(noPunct, HARD_TITLE_LEN)
}

// ===== 存量会话标题迁移（旧30字自动标题 → ≤5字精炼标题）=====

/** 检查 short 的每个字符是否按序出现在 long 中（子序列，不要求连续）。 */
function isSubsequence(short: string, long: string): boolean {
  if (!short) return true
  let i = 0
  for (let j = 0; j < long.length && i < short.length; j++) {
    if (long[j] === short[i]) i++
  }
  return i === short.length
}

/** 归一化用于"前缀重叠"比较：剥 markdown + 标点/空白 → 只保留中英数字。
 * 旧自动标题 = 首条 user 消息原文前缀（buildSessionTitle 先剥 markdown/折叠空白），
 * 故比较两边都归一化到"纯中英数字"即可稳健对齐（忽略标点/空格/markdown 差异）。 */
function normalizeForPrefix(s: string): string {
  return (s || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*>|_~`]/g, ' ')
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')
    .toLowerCase()
}

/** 问句/自然语言特征（用于判定 oldTitle 是否"明显是旧自动问句"）：
 * 含中英文问号/句读，或寒暄/咨询/疑问词，或长度 ≥10 字（旧 30 字截断产物多为长句）。 */
function looksLikeLegacyQuestion(s: string): boolean {
  if (/[？?！!，,。；;]/.test(s)) return true
  if (/(你好|您好|请问|咨询|我想|帮我|麻烦|怎么办|怎么|如何|为什么|为啥|能不|可以|有没有|是不是)/.test(s)) return true
  if (s.length >= 10) return true
  return false
}

/**
 * 判定 oldTitle 是否"旧版自动命名的产物"——即首条 user 消息的前缀（误伤最小的核心判据）。
 *
 * 旧自动命名 `title = messages[0].content.slice(0,30)`，故旧标题必然与**首条 user 消息开头
 * 高度重叠**（title 就是消息开头）。而用户手动改的长名（"2024健康规划" / "我的健康规划2024" /
 * "关于饮食营养的讨论记录"）与首条消息无这种前缀/高重叠关系 → 不会误命中。
 *
 * 判定（满足其一即旧自动产物）：
 * 1. **前缀子序列**：oldTitle 归一化后是首条 user 消息**开头窗口**的子序列，且字符覆盖率 ≥85%
 *    （允许个别归一化差异）。这覆盖绝大多数旧自动标题（无标点/纯文本问句），几乎零误伤。
 * 2. **问句特征兜底**：oldTitle 明显是自然语言问句（含标点/疑问/寒暄/长度≥10），
 *    且其归一化字符**仍主要来自首条 user 消息**（覆盖率 ≥50%）——覆盖被标点打断/消息被截
 *    导致子序列检查失败的旧自动标题。手动长名（与消息无内容关联）覆盖率极低 → 不误命中。
 */
function isLegacyAutoTitle(oldTitle: string, messages: Array<{ role: string; content: string }>): boolean {
  const firstUser = messages.find(m => m.role === 'user')
  if (!firstUser) return false
  const normOld = normalizeForPrefix(oldTitle)
  const normMsg = normalizeForPrefix(firstUser.content)
  if (!normOld || !normMsg) return false

  // 1) 前缀子序列：oldTitle 字符按序出现在首条消息的开头窗口（窗口略放宽，容忍归一化差异）
  const windowLen = Math.max(normOld.length + 2, Math.min(normMsg.length, 32))
  const prefixWindow = normMsg.slice(0, windowLen)
  let i = 0
  for (let j = 0; j < prefixWindow.length && i < normOld.length; j++) {
    if (prefixWindow[j] === normOld[i]) i++
  }
  if (i / normOld.length >= 0.85) return true

  // 2) 问句特征兜底：oldTitle 像旧自动问句，且字符主要来自首条消息（整条，不限于开头窗口）
  if (looksLikeLegacyQuestion(oldTitle)) {
    let k = 0
    for (let j = 0; j < normMsg.length && k < normOld.length; j++) {
      if (normMsg[j] === normOld[k]) k++
    }
    if (k / normOld.length >= 0.5) return true
  }

  return false
}

/**
 * 判定旧标题是否应迁移为新精炼标题（纯函数，无副作用）。
 *
 * **判定规则（保守，误伤最小）：**
 * 1. 旧标题 ≤5 字 → 跳过（已迁移或用户手动设的短名，长度闸门优先保护手动短名）
 * 2. 默认占位（"新对话"等）→ 跳过（交给正常自动命名逻辑）
 * 3. 重算 extractSessionTitleFromMessages → 得到 newTitle（≤5 字）
 * 4. **旧自动产物判定**（满足其一即迁移）：
 *    a. newTitle 是旧标题（去标点后）的**子序列** — 如"失眠调理"⊂"咨询一下失眠怎么调理"
 *    b. 旧标题≥8字（旧30字截断产物多为长句）且 newTitle 有**二元组**出现在旧标题中
 *       — 如"降血糖"的"血糖"出现在"血糖高能吃什么食物"（"降"是映射新增字，不在旧标题）
 *    c. **旧标题是首条 user 消息的前缀/高重叠**（isLegacyAutoTitle）— 旧自动命名
 *       `title=首条user消息前30字`，故旧标题必与首条消息开头高度重叠；用户手动长名
 *       与消息无此关联。此条专救"关键词映射换词导致 (a)(b) 全失败"的漏网类，如
 *       "帮我看看这个方子"→"配方设计"（"方子"映射换词，bigram 无重叠）。
 * 5. 否则 → 判为用户手动改的长名，保守跳过（**宁可漏救，不可误改手动名**）
 *
 * **占位救援（优先于上述所有规则，2026-11-09 新增）：**
 * id 尾巴占位（`会话 56083270` / `会话 a3f2b1c9` / `分支-xxxxxx`）虽长（11 字 >5），
 * 但**纯 id、无内容语义**，绝不能当成"有意义标题"跳过。此前 `isDefaultSessionTitle → return null`
 * 把它们直接交给"正常自动命名"，而自动命名只在发新消息时触发（只命名一次守卫），
 * 存量会话永不触发 → **永久卡死在占位**（用户真实数据确证：15 会话里 11 个是 `会话 xxxxxxxx`）。
 * 现对这类占位**主动救援**：直接用消息内容重算真实标题（不走子序列/bigram 判定——占位与内容本无重叠）。
 * 空会话/纯寒暄重算为空 → 返回 null（保持占位，不强行改名）。
 *
 * @example
 *   shouldMigrateSessionTitle('咨询一下失眠怎么调理', [{role:'user',content:'咨询失眠怎么调理'}])
 *   // → '失眠调理'（子序列）
 *   shouldMigrateSessionTitle('血糖高能吃什么食物', [{role:'user',content:'血糖高能吃什么'}])
 *   // → '降血糖'（bigram"血糖"命中，旧标题9字≥8）
 *   shouldMigrateSessionTitle('帮我看看这个方子', [{role:'user',content:'帮我看看这个方子…'}])
 *   // → '配方设计'（规则c：旧标题是首条消息前缀，"方子"映射换词 bigram 全失败由 c 兜住）
 *   shouldMigrateSessionTitle('工作备忘', [...])
 *   // → null（≤5 字，跳过）
 *   shouldMigrateSessionTitle('我的健康规划2024', [{role:'user',content:'失眠问题'}])
 *   // → null（"失眠调理"非子序列/无bigram，且"我的健康规划2024"与首条消息无前缀重叠 → 用户自定义，不动）
 *   shouldMigrateSessionTitle('会话 56083270', [{role:'user',content:'该配方存在严重的合规性违规…'}])
 *   // → '配方设计'（占位救援：纯 id 占位，用消息重算真实标题）
 */
export function shouldMigrateSessionTitle(
  oldTitle: string,
  messages: Array<{ role: string; content: string }>,
): string | null {
  if (!oldTitle || oldTitle.length <= HARD_TITLE_LEN) return null

  // 占位救援分支：id 尾巴占位（"会话 56083270"）长度 >5 绕过了长度闸门，若不在此拦住
  // 会被下面的 isDefaultSessionTitle → return null 永久跳过。主动用消息重算真实标题。
  // 注意："新对话"等语言占位 ≤5 字已被上方长度闸门跳过（留给正常自动命名，发首条消息时覆盖）。
  if (isIdTailPlaceholderTitle(oldTitle)) {
    return extractSessionTitleFromMessages(messages) || null
  }

  if (isDefaultSessionTitle(oldTitle)) return null

  const newTitle = extractSessionTitleFromMessages(messages)
  if (!newTitle || newTitle.length > HARD_TITLE_LEN) return null

  // 剥标点/空格/特殊符号，仅保留中英数字
  const strippedOld = oldTitle.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')

  // 判定 a：子序列（新标题每个字按序出现在旧标题中）
  if (isSubsequence(newTitle, strippedOld)) return newTitle

  // 判定 b：旧标题≥8字（旧30字截断产物多为长句）且 newTitle 有二元组出现在旧标题中
  // 覆盖关键词映射引入新字的场景（如"血糖"→"降血糖"，"降"不在原句但"血糖"在）
  if (strippedOld.length >= 8) {
    for (let i = 0; i < newTitle.length - 1; i++) {
      if (strippedOld.includes(newTitle.slice(i, i + 2))) return newTitle
    }
  }

  // 判定 c：旧标题是首条 user 消息的前缀/高重叠 → 旧版自动命名产物，救回漏网类
  //（关键词映射换词致 (a)(b) 全失败的旧自动标题，如"帮我看看这个方子"→"配方设计"）
  if (isLegacyAutoTitle(oldTitle, messages)) return newTitle

  return null
}

export class ChatStorageService implements ChatStorageCapability {
  private cache = new Map<string, { messages: ChatMessage[]; timestamp: number }>()
  /** 同步完整性事件监听器（UI 层订阅；服务层不直接依赖 toast/UI） */
  private syncNoticeListeners = new Set<(notice: SyncNotice) => void>()

  async saveMessages(sessionId: string, messages: ChatMessage[]): Promise<void> {
    try {
      // P0 修复（read-modify-write）：先读现有会话，仅刷新 updatedAt/messageCount，
      // 保留用户已设置的 title / tags / pinned / topic / createdAt。
      // 旧实现硬编码 `title: 会话 ${id.slice(-8)}` + `tags: []`，导致每次保存消息都
      // 抹掉用户重命名的标题与标签（详见 reports/chat-history/02-architecture.md §2.3）。
      const existing = await chatHistoryStorage.getSession(sessionId)

      // 1. 保存到 IndexedDB（主存储）
      await chatHistoryStorage.saveSession({
        id: sessionId,
        // P1-1/P1-2：兜底标题改走 i18n「新对话」，不再裸露 id 尾巴（en/de 也不再显示中文）。
        // 正常链路 title 由 saveSessionMeta/自动命名写入，此处仅为无既有记录的防御兜底。
        title: existing?.title ?? i18n.t('ai.chat.history.newConversation'),
        messages,
        metadata: {
          topic: (existing?.metadata?.topic ?? ChatTopic.KNOWLEDGE_QUERY) as ChatTopic,
          tags: existing?.metadata?.tags ?? [],
          pinned: existing?.metadata?.pinned ?? false,
          createdAt: existing?.metadata?.createdAt ?? (messages[0]?.timestamp || Date.now()),
          updatedAt: Date.now(),
          messageCount: messages.length,
        },
      })

      // 2. 更新 localStorage 缓存
      this.cache.set(sessionId, {
        messages,
        timestamp: Date.now(),
      })

      // 3. 更新会话列表
      await this.updateSessionList(sessionId, messages)

      logger.info(`[ChatStorage] 消息已保存: ${sessionId} (${messages.length}条)`)
    } catch (error) {
      logger.error('[ChatStorage] 保存消息失败:', error)
      throw error
    }
  }

  async loadMessages(sessionId: string): Promise<ChatMessage[]> {
    try {
      // 1. 尝试从缓存加载
      const cached = this.cache.get(sessionId)
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        return cached.messages
      }

      // 2. 尝试从 IndexedDB 加载
      const session = await chatHistoryStorage.getSession(sessionId)
      if (session?.messages && session.messages.length > 0) {
        this.cache.set(sessionId, {
          messages: session.messages as unknown as ChatMessage[],
          timestamp: Date.now(),
        })
        return session.messages as unknown as ChatMessage[]
      }

      // 3. 降级：尝试从 localStorage 加载（兼容旧数据）
      const legacyMessages = this.loadFromLocalStorage(sessionId)
      if (legacyMessages.length > 0) {
        await this.saveMessages(sessionId, legacyMessages)
        return legacyMessages
      }

      return []
    } catch (error) {
      logger.error('[ChatStorage] 加载消息失败:', error)
      return []
    }
  }

  async deleteMessages(sessionId: string): Promise<void> {
    try {
      // P0-8：先记删除墓碑，防止后续 restoreFromServer 用云快照复活该会话
      this.recordDeletedSession(sessionId)
      await chatHistoryStorage.deleteSession(sessionId)
      this.cache.delete(sessionId)
      await this.removeFromSessionList(sessionId)
      logger.info(`[ChatStorage] 消息已删除: ${sessionId}`)
    } catch (error) {
      logger.error('[ChatStorage] 删除消息失败:', error)
    }
  }

  // ===== P0-8 删除墓碑（防云快照复活已删会话）=====
  private readDeletedTombstones(): Record<string, number> {
    try {
      const data = storageService.get<Record<string, number>>(DELETED_SESSIONS_KEY)
      return data && typeof data === 'object' ? data : {}
    } catch {
      return {}
    }
  }

  private writeDeletedTombstones(map: Record<string, number>): void {
    try {
      storageService.set(DELETED_SESSIONS_KEY, map)
    } catch (e) {
      logger.warn('[ChatStorage] 写入删除墓碑失败:', e)
    }
  }

  /** 记录删除墓碑：标记会话 id 已被本地删除（restoreFromServer 据此跳过，防云快照复活） */
  recordDeletedSession(sessionId: string): void {
    if (!sessionId) return
    const map = this.readDeletedTombstones()
    map[sessionId] = Date.now()
    const ids = Object.keys(map)
    if (ids.length > MAX_DELETED_TOMBSTONES) {
      // 超上限：按删除时间淘汰最旧，防 localStorage 无限膨胀
      ids.sort((a, b) => map[a] - map[b])
      for (const old of ids.slice(0, ids.length - MAX_DELETED_TOMBSTONES)) delete map[old]
    }
    this.writeDeletedTombstones(map)
  }

  /** 判断会话 id 是否在删除墓碑中 */
  isDeletedSession(sessionId: string): boolean {
    if (!sessionId) return false
    return Object.prototype.hasOwnProperty.call(this.readDeletedTombstones(), sessionId)
  }

  /**
   * 存量会话标题迁移：把旧30字自动标题精炼为≤5字。
   *
   * 异步批量、不阻塞首屏（调用方在 historySessions 渲染后后台触发）。
   * **幂等**：迁移后标题变≤5字，下次重跑自动跳过（无需版本标记）。
   * **保守**：只迁移"新标题是旧标题子序列"的旧自动标题，不碰用户手动改的名字。
   *
   * @param onRetitle 通知 React 层更新 historySessions 态（每迁移一个回调一次）
   * @returns 实际迁移的会话数
   */
  async migrateLegacySessionTitles(
    onRetitle: (id: string, newTitle: string) => void,
  ): Promise<number> {
    try {
      const sessions = await this.listSessions()
      let count = 0
      for (const s of sessions) {
        const oldTitle = s.meta.title
        // ≤5字：已迁移或用户手动短名 → 跳过（保护"降血糖"/"益智健脑"等真实精炼名）
        if (oldTitle.length <= HARD_TITLE_LEN) { continue }
        // 语言占位（"新对话"等）→ 交给正常自动命名逻辑，不在此处理。
        // 但 id 尾巴占位（"会话 56083270"）不放行——它绕过了前端自动命名（后端兜底直写），
        // 必须由本迁移救援，故用 isIdTailPlaceholderTitle 排除后继续往下走重算。
        if (isDefaultSessionTitle(oldTitle) && !isIdTailPlaceholderTitle(oldTitle)) { continue }

        // 加载消息重算标题（异步逐个处理，避免阻塞）
        const messages = await this.loadMessages(s.id)
        if (messages.length === 0) { continue }

        const newTitle = shouldMigrateSessionTitle(oldTitle, messages)
        if (!newTitle) { continue }

        // 持久化到 IndexedDB（不扰动 updatedAt，避免排序跳变）
        const meta = await this.loadSessionMeta(s.id)
        if (!meta) { continue }
        await this.saveSessionMeta(s.id, {
          ...meta,
          title: newTitle,
          updatedAt: meta.updatedAt,
        })

        // 通知 React 层更新态
        onRetitle(s.id, newTitle)

        // best-effort 同步到服务器（三存储层一致），失败不影响本地
        this.syncToServer(s.id).catch(() => {})

        count++
        logger.info(`[ChatStorage] 标题迁移: "${oldTitle}" → "${newTitle}" (${s.id})`)
      }
      if (count > 0) {
        logger.info(`[ChatStorage] 存量标题迁移完成，共迁移 ${count} 个会话`)
      }
      return count
    } catch (e) {
      logger.warn('[ChatStorage] 标题迁移执行失败:', e)
      return 0
    }
  }

  async updateMessage(sessionId: string, messageId: string, updates: Partial<ChatMessage>): Promise<void> {
    const messages = await this.loadMessages(sessionId)
    const updated = messages.map(m =>
      m.id === messageId ? { ...m, ...updates } : m
    )
    await this.saveMessages(sessionId, updated)
  }

  async deleteMessage(sessionId: string, messageId: string): Promise<void> {
    const messages = await this.loadMessages(sessionId)
    const filtered = messages.filter(m => m.id !== messageId)
    await this.saveMessages(sessionId, filtered)
  }

  async saveSessionMeta(sessionId: string, meta: SessionMeta): Promise<void> {
    try {
      // 重新保存整个 session 以更新元数据
      const existing = await chatHistoryStorage.getSession(sessionId)
      if (existing) {
        await chatHistoryStorage.saveSession({
          ...existing,
          title: meta.title,
          metadata: {
            ...existing.metadata,
            topic: (meta.topic || ChatTopic.KNOWLEDGE_QUERY) as ChatTopic,
            tags: meta.tags,
            pinned: meta.pinned ?? existing.metadata?.pinned ?? false,
            updatedAt: meta.updatedAt,
            messageCount: meta.messageCount,
          },
        })
      } else {
        // 新建 session
        await chatHistoryStorage.saveSession({
          id: sessionId,
          title: meta.title,
          messages: [],
          metadata: {
            topic: (meta.topic || ChatTopic.KNOWLEDGE_QUERY) as ChatTopic,
            tags: meta.tags,
            pinned: meta.pinned ?? false,
            createdAt: meta.createdAt,
            updatedAt: meta.updatedAt,
            messageCount: meta.messageCount,
          },
        })
      }
      logger.info(`[ChatStorage] 会话元数据已保存: ${sessionId}`)
    } catch (error) {
      logger.error('[ChatStorage] 保存会话元数据失败:', error)
    }
  }

  async loadSessionMeta(sessionId: string): Promise<SessionMeta | null> {
    try {
      const session = await chatHistoryStorage.getSession(sessionId)
      if (!session) return null
      return {
        title: session.title,
        topic: session.metadata?.topic,
        tags: session.metadata?.tags || [],
        pinned: session.metadata?.pinned ?? false,
        createdAt: session.metadata?.createdAt || 0,
        updatedAt: session.metadata?.updatedAt || 0,
        messageCount: session.metadata?.messageCount || session.messages?.length || 0,
      }
    } catch {
      return null
    }
  }

  async listSessions(): Promise<SessionSummary[]> {
    try {
      const sessions = await chatHistoryStorage.getAllSessions()
      return sessions.map(s => ({
        id: s.id,
        meta: {
          title: s.title,
          topic: s.metadata?.topic,
          tags: s.metadata?.tags || [],
          pinned: s.metadata?.pinned ?? false,
          createdAt: s.metadata?.createdAt || 0,
          updatedAt: s.metadata?.updatedAt || 0,
          messageCount: s.metadata?.messageCount || s.messages?.length || 0,
        },
        messageCount: s.metadata?.messageCount || s.messages?.length || 0,
        // 末条消息摘要（≤50 字）供侧栏预览/正文搜索；剥 Markdown + 折叠换行再截断
        lastMessage: s.messages?.length
          ? buildMessagePreview(s.messages[s.messages.length - 1]?.content, 50)
          : '',
      }))
    } catch (error) {
      logger.error('[ChatStorage] 列出会话失败:', error)
      return []
    }
  }

  async syncToServer(sessionId: string): Promise<void> {
    try {
      // R5：单会话入口签名不变（调用方很多），但超 256KB 时先裁剪再上传，
      // 裁剪后仍超限则记入「未同步列表」并通过事件告知 UI，不再静默丢会话。
      const built = await this.buildSessionSnapshot(sessionId)
      if (built.bytes > SYNC_SNAPSHOT_MAX_SESSION_BYTES) {
        this.recordUnsynced({
          id: sessionId,
          title: built.title,
          reason: 'client_too_large',
          bytes: built.bytes,
        })
        this.emitSyncNotice({ type: 'sync_skipped', unsynced: this.getUnsyncedSessions() })
        logger.warn(
          `[ChatStorage] 会话裁剪后仍超单条上限（${built.bytes}B > ${SYNC_SNAPSHOT_MAX_SESSION_BYTES}B），已跳过并记入未同步列表: ${sessionId}`,
        )
        return
      }

      // 修复：项目已改用 HttpOnly Cookie 认证，不再从 localStorage 读 token；
      // 使用同源 Cookie（credentials include）+ CSRF 头。
      // P2 修复：先 ensureCsrfToken()（GET 触发 CsrfProtectMiddleware 设置 cookie）
      // 再 POST，避免首次加载时 cookie 未初始化导致 403 静默失败。
      const rejected = await this.postSyncBatch([built.snapshot])
      const mine = rejected.find(r => r.id === sessionId)
      if (mine) {
        this.recordUnsynced({
          id: sessionId,
          title: built.title,
          reason: mine.reason,
          bytes: mine.bytes,
        })
        this.emitSyncNotice({ type: 'sync_skipped', unsynced: this.getUnsyncedSessions() })
        logger.warn(`[ChatStorage] 后端拒绝会话快照: ${sessionId} (${mine.reason})`)
      } else {
        this.clearUnsynced(sessionId)
      }
      if (built.trimmed) {
        logger.info(
          `[ChatStorage] 会话超 ${SYNC_SNAPSHOT_MAX_SESSION_BYTES}B，已裁剪后同步: ${sessionId} `
          + `(保留最近 ${built.keptMessageCount}/${built.originalMessageCount} 条消息)`,
        )
      }
      logger.info(`[ChatStorage] 会话已同步到后端: ${sessionId} (${built.keptMessageCount}条)`)
    } catch (error) {
      logger.error('[ChatStorage] 同步到后端失败:', error)
    }
  }

  /**
   * 批量同步本地全部会话到云端（R5）。
   *
   * 背景：旧实现只靠 syncToServer 逐条上传，且单条超 256KB 会被后端静默丢弃；
   * 存量会话（换设备前不再产生新消息的）也永远不会被再次上传。
   * 现在按「单批估算 ≤4MB、单条 ≤256KB」分批多次 POST，后端按 session id upsert，
   * 多批安全；单条超限先裁剪，裁剪后仍超限才跳过并记入「未同步列表」。
   */
  async syncAllToServer(options?: { force?: boolean }): Promise<SyncAllResult> {
    const result: SyncAllResult = { synced: 0, rejected: [], batches: 0, unsynced: [] }
    try {
      const summaries = await this.listSessions()
      const unsyncedIds = new Set(this.getUnsyncedSessions().map(u => u.id))
      // 增量水位：非 force 时只同步「上次批量同步后有更新」或「仍在未同步列表」的会话，
      // 避免每次进入 AI 页都重传全部历史（200 条 × 256KB 最坏可达 ~50MB）。
      const lastFullSyncAt = options?.force ? 0 : this.readFullSyncAt()
      const candidates = summaries.filter(
        s => unsyncedIds.has(s.id) || s.meta.updatedAt > lastFullSyncAt,
      )

      const pending: PendingSnapshot[] = []
      for (const summary of candidates) {
        const built = await this.buildSessionSnapshot(summary.id)
        if (built.bytes > SYNC_SNAPSHOT_MAX_SESSION_BYTES) {
          const reason: SyncRejectReason = 'client_too_large'
          this.recordUnsynced({
            id: summary.id,
            title: summary.meta.title,
            reason,
            bytes: built.bytes,
          })
          result.rejected.push({ id: summary.id, reason, bytes: built.bytes })
          continue
        }
        pending.push({ summary, snapshot: built.snapshot, bytes: built.bytes })
      }

      let batch: PendingSnapshot[] = []
      let batchBytes = 0
      const flush = async (): Promise<void> => {
        if (batch.length === 0) return
        const current = batch
        const rejected = await this.postSyncBatch(current.map(p => p.snapshot))
        result.batches += 1
        const rejectedIds = new Set(
          rejected.map(r => r.id).filter((id): id is string => typeof id === 'string' && id.length > 0),
        )
        for (const item of current) {
          if (rejectedIds.has(item.summary.id)) continue
          this.clearUnsynced(item.summary.id)
          result.synced += 1
        }
        for (const r of rejected) {
          if (!r.id) continue
          const item = current.find(p => p.summary.id === r.id)
          this.recordUnsynced({
            id: r.id,
            title: item?.summary.meta.title || r.id,
            reason: r.reason,
            bytes: r.bytes,
          })
          result.rejected.push(r)
        }
        batch = []
        batchBytes = 0
      }

      for (const item of pending) {
        // 单批不超过 4MB；加入下一条会超限时先 flush，再开新批
        if (batch.length > 0 && batchBytes + item.bytes > SYNC_SNAPSHOT_BATCH_BYTES) {
          await flush()
        }
        batch.push(item)
        batchBytes += item.bytes
      }
      await flush()

      // 所有批次成功后才推进水位；中途失败则下次重跑（upsert 幂等）
      this.writeFullSyncAt(Date.now())
      result.unsynced = this.getUnsyncedSessions()
      if (result.unsynced.length > 0) {
        this.emitSyncNotice({ type: 'sync_skipped', unsynced: result.unsynced })
      }
      logger.info(
        `[ChatStorage] 批量同步完成：${result.synced} 个会话，${result.batches} 批，`
        + `未同步 ${result.unsynced.length} 个`,
      )
      return result
    } catch (error) {
      logger.error('[ChatStorage] 批量同步失败:', error)
      result.unsynced = this.getUnsyncedSessions()
      return result
    }
  }

  /** 读取本地「未同步列表」（按记录时间倒序） */
  getUnsyncedSessions(): UnsyncedSession[] {
    const map = this.readUnsyncedMap()
    return Object.values(map)
      .filter((entry): entry is UnsyncedSession => !!entry && typeof entry.id === 'string')
      .sort((a, b) => b.at - a.at)
  }

  /** 订阅同步完整性事件；返回取消订阅函数 */
  onSyncNotice(listener: (notice: SyncNotice) => void): () => void {
    this.syncNoticeListeners.add(listener)
    return () => {
      this.syncNoticeListeners.delete(listener)
    }
  }

  async fetchFromServer(sessionId: string): Promise<ChatMessage[]> {
    try {
      // 后端路由是 /chat/sessions/{id}（复数）。
      // P2 统一会话 ID：后端 GET /chat/sessions/{session_id} 已兼容两种 ID——
      // 纯数字按主键 int id 查询；非数字（session-<ts>-<rand>）按 client_session_id
      // 精确匹配。因此这里直接传本地 sessionId 即可命中对应的服务器会话。
      // 认证使用 HttpOnly Cookie（与 restoreFromServer 一致），不再依赖 localStorage token。
      const response = await fetch(`/api/v1/chat/sessions/${encodeURIComponent(sessionId)}`, {
        credentials: 'include',
      })

      if (response.status === 422) {
        logger.warn(`[ChatStorage] 后端会话 ID 无法识别 "${sessionId}"（422）`)
        return []
      }
      if (!response.ok) return []
      const data = await response.json() as { messages?: Array<{ id: string; role: string; content: string; timestamp: number }> }
      if (!data.messages?.length) return []

      const messages: ChatMessage[] = data.messages.map(m => ({
        id: m.id,
        role: m.role as 'user' | 'assistant',
        content: m.content,
        timestamp: m.timestamp,
      }))

      await this.saveMessages(sessionId, messages)
      logger.info(`[ChatStorage] 从后端加载 ${messages.length} 条消息: ${sessionId}`)
      return messages
    } catch (error) {
      logger.error('[ChatStorage] 从后端加载失败:', error)
      return []
    }
  }

  /** 从云端恢复全部会话快照（跨设备）：拉取 POST /sync 上传过的快照并写回本地 */
  async restoreFromServer(): Promise<number> {
    try {
      // 修复：使用 HttpOnly Cookie 认证（不再读 localStorage token）
      const response = await fetch('/api/v1/chat/sync/restore', {
        credentials: 'include',
      })
      if (!response.ok) {
        logger.warn(`[ChatStorage] 云端恢复失败: HTTP ${response.status}`)
        return 0
      }
      const data = await response.json() as {
        success?: boolean
        /** 后端丢弃未恢复的会话数（超上限 / 软删 / 非法）。>0 表示本次同步非完整恢复。 */
        dropped?: number
        /** R5：未恢复会话明细（id/reason/bytes），旧后端无该字段时为 undefined */
        rejected?: SyncRejection[]
        sessions?: Array<{
          id: string
          title?: string
          messages?: Array<{ id: string; role: string; content: string; timestamp: number }>
          createdAt?: number
          updatedAt?: number
          tags?: string[]
          pinned?: boolean
          truncated?: boolean
          metadata?: { truncated?: boolean; originalMessageCount?: number; keptMessageCount?: number }
        }>
      }
      const sessions = data.sessions || []
      let restored = 0
      // R5：被裁剪后上传的会话（metadata.truncated）恢复时只含最近消息，需在 UI 明示
      let truncatedRestored = 0
      for (const s of sessions) {
        if (!s.id) continue
        // P0-8：跳过「本地已删除」的会话，防止云快照复活用户已删会话（墓碑防御）
        if (this.isDeletedSession(s.id)) {
          logger.info(`[ChatStorage] 跳过已删除会话（墓碑命中）: ${s.id}`)
          continue
        }
        const msgs: ChatMessage[] = (s.messages || []).map((m) => ({
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content,
          timestamp: m.timestamp,
        }))
        // 空会话但有元数据（pinned/tags/标题）也恢复：支持「先建会话→置顶/打标→再开聊」跨设备。
        const hasMeta = typeof s.pinned === 'boolean' && s.pinned
          || Array.isArray(s.tags) && s.tags.length > 0
          || typeof s.title === 'string' && s.title.length > 0
        if (msgs.length > 0 || hasMeta) {
          if (msgs.length > 0) {
            await this.saveMessages(s.id, msgs)
          }
          // 跨设备同步：回填 tags/pinned/title。saveMessages 只写消息+自动标题，
          // 置顶/标签/原标题需从快照显式恢复（read-modify-write，保留已有字段）。
          try {
            const existing = await this.loadSessionMeta(s.id)
            const now = Date.now()
            await this.saveSessionMeta(s.id, {
              // P1-1：兜底标题改走 i18n「新对话」，不再裸露 id 尾巴
              title: s.title || existing?.title || i18n.t('ai.chat.history.newConversation'),
              topic: existing?.topic,
              tags: Array.isArray(s.tags) ? s.tags : existing?.tags ?? [],
              pinned: typeof s.pinned === 'boolean' ? s.pinned : existing?.pinned ?? false,
              createdAt: existing?.createdAt || s.createdAt || now,
              updatedAt: existing?.updatedAt || s.updatedAt || now,
              messageCount: msgs.length,
            })
          } catch (metaErr) {
            logger.warn(`[ChatStorage] 恢复会话元数据失败（消息已恢复）: ${s.id}`, metaErr)
          }
          if (s.truncated || s.metadata?.truncated) {
            truncatedRestored += 1
            logger.warn(
              `[ChatStorage] 会话为裁剪后快照，仅恢复最近消息: ${s.id} `
              + `(${s.metadata?.keptMessageCount ?? msgs.length}/${s.metadata?.originalMessageCount ?? '?'} 条)`,
            )
          }
          restored += 1
        }
      }
      logger.info(`[ChatStorage] 云端恢复 ${restored} 个会话`)
      // R5：后端 dropped>0 或 rejected 明细非空 → 本次恢复不完整（超上限/软删/非法）。
      // 服务层不直接 import UI/toast：广播事件，由 ChatStateProvider/ChatTab 决定 toast 或提示条。
      const rejected: SyncRejection[] = Array.isArray(data.rejected) ? data.rejected : []
      const dropped = typeof data.dropped === 'number' ? data.dropped : 0
      const incompleteCount = Math.max(dropped, rejected.length)
      if (incompleteCount > 0 || truncatedRestored > 0) {
        logger.warn(
          `[ChatStorage] 云端同步非完整恢复：${incompleteCount} 个会话未能恢复`
          + `（超上限/软删/非法），本地仅恢复 ${restored} 个；裁剪后仅恢复最近消息 ${truncatedRestored} 个；`
          + `明细 ${rejected.length} 条`,
        )
        this.emitSyncNotice({
          type: 'restore_incomplete',
          dropped: incompleteCount,
          restored,
          rejected,
          truncated: truncatedRestored,
        })
      }
      return restored
    } catch (error) {
      logger.error('[ChatStorage] 云端恢复失败:', error)
      return 0
    }
  }

  // ===== 私有方法 =====

  private async updateSessionList(sessionId: string, messages: ChatMessage[]): Promise<void> {
    try {
      const sessions = this.loadSessionList()
      const existingIndex = sessions.findIndex(s => s.id === sessionId)

      const sessionData = {
        id: sessionId,
        // P0 去双轨：旧实现在此用 `messages[0].content.slice(0,30)`（裸切、未剥 markdown、独立于
        // IndexedDB 真源）自动命名，与 useChatCallbacks 的自动命名形成双轨。现改为仅镜像 IndexedDB
        // meta 的标题真值（自动命名/rename 都写那里），syncToServer 兜底读取时不再拿到裸切片旧值。
        title: (await this.loadSessionMeta(sessionId))?.title || i18n.t('ai.chat.history.newConversation'),
        messageCount: messages.length,
        lastMessage: buildMessagePreview(messages[messages.length - 1]?.content, 50),
        timestamp: messages[messages.length - 1]?.timestamp || Date.now(),
      }

      if (existingIndex >= 0) {
        sessions[existingIndex] = sessionData
      } else {
        sessions.unshift(sessionData)
      }

      // 限制最多100个会话
      if (sessions.length > 100) {
        sessions.splice(100)
      }

      storageService.set('rmfood_chat_sessions_v2', sessions)
    } catch (error) {
      logger.warn('[ChatStorage] 更新会话列表失败:', error)
    }
  }

  private async removeFromSessionList(sessionId: string): Promise<void> {
    try {
      const sessions = this.loadSessionList()
      const filtered = sessions.filter(s => s.id !== sessionId)
      storageService.set('rmfood_chat_sessions_v2', filtered)
    } catch (error) {
      logger.warn('[ChatStorage] 从会话列表移除失败:', error)
    }
  }

  // ===== R5：快照裁剪 / 分批上传 / 未同步列表 =====

  /** 估算快照 JSON 的 UTF-8 字节数（与后端 len(json.dumps(...).encode("utf-8")) 同口径） */
  private estimateSnapshotBytes(snapshot: unknown): number {
    try {
      const text = JSON.stringify(snapshot)
      return typeof text === 'string' ? new TextEncoder().encode(text).length : Number.MAX_SAFE_INTEGER
    } catch {
      return Number.MAX_SAFE_INTEGER
    }
  }

  /** 仅保留后端白名单内的消息字段，减小快照体积 */
  private toSnapshotMessages(messages: ChatMessage[]): Array<Record<string, unknown>> {
    return messages.map(m => ({
      id: m.id,
      role: m.role,
      content: m.content,
      timestamp: m.timestamp,
      sendStatus: m.sendStatus,
      retryCount: m.retryCount,
    }))
  }

  /**
   * 组装会话快照；超单条上限时裁剪为「最近消息」，并在 metadata 标记 truncated。
   * 调用方据 ``bytes`` 判断裁剪后是否仍超限（仍超限则跳过并记入未同步列表）。
   */
  private async buildSessionSnapshot(sessionId: string): Promise<BuiltSessionSnapshot> {
    const messages = await this.loadMessages(sessionId)
    // 空会话也同步：用户可能「先建会话→置顶/打标签→再开聊」，元数据需跨设备。
    const meta = await this.loadSessionMeta(sessionId)
    // P1-D2：上传 title 优先读 IndexedDB 会话 meta 真值（rename→IndexedDB→sync 链路一致），
    // localStorage 列表仅作兜底（可能是旧值/裸切片，曾导致 rename 被旧值覆盖云端造成跳变）。
    const title = meta?.title
      || this.loadSessionList().find(s => s.id === sessionId)?.title
      || i18n.t('ai.chat.history.newConversation')
    const base: Record<string, unknown> = {
      id: sessionId,
      title,
      createdAt: messages[0]?.timestamp || Date.now(),
      updatedAt: Date.now(),
      // 置顶/标签跨设备同步（元数据随快照走，restoreFromServer 回填）
      tags: meta?.tags ?? [],
      pinned: meta?.pinned ?? false,
    }

    const original = messages.length
    let snapshot = this.buildSnapshotWithMessages(base, messages, original, false)
    let bytes = this.estimateSnapshotBytes(snapshot)
    let trimmed = false

    if (bytes > SYNC_SNAPSHOT_MAX_SESSION_BYTES) {
      trimmed = true
      // ① 从最旧消息开始按比例丢弃，保留最近消息（至少留 1 条，随后做内容截断）
      let keepCount = original
      while (keepCount > 1) {
        keepCount = Math.max(1, keepCount - Math.max(1, Math.ceil(keepCount * 0.25)))
        // 注意 slice(-0) 会返回整个数组，keepCount 已保证 ≥1
        const kept = messages.slice(-keepCount)
        snapshot = this.buildSnapshotWithMessages(base, kept, original, false)
        bytes = this.estimateSnapshotBytes(snapshot)
        if (bytes <= SYNC_SNAPSHOT_MAX_SESSION_BYTES) break
      }
      // ② 仅剩 1 条仍超限（单条长回复 >256KB）→ 对该条内容二分截断，至少保住部分最新回复
      if (bytes > SYNC_SNAPSHOT_MAX_SESSION_BYTES && keepCount <= 1) {
        const latest = messages[messages.length - 1]
        if (latest && typeof latest.content === 'string') {
          let lo = 0
          let hi = latest.content.length
          let best: ChatMessage | null = null
          while (lo <= hi) {
            const mid = Math.floor((lo + hi) / 2)
            const candidateMsg: ChatMessage = {
              ...latest,
              content: latest.content.slice(0, mid) + CONTENT_TRUNCATED_MARKER,
            }
            const candidate = this.buildSnapshotWithMessages(base, [candidateMsg], original, true)
            if (this.estimateSnapshotBytes(candidate) <= SYNC_SNAPSHOT_MAX_SESSION_BYTES) {
              best = candidateMsg
              lo = mid + 1
            } else {
              hi = mid - 1
            }
          }
          if (best) {
            snapshot = this.buildSnapshotWithMessages(base, [best], original, true)
            bytes = this.estimateSnapshotBytes(snapshot)
          }
        }
      }
    }

    const keptMessageCount = Array.isArray(snapshot.messages) ? snapshot.messages.length : 0
    return { title, snapshot, bytes, trimmed, originalMessageCount: original, keptMessageCount }
  }

  /** 组装快照；裁剪发生时写入顶层 truncated 与 metadata 标记（后端白名单已放行） */
  private buildSnapshotWithMessages(
    base: Record<string, unknown>,
    messages: ChatMessage[],
    originalMessageCount: number,
    contentTruncated: boolean,
  ): Record<string, unknown> {
    const snapshot: Record<string, unknown> = {
      ...base,
      messages: this.toSnapshotMessages(messages),
    }
    const messageTruncated = messages.length < originalMessageCount
    if (messageTruncated || contentTruncated) {
      snapshot.truncated = true
      snapshot.metadata = {
        truncated: true,
        originalMessageCount,
        keptMessageCount: messages.length,
        contentTruncated,
      }
    }
    return snapshot
  }

  /** POST 一批会话快照；返回后端 rejected 明细（旧后端无该字段时为 []） */
  private async postSyncBatch(sessions: Array<Record<string, unknown>>): Promise<SyncRejection[]> {
    const csrf = await ensureCsrfToken()
    const response = await fetch('/api/v1/chat/sync', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      },
      body: JSON.stringify({ sessions }),
    })
    if (!response.ok) throw new Error(`同步失败: ${response.status}`)
    try {
      const data = await response.json() as { rejected?: unknown }
      if (!Array.isArray(data.rejected)) return []
      return data.rejected.filter(
        (r): r is SyncRejection => !!r && typeof r === 'object'
          && typeof (r as { reason?: unknown }).reason === 'string',
      )
    } catch {
      return []
    }
  }

  private readUnsyncedMap(): Record<string, UnsyncedSession> {
    try {
      const data = storageService.get<Record<string, UnsyncedSession>>(UNSYNCED_SESSIONS_KEY)
      return data && typeof data === 'object' ? data : {}
    } catch {
      return {}
    }
  }

  private writeUnsyncedMap(map: Record<string, UnsyncedSession>): void {
    const ids = Object.keys(map)
    if (ids.length > MAX_UNSYNCED_SESSIONS) {
      // 超上限：按记录时间淘汰最旧，防 localStorage 无限膨胀
      ids.sort((a, b) => map[a].at - map[b].at)
      for (const old of ids.slice(0, ids.length - MAX_UNSYNCED_SESSIONS)) delete map[old]
    }
    try {
      storageService.set(UNSYNCED_SESSIONS_KEY, map)
    } catch (e) {
      logger.warn('[ChatStorage] 写入未同步列表失败:', e)
    }
  }

  /** 记录一个未同步会话（仍保存在本设备，但云端备份缺失） */
  private recordUnsynced(entry: { id: string; title: string; reason: string; bytes?: number }): void {
    if (!entry.id) return
    const map = this.readUnsyncedMap()
    map[entry.id] = {
      id: entry.id,
      title: entry.title || entry.id,
      reason: entry.reason,
      bytes: entry.bytes,
      at: Date.now(),
    }
    this.writeUnsyncedMap(map)
  }

  /** 同步成功后把会话移出未同步列表 */
  private clearUnsynced(id: string): void {
    const map = this.readUnsyncedMap()
    if (!Object.prototype.hasOwnProperty.call(map, id)) return
    delete map[id]
    this.writeUnsyncedMap(map)
  }

  private readFullSyncAt(): number {
    try {
      const v = storageService.get<number>(FULL_SYNC_AT_KEY)
      return typeof v === 'number' && Number.isFinite(v) ? v : 0
    } catch {
      return 0
    }
  }

  private writeFullSyncAt(at: number): void {
    try {
      storageService.set(FULL_SYNC_AT_KEY, at)
    } catch (e) {
      logger.warn('[ChatStorage] 写入批量同步水位失败:', e)
    }
  }

  /** 广播同步完整性事件（单个监听器异常不影响其他监听器/主流程） */
  private emitSyncNotice(notice: SyncNotice): void {
    for (const listener of Array.from(this.syncNoticeListeners)) {
      try {
        listener(notice)
      } catch (e) {
        logger.warn('[ChatStorage] 同步事件监听器异常:', e)
      }
    }
  }

  private loadSessionList(): Array<{
    id: string
    title: string
    messageCount: number
    lastMessage: string
    timestamp: number
  }> {
    try {
      const data = storageService.get<Array<any>>('rmfood_chat_sessions_v2')
      return data || []
    } catch {
      return []
    }
  }

  private loadFromLocalStorage(sessionId: string): ChatMessage[] {
    try {
      // 兼容旧版存储键格式
      const key = `chat_session_msgs_${sessionId}`
      const data = storageService.get<ChatMessage[]>(key)
      return data || []
    } catch {
      return []
    }
  }
}

export const chatStorageService = new ChatStorageService()
export default chatStorageService
