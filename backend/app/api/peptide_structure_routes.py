"""
肽链结构分析路由
基于 PepLink 的肽序列↔SMILES 双向转换
集成活性预测和安全性评估
"""

import logging
import os
from collections import OrderedDict
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from ..core.plans import require_plan
from ..models.user_model import User
from .deps import get_db_session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/peptide-structure", tags=["肽链结构分析"])


# Schema 定义
class SequenceToSmilesRequest(BaseModel):
    sequence: str = Field(..., min_length=2, max_length=100)
    n_terminal: Optional[str] = None
    c_terminal: Optional[str] = None
    unusual_aaminos: Optional[List[Dict]] = None
    intrachain_bonds: Optional[List[Dict]] = None
    output_format: Literal["smiles", "selfies"] = "smiles"


class SmilesToSequenceRequest(BaseModel):
    smiles: str = Field(...)
    format_type: Literal["smiles", "selfies"] = "smiles"


class RegisterAARequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=50)
    smiles: str = Field(...)


class PeptideAnalysisRequest(BaseModel):
    sequence: str = Field(..., min_length=2, max_length=100)
    n_terminal: Optional[str] = None
    c_terminal: Optional[str] = None
    unusual_aaminos: Optional[List[Dict]] = None


class BatchAnalysisRequest(BaseModel):
    sequences: List[str] = Field(..., min_items=1, max_items=50)
    max_concurrent: int = Field(10, ge=1, le=20)


# 全局单例
_converter_instance = None
_analyzer_instance = None


def get_converter():
    global _converter_instance
    if _converter_instance is None:
        try:
            from app.services.peptide_analyzer.converter import PeptideConverter
            _converter_instance = PeptideConverter()
        except ImportError as e:
            logger.error(f"PepLink导入失败: {e}")
            raise HTTPException(status_code=503, detail="PepLink未安装")
    return _converter_instance


def get_analyzer():
    global _analyzer_instance
    if _analyzer_instance is None:
        from app.services.peptide_analyzer.food_peptide_service import FoodPeptideAnalyzer
        _analyzer_instance = FoodPeptideAnalyzer()
    return _analyzer_instance


# 健康检查
@router.get("/health")
async def health_check():
    deps_status = {"peplink": False, "rdkit": False}
    try:
        import PepLink  # noqa: F401  # 故意导入以检测依赖可用性
        deps_status["peplink"] = True
    except ImportError:
        pass
    try:
        import rdkit  # noqa: F401  # 故意导入以检测依赖可用性
        deps_status["rdkit"] = True
    except ImportError:
        pass
    status = "healthy" if all(deps_status.values()) else "degraded"
    return {"status": status, "service": "rmfoodfp-peptide-analyzer", "version": "1.0.0", "dependencies": deps_status}


# 序列转换API
@router.post("/sequence-to-smiles", summary="序列转SMILES")
async def sequence_to_smiles(req: SequenceToSmilesRequest, _user: User = Depends(require_plan("peptide_analysis"))):
    try:
        converter = get_converter()
        result = converter.sequence_to_smiles(
            sequence=req.sequence,
            n_terminal=req.n_terminal,
            c_terminal=req.c_terminal,
            unusual_aaminos=req.unusual_aaminos,
            intrachain_bonds=req.intrachain_bonds,
            output_format=req.output_format,
        )
        if not result.success:
            raise HTTPException(status_code=400, detail=result.error_message)
        return {"success": True, "sequence": result.sequence, "smiles": result.smiles, "selfies": result.selfies}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"序列转换失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/smiles-to-sequence", summary="SMILES转序列")
async def smiles_to_sequence(req: SmilesToSequenceRequest, _user: User = Depends(require_plan("peptide_analysis"))):
    try:
        converter = get_converter()
        result = converter.smiles_to_sequence(req.smiles, req.format_type)
        if not result.success:
            raise HTTPException(status_code=400, detail=result.unsupported_reason or "解析失败")
        return {"success": True, "sequence": result.sequence, "is_cyclic": result.is_cyclic, "cyclization": result.cyclization}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SMILES解析失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/register-custom-aa", summary="注册自定义氨基酸")
async def register_custom_aa(req: RegisterAARequest, _user: User = Depends(require_plan("peptide_analysis"))):
    try:
        converter = get_converter()
        success = converter.register_custom_aa(req.name, req.smiles)
        if not success:
            raise HTTPException(status_code=400, detail="注册失败")
        return {"success": True, "message": f"已注册 {req.name}"}
    except Exception as e:
        logger.error(f"注册失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/supported-aas", summary="获取支持的非天然氨基酸")
async def list_supported_aas():
    try:
        converter = get_converter()
        supported = converter.list_supported_aas()
        return {"count": len(supported), "amino_acids": supported}
    except Exception as e:
        logger.error(f"获取列表失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# 分析API
@router.post("/analyze", summary="食品肽完整分析")
async def analyze_peptide(req: PeptideAnalysisRequest, _user: User = Depends(require_plan("peptide_analysis"))):
    try:
        analyzer = get_analyzer()
        result = await analyzer.analyze(
            sequence=req.sequence,
            n_terminal=req.n_terminal,
            c_terminal=req.c_terminal,
            unusual_aaminos=req.unusual_aaminos,
        )
        return result.to_dict()
    except Exception as e:
        logger.error(f"分析失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/batch-analyze", summary="批量肽分析")
async def batch_analyze(req: BatchAnalysisRequest, _user: User = Depends(require_plan("peptide_analysis"))):
    try:
        analyzer = get_analyzer()
        results = await analyzer.batch_analyze(sequences=req.sequences, max_concurrent=req.max_concurrent)
        return {"success": True, "count": len(results), "results": [r.to_dict() for r in results]}
    except Exception as e:
        logger.error(f"批量分析失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# 外部数据源检索
@router.post("/external-source/lookup", summary="外部数据源检索（DFBP/BioPeptideDB）")
async def external_source_lookup(
    sequence: str,
    use_online: bool = True,
    _user: User = Depends(require_plan("peptide_analysis")),
):
    """
    在 DFBP 本地库（7540 条）+ BioPeptideDB 在线 API 中检索序列，
    返回食物来源、活性类型、文献 DOI。在线查询不可用时静默降级。
    """
    try:
        if not sequence or len(sequence) < 2:
            raise HTTPException(status_code=422, detail="sequence 至少 2 个字符")
        from app.services.peptide_analyzer.food_database import get_food_peptide_database
        manager = get_food_peptide_database()
        records = await manager.search(
            sequence=sequence.upper(),
            use_online=use_online,
        )
        return {
            "success": True,
            "sequence": sequence,
            "match_count": len(records),
            "databases_queried": ["DFBP"] + (["BioPeptideDB"] if use_online else []),
            "records": [r.to_dict() for r in records[:20]],
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"外部数据源检索失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# 高级功能API
@router.post("/hydrolysis/simulate", summary="水解模拟")
async def simulate_hydrolysis(sequence: str, enzymes: str = "Pepsin,Trypsin", _user: User = Depends(require_plan("peptide_analysis"))):
    try:
        enzyme_list = [e.strip() for e in enzymes.split(",")]
        from app.services.peptide_analyzer.advanced_analysis import HydrolysisSimulator
        simulator = HydrolysisSimulator()
        return simulator.simulate(sequence, enzyme_list)
    except Exception as e:
        logger.error(f"水解模拟失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/evolution/align", summary="序列比对")
async def align_sequences(sequences: str, matrix: str = "BLOSUM62", _user: User = Depends(require_plan("peptide_analysis"))):
    """两序列 Needleman-Wunsch 比对。matrix 参数保留以兼容调用方，当前算法使用内置替换矩阵。"""
    try:
        seq_list = [s.strip() for s in sequences.split(",")]
        if len(seq_list) != 2:
            raise HTTPException(status_code=422, detail="需恰好提供 2 条序列（逗号分隔）")
        if not seq_list[0] or not seq_list[1]:
            raise HTTPException(status_code=422, detail="序列不能为空")
        from app.services.peptide_analyzer.advanced_analysis import EvolutionAnalyzer
        analyzer = EvolutionAnalyzer()
        return analyzer.align_sequences(seq_list[0], seq_list[1])
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"序列比对失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/quantitative/predict", summary="定量预测")
async def quantitative_predict(sequence: str, model: str = "QSAR", _user: User = Depends(require_plan("peptide_analysis"))):
    """QSAR 定量预测：ACE 抑制 IC50 + 抗氧化活性。model 参数保留兼容。"""
    try:
        if not sequence or not sequence.strip():
            raise HTTPException(status_code=422, detail="sequence 不能为空")
        from app.services.peptide_analyzer.advanced_analysis import QuantitativePredictor
        predictor = QuantitativePredictor()
        return {
            "sequence": sequence,
            "model": model,
            "ace_inhibition": predictor.predict_ace_ic50(sequence),
            "antioxidant": predictor.predict_antioxidant_activity(sequence),
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"定量预测失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# 真实在线数据源状态 + 文献检索
@router.get("/online-source/status", summary="在线数据源实测可达性状态")
async def online_source_status():
    """
    实测各在线数据源可达性。不可达的数据源显式标记 offline，
    绝不返回伪造记录；NCBI PubMed 可达时返回真实文献计数。
    """
    try:
        from app.services.peptide_analyzer.real_source_client import get_real_source_client
        client = get_real_source_client()
        status = await client.get_status()
        return status
    except Exception as e:
        logger.error(f"在线数据源状态探测失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/online-source/literature", summary="真实在线文献检索（NCBI PubMed）")
async def online_source_literature(
    activity_type: str = Query("ACE inhibitory peptide", description="活性类型关键词"),
    limit: int = Query(5, ge=1, le=20, description="返回条数"),
    sequence: Optional[str] = Query(None, description="肽序列（可选）：提供时执行序列级检索"),
    _user: User = Depends(require_plan("peptide_analysis")),
):
    """
    仅当 NCBI PubMed 实测可达时返回真实文献；不可达时返回空列表 + offline 标记。
    诚实降级：绝不伪造文献记录。
    sequence 提供时执行序列级检索（"{sequence} AND {activity_type}"）。
    """
    try:
        from app.services.peptide_analyzer.real_source_client import get_real_source_client
        client = get_real_source_client()
        probe = await client.ncbi.probe()
        if not probe.get("reachable"):
            return {
                "success": True,
                "reachable": False,
                "references": [],
                "note": "NCBI PubMed 当前不可达，未返回伪造文献。请检查网络后重试。",
                "probe": probe,
            }
        refs = await client.search_references(
            activity_type=activity_type,
            limit=limit,
            sequence=sequence,
        )
        return {
            "success": True,
            "reachable": True,
            "references": refs,
            "note": f"返回 {len(refs)} 条真实 PubMed 文献（在线可达）",
        }
    except Exception as e:
        logger.error(f"在线文献检索失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# 真实 ML 模型（DFBP 真实库 85% 子集训练 + 权重持久化）
@router.post("/ml-train", summary="用真实数据训练 ML 模型并持久化权重")
async def ml_train(
    target_activity: str = Query("ACE inhibitory", description="目标活性类型"),
    epochs: int = Query(60, ge=10, le=200, description="训练轮数"),
    _user: User = Depends(require_plan("peptide_analysis")),
):
    """
    用 DFBP 真实库中标注记录 85% 子集训练 SimpleNeuralNetwork，
    15% 留出验证，权重持久化到 ml_artifacts/，返回训练指标（真实数据，非合成示例）。
    返回 library_size / training_samples / validation_samples 三者区分。
    """
    try:
        if len(target_activity) < 2:
            raise HTTPException(status_code=422, detail="target_activity 至少 2 个字符")
        from app.services.peptide_analyzer.real_ml_trainer import get_real_model_trainer
        trainer = get_real_model_trainer(target_activity)
        report = trainer.train(max_epochs=epochs)
        return {"success": True, **report}
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        logger.error(f"ML 训练失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/ml-predict", summary="真实 ML 模型单序列预测")
async def ml_predict(sequence: str, target_activity: str = Query("ACE inhibitory"), _user: User = Depends(require_plan("peptide_analysis"))):
    """
    用已训练（或加载持久化权重）的 ML 模型做单序列预测。
    未训练/权重缺失时回退规则并显式标记 method=fallback_rule，绝不伪造 ML 结果。
    """
    try:
        if not sequence or len(sequence) < 2:
            raise HTTPException(status_code=422, detail="sequence 至少 2 个字符")
        from app.services.peptide_analyzer.real_ml_trainer import get_real_model_trainer
        trainer = get_real_model_trainer(target_activity)
        result = trainer.predict(sequence)
        return {"success": True, "sequence": sequence, **result}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"ML 预测失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/ml-status", summary="ML 模型状态（是否已训练 + 验证指标）")
async def ml_status(target_activity: str = Query("ACE inhibitory")):
    """返回 ML 模型当前状态：是否已加载权重、验证集 MAE/准确率、训练样本量"""
    try:
        from app.services.peptide_analyzer.real_ml_trainer import get_real_model_trainer
        trainer = get_real_model_trainer(target_activity)
        return {
            "success": True,
            "target_activity": target_activity,
            "trained": trainer.trained,
            "artifact_exists": os.path.exists(trainer.artifact_path) if hasattr(trainer, "artifact_path") else False,
            "metrics": trainer.metrics,
            "library_size": trainer.library_size,
            "library_real_count": trainer.library_real_count,
            "library_synth_count": trainer.library_synth_count,
            "library_pubmed_count": getattr(trainer, "library_pubmed_count", 0),
            "train_pubmed_count": getattr(trainer, "train_pubmed_count", 0),
            "val_pubmed_count": getattr(trainer, "val_pubmed_count", 0),
            "include_pubmed": getattr(trainer, "include_pubmed", False),
            "balanced_accuracy": getattr(trainer, "balanced_accuracy", None),
            "is_trustworthy": getattr(trainer, "is_trustworthy", False),
            "trust_note": getattr(trainer, "trust_note", ""),
            "decision_threshold": getattr(trainer, "decision_threshold", 0.5),
            # Step C-2 泛化测试：序列级 5 折防泄漏数字 + 长肽 LOO
            "gen_five_fold_f1": (getattr(trainer, "generalization_report", {}) or {}).get("five_fold_sequence_level", {}).get("mean_best_f1"),
            "gen_five_fold_balanced": (getattr(trainer, "generalization_report", {}) or {}).get("five_fold_sequence_level", {}).get("mean_balanced_accuracy"),
            "gen_loo_long_recall": (getattr(trainer, "generalization_report", {}) or {}).get("loo_long_peptides_ge8", {}).get("recall"),
            "short_peptide_bias": (getattr(trainer, "generalization_report", {}) or {}).get("short_peptide_bias", ""),
            "training_samples": trainer.training_set_size,
            "validation_samples": trainer.validation_set_size,
            "train_real_count": trainer.train_real_count,
            "train_synth_count": trainer.train_synth_count,
            "note": (
                f"模型用 {trainer.library_size} 条标注记录训练：真实文献 "
                f"{trainer.library_real_count - getattr(trainer, 'library_pubmed_count', 0)} 条 + "
                f"Step B PubMed 审计真实正类 {getattr(trainer, 'library_pubmed_count', 0)} 条"
                f"（每条带可溯源 pmid）+ 程序合成 {trainer.library_synth_count} 条。"
                f"合成数据仅用于库规模展示，不参与训练。"
                f"判决阈值 {getattr(trainer, 'decision_threshold', 0.5)}，"
                f"可信度门禁：balanced_accuracy={getattr(trainer, 'balanced_accuracy', None)}，"
                f"is_trustworthy={getattr(trainer, 'is_trustworthy', False)}。"
                f"trained=False 时 /ml-predict 回退规则并标记 fallback_rule。"
            ),
        }
    except Exception as e:
        logger.error(f"ML 状态查询失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# 数据库API
@router.get("/database/search", summary="搜索食品肽数据库")
async def search_database(
    sequence: str = Query("", description="搜索序列"),
    activity_type: str = Query(None, description="活性类型"),
    min_value: float = Query(None, description="最小活性值"),
    max_value: float = Query(None, description="最大活性值"),
    food_source: str = Query(None, description="食物来源"),
    page: int = Query(1, ge=1, description="页码"),
    page_size: int = Query(20, ge=1, le=100, description="每页数量"),
    _user: User = Depends(require_plan("peptide_analysis")),
):
    try:
        from app.services.peptide_analyzer.food_database import get_food_peptide_database
        db = get_food_peptide_database()
        # 记录接收到的参数
        logger.info(f"数据库搜索请求: sequence={sequence!r}, activity_type={activity_type!r}")
        results = await db.search(
            sequence=sequence or None,
            activity_type=activity_type,
            min_value=min_value,
            max_value=max_value,
            food_source=food_source,
        )
        logger.info(f"搜索结果: {len(results)} 条")
        # 分页
        total = len(results)
        start = (page - 1) * page_size
        end = start + page_size
        paginated = results[start:end]
        # 统计分布（基于全部匹配结果，而非当前页）
        activity_distribution = {}
        food_source_distribution = {}
        for p in results:
            d = p.to_dict()
            _act = d.get("activity_type")
            if _act:
                activity_distribution[_act] = activity_distribution.get(_act, 0) + 1
            _src = d.get("food_source")
            if _src:
                food_source_distribution[_src] = food_source_distribution.get(_src, 0) + 1
        return {
            "success": True,
            "total": total,
            "page": page,
            "page_size": page_size,
            "peptides": [p.to_dict() for p in paginated],
            "activity_distribution": activity_distribution,
            "food_source_distribution": food_source_distribution,
        }
    except Exception as e:
        logger.error(f"数据库搜索失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/database/statistics", summary="数据库统计")
async def get_database_statistics():
    try:
        from app.services.peptide_analyzer.food_database import get_food_peptide_database
        db = get_food_peptide_database()
        stats = db.get_statistics()
        return {"success": True, "statistics": stats}
    except Exception as e:
        logger.error(f"获取统计失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/model-status", summary="模型状态")
async def get_model_status():
    try:
        from app.services.peptide_analyzer.activity_predictor import get_activity_predictor
        from app.services.peptide_analyzer.safety_predictor import get_safety_predictor
        get_activity_predictor()
        get_safety_predictor()
        return {"success": True, "models": {"activity": "loaded", "safety": "loaded"}}
    except Exception as e:
        logger.error(f"获取模型状态失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# 分子结构图生成API
@router.get("/smiles-to-image", summary="SMILES转分子结构图")
async def smiles_to_image(smiles: str, _user: User = Depends(require_plan("peptide_analysis"))):
    """
    根据 SMILES 字符串生成 2D 分子结构图（PNG）
    使用 RDKit 绘制分子结构，适合在 <img> 标签中直接展示
    """
    try:
        from io import BytesIO

        from rdkit import Chem
        from rdkit.Chem import Draw

        mol = Chem.MolFromSmiles(smiles)
        if mol is None:
            raise HTTPException(status_code=400, detail=f"无法解析 SMILES: {smiles}")

        img = Draw.MolToImage(mol, size=(400, 300), kekulize=True)
        buf = BytesIO()
        img.save(buf, format='PNG')
        buf.seek(0)

        from fastapi.responses import Response
        return Response(content=buf.read(), media_type="image/png")
    except ImportError:
        raise HTTPException(status_code=503, detail="RDKit 未安装，无法生成分子结构图")
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SMILES 转图片失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# ─── 分子3D坐标生成API ──────────────────────────────────────
# 2026-11 修复记录（真实复现 + 实测数据）：
#   原实现直接调用 rdDistGeom.EmbedMolecule(mol, randomSeed=42) 的默认参数。
#   RDKit 默认不启用随机初始坐标，对柔性直链肽（≥12 aa）几乎必然嵌入失败 ——
#   实测 LLPGTFVDNQKF(12 aa) 与 ACDEFGHIKLMNPQRSTVWY(20 aa) 均返回 -1，
#   前端因此显示「3D结构生成失败：无法生成 3D 构象」。而 2~6 aa 短肽恰好能成功，
#   所以该缺陷长期未被发现。
#   实测对照（同一台机器）：
#     default                       12 aa 失败 2.4s / 20 aa 失败 7.5s
#     ETKDGv3 + useRandomCoords     12 aa 成功 3.4s / 20 aa 成功 14.3s
#     heavy-atom 先嵌再加氢           >90s 超时（不可用）
#   同时：构象搜索是 CPU 密集任务，原实现在 async 路由里同步执行会阻塞事件循环
#   （一次 20 aa 请求可让整个 API 卡住十几秒），故改为 asyncio.to_thread + 超时；
#   并按 SMILES 做进程内 LRU 缓存，避免同一序列反复分析时重复计算。
_EMBED_TIMEOUT_S = 30.0
_EMBED_CACHE_MAX = 64
_EMBED_CACHE: "OrderedDict[str, Dict[str, Any]]" = OrderedDict()


def _get_cached_3d(smiles: str) -> Optional[Dict[str, Any]]:
    cached = _EMBED_CACHE.get(smiles)
    if cached is not None:
        _EMBED_CACHE.move_to_end(smiles)
    return cached


def _put_cached_3d(smiles: str, data: Dict[str, Any]) -> None:
    _EMBED_CACHE[smiles] = data
    _EMBED_CACHE.move_to_end(smiles)
    while len(_EMBED_CACHE) > _EMBED_CACHE_MAX:
        _EMBED_CACHE.popitem(last=False)


def _embed_3d_coordinates(smiles: str) -> Dict[str, Any]:
    """SMILES → 3D 坐标（CPU 密集，必须在工作线程中调用）。

    失败时抛出 HTTPException 由路由原样返回；调用方负责超时控制。
    """
    from rdkit import Chem
    from rdkit.Chem import Descriptors, rdDistGeom

    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise HTTPException(status_code=400, detail=f"无法解析 SMILES: {smiles}")

    mol_with_h = Chem.AddHs(mol)
    atom_count = mol_with_h.GetNumAtoms()
    if atom_count > 600:
        raise HTTPException(
            status_code=400,
            detail=(
                f"分子过大（加氢后 {atom_count} 个原子），3D 构象生成耗时会过长；"
                "请缩短序列（建议 ≤30 个氨基酸）或分片段查看"
            ),
        )

    # ETKDGv3 + 随机初始坐标：柔性直链肽的关键，默认参数会直接嵌入失败
    params = rdDistGeom.ETKDGv3()
    params.randomSeed = 42
    params.useRandomCoords = True
    params.enforceChirality = True
    params.pruneRmsThresh = -1.0
    params.clearConfs = True

    embedded = rdDistGeom.EmbedMolecule(mol_with_h, params)
    if embedded < 0:
        # 兜底：更多尝试次数 + 另一随机种子（长表单签名支持 maxAttempts / useRandomCoords）
        embedded = rdDistGeom.EmbedMolecule(
            mol_with_h, maxAttempts=50, randomSeed=7, useRandomCoords=True
        )
    if embedded < 0 or mol_with_h.GetNumConformers() == 0:
        raise HTTPException(
            status_code=400,
            detail="无法生成 3D 构象：该序列柔性过大或环系过于刚性，暂时无法生成三维结构",
        )

    conf = mol_with_h.GetConformer()

    # 提取原子坐标
    atoms = []
    for i in range(atom_count):
        pos = conf.GetAtomPosition(i)
        atom = mol_with_h.GetAtomWithIdx(i)
        atoms.append({
            "element": atom.GetSymbol(),
            "x": round(pos.x, 4),
            "y": round(pos.y, 4),
            "z": round(pos.z, 4),
            "atomic_num": atom.GetAtomicNum(),
        })

    # 提取键信息（0-based 索引，与前端 MoleculeViewer3D 约定一致）
    bonds = []
    for bond in mol_with_h.GetBonds():
        bonds.append({
            "start": bond.GetBeginAtomIdx(),
            "end": bond.GetEndAtomIdx(),
            "type": {1: "single", 2: "double", 3: "triple"}.get(bond.GetBondType().real, "single"),
        })

    # 分子量与是否显式加氢无关
    mw = Descriptors.MolWt(mol)

    return {
        "success": True,
        "smiles": smiles,
        "atom_count": atom_count,
        "bond_count": mol_with_h.GetNumBonds(),
        "molecular_weight": round(mw, 2),
        "atoms": atoms,
        "bonds": bonds,
    }


@router.get("/smiles-to-3d", summary="SMILES转3D分子坐标")
async def smiles_to_3d(smiles: str, _user: User = Depends(require_plan("peptide_analysis"))):
    """
    根据 SMILES 字符串生成 3D 分子坐标（原子 + 键信息），供 Three.js 渲染。

    构象生成使用 RDKit ETKDGv3 + 随机初始坐标（对柔性肽链必要），
    在工作线程中执行并受 30s 超时保护，结果按 SMILES 缓存。
    """
    import asyncio

    cached = _get_cached_3d(smiles)
    if cached is not None:
        return cached

    try:
        import rdkit  # noqa: F401  仅做可用性检查，实际导入在 _embed_3d_coordinates
    except ImportError:
        raise HTTPException(status_code=503, detail="RDKit 未安装，无法生成 3D 分子结构")

    try:
        data = await asyncio.wait_for(
            asyncio.to_thread(_embed_3d_coordinates, smiles),
            timeout=_EMBED_TIMEOUT_S,
        )
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=504,
            detail=(
                f"3D 构象生成超时（>{int(_EMBED_TIMEOUT_S)}s）：分子过大或柔性过高，"
                "请尝试更短的肽序列（建议 ≤30 个氨基酸）"
            ),
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SMILES 转 3D 失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

    _put_cached_3d(smiles, data)
    return data


# ─── 历史记录 API ────────────────────────────────────────────
# 前端 peptideStructureService 调用 /peptide-structure/history* 三个端点，
# 此前后端未注册，导致「历史记录」Tab 全部 404。此处补齐。


def _serialize_history_item(item):
    """把 PeptideAnalysis 记录映射为前端 HistoryRecord 结构。"""
    details = getattr(item, 'details', None) or []

    def _dim(dim_name):
        for d in details:
            raw = getattr(d, 'dimension_type', None)
            name = raw.value if hasattr(raw, 'value') else str(raw)
            if name and name.lower() == dim_name:
                return getattr(d, 'data', None) or {}
        return {}

    basic = _dim('basic')
    safety = _dim('safety')
    bioactivity = _dim('bioactivity')
    overall = _dim('overall')

    def _bio(key):
        node = bioactivity.get(key)
        if isinstance(node, dict):
            return node.get('score', 0.0)
        if isinstance(node, (int, float)):
            return float(node)
        return bioactivity.get(key + '_score', 0.0) or 0.0

    mw = basic.get('molecular_weight', 0.0) or 0.0
    food = overall.get('food_score', safety.get('food_score', 0.0)) or 0.0

    return {
        'id': item.id,
        'sequence': item.sequence,
        'molecular_weight': mw,
        'food_safety_score': food,
        'ace_inhibition_score': _bio('ace_inhibition'),
        'antioxidant_score': _bio('antioxidant'),
        'antimicrobial_score': _bio('antimicrobial'),
        'is_allergen': bool(safety.get('is_allergen', False)),
        'is_toxic': bool(safety.get('is_toxic', False)),
        'digestibility': safety.get('digestibility', 'unknown'),
        'created_at': item.created_at.isoformat() if item.created_at else '',
    }


@router.get('/history', summary='查询分析历史记录')
async def get_history(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    sequence: Optional[str] = Query(None),
    db=Depends(get_db_session),
    _user: User = Depends(require_plan("peptide_analysis")),
):
    """分页查询分析历史。"""
    try:
        from sqlalchemy import func, select

        from app.models.peptide_analysis import PeptideAnalysis

        stmt = select(PeptideAnalysis).where(PeptideAnalysis.deleted_at.is_(None))
        count_stmt = select(func.count(PeptideAnalysis.id)).where(
            PeptideAnalysis.deleted_at.is_(None)
        )
        if sequence:
            pattern = '%' + sequence + '%'
            stmt = stmt.where(PeptideAnalysis.sequence.ilike(pattern))
            count_stmt = count_stmt.where(PeptideAnalysis.sequence.ilike(pattern))

        total = (await db.execute(count_stmt)).scalar() or 0
        stmt = (
            stmt.order_by(PeptideAnalysis.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        rows = (await db.execute(stmt)).scalars().all()
        return {
            'total': total,
            'page': page,
            'page_size': page_size,
            'items': [_serialize_history_item(r) for r in rows],
        }
    except Exception as e:
        logger.error('查询历史失败: %s', e, exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get('/history/statistics', summary='历史记录统计')
async def get_history_statistics(db=Depends(get_db_session), _user: User = Depends(require_plan("peptide_analysis"))):
    """聚合统计历史分析记录。"""
    try:
        from sqlalchemy import select

        from app.models.peptide_analysis import PeptideAnalysis

        base = select(PeptideAnalysis).where(PeptideAnalysis.deleted_at.is_(None))
        rows = (await db.execute(base)).scalars().all()
        items = [_serialize_history_item(r) for r in rows]
        total = len(items)

        def _avg(key):
            if not total:
                return 0.0
            return round(sum(i[key] for i in items) / total, 4)

        bins = [0] * 10
        for i in items:
            idx = int(i['food_safety_score'] // 10)
            idx = max(0, min(idx, 9))
            bins[idx] += 1

        return {
            'total_analyses': total,
            'avg_food_score': _avg('food_safety_score'),
            'avg_molecular_weight': _avg('molecular_weight'),
            'avg_ace_inhibition': _avg('ace_inhibition_score'),
            'avg_antioxidant': _avg('antioxidant_score'),
            'avg_antimicrobial': _avg('antimicrobial_score'),
            'allergen_count': sum(1 for i in items if i['is_allergen']),
            'toxic_count': sum(1 for i in items if i['is_toxic']),
            'latest_analysis': max((i['created_at'] for i in items), default=''),
            'score_distribution': [
                {'bin': i * 10, 'count': c} for i, c in enumerate(bins)
            ],
        }
    except Exception as e:
        logger.error('历史统计失败: %s', e, exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.delete('/history/{record_id}', summary='删除历史记录')
async def delete_history(record_id: int, db=Depends(get_db_session), _user: User = Depends(require_plan("peptide_analysis"))):
    """软删除指定历史记录。"""
    try:
        from datetime import datetime, timezone

        from sqlalchemy import select

        from app.models.peptide_analysis import PeptideAnalysis

        row = (
            await db.execute(
                select(PeptideAnalysis).where(PeptideAnalysis.id == record_id)
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail='记录不存在')
        row.deleted_at = datetime.now(timezone.utc)
        await db.commit()
        return {'success': True, 'message': '已删除'}
    except HTTPException:
        raise
    except Exception as e:
        logger.error('删除历史失败: %s', e, exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


__all__ = ["router"]
