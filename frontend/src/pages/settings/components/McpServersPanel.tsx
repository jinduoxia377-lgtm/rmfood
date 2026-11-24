/**
 * McpServersPanel — MCP 服务器管理（v3.3 P2 演进项）
 *
 * 管理外部 MCP 服务器：列表、新增/编辑、测试连接、启停、工具白名单、删除。
 * 这些服务器作为 AI 员工的外部能力（Bot capabilities 中 mcp:<server>）。
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import { Plus, Plug, Trash2, Power, PowerOff, RefreshCw, Pencil, Server, Search, ShieldAlert } from 'lucide-react';
import { Button, Badge, Input } from '@/components/ui';
import { mcpAdminApi } from '@/components/ai/bots/api';
import type { McpServerItem } from '@/components/ai/bots/api';

const EMPTY_FORM = {
  name: '',
  transport: 'http' as 'http' | 'sse' | 'stdio',
  url: '',
  command: '',
  headers: '',
  auth_token: '',
  allow_tools: '',
  visibility: 'org' as 'org' | 'private',
};

// ── P0-B：MCP URL 安全校验，对齐后端 admin_mcp_router._assert_safe_mcp_url ──
// 仅允许 http/https；拒绝 localhost/*.localhost、回环/私网/链路本地/未指定/组播/保留 IP。
// 域名（非 IP 字面量）无法在前端同步 DNS 解析，由后端 getaddrinfo 兜底（防 DNS 重绑定）。
function isForbiddenIpv4(ip: string): boolean {
  const p = ip.split('.').map((s) => Number(s));
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return false;
  const [a, b] = p;
  if (a === 127) return true;            // loopback 127/8
  if (a === 10) return true;             // private 10/8
  if (a === 172 && b >= 16 && b <= 31) return true; // private 172.16/12
  if (a === 192 && b === 168) return true;          // private 192.168/16
  if (a === 169 && b === 254) return true;          // link-local 169.254/16
  if (a === 0) return true;              // unspecified/reserved 0/8
  if (a >= 224) return true;             // multicast 224/4 + reserved 240/4
  return false;
}

function isForbiddenIpv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === '::1' || h === '::') return true;
  if (h.startsWith('fc') || h.startsWith('fd')) return true; // fc00::/7 private
  const first = parseInt(h.split(':')[0] || '0', 16);
  if (!Number.isNaN(first) && first >= 0xfe80 && first <= 0xfebf) return true; // fe80::/10 link-local
  if (h.startsWith('ff')) return true;   // ff00::/8 multicast
  return false;
}

function validateMcpUrl(rawUrl: string): string | null {
  const url = rawUrl.trim();
  if (!url) return i18n.t('pages.settings.mcpPanel.urlRequired');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return i18n.t('pages.settings.mcpPanel.urlInvalid');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return i18n.t('pages.settings.mcpPanel.urlProtocol');
  const host = parsed.hostname.toLowerCase();
  if (!host) return i18n.t('pages.settings.mcpPanel.urlHost');
  if (host === 'localhost' || host.endsWith('.localhost')) return i18n.t('pages.settings.mcpPanel.urlLocalhost');
  const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  const isIpv6 = host.includes(':');
  if (isIpv4 && isForbiddenIpv4(host)) return i18n.t('pages.settings.mcpPanel.urlPrivate');
  if (isIpv6 && isForbiddenIpv6(host)) return i18n.t('pages.settings.mcpPanel.urlPrivate');
  // 域名启发式：拒绝常见内部 TLD（后端会做 DNS 解析兜底）
  if (!isIpv4 && !isIpv6 && /\.(local|internal|lan|home|corp|intranet)$/i.test(host)) return i18n.t('pages.settings.mcpPanel.urlInternal');
  return null;
}

// MCP 管理接口为 admin-only：list() 对非 admin 用户返回 403。
// 单独区分「无权限」状态，避免被伪装成「空列表」或「加载失败」。
function isForbiddenError(e: unknown): boolean {
  return (e as { response?: { status?: number } } | null)?.response?.status === 403;
}

export function McpServersPanel() {
  const { t } = useTranslation();
  const [servers, setServers] = useState<McpServerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 403 无权限：与「空数据」「加载失败」区分的独立状态
  const [forbidden, setForbidden] = useState(false);
  const [editing, setEditing] = useState<McpServerItem | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ tools: string[] } | null>(null);
  // P0-B：列表搜索（按名称）+ 传输类型筛选（纯前端过滤）
  const [search, setSearch] = useState('');
  const [transportFilter, setTransportFilter] = useState<'all' | 'http' | 'sse' | 'stdio'>('all');

  // P0-B：URL 实时校验（空串不报错，保存按钮已按 !form.url.trim() 禁用）。
  // stdio 传输不需要 URL，跳过 URL 校验。
  const urlError = form.transport !== 'stdio' && form.url.trim() ? validateMcpUrl(form.url) : null;

  // P0-B：前端过滤后的列表
  const filteredServers = servers.filter((s) => {
    if (transportFilter !== 'all' && s.transport !== transportFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && !s.name.toLowerCase().includes(q)) return false;
    return true;
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const items = await mcpAdminApi.list();
      setServers(items);
      setError(null);
      setForbidden(false);
    } catch (e) {
      if (isForbiddenError(e)) {
        // admin-only 接口对非 admin 返回 403：明确呈现「需要管理员权限」空态，而非静默空白
        setForbidden(true);
        setServers([]);
        setError(null);
      } else {
        setForbidden(false);
        setError(e instanceof Error ? e.message : t('pages.settings.mcpPanel.errLoad'));
      }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setTestResult(null);
    setShowForm(true);
  };

  const openEdit = (s: McpServerItem) => {
    setEditing(s);
    setForm({
      name: s.name,
      transport: s.transport,
      url: s.url ?? '',
      command: s.command ?? '',
      headers: s.headers ? JSON.stringify(s.headers) : '',
      auth_token: '',
      allow_tools: (s.allow_tools || []).join(', '),
      visibility: s.visibility,
    });
    setTestResult(null);
    setShowForm(true);
  };

  const handleSave = async () => {
    // P0-B：保存前再次校验 URL（防御，按钮已按 urlError 禁用）。stdio 传输不需要 URL，改为要求 command。
    const isStdio = form.transport === 'stdio';
    if (!isStdio) {
      const urlErr = validateMcpUrl(form.url);
      if (urlErr) {
        setError(urlErr);
        return;
      }
    } else if (!form.command.trim()) {
      setError(t('pages.settings.mcpPanel.commandRequired'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let headers: Record<string, string> = {};
      try {
        headers = form.headers.trim() ? JSON.parse(form.headers) : {};
      } catch {
        setError(t('pages.settings.mcpPanel.errHeadersJson'));
        setSaving(false);
        return;
      }
      const payload = {
        name: form.name,
        transport: form.transport,
        url: isStdio ? undefined : form.url,
        command: isStdio ? form.command.trim() : undefined,
        headers,
        visibility: form.visibility,
        auth_token: form.auth_token || undefined,
        allow_tools: form.allow_tools.split(',').map((s) => s.trim()).filter(Boolean),
      };
      if (editing) {
        await mcpAdminApi.update(editing.id, payload);
      } else {
        await mcpAdminApi.create(payload);
      }
      setShowForm(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('pages.settings.mcpPanel.errSave'));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!editing) return;
    setTesting(true);
    setError(null);
    try {
      const res = await mcpAdminApi.test(editing.id);
      setTestResult({ tools: res.tools });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('pages.settings.mcpPanel.errConnect'));
    } finally {
      setTesting(false);
    }
  };

  const handleToggle = async (s: McpServerItem) => {
    try {
      await mcpAdminApi.update(s.id, { enabled: !s.enabled });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('pages.settings.mcpPanel.errToggle'));
    }
  };

  const handleDelete = async (s: McpServerItem) => {
    if (!window.confirm(t('pages.settings.mcpPanel.delConfirm', { name: s.name }))) return;
    try {
      await mcpAdminApi.remove(s.id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('pages.settings.mcpPanel.errDelete'));
    }
  };

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">{t('pages.settings.mcpPanel.title')}</h2>
          <p className="text-xs text-muted-foreground">
            {t('pages.settings.mcpPanel.desc')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          {!forbidden && (
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-1 h-4 w-4" /> {t('pages.settings.mcpPanel.addServer')}
            </Button>
          )}
        </div>
      </div>

      {error && <div className="rounded-[var(--radius-Apple-sm)] bg-destructive/10 px-[var(--space-apple-sm)] py-2 text-sm text-destructive">{error}</div>}

      {/* 表单 */}
      {showForm && (
        <div className="rounded-[var(--radius-Apple-md)] border border-border p-[var(--space-apple-md)]">
          <div className="mb-[var(--space-apple-sm)] text-sm font-medium text-foreground">
            {editing ? t('pages.settings.mcpPanel.editTitle', { name: editing.name }) : t('pages.settings.mcpPanel.newTitle')}
          </div>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-[var(--space-apple-sm)]">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground">{t('pages.settings.mcpPanel.labelName')}</span>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('pages.settings.mcpPanel.phName')} disabled={!!editing} />
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground">{t('pages.settings.mcpPanel.labelTransport')}</span>
              <select
                value={form.transport}
                onChange={(e) => setForm({ ...form, transport: e.target.value as 'http' | 'sse' | 'stdio' })}
                disabled={!!editing}
                className="w-full rounded-[var(--radius-Apple-sm)] border border-border bg-background px-2 py-2 text-sm text-foreground outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="http">{t('pages.settings.mcpPanel.optHttp')}</option>
                <option value="sse">{t('pages.settings.mcpPanel.optSse')}</option>
                <option value="stdio">{t('pages.settings.mcpPanel.optStdio')}</option>
              </select>
            </div>
            {form.transport !== 'stdio' ? (
              <div className="col-span-2 space-y-1.5">
                <span className="text-xs font-medium text-foreground">{t('pages.settings.mcpPanel.labelUrl')}</span>
                <Input
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder={t('pages.settings.mcpPanel.phUrl')}
                  aria-invalid={!!urlError}
                />
                {urlError && (
                  <div className="text-xs text-destructive" role="alert">{urlError}</div>
                )}
              </div>
            ) : (
              <div className="col-span-2 space-y-1.5">
                <span className="text-xs font-medium text-foreground">{t('pages.settings.mcpPanel.labelCommand')}</span>
                <Input
                  value={form.command}
                  onChange={(e) => setForm({ ...form, command: e.target.value })}
                  placeholder={t('pages.settings.mcpPanel.phCommand')}
                />
                <div className="text-xs text-muted-foreground">{t('pages.settings.mcpPanel.commandHint')}</div>
              </div>
            )}
            <div className="col-span-2 space-y-1.5">
              <span className="text-xs font-medium text-foreground">{t('pages.settings.mcpPanel.labelHeaders')}</span>
              <Input value={form.headers} onChange={(e) => setForm({ ...form, headers: e.target.value })} placeholder={t('pages.settings.mcpPanel.phHeaders')} />
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground">{t('pages.settings.mcpPanel.labelAuthToken')}</span>
              <Input type="password" value={form.auth_token} onChange={(e) => setForm({ ...form, auth_token: e.target.value })} placeholder={editing?.auth_token_configured ? t('pages.settings.mcpPanel.phAuthConfigured') : t('pages.settings.mcpPanel.phAuthBearer')} />
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground">{t('pages.settings.mcpPanel.labelVisibility')}</span>
              <select
                value={form.visibility}
                onChange={(e) => setForm({ ...form, visibility: e.target.value as 'org' | 'private' })}
                className="w-full rounded-[var(--radius-Apple-sm)] border border-border bg-background px-2 py-2 text-sm text-foreground outline-none"
              >
                <option value="org">{t('pages.settings.mcpPanel.optOrg')}</option>
                <option value="private">{t('pages.settings.mcpPanel.optPrivate')}</option>
              </select>
            </div>
            <div className="col-span-2 space-y-1.5">
              <span className="text-xs font-medium text-foreground">{t('pages.settings.mcpPanel.labelWhitelist')}</span>
              <Input value={form.allow_tools} onChange={(e) => setForm({ ...form, allow_tools: e.target.value })} placeholder={t('pages.settings.mcpPanel.phWhitelist')} />
            </div>
          </div>
          <div className="mt-[var(--space-apple-sm)] flex items-center gap-2">
            <Button size="sm" onClick={() => void handleSave()} disabled={saving || !form.name.trim() || (form.transport === 'stdio' ? !form.command.trim() : (!form.url.trim() || !!urlError))}>
              {saving ? t('pages.settings.mcpPanel.saving') : t('pages.settings.mcpPanel.save')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowForm(false)} disabled={saving}>{t('pages.settings.mcpPanel.cancel')}</Button>
            {editing && (
              <Button size="sm" variant="secondary" onClick={() => void handleTest()} disabled={testing}>
                <Plug className="mr-1 h-3.5 w-3.5" /> {testing ? t('pages.settings.mcpPanel.testing') : t('pages.settings.mcpPanel.test')}
              </Button>
            )}
          </div>
          {testResult && (
            <div className="mt-2 rounded-[var(--radius-Apple-sm)] bg-muted/50 p-2 text-xs text-muted-foreground">
              {t('pages.settings.mcpPanel.testOk', { count: testResult.tools.length })}：{testResult.tools.join(', ') || t('pages.settings.mcpPanel.none')}
            </div>
          )}
        </div>
      )}

      {/* 列表：搜索 + 传输类型筛选（纯前端过滤） */}
      {servers.length > 0 && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('pages.settings.mcpPanel.searchPlaceholder')}
              className="pl-8"
              aria-label={t('pages.settings.mcpPanel.searchPlaceholder')}
            />
          </div>
          <select
            value={transportFilter}
            onChange={(e) => setTransportFilter(e.target.value as 'all' | 'http' | 'sse' | 'stdio')}
            aria-label={t('pages.settings.mcpPanel.filterTransport')}
            className="rounded-[var(--radius-Apple-sm)] border border-border bg-background px-2 py-2 text-sm text-foreground outline-none"
          >
            <option value="all">{t('pages.settings.mcpPanel.filterAll')}</option>
            <option value="http">{t('pages.settings.mcpPanel.optHttp')}</option>
            <option value="sse">{t('pages.settings.mcpPanel.optSse')}</option>
            <option value="stdio">{t('pages.settings.mcpPanel.optStdio')}</option>
          </select>
        </div>
      )}

      <div className="space-y-2">
        {forbidden && !loading && (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <ShieldAlert className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <div className="text-sm font-medium text-foreground">{t('pages.settings.mcpPanel.forbiddenTitle')}</div>
            <div className="max-w-md text-xs text-muted-foreground">{t('pages.settings.mcpPanel.forbidden')}</div>
          </div>
        )}
        {!forbidden && servers.length === 0 && !loading && (
          <div className="py-10 text-center text-xs text-muted-foreground">
            {t('pages.settings.mcpPanel.empty')}
          </div>
        )}
        {servers.length > 0 && filteredServers.length === 0 && (
          <div className="py-6 text-center text-xs text-muted-foreground">
            {t('pages.settings.mcpPanel.noMatch')}
          </div>
        )}
        {filteredServers.map((s) => (
          <div key={s.id} className="flex items-center justify-between rounded-[var(--radius-Apple-md)] border border-border px-[var(--space-apple-sm)] py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]">
                <Server className="h-3.5 w-3.5 text-[var(--color-secondary-text)]" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  {s.name}
                  {!s.enabled && <Badge variant="secondary" className="text-xs">{t('pages.settings.mcpPanel.disabledBadge')}</Badge>}
                  <span className="text-xs text-muted-foreground">{s.transport}</span>
                </div>
                <div className="truncate text-xs text-muted-foreground">{s.url || s.command}</div>
                {s.name.startsWith('github_') && !s.enabled && (
                  <div className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                    {t('pages.settings.mcpPanel.githubNotice')}
                  </div>
                )}
                {(s.allow_tools || []).length > 0 && (
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {(s.allow_tools || []).slice(0, 5).map((t) => (
                      <span key={t} className="rounded bg-muted px-1 py-0.5 text-xs text-muted-foreground">{t}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"
                onClick={() => void handleToggle(s)}
                disabled={loading}
                title={s.enabled ? t('pages.settings.mcpPanel.toggleOff') : t('pages.settings.mcpPanel.toggleOn')}
              >
                {s.enabled ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
              </button>
              <button
                className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"
                onClick={() => openEdit(s)}
                disabled={loading}
                title={t('pages.settings.mcpPanel.edit')}
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                className="rounded p-1.5 text-muted-foreground hover:text-destructive disabled:opacity-40 disabled:hover:text-muted-foreground"
                onClick={() => void handleDelete(s)}
                disabled={loading}
                title={t('pages.settings.mcpPanel.delete')}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}