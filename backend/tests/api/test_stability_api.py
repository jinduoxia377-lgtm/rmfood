"""稳定性预测 API 端点测试

覆盖 app/api/v1/stability_router.py：
- GET  /api/v1/stability/health
- GET  /api/v1/stability/ingredients
- POST /api/v1/stability/predict
- POST /api/v1/stability/q10

使用 tests/conftest.py 的 ``client`` 夹具（真实 create_app + TestClient），
路由由 router_registry 自动发现并注册。

运行命令:
    pytest tests/api/test_stability_api.py -v
"""
import pytest


@pytest.fixture
def vc_payload():
    """全维生素C 配方 payload"""
    return {"ingredients": [{"name": "维生素C", "dosage_mg": 100.0}]}


@pytest.fixture
def shan_yao_payload():
    """全山药 配方 payload"""
    return {"ingredients": [{"name": "山药", "dosage_mg": 100.0}]}


class TestStabilityHealth:
    def test_health(self, client):
        r = client.get("/api/v1/stability/health")
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["status"] == "healthy"
        assert data["model"] == "Arrhenius"
        assert data["known_ingredients"] > 0


class TestStabilityIngredients:
    def test_list_ingredients(self, client):
        r = client.get("/api/v1/stability/ingredients")
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["status"] == "ok"
        assert data["count"] > 0
        assert len(data["ingredients"]) == data["count"]
        first = data["ingredients"][0]
        assert "name" in first
        assert "k_25_per_month" in first
        assert "activation_energy_J" in first


class TestStabilityPredict:
    def test_predict_valid_payload(self, client, vc_payload):
        r = client.post("/api/v1/stability/predict", json=vc_payload)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["status"] == "ok"
        result = data["data"]
        assert "stability_score" in result
        assert "estimated_shelf_life_months" in result
        assert "monthly_curve" in result
        assert "ingredient_contribution" in result
        assert len(result["ingredient_contribution"]) == 1
        assert 0.0 <= result["stability_score"] <= 1.0

    def test_predict_empty_ingredients_rejected(self, client):
        """空成分列表应被校验拒绝（min_items=1）"""
        r = client.post("/api/v1/stability/predict", json={"ingredients": []})
        assert r.status_code == 422


class TestStabilityQ10:
    def test_q10_valid_payload(self, client, vc_payload):
        r = client.post("/api/v1/stability/q10", json={
            **vc_payload,
            "t1": 25.0,
            "t2": 40.0,
        })
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["status"] == "ok"
        assert "q10" in data["data"]
        assert data["data"]["q10"] > 0

    def test_q10_ingredient_sensitive(self, client, vc_payload, shan_yao_payload):
        """Q10 应随配方成分变化（维生素C vs 山药）"""
        r_vc = client.post("/api/v1/stability/q10", json={
            **vc_payload, "t1": 25.0, "t2": 40.0,
        })
        r_shan = client.post("/api/v1/stability/q10", json={
            **shan_yao_payload, "t1": 25.0, "t2": 40.0,
        })
        assert r_vc.status_code == 200, r_vc.text
        assert r_shan.status_code == 200, r_shan.text
        q10_vc = r_vc.json()["data"]["q10"]
        q10_shan = r_shan.json()["data"]["q10"]
        assert q10_vc != q10_shan
