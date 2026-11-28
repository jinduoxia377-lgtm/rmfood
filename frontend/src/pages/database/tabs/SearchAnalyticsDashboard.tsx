/**
 * 搜索分析仪表盘
 *
 * 用于 Potion AI VFT x RMFOOD 深度融合方案。
 * 展示搜索热词、趋势、行为统计、转化率等数据。
 */
import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card, CardHeader, CardContent,
  Button, Badge,
  DataTable,
  EmptyState,
  Alert,
  StatCard,
  CardTitle,
} from '@/components/ui';
import {
  Search,
  Eye, CheckCircle,
  BarChart3,
} from 'lucide-react';
import {
  LineChart as ReLineChart,
  BarChart as ReBarChart, Bar,
  PieChart as RePieChart, Pie,
  Cell,
  XAxis, YAxis, CartesianGrid,
  ResponsiveContainer, AreaChart, Area,
} from 'recharts';
import { databaseApi } from '@/api/database';
import { logger } from '@/utils/safeLogger';
import { useBreakpoint } from '@/hooks/useMobile';

// ── 颜色常量 ──
const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82CA9D'];

// 检索分析 Tab 的 i18n 前缀。模块级无法调用 t()，常量只存 key，
// 运行时由组件内 t(`${SA_I18N_PREFIX}${key}`) 解析（参考 GraphTab / DataManagementTab）。
const SA_I18N_PREFIX = 'pages.database.searchAnalytics.';

// ── 类型定义 ──
interface HotSearchItem {
  keyword: string;
  search_count: number;
  last_searched: string;
  trend: 'rising' | 'stable';
}

interface SearchBehaviorStats {
  total_searches: number;
  unique_users: number;
  avg_result_count: number;
  zero_result_rate: number;
  source_distribution: Record<string, number>;
}

interface ConversionRate {
  total_searches: number;
  converted: number;
  conversion_rate: number;
}

interface PopularCategory {
  category: string;
  count: number;
}

// ── 搜索分析仪表盘主组件 ──
const SearchAnalyticsDashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'trends' | 'categories'>('overview');

  // 数据状态
  const [hotSearches, setHotSearches] = useState<HotSearchItem[]>([]);
  const [behaviorStats, setBehaviorStats] = useState<SearchBehaviorStats | null>(null);
  const [conversionRate, setConversionRate] = useState<ConversionRate | null>(null);
  const [popularCategories, setPopularCategories] = useState<PopularCategory[]>([]);
  const [trendData, setTrendData] = useState<any[]>([]);
  const [selectedKeyword, setSelectedKeyword] = useState<string>('');

  // 移动端响应式图表高度
  const { isMobile } = useBreakpoint();
  const chartHeight = isMobile ? 200 : 300;        // 300px 图表
  const sourceChartHeight = isMobile ? 160 : 200;  // 200px 图表

  // 加载概览数据
  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [hotRes, behaviorRes, conversionRes, categoryRes] = await Promise.all([
        databaseApi.get('/search/analytics/hot-searches', { params: { limit: 20 } }),
        databaseApi.get('/search/analytics/behavior-stats'),
        databaseApi.get('/search/analytics/conversion-rate'),
        databaseApi.get('/search/analytics/popular-categories'),
      ]);

      setHotSearches(hotRes || []);
      setBehaviorStats(behaviorRes);
      setConversionRate(conversionRes);
      setPopularCategories(categoryRes || []);
    } catch (err) {
      logger.error('加载搜索分析数据失败:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // 加载趋势数据
  const loadTrendData = useCallback(async (keyword: string) => {
    if (!keyword) return;
    try {
      const resp = await databaseApi.get(`/search/analytics/trends/${encodeURIComponent(keyword)}`, {
        params: { days: 30 },
      });
      setTrendData(resp || []);
    } catch (err) {
      logger.error('加载趋势数据失败:', err);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadOverview();
  }, [loadOverview]);

  // ── 概览卡片 ──
  const OverviewCards = () => (
    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      <StatCard
        label={t(`${SA_I18N_PREFIX}overview.totalSearches`)}
        value={behaviorStats?.total_searches || 0}
        icon={Search}
        variant="primary"
      />
      <StatCard
        label={t(`${SA_I18N_PREFIX}overview.uniqueUsers`)}
        value={behaviorStats?.unique_users || 0}
        icon={Eye}
        variant="success"
      />
      <StatCard
        label={t(`${SA_I18N_PREFIX}overview.avgResults`)}
        value={behaviorStats?.avg_result_count?.toFixed(1) || 0}
        icon={BarChart3}
        variant="warning"
      />
      <StatCard
        label={t(`${SA_I18N_PREFIX}overview.conversionRate`)}
        value={`${conversionRate?.conversion_rate || 0}%`}
        icon={CheckCircle}
        variant="info"
      />
    </div>
  );

  // ── 热门搜索词表格 ──
  const HotSearchTable = () => {
    const handleRowClick = (record: HotSearchItem) => {
      setSelectedKeyword(record.keyword);
      loadTrendData(record.keyword);
      setActiveTab('trends');
    };

    return (
      <Card className="mb-6">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle>{t(`${SA_I18N_PREFIX}hotSearches.title`)}</CardTitle>
          <div className="flex gap-1">
            {(['overview', 'trends', 'categories'] as const).map((tab) => (
              <Button
                key={tab}
                variant={activeTab === tab ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => setActiveTab(tab)}
                className="text-xs h-7"
              >
                {t(`${SA_I18N_PREFIX}tabs.${tab}`)}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={[
              {
                accessorKey: 'rank',
                header: t(`${SA_I18N_PREFIX}columns.rank`),
                size: 60,
                cell: ({ row }: { row: { index: number } }) => (
                  <span className="font-bold">{row.index + 1}</span>
                ),
              },
              {
                accessorKey: 'keyword',
                header: t(`${SA_I18N_PREFIX}columns.keyword`),
                cell: ({ row }: { row: { original: HotSearchItem } }) => (
                  <a
                    onClick={() => handleRowClick(row.original)}
                    className="text-primary hover:underline cursor-pointer"
                  >
                    {row.original.keyword}
                  </a>
                ),
              },
              {
                accessorKey: 'search_count',
                header: t(`${SA_I18N_PREFIX}columns.searchCount`),
                size: 120,
                cell: ({ row }: { row: { original: HotSearchItem } }) => row.original.search_count,
              },
              {
                accessorKey: 'trend',
                header: t(`${SA_I18N_PREFIX}columns.trend`),
                size: 100,
                cell: ({ row }: { row: { original: HotSearchItem } }) => (
                  <Badge variant={row.original.trend === 'rising' ? 'destructive' : 'success'}>
                    {row.original.trend === 'rising'
                      ? t(`${SA_I18N_PREFIX}trend.rising`)
                      : t(`${SA_I18N_PREFIX}trend.stable`)}
                  </Badge>
                ),
              },
              {
                accessorKey: 'last_searched',
                header: t(`${SA_I18N_PREFIX}columns.lastSearched`),
                size: 120,
                cell: ({ row }: { row: { original: HotSearchItem } }) =>
                  row.original.last_searched
                    ? new Date(row.original.last_searched).toLocaleDateString(i18n.language)
                    : '-',
              },
            ]}
            data={hotSearches}
            onRowClick={handleRowClick}
            pageSizeOptions={[10, 20]}
          />
        </CardContent>
      </Card>
    );
  };

  // ── 趋势图表 ──
  const TrendChart = () => {
    if (!selectedKeyword) {
      return <EmptyState title={t(`${SA_I18N_PREFIX}trend.emptyTitle`)} description={t(`${SA_I18N_PREFIX}trend.emptyDesc`)} />;
    }

    return (
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{t(`${SA_I18N_PREFIX}trend.title`, { keyword: selectedKeyword })}</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
            <AreaChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" />
              <YAxis />
              <ReLineChart />
              <Area
                type="monotone"
                dataKey="count"
                stroke="#8884d8"
                fill="#8884d8"
                fillOpacity={0.3}
                name={t(`${SA_I18N_PREFIX}chart.searchCount`)}
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    );
  };

  // ── 分类饼图 ──
  const CategoryPie = () => {
    const pieData = popularCategories.map((c) => ({
      name: c.category,
      value: c.count,
    }));

    if (pieData.length === 0) {
      return <EmptyState title={t(`${SA_I18N_PREFIX}categories.emptyTitle`)} description={t(`${SA_I18N_PREFIX}categories.emptyDesc`)} />;
    }

    return (
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{t(`${SA_I18N_PREFIX}categories.title`)}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-6">
            <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
              <RePieChart>
                <Pie rootTabIndex={-1}
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(1)}%`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
              </RePieChart>
            </ResponsiveContainer>
            <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
              <ReBarChart data={pieData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" angle={-45} textAnchor="end" height={60} />
                <YAxis />
                <Bar dataKey="value" fill="#82ca9d" name={t(`${SA_I18N_PREFIX}chart.count`)} />
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    );
  };

  // ── 零结果率告警 ──
  const ZeroResultAlert = () => {
    if (!behaviorStats || behaviorStats.zero_result_rate < 5) return null;
    return (
      <Alert
        variant="warning"
        title={t(`${SA_I18N_PREFIX}zeroResult.title`)}
        description={t(`${SA_I18N_PREFIX}zeroResult.description`, { rate: behaviorStats.zero_result_rate })}
      />
    );
  };

  // ── 来源分布 ──
  const SourceDistribution = () => {
    if (!behaviorStats?.source_distribution) return null;

    const sourceData = Object.entries(behaviorStats.source_distribution).map(([name, value]) => ({
      name,
      value,
    }));

    return (
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{t(`${SA_I18N_PREFIX}source.title`)}</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={sourceChartHeight} minWidth={280}>
            <ReBarChart data={sourceData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Bar dataKey="value" fill="#8884d8" name={t(`${SA_I18N_PREFIX}chart.searchCount`)} />
            </ReBarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="p-[var(--space-apple-lg)]">
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 gap-[var(--space-apple-sm)]">
          <div className="animate-spin h-8 w-8 border-2 border-primary border-t-transparent rounded-[var(--radius-pill)]" />
          <span className="text-sm text-muted-foreground">{t(`${SA_I18N_PREFIX}loading`)}</span>
        </div>
      ) : (
        <>
          {/* eslint-disable-next-line react-hooks/static-components */}
          <ZeroResultAlert />
          {/* eslint-disable-next-line react-hooks/static-components */}
          <OverviewCards />
          {/* eslint-disable-next-line react-hooks/static-components */}
          <HotSearchTable />
          {/* eslint-disable-next-line react-hooks/static-components */}
          <TrendChart />
          {/* eslint-disable-next-line react-hooks/static-components */}
          <CategoryPie />
          {/* eslint-disable-next-line react-hooks/static-components */}
          <SourceDistribution />
        </>
      )}
    </div>
  );
};

export default SearchAnalyticsDashboard;
