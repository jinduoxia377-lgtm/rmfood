/**
 * CatalogFieldValue — table 形态渲染测试
 *
 * 守住两条「静默丢数据」的坑：
 * 1. 某行列数多于表头时不能把多出来的单元格丢掉（列数取表头与最长行的较大值）；
 * 2. 字段没有 catalogFieldTable 时返回 null，而不是渲染崩掉或空表。
 * 外加表语义：可访问名称走 sr-only caption，首列是行表头（scope="row"）。
 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CatalogFieldValue from '../CatalogFieldValue';
import type { CatalogField } from '@/types/catalog';

function tableField(overrides: Partial<CatalogField> = {}): CatalogField {
  return {
    catalogFieldKey: 'compounds',
    catalogFieldValue: '',
    catalogFieldKind: 'table',
    catalogFieldGroup: 'research',
    catalogFieldTable: {
      catalogFieldTableHead: ['成分', 'OB(%)'],
      catalogFieldTableRows: [
        ['quercetin', '46.43'],
        // 比表头多一列：这一列必须渲染出来，不能被静默截断
        ['kaempferol', '', '302.25'],
      ],
    },
    ...overrides,
  };
}

describe('CatalogFieldValue table', () => {
  it('列数取表头与最长行的较大值，缺的单元格画「—」', () => {
    render(
      <CatalogFieldValue
        field={tableField()}
        copyLabel="复制"
        copiedLabel="已复制"
        tableHead={['成分', 'OB(%)', '分子量']}
        tableLabel="成分"
      />,
    );

    const table = screen.getByRole('table', { name: '成分' });
    expect(table.querySelectorAll('thead th')).toHaveLength(3);
    // 可访问名称来自 caption，而不是 aria-label（caption 是表格命名的首选来源）
    expect(table.querySelector('caption')?.textContent).toBe('成分');
    expect(table.getAttribute('aria-label')).toBeNull();

    const rows = table.querySelectorAll('tbody tr');
    // 首列是行表头（读屏按「行名 → 各列值」播报），其余是数据单元格
    expect(within(rows[0] as HTMLElement).getAllByRole('rowheader')).toHaveLength(1);
    expect(rows[0].querySelectorAll('td')).toHaveLength(2);
    expect(rows[0].querySelector('th')?.textContent).toBe('quercetin');
    expect(rows[0].querySelectorAll('td')[1].textContent).toBe('—');
    expect(rows[1].querySelectorAll('td')[1].textContent).toBe('302.25');
  });

  it('没有 catalogFieldTable 时返回 null，不渲染空表', () => {
    const { container } = render(
      <CatalogFieldValue
        field={tableField({ catalogFieldTable: undefined })}
        copyLabel="复制"
        copiedLabel="已复制"
      />,
    );

    expect(container.querySelector('table')).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });
});
