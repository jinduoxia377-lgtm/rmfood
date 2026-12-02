/**
 * Org P0-7：组织管理写操作权限门控
 *
 * 组织页此前把用户可控 org_id（URL :id）拼入 permissions/roles/members/subscription/
 * plan/archive/export 等端点，且前端从不校验 myRole → 越权/跨租户（取决于后端）。
 * 本文件提供前端侧的「能否管理该组织」判定，供各组织组件按 myRole 隐藏/禁用写控件
 * （纵深防御；最终仍由后端逐路由鉴权）。
 */

/** 仅组织所有者/管理员可管理成员、权限、角色、订阅、计划、导出、克隆、归档 */
export function canManageOrg(role?: string | null): boolean {
  return role === 'owner' || role === 'admin';
}

/** 是否仅可查看（viewer / member / 未知） */
export function isReadOnlyOrg(role?: string | null): boolean {
  return !canManageOrg(role);
}
