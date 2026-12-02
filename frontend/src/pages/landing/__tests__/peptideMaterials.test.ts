import { describe, expect, it } from 'vitest';
import {
  peptideMaterials,
  PEPTIDE_MATERIAL_STATS,
} from '../data/peptideMaterials';

const FORBIDDEN = /药食同源肽|疗效确切|临床验证|已认证|有效率|降血压|抗癌|治愈|治疗/;

describe('peptideMaterials data invariants', () => {
  it('covers exactly 15 L1 materials with unique ids', () => {
    expect(peptideMaterials).toHaveLength(15);
    expect(new Set(peptideMaterials.map((m) => m.id)).size).toBe(15);
    expect(new Set(peptideMaterials.map((m) => m.dbId)).size).toBe(15);
    expect(peptideMaterials.map((m) => m.dbId).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 15 }, (_, i) => 161 + i),
    );
  });

  it('marks every material as non-food-homology', () => {
    for (const material of peptideMaterials) {
      expect(material.foodHomology).toBe(false);
    }
  });

  it('has complete localized fields, sequences and evidence notes', () => {
    for (const material of peptideMaterials) {
      for (const lang of ['zh', 'en', 'de'] as const) {
        expect(material.name[lang].trim().length, `${material.id}.name.${lang}`).toBeGreaterThan(0);
        expect(material.sourceProtein[lang].trim().length).toBeGreaterThan(0);
        expect(material.supplyForm[lang].trim().length).toBeGreaterThan(0);
        expect(material.regulatory[lang].trim().length).toBeGreaterThan(0);
        expect(material.evidenceNote[lang].trim().length).toBeGreaterThan(0);
        expect(material.allergen[lang].trim().length).toBeGreaterThan(0);
        expect(material.processing[lang].trim().length).toBeGreaterThan(0);
      }
      expect(material.peptides.length).toBeGreaterThan(0);
      expect(['human-rct', 'human-trial', 'preclinical', 'review']).toContain(
        material.evidence,
      );
    }
  });

  it('does not contain forbidden efficacy or compliance claims', () => {
    const serialized = JSON.stringify(peptideMaterials);
    expect(serialized).not.toMatch(FORBIDDEN);
  });

  it('keeps the scoped statistics single-sourced', () => {
    expect(PEPTIDE_MATERIAL_STATS.count).toBe(peptideMaterials.length);
    expect(PEPTIDE_MATERIAL_STATS.confirmedPeptides).toBe(283);
    expect(PEPTIDE_MATERIAL_STATS.scope).toContain('283');
    expect(PEPTIDE_MATERIAL_STATS.asOf).toBe('2026-12-01');
  });

  it('keeps evidence tiers within the allowed set and aggregates human evidence (2026-12-01: human=5, preclinical=10)', () => {
    const ALLOWED = ['human-rct', 'human-trial', 'preclinical', 'review'];
    for (const material of peptideMaterials) {
      expect(
        ALLOWED,
        `${material.id}.evidence=${material.evidence}`,
      ).toContain(material.evidence);
    }
    const count = (tier: string) =>
      peptideMaterials.filter((m) => m.evidence === tier).length;

    const humanRct = count('human-rct');
    const humanTrial = count('human-trial');
    const preclinical = count('preclinical');

    // 有人体证据 = human-rct + human-trial。当前数据：soy/casein 为 rct，
    // collagen/pea/bovine-bone-collagen 为 trial（collagen 已由 rct 降为 trial）。
    expect(humanRct).toBe(2);
    expect(humanTrial).toBe(3);
    expect(humanRct + humanTrial).toBe(5);
    expect(preclinical).toBe(10);
    expect(humanRct + humanTrial + preclinical).toBe(peptideMaterials.length);
  });

  it('carries the confirmed-count caliber sentinel in scope (283 + asOf)', () => {
    // 口径漂移哨兵：基线更新时这两条会主动失败，提醒同步 confirmedPeptides/asOf/scope。
    expect(PEPTIDE_MATERIAL_STATS.scope).toContain('283');
    expect(PEPTIDE_MATERIAL_STATS.scope).toContain('2026-12-01');
  });

  it('keeps pending-allergen markers consistent across zh/en/de', () => {
    // UI allergenClass 用正则判定"待核"；三语前缀必须配套（要么都待核，要么都不是）。
    const ZH = '未收录';
    const EN = 'Not recorded';
    const DE = 'Nicht erfasst';
    for (const material of peptideMaterials) {
      const a = material.allergen;
      const pendingZh = a.zh.startsWith(ZH);
      const pendingEn = a.en.startsWith(EN);
      const pendingDe = a.de.startsWith(DE);
      const pending = [pendingZh, pendingEn, pendingDe];
      expect(
        new Set(pending).size,
        `${material.id}.allergen pending markers not consistent: ${a.zh} | ${a.en} | ${a.de}`,
      ).toBe(1);
    }
  });

  it('keeps every peptide sequence a non-empty, whitespace-free string', () => {
    // 实测数据存在两种非"纯大写单字母"记法，故不断言全大写：
    //   - collagen 用三字母+连字符记法（Gly-Pro-Hyp、Hyp-Gly）；
    //   - soy 的 Lunasin 是惯用肽名（混合大小写），非单字母序列。
    // 因此这里只断言：非空字符串、且无内部空白（防止序列被拆分/污染）。
    for (const material of peptideMaterials) {
      expect(
        material.peptides.length,
        `${material.id}.peptides empty`,
      ).toBeGreaterThan(0);
      for (const seq of material.peptides) {
        expect(typeof seq, `${material.id} sequence not a string`).toBe('string');
        expect(
          seq.trim().length,
          `${material.id} sequence blank: "${seq}"`,
        ).toBeGreaterThan(0);
        expect(
          /\s/.test(seq),
          `${material.id} sequence contains whitespace: "${seq}"`,
        ).toBe(false);
      }
    }
  });
});
