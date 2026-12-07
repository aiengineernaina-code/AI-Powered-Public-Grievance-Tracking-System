from app.schemas.grievance import GrievanceClassifyResponse, GrievancePriority

CATEGORY_RULES: list[tuple[str, str, tuple[str, ...]]] = [
    ("Water Supply", "WATER", ("water", "pipe", "leak", "sewage", "tap", "drinking", "drain", "borewell")),
    ("Electricity & Power", "ELEC", ("power", "electricity", "outage", "blackout", "streetlight", "transformer", "wire", "voltage")),
    ("Roads & Transport", "ROADS", ("road", "pothole", "traffic", "signal", "bridge", "bus", "footpath", "highway")),
    ("Sanitation & Waste", "SANIT", ("garbage", "waste", "trash", "sanitation", "dustbin", "dump", "cleaning", "drainage")),
    ("Public Health", "HEALTH", ("hospital", "clinic", "mosquito", "dengue", "health", "contamination", "medical")),
    ("Public Safety", "SAFETY", ("danger", "hazard", "manhole", "accident", "fire", "collapse", "unsafe", "theft")),
]

URGENT_KEYWORDS = ("emergency", "life-threatening", "fire", "collapse", "electrocution", "sparking", "flooding", "burst")
HIGH_KEYWORDS = ("broken", "outage", "blocked", "unsafe", "days", "overflow", "contaminated", "damaged")
LOW_KEYWORDS = ("request", "suggestion", "inquiry", "minor", "cosmetic")


def classify_grievance(title: str, description: str) -> GrievanceClassifyResponse:
    """Classify a public grievance into a department category and priority level.

    This baseline NLP keyword scorer can be replaced with a trained ML/LLM model
    while keeping the same response contract.
    """
    text = f"{title} {description}".lower()

    best_category = "General Administration"
    best_code = "GEN"
    best_hits = 0

    for category, code, keywords in CATEGORY_RULES:
        hits = sum(1 for kw in keywords if kw in text)
        if hits > best_hits:
            best_hits = hits
            best_category = category
            best_code = code

    confidence = min(0.95, 0.55 + (best_hits * 0.1)) if best_hits > 0 else 0.45

    priority: GrievancePriority = "medium"
    if any(kw in text for kw in URGENT_KEYWORDS):
        priority = "urgent"
    elif any(kw in text for kw in HIGH_KEYWORDS):
        priority = "high"
    elif any(kw in text for kw in LOW_KEYWORDS):
        priority = "low"

    return GrievanceClassifyResponse(
        category=best_category,
        department_code=best_code,
        priority=priority,
        confidence=round(confidence, 3),
    )
