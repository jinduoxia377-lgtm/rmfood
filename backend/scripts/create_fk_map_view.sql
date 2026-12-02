-- 方案B: ingredients ↔ food_materials name 规范化映射（物化视图）
-- 根因: 两表 id 空间独立错位，富化数据(safe_dose/active/contraindications)只在 food_materials。
-- 用物化视图按 name_cn 规范化映射，让绑定成分经视图取富化，零同步维护。
-- 前置核查已确认: food_materials 无重复 name_cn(0)，ingredient→fm 映射唯一(0歧义)，
-- 1746 name匹配 vs 既有 platform_data.food_material_id 21/21 一致(0 disagree)。

CREATE MATERIALIZED VIEW IF NOT EXISTS v_ingredient_food_material_map AS
SELECT
    i.id   AS ingredient_id,
    i.name_cn AS name,
    fm.id  AS food_material_id,
    fm.name_cn AS food_material_name,
    fm.name_en,
    fm.name_latin,
    fm.safe_dose_min,
    fm.safe_dose_max,
    fm.active_ingredients,
    fm.contraindications,
    fm.toxicity_class,
    fm.food_homology
FROM ingredients i
LEFT JOIN food_materials fm
    ON lower(btrim(fm.name_cn)) = lower(btrim(i.name_cn));

CREATE UNIQUE INDEX IF NOT EXISTS idx_vifmm_ingredient_id
    ON v_ingredient_food_material_map(ingredient_id);