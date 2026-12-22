/**
 * 合作意向分诊 API（管理员）
 *
 * 为什么单独一支而不是塞进 api/admin.ts：那支文件同时承载用户管理、账号申请队列，
 * 注释还是历史双编码；分诊是新模块，独立文件更易读，也避免动到别人正在改的文件。
 *
 * 端点（后端 backend/app/api/collaboration.py）：
 *   GET   /collaboration/inquiries          分页 + 状态/类型/关键词筛选
 *   PATCH /collaboration/inquiries/{id}     流转分诊状态
 * 两个端点都要求 ADMIN 角色；公开的 POST 提交端点在同一路径上，无需鉴权。
 */
import api from './client'

export type InquiryStatus = 'new' | 'contacted' | 'closed'
export type InquiryType = 'research' | 'partnership' | 'data' | 'other'

export interface CollaborationInquiry {
  id: number
  name: string
  email: string
  organization: string | null
  phone: string | null
  inquiry_type: InquiryType
  message: string
  consent: boolean
  status: InquiryStatus
  ip_address: string | null
  created_at: string
  updated_at: string
}

export interface CollaborationInquiryList {
  items: CollaborationInquiry[]
  total: number
  page: number
  page_size: number
  status_counts: Record<InquiryStatus, number>
}

export type InquirySort = 'newest' | 'oldest'

export interface CollaborationInquiryQuery {
  page?: number
  page_size?: number
  status?: InquiryStatus
  inquiry_type?: InquiryType
  search?: string
  /** newest = 最新提交优先；oldest = 等待最久优先 */
  sort?: InquirySort
}

export const collaborationAdminApi = {
  list: (params?: CollaborationInquiryQuery) =>
    api
      .get<CollaborationInquiryList>('/collaboration/inquiries', { params })
      .then((r) => r.data),

  get: (id: number) =>
    api
      .get<CollaborationInquiry>(`/collaboration/inquiries/${id}`)
      .then((r) => r.data),

  updateStatus: (id: number, status: InquiryStatus) =>
    api
      .patch<CollaborationInquiry>(`/collaboration/inquiries/${id}`, { status })
      .then((r) => r.data),

  /** CSV 导出：与列表同一套筛选，但不分页（导出要整批）。 */
  exportCsv: (params?: Omit<CollaborationInquiryQuery, 'page' | 'page_size'>) =>
    api
      .get<Blob>('/collaboration/inquiries/export', { params, responseType: 'blob' })
      .then((r) => r.data),
}
