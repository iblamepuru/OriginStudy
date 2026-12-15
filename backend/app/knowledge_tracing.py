"""Bayesian Knowledge Tracing (BKT) for OriginTwin.

BKT estimates P(known): the probability that a student has learned a concept,
from a sequence of right/wrong observations (Corbett & Anderson, 1994).

Four parameters per concept:
    p_init   P(L0)  probability the concept is known before any evidence
    p_learn  P(T)   probability of learning it after one practice opportunity
    p_guess  P(G)   probability of answering right without knowing (1/4 for 4 options)
    p_slip   P(S)   probability of answering wrong despite knowing

After each observation:
    right:  P(L|obs) = P(L)(1-S) / (P(L)(1-S) + (1-P(L))G)
    wrong:  P(L|obs) = P(L)S     / (P(L)S     + (1-P(L))(1-G))
    then    P(L_next) = P(L|obs) + (1 - P(L|obs)) T

This estimate is kept SEPARATE from the validated mastery score in engine.py.
Mastery decides unlocking; P(known) feeds the twin's predictions only.
Pure functions, no I/O: cheap enough for the phone CPU, easy to port to Kotlin.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class BKTParams:
    p_init: float = 0.30
    p_learn: float = 0.15
    p_guess: float = 0.25
    p_slip: float = 0.10

    def __post_init__(self):
        for name in ("p_init", "p_learn", "p_guess", "p_slip"):
            v = getattr(self, name)
            if not 0.0 < v < 1.0:
                raise ValueError(f"{name} must be strictly between 0 and 1")
        if self.p_guess + self.p_slip >= 1.0:
            raise ValueError("p_guess + p_slip must be below 1, or a right answer would not be evidence of knowing")


DEFAULT = BKTParams()


def posterior(p_known: float, correct: bool, prm: BKTParams = DEFAULT) -> float:
    """P(known | this observation), before the learning transition."""
    if correct:
        num = p_known * (1 - prm.p_slip)
        den = num + (1 - p_known) * prm.p_guess
    else:
        num = p_known * prm.p_slip
        den = num + (1 - p_known) * (1 - prm.p_guess)
    return num / den


def step(p_known: float, correct: bool, prm: BKTParams = DEFAULT) -> float:
    """Posterior, then the chance of learning from this practice opportunity."""
    post = posterior(p_known, correct, prm)
    return post + (1 - post) * prm.p_learn


def trace(observations: list[bool], prm: BKTParams = DEFAULT) -> list[float]:
    """P(known) after each observation, starting from p_init."""
    p, out = prm.p_init, []
    for correct in observations:
        p = step(p, correct, prm)
        out.append(p)
    return out


def estimate(observations: list[bool], prm: BKTParams = DEFAULT) -> dict:
    """Current P(known) plus how much evidence it rests on."""
    history = trace(observations, prm)
    n = len(observations)
    return {
        "p_known": round(history[-1] if history else prm.p_init, 3),
        "observations": n,
        "confidence": confidence(n),
        "history": [round(p, 3) for p in history[-12:]],
    }


def confidence(n_observations: int) -> str:
    """Plain label for how far to trust an estimate. Shown next to every prediction."""
    if n_observations == 0:
        return "no evidence"
    if n_observations < 3:
        return "insufficient evidence"
    if n_observations < 6:
        return "low"
    if n_observations < 10:
        return "medium"
    return "high"


def explain_as_observation(score: int) -> bool | None:
    """Map an explain-back score to a BKT observation. The middle band is not counted:
    a partial explanation is neither clear evidence of knowing nor of not knowing."""
    if score >= 80:
        return True
    if score < 50:
        return False
    return None
