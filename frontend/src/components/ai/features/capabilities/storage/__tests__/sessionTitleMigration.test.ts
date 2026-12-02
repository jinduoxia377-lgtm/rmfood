/**
 * 存量会话标题迁移 — 回归测试
 *
 * 锁定迁移判定逻辑（shouldMigrateSessionTitle）：
 * - 旧30字自动标题 → 迁移成 ≤5字精炼标题（子序列判定：新标题的每个字按序出现在旧标题中）
 * - 用户手动短自定义标题（≤5字）→ 不覆盖（长度守卫直接跳过）
 * - 语言占位标题（"新对话"等）→ 不迁移（isDefaultSessionTitle 守卫，交给正常自动命名）
 * - id 尾巴占位标题（"会话 56083270"）→ 占位救援：用消息重算成真实内容标题（2026-11-09 新增）
 * - 用户手动长自定义标题 → 不覆盖（新标题不是旧标题子序列 → 判为用户自定义，保守跳过）
 * - 迁移幂等：迁移后标题变≤5字，重跑自动跳过（无需版本标记）
 */
import { describe, it, expect } from 'vitest'
import {
  shouldMigrateSessionTitle,
  isDefaultSessionTitle,
  isIdTailPlaceholderTitle,
} from '../ChatStorageService'

type Msg = { role: string; content: string }
const u = (content: string): Msg => ({ role: 'user', content })
const a = (content: string): Msg => ({ role: 'assistant', content })

describe('shouldMigrateSessionTitle — 旧30字自动标题 → 迁移成≤5字', () => {
  it('场景①："咨询一下失眠怎么调理" → "失眠调理"', () => {
    const msgs: Msg[] = [u('你好'), a('你好，有什么可以帮您？'), u('咨询一下失眠怎么调理')]
    const result = shouldMigrateSessionTitle('咨询一下失眠怎么调理', msgs)
    expect(result).toBe('失眠调理')
    expect(result!.length).toBeLessThanOrEqual(5)
  })

  it('场景②："设计一个降尿酸的药食同源配方" → "降尿酸"', () => {
    const msgs: Msg[] = [u('帮我设计一个降尿酸的药食同源配方')]
    const result = shouldMigrateSessionTitle('设计一个降尿酸的药食同源配方', msgs)
    expect(result).toBe('降尿酸')
    expect(result!.length).toBeLessThanOrEqual(5)
  })

  it('寒暄长标题："你好，我想咨询一下失眠怎么调理" → "失眠调理"', () => {
    // 旧逻辑把首条user消息原文截30字当标题，含寒暄前缀
    const msgs: Msg[] = [u('你好'), a('您好'), u('我想咨询一下失眠怎么调理')]
    const result = shouldMigrateSessionTitle('你好，我想咨询一下失眠怎么调理', msgs)
    expect(result).toBe('失眠调理')
  })

  it('带markdown残留的旧标题 → 仍能正确迁移', () => {
    // 旧 buildMessagePreview 未彻底剥markdown，可能残留 ###/** 等
    const msgs: Msg[] = [u('### 湿热体质食疗方案\n**茯苓**与薏米')]
    const result = shouldMigrateSessionTitle('湿热体质食疗方案 茯苓与薏米', msgs)
    expect(result).toBe('湿热体质')
  })

  it('兜底截断的旧长标题（无关键词命中）→ 迁移为兜底≤5字', () => {
    const long = '这是一个非常长的用户提问内容远远超过三十个字的限制用来验证截断逻辑'
    const msgs: Msg[] = [u(long)]
    const oldTitle = long.slice(0, 30) // 旧逻辑截30字
    const result = shouldMigrateSessionTitle(oldTitle, msgs)
    expect(result).not.toBeNull()
    expect(result!.length).toBeLessThanOrEqual(5)
  })

  it('多个不同主题的旧长标题都能正确迁移', () => {
    const cases: Array<{ old: string; msgs: Msg[]; expected: string }> = [
      { old: '血糖高能吃什么食物', msgs: [u('血糖高能吃什么食物')], expected: '降血糖' },
      { old: '最近总是便秘怎么办', msgs: [u('最近总是便秘怎么办')], expected: '便秘调理' },
      { old: '感冒咳嗽喉咙痛怎么缓解', msgs: [u('感冒咳嗽喉咙痛怎么缓解')], expected: '感冒调理' },
      { old: '气血不足头晕乏力怎么补', msgs: [u('气血不足头晕乏力怎么补')], expected: '气血调理' },
    ]
    for (const c of cases) {
      const result = shouldMigrateSessionTitle(c.old, c.msgs)
      expect(result).toBe(c.expected)
    }
  })
})

describe('shouldMigrateSessionTitle — 用户手动短自定义标题 → 不覆盖', () => {
  it('场景③："工作备忘"（3字≤5）→ 不迁移（长度守卫）', () => {
    const msgs: Msg[] = [u('帮我设计一个降尿酸的配方')]
    const result = shouldMigrateSessionTitle('工作备忘', msgs)
    expect(result).toBeNull()
  })

  it('"测试"（2字≤5）→ 不迁移', () => {
    const result = shouldMigrateSessionTitle('测试', [u('失眠问题')])
    expect(result).toBeNull()
  })

  it('恰好5字的用户自定义标题 → 不迁移', () => {
    const result = shouldMigrateSessionTitle('我的笔记', [u('失眠问题')])
    expect(result).toBeNull()
  })
})

describe('shouldMigrateSessionTitle — 默认占位标题 → 不迁移（交给正常命名）', () => {
  it('"新对话" → null（isDefaultSessionTitle 守卫）', () => {
    const msgs: Msg[] = [u('帮我设计一个降尿酸的配方')]
    const result = shouldMigrateSessionTitle('新对话', msgs)
    expect(result).toBeNull()
  })

  it('空标题 → null', () => {
    const result = shouldMigrateSessionTitle('', [u('失眠问题')])
    expect(result).toBeNull()
  })

  // 注：旧断言「"会话 a3f2b1c9"（裸id兜底）→ null」已废弃——2026-11-09 起占位救援分支
  // 主动把 id 尾巴占位（"会话 56083270"/"会话 a3f2b1c9"）用消息重算成真实标题，
  // 见下方「占位救援：id 尾巴占位」describe 块。
})

describe('shouldMigrateSessionTitle — 用户手动长自定义标题 → 不覆盖（子序列不匹配）', () => {
  it('"我的健康规划2024" + 失眠消息 → null（"失眠调理"不是子序列）', () => {
    const msgs: Msg[] = [u('长期失眠睡不着')]
    const result = shouldMigrateSessionTitle('我的健康规划2024', msgs)
    expect(result).toBeNull()
  })

  it('"关于饮食营养的讨论记录" + 降尿酸消息 → null', () => {
    const msgs: Msg[] = [u('帮我设计一个降尿酸的配方')]
    const result = shouldMigrateSessionTitle('关于饮食营养的讨论记录', msgs)
    // "降尿酸"不是"关于饮食营养的讨论记录"的子序列 → 判为用户自定义
    expect(result).toBeNull()
  })

  it('"2024年度健康总结" + 失眠消息 → null', () => {
    const msgs: Msg[] = [u('最近失眠严重')]
    const result = shouldMigrateSessionTitle('2024年度健康总结', msgs)
    expect(result).toBeNull()
  })
})

describe('shouldMigrateSessionTitle — 漏网类：关键词映射换词（规则c：旧标题是首条消息前缀）', () => {
  /**
   * 漏网根因：旧自动命名 title=首条user消息前30字。当 TOPIC_KEYWORDS 把关键词"换词"映射
   * （如"方子"→"配方设计"），且新标题与旧title无任何2字bigram重叠也非子序列时，
   * 旧规则 (a)(b) 全失败 → 跳过 → title 永久=摘要问句。
   * 新增规则 c：旧标题是首条 user 消息的前缀/高重叠 → 判为旧自动产物 → 救回。
   */
  it('场景①："帮我看看这个方子" + 消息含"方子" → "配方设计"（原 bigram 全失败漏网）', () => {
    // 旧规则验证：strippedOld="帮我看看这个方子"(8字)，newTitle="配方设计"，
    // 子序列？"配方设计"非"帮我看看这个方子"子序列 ✗；bigram"配方/方设/设计"均不在旧title ✗ → 旧规则漏网
    const msgs: Msg[] = [u('帮我看看这个方子，按君臣佐使讲讲组方思路')]
    const result = shouldMigrateSessionTitle('帮我看看这个方子', msgs)
    expect(result).toBe('配方设计')
    expect(result!.length).toBeLessThanOrEqual(5)
  })

  it('场景①变体：消息含"方子"+"睡眠"，重算命中更高优先级"睡眠"→"失眠调理"（规则c同样救回）', () => {
    // 此例旧规则也漏网："失眠调理"非"帮我看看这个方子"子序列，bigram全不命中；
    // 规则c：旧title="帮我看看这个方子"是首条消息前缀 → 救回
    const msgs: Msg[] = [u('帮我看看这个方子，最近睡眠不好想调理一下')]
    const result = shouldMigrateSessionTitle('帮我看看这个方子', msgs)
    expect(result).toBe('失眠调理')
  })

  it('场景①b："帮我看看这个方子" 仅此一句 → "配方设计"（首条消息=旧标题本身）', () => {
    const msgs: Msg[] = [u('帮我看看这个方子')]
    const result = shouldMigrateSessionTitle('帮我看看这个方子', msgs)
    expect(result).toBe('配方设计')
  })

  it('场景②："你好我想咨询一下失眠多梦怎么调理" 寒暄长问句 → "失眠调理"', () => {
    // 消息被截，寒暄打断子序列 → 由规则c问句特征兜底（字符主要来自首条消息）
    const msgs: Msg[] = [u('我想咨询一下失眠多梦怎么调理')]
    const result = shouldMigrateSessionTitle('你好我想咨询一下失眠多梦怎么调理', msgs)
    expect(result).toBe('失眠调理')
  })

  it('场景②b："你好，我想咨询一下失眠多梦怎么调理"（带标点）→ "失眠调理"', () => {
    const msgs: Msg[] = [u('你好'), u('我想咨询一下失眠多梦怎么调理')]
    const result = shouldMigrateSessionTitle('你好，我想咨询一下失眠多梦怎么调理', msgs)
    expect(result).toBe('失眠调理')
  })

  it('"这个方子怎么配伍君臣佐使" → "配方设计"（映射换词漏网）', () => {
    const msgs: Msg[] = [u('这个方子怎么配伍君臣佐使')]
    const result = shouldMigrateSessionTitle('这个方子怎么配伍君臣佐使', msgs)
    expect(result).toBe('配方设计')
  })

  it('"帮我开个食疗方子降火" → "上火调理"（"降火"映射，"方子"另在）', () => {
    // 首条消息含"方子"与"降火"，匹配"降火"→"上火调理"（"上"是映射新增字）
    const msgs: Msg[] = [u('帮我开个食疗方子降火')]
    const result = shouldMigrateSessionTitle('帮我开个食疗方子降火', msgs)
    expect(result).toBe('上火调理')
  })
})

describe('shouldMigrateSessionTitle — 用户手动长名不误伤（与消息无内容关联）', () => {
  it('场景③："2024健康规划" + 失眠消息 → null（无标点非问句，且字符与消息重叠<50%）', () => {
    const msgs: Msg[] = [u('长期失眠睡不着怎么调理')]
    const result = shouldMigrateSessionTitle('2024健康规划', msgs)
    expect(result).toBeNull()
  })

  it('场景③b："我的健康规划2024" → null（既有回归锁定）', () => {
    const msgs: Msg[] = [u('长期失眠睡不着')]
    const result = shouldMigrateSessionTitle('我的健康规划2024', msgs)
    expect(result).toBeNull()
  })

  it('"关于饮食营养的讨论记录" → null（与降尿酸消息无前缀关联）', () => {
    const msgs: Msg[] = [u('帮我设计一个降尿酸的配方')]
    const result = shouldMigrateSessionTitle('关于饮食营养的讨论记录', msgs)
    expect(result).toBeNull()
  })

  it('"2024年度健康总结" → null', () => {
    const msgs: Msg[] = [u('最近失眠严重')]
    const result = shouldMigrateSessionTitle('2024年度健康总结', msgs)
    expect(result).toBeNull()
  })

  it('含标点的手动笔记名（但与消息无内容关联）→ null', () => {
    // 手动名含逗号（像问句特征），但归一化后字符几乎不来自首条消息 → 规则c覆盖率<50% → 不误伤
    const msgs: Msg[] = [u('帮我设计一个降尿酸的药食同源配方')]
    const result = shouldMigrateSessionTitle('会议记录,饮食,运动', msgs)
    expect(result).toBeNull()
  })
})

describe('shouldMigrateSessionTitle — 用户手动短名仍由长度闸门优先保护', () => {
  it('场景④："工作备忘"（3字≤5）→ null', () => {
    const result = shouldMigrateSessionTitle('工作备忘', [u('帮我设计一个降尿酸的配方')])
    expect(result).toBeNull()
  })

  it('"我的方子"（4字≤5）即使含"方子"关键词也不迁移（长度闸门优先）', () => {
    // 用户手动短名，即便与消息内容有关联，长度闸门优先保护
    const result = shouldMigrateSessionTitle('我的方子', [u('帮我看看这个方子')])
    expect(result).toBeNull()
  })

  it('恰好5字手动名 → null', () => {
    const result = shouldMigrateSessionTitle('健康笔记', [u('失眠问题')])
    expect(result).toBeNull()
  })
})

describe('shouldMigrateSessionTitle — 迁移幂等', () => {
  it('迁移后标题≤5字 → 再跑返回null（自然跳过，无需版本标记）', () => {
    const msgs: Msg[] = [u('帮我设计一个降尿酸的药食同源配方')]

    // 第一次：旧30字标题 → 迁移
    const first = shouldMigrateSessionTitle('设计一个降尿酸的药食同源配方', msgs)
    expect(first).toBe('降尿酸')

    // 第二次：已迁移的短标题（"降尿酸"=3字≤5）→ 跳过
    const second = shouldMigrateSessionTitle(first!, msgs) // 用迁移后的标题再跑
    expect(second).toBeNull()
  })

  it('多次调用同一输入结果一致（纯函数无副作用）', () => {
    const msgs: Msg[] = [u('咨询一下失眠怎么调理')]
    const r1 = shouldMigrateSessionTitle('咨询一下失眠怎么调理', msgs)
    const r2 = shouldMigrateSessionTitle('咨询一下失眠怎么调理', msgs)
    const r3 = shouldMigrateSessionTitle('咨询一下失眠怎么调理', msgs)
    expect(r1).toBe(r2)
    expect(r2).toBe(r3)
    expect(r1).toBe('失眠调理')
  })
})

describe('shouldMigrateSessionTitle — 边界与退化输入', () => {
  it('无user消息（纯assistant）→ null（无内容可提取）', () => {
    const result = shouldMigrateSessionTitle('某个旧长标题内容', [a('这是回答')])
    expect(result).toBeNull()
  })

  it('空消息列表 → null', () => {
    const result = shouldMigrateSessionTitle('某个旧长标题内容', [])
    expect(result).toBeNull()
  })

  it('旧标题null/undefined → null（类型安全）', () => {
    expect(shouldMigrateSessionTitle(null as any, [u('失眠')])).toBeNull()
    expect(shouldMigrateSessionTitle(undefined as any, [u('失眠')])).toBeNull()
  })
})

describe('shouldMigrateSessionTitle — 真实场景端到端验证', () => {
  /**
   * 模拟用户重启后加载历史会话的迁移场景：
   * - 2个旧30字自动标题会话 → 应迁移
   * - 1个用户手动标题"工作备忘" → 不动
   * - 1个默认占位"新对话" → 不动（交给正常命名）
   */
  it('混合场景：2个旧长标题迁移 + 1个手动标题不动 + 1个占位不动', () => {
    // 会话1：旧30字自动标题（失眠主题）
    const s1 = shouldMigrateSessionTitle(
      '你好，我想咨询一下失眠怎么调理',
      [u('你好'), u('我想咨询一下失眠怎么调理')],
    )
    expect(s1).toBe('失眠调理')

    // 会话2：旧30字自动标题（降尿酸主题）
    const s2 = shouldMigrateSessionTitle(
      '帮我设计一个降尿酸的药食同源配方详细一点',
      [u('帮我设计一个降尿酸的药食同源配方')],
    )
    expect(s2).toBe('降尿酸')

    // 会话3：用户手动标题（短自定义）
    const s3 = shouldMigrateSessionTitle(
      '工作备忘',
      [u('帮我设计一个降尿酸的配方')],
    )
    expect(s3).toBeNull() // 不覆盖

    // 会话4：默认占位
    const s4 = shouldMigrateSessionTitle(
      '新对话',
      [u('帮我设计一个降尿酸的配方')],
    )
    expect(s4).toBeNull() // 不迁移，交给正常自动命名

    // 验证：只有会话1和2被迁移
    const migrated = [s1, s2, s3, s4].filter(Boolean)
    expect(migrated).toEqual(['失眠调理', '降尿酸'])
  })

  it('迁移后所有新标题都满足≤5字硬上限', () => {
    const oldTitles = [
      '你好，我想咨询一下失眠怎么调理',
      '帮我设计一个降尿酸的药食同源配方详细一点',
      '请分析湿热体质的食疗方案给出精确克重',
      '最近血糖有点高吃什么能降血糖',
      '感冒咳嗽好几天了怎么调理',
    ]
    const msgs: Msg[] = [
      [u('你好'), u('我想咨询一下失眠怎么调理')],
      [u('帮我设计一个降尿酸的药食同源配方')],
      [u('请分析湿热体质的食疗方案给出精确克重')],
      [u('最近血糖有点高吃什么能降血糖')],
      [u('感冒咳嗽好几天了怎么调理')],
    ]
    for (let i = 0; i < oldTitles.length; i++) {
      const result = shouldMigrateSessionTitle(oldTitles[i], msgs[i])
      expect(result).not.toBeNull()
      expect(result!.length).toBeLessThanOrEqual(5)
    }
  })
})

// ===== 2026-11-09 新增：占位救援（id 尾巴占位 "会话 xxxxxxxx"）=====
//
// 真根因：后端 create_session 兜底生成 `会话 ${id.slice(-8)}`，被旧逻辑当成"有意义标题"
// 永不重命名，导致用户看到无意义占位（用户真实数据确证：15 会话里 11 个是 "会话 xxxxxxxx"）。
describe('isDefaultSessionTitle — 识别 id 尾巴占位 "会话 xxxxxxxx"', () => {
  it('识别 "会话 56083270"（会话+空格+8位数字尾巴）为占位', () => {
    expect(isDefaultSessionTitle('会话 56083270')).toBe(true)
  })

  it('识别用户真实数据里 11 个占位标题', () => {
    const placeholders = [
      '会话 56083270', '会话 29728325', '会话 63122237', '会话 75034940',
      '会话 44808132', '会话 45159643', '会话 64489817', '会话 82538453',
      '会话 15216838', '会话 15936699', '会话 57504995',
    ]
    for (const p of placeholders) {
      expect(isDefaultSessionTitle(p)).toBe(true)
    }
  })

  it('识别十六进制尾巴 "会话 a3f2b1c9"（旧裸 id 兜底，回归不破坏）', () => {
    expect(isDefaultSessionTitle('会话 a3f2b1c9')).toBe(true)
  })

  it('识别 session/Sitzung 大小写不敏感 + 英文占位', () => {
    expect(isDefaultSessionTitle('Session 56083270')).toBe(true)
    expect(isDefaultSessionTitle('session abc123')).toBe(true)
    expect(isDefaultSessionTitle('Sitzung 123456')).toBe(true)
  })

  it('识别连字符分隔 "会话-56083270"', () => {
    expect(isDefaultSessionTitle('会话-56083270')).toBe(true)
  })

  it('isIdTailPlaceholderTitle 只认 id 尾巴形态，不认 "新对话"', () => {
    expect(isIdTailPlaceholderTitle('会话 56083270')).toBe(true)
    expect(isIdTailPlaceholderTitle('分支-a3f2b1')).toBe(true)
    // "新对话"是语言占位，非 id 尾巴形态（交给正常自动命名，不由迁移救援）
    expect(isIdTailPlaceholderTitle('新对话')).toBe(false)
    expect(isIdTailPlaceholderTitle('降血糖')).toBe(false)
    expect(isIdTailPlaceholderTitle('')).toBe(false)
    expect(isIdTailPlaceholderTitle(null)).toBe(false)
  })

  it('不误判真实标题/手动短名为占位', () => {
    expect(isDefaultSessionTitle('降血糖')).toBe(false)
    expect(isDefaultSessionTitle('益智健脑')).toBe(false)
    expect(isDefaultSessionTitle('工作备忘')).toBe(false)
    expect(isDefaultSessionTitle('失眠调理')).toBe(false)
  })
})

describe('shouldMigrateSessionTitle — 占位救援：id 尾巴占位用消息重算成内容标题', () => {
  it('用户真实数据 [3]："会话 56083270" + 配方合规分析消息 → 有意义标题', () => {
    // 摘要如"该配方存在严重的合规性违规" → 关键词映射/兜底重算
    const msgs: Msg[] = [
      u('帮我分析这个配方是否存在合规性违规问题'),
      a('该配方存在严重的合规性违规……'),
    ]
    const result = shouldMigrateSessionTitle('会话 56083270', msgs)
    expect(result).not.toBeNull()
    expect(result!.length).toBeLessThanOrEqual(5)
    // "配方"关键词命中 → 配方设计（有意义内容标题，非占位）
    expect(result).toBe('配方设计')
  })

  it('用户真实数据：药材配伍问题 → "配方设计"', () => {
    const msgs: Msg[] = [u('黄芪和党参配伍有什么协同作用')]
    const result = shouldMigrateSessionTitle('会话 29728325', msgs)
    expect(result).toBe('配方设计')
  })

  it('降血糖主题占位会话 → "降血糖"', () => {
    const msgs: Msg[] = [u('血糖高吃什么食物能降血糖')]
    const result = shouldMigrateSessionTitle('会话 63122237', msgs)
    expect(result).toBe('降血糖')
  })

  it('失眠主题占位会话 → "失眠调理"', () => {
    const msgs: Msg[] = [u('你好'), u('最近失眠严重睡不着怎么调理')]
    const result = shouldMigrateSessionTitle('会话 75034940', msgs)
    expect(result).toBe('失眠调理')
  })

  it('十六进制尾巴 "会话 a3f2b1c9" + 失眠消息 → "失眠调理"（占位救援，非旧 null）', () => {
    const result = shouldMigrateSessionTitle('会话 a3f2b1c9', [u('失眠问题')])
    expect(result).toBe('失眠调理')
  })

  it('纯寒暄占位会话 → 重算为寒暄词（≤5字），不强求有意义但仍脱离占位', () => {
    // 用户只发了"你好" → extractSessionTitleFromMessages 回退首条 user 消息 "你好"
    const result = shouldMigrateSessionTitle('会话 44808132', [u('你好')])
    expect(result).toBe('你好')
  })

  it('空会话占位（0条消息）→ null（不强行改名，交给正常命名）', () => {
    // 用户真实数据 [12] "新对话"(0条消息) 走语言占位分支；这里验证 id 尾巴空会话也不迁移
    const result = shouldMigrateSessionTitle('会话 45159643', [])
    expect(result).toBeNull()
  })

  it('纯 assistant 消息（无 user）占位会话 → null', () => {
    const result = shouldMigrateSessionTitle('会话 64489817', [a('这是回答')])
    expect(result).toBeNull()
  })

  it('占位救援幂等：迁移后标题≤5字 → 再跑被长度闸门跳过', () => {
    const msgs: Msg[] = [u('帮我设计一个降尿酸的药食同源配方')]
    const first = shouldMigrateSessionTitle('会话 82538453', msgs)
    expect(first).toBe('降尿酸')
    // 第二次：已迁移成短标题"降尿酸"(3字≤5) → 长度闸门跳过
    const second = shouldMigrateSessionTitle(first!, msgs)
    expect(second).toBeNull()
  })
})

describe('shouldMigrateSessionTitle — 不误伤真实标题（用户真实数据保护）', () => {
  it('"降血糖"(3字) → null（长度闸门，用户真实数据 [0]）', () => {
    const result = shouldMigrateSessionTitle('降血糖', [u('血糖高吃什么')])
    expect(result).toBeNull()
  })

  it('"益智健脑"(4字) → null（长度闸门，用户真实数据 [1][2]）', () => {
    const result = shouldMigrateSessionTitle('益智健脑', [u('如何提高记忆力健脑益智')])
    expect(result).toBeNull()
  })

  it('"工作备忘"(4字手动名) → null', () => {
    const result = shouldMigrateSessionTitle('工作备忘', [u('帮我设计一个降尿酸的配方')])
    expect(result).toBeNull()
  })

  it('"新对话"(语言占位) → null（交给正常自动命名，不被占位救援误迁移）', () => {
    const result = shouldMigrateSessionTitle('新对话', [u('帮我设计一个降尿酸的配方')])
    expect(result).toBeNull()
  })
})

describe('isDefaultSessionTitle — 保留既有已识别形式（回归不破坏）', () => {
  it('"新对话"/"New Chat"/"Neuer Chat" 仍为占位', () => {
    expect(isDefaultSessionTitle('新对话')).toBe(true)
    expect(isDefaultSessionTitle('New Chat')).toBe(true)
    expect(isDefaultSessionTitle('Neuer Chat')).toBe(true)
  })

  it('空/空白仍为占位', () => {
    expect(isDefaultSessionTitle('')).toBe(true)
    expect(isDefaultSessionTitle('   ')).toBe(true)
    expect(isDefaultSessionTitle(undefined)).toBe(true)
    expect(isDefaultSessionTitle(null)).toBe(true)
  })

  it('"分支-xxxxxx" 裸 id 形式仍为占位', () => {
    expect(isDefaultSessionTitle('分支-a3f2b1')).toBe(true)
    expect(isDefaultSessionTitle('branch @a3f2b1')).toBe(true)
  })
})