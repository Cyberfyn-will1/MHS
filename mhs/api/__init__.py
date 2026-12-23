"""HTTP blueprints for MHS."""

from __future__ import annotations

from .admin_api import admin_api
from .ai_api import ai_api
from .auth_api import auth_api
from .core_api import core_api
from .dashboard_api import dashboard_api
from .quiz_api import quiz_api
from .study_api import study_api
from .terms_api import terms_api
from .tutor_api import tutor_api
from .wellbeing_api import wellbeing_api

from ..web import web

ALL_BLUEPRINTS = (
    web,
    auth_api,
    core_api,
    dashboard_api,
    admin_api,
    quiz_api,
    study_api,
    terms_api,
    tutor_api,
    ai_api,
    wellbeing_api,
)

__all__ = ["ALL_BLUEPRINTS"]
