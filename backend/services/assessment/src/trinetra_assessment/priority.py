from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class PriorityWeights:
    human_exposure: float = 0.30
    infrastructure_impact: float = 0.25
    hazard_severity: float = 0.25
    access_difficulty: float = 0.20
    config_name: str = "trinetra_priority_v2"
    version: int = 2

    @property
    def infrastructure_exposure(self) -> float:
        return self.infrastructure_impact

    def validate(self) -> None:
        for name, val in [
            ("human_exposure", self.human_exposure),
            ("infrastructure_exposure", self.infrastructure_impact),
            ("hazard_severity", self.hazard_severity),
            ("access_difficulty", self.access_difficulty),
        ]:
            if val < 0.0:
                raise ValueError(f"Weight {name} must be non-negative, got {val}")
        total = (
            self.human_exposure
            + self.infrastructure_impact
            + self.hazard_severity
            + self.access_difficulty
        )
        if abs(total - 1.0) > 1e-4:
            raise ValueError(f"Priority weights must sum to 1.0, got {total}")

    def to_dict(self) -> dict[str, float]:
        return {
            "human_exposure": self.human_exposure,
            "infrastructure_exposure": self.infrastructure_impact,
            "hazard_severity": self.hazard_severity,
            "access_difficulty": self.access_difficulty,
        }


@dataclass
class FactorContribution:
    factor: str
    label: str
    score_100: float | None
    weight: float
    weighted_contribution: float | None
    status: str  # 'scored' | 'missing'


@dataclass
class PriorityResult:
    human_exposure_norm: float | None
    infrastructure_impact_norm: float | None
    hazard_severity_norm: float | None
    access_difficulty_norm: float | None
    composite_priority_score: float
    priority_category: str  # 'Critical' | 'High' | 'Moderate' | 'Low' | 'Insufficient information'
    weights_used: PriorityWeights
    human_exposure_score: float | None = None
    infrastructure_exposure_score: float | None = None
    hazard_severity_score: float | None = None
    access_difficulty_score: float | None = None
    priority_score_100: float | None = None
    factor_contributions: list[FactorContribution] = field(default_factory=list)
    missing_factors: list[str] = field(default_factory=list)
    scoring_methodology: str = (
        "Priority Score = (Human Exposure * 0.30) + (Infrastructure Exposure * 0.25) + "
        "(Hazard Severity * 0.25) + (Access Difficulty * 0.20) on a 0-100 scale. "
        "Missing factors are excluded from denominator rather than treated as zero risk."
    )
    urgency_note: str = "Rescue urgency is tracked separately and never replaces Access difficulty."


def normalize_factor_0_100(
    raw_value: float | None,
    min_val: float = 0.0,
    max_val: float = 1.0,
) -> float | None:
    """Normalises a raw factor input onto [0.0, 100.0]. Returns None if missing."""
    if raw_value is None:
        return None
    if max_val <= min_val:
        raise ValueError("max_val must be greater than min_val")
    scaled = ((raw_value - min_val) / (max_val - min_val)) * 100.0
    return round(max(0.0, min(100.0, scaled)), 2)


def _to_100(v: float | None, input_scale: str) -> float | None:
    if v is None:
        return None
    if input_scale == "0_100":
        return round(max(0.0, min(100.0, v)), 2)
    return round(max(0.0, min(1.0, v)) * 100.0, 2)


def _to_01(v_100: float | None) -> float | None:
    if v_100 is None:
        return None
    return round(v_100 / 100.0, 4)


def calculate_priority(
    human_exposure_norm: float | None,
    infrastructure_impact_norm: float | None,
    hazard_severity_norm: float | None,
    access_difficulty_norm: float | None,
    has_sufficient_inputs: bool = True,
    weights: PriorityWeights | None = None,
    input_scale: str = "0_1",
) -> PriorityResult:
    w = weights or PriorityWeights()
    w.validate()

    h_100 = _to_100(human_exposure_norm, input_scale)
    i_100 = _to_100(infrastructure_impact_norm, input_scale)
    z_100 = _to_100(hazard_severity_norm, input_scale)
    a_100 = _to_100(access_difficulty_norm, input_scale)

    factors = [
        ("human_exposure", "Human exposure", h_100, w.human_exposure),
        ("infrastructure_exposure", "Infrastructure exposure", i_100, w.infrastructure_impact),
        ("hazard_severity", "Hazard severity", z_100, w.hazard_severity),
        ("access_difficulty", "Access difficulty", a_100, w.access_difficulty),
    ]

    contributions: list[FactorContribution] = []
    missing_factors: list[str] = []
    available_weight = 0.0
    weighted_sum_100 = 0.0

    for key, label, score_100, weight in factors:
        if score_100 is None:
            missing_factors.append(key)
            contributions.append(
                FactorContribution(
                    factor=key,
                    label=label,
                    score_100=None,
                    weight=weight,
                    weighted_contribution=None,
                    status="missing",
                )
            )
        else:
            contrib = round(score_100 * weight, 2)
            available_weight += weight
            weighted_sum_100 += score_100 * weight
            contributions.append(
                FactorContribution(
                    factor=key,
                    label=label,
                    score_100=score_100,
                    weight=weight,
                    weighted_contribution=contrib,
                    status="scored",
                )
            )

    if not has_sufficient_inputs or available_weight <= 0.0:
        return PriorityResult(
            human_exposure_norm=_to_01(h_100),
            infrastructure_impact_norm=_to_01(i_100),
            hazard_severity_norm=_to_01(z_100),
            access_difficulty_norm=_to_01(a_100),
            composite_priority_score=0.0,
            priority_category="Insufficient information",
            weights_used=w,
            human_exposure_score=h_100,
            infrastructure_exposure_score=i_100,
            hazard_severity_score=z_100,
            access_difficulty_score=a_100,
            priority_score_100=None,
            factor_contributions=contributions,
            missing_factors=missing_factors,
        )

    score_100 = round(weighted_sum_100 / available_weight, 2)
    score_01 = round(score_100 / 100.0, 4)

    if score_100 >= 75.0:
        cat = "Critical"
    elif score_100 >= 50.0:
        cat = "High"
    elif score_100 >= 25.0:
        cat = "Moderate"
    else:
        cat = "Low"

    return PriorityResult(
        human_exposure_norm=_to_01(h_100),
        infrastructure_impact_norm=_to_01(i_100),
        hazard_severity_norm=_to_01(z_100),
        access_difficulty_norm=_to_01(a_100),
        composite_priority_score=score_01,
        priority_category=cat,
        weights_used=w,
        human_exposure_score=h_100,
        infrastructure_exposure_score=i_100,
        hazard_severity_score=z_100,
        access_difficulty_score=a_100,
        priority_score_100=score_100,
        factor_contributions=contributions,
        missing_factors=missing_factors,
    )
