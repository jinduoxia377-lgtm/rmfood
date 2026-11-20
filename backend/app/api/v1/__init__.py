"""API v1 package - version-specific routers.

This package previously aggregated v1 routers into a ``v1_routers`` list for
registration in ``main.py``. That list is dead code: v1 routers are now
auto-discovered and registered by ``app.api.router_registry`` (see
``register_all``), which imports each ``app/api/v1/<module>.py`` directly via
``importlib``. The ``v1_routers`` list and its imports were removed as dead
code on 2026-10-31.

Router modules live in this namespace; the package itself carries no
aggregation state.
"""
