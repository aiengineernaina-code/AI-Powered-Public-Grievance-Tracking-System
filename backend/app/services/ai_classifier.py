from functools import lru_cache
import json
import re
from typing import Any

import httpx
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from app.core.config import Settings, get_settings
from app.schemas.grievance import GrievanceClassifyResponse, GrievancePriority

CATEGORY_TO_DEPT: dict[str, tuple[str, str]] = {
    "Water Supply": ("WATER", "Water Supply"),
    "Electricity": ("ELEC", "Electricity"),
    "Road & Transportation": ("ROADS", "Road & Transportation"),
    "Sanitation": ("SANIT", "Sanitation"),
    "Healthcare": ("HEALTH", "Healthcare"),
    "Education": ("EDU", "Education"),
    "Public Safety": ("SAFETY", "Public Safety"),
    "Other": ("OTHER", "Other"),
}

VALID_CATEGORIES = tuple(CATEGORY_TO_DEPT.keys())
VALID_PRIORITIES: tuple[GrievancePriority, ...] = ("low", "medium", "high", "critical")

# Curated multi-domain training corpus for local TF-IDF + LogisticRegression NLP fallback
CATEGORY_TRAINING_DATA: list[tuple[str, str]] = [
    ("Broken water pipeline leaking clean drinking water on main road", "Water Supply"),
    ("No municipal tap water supply in our colony for three days", "Water Supply"),
    ("Contaminated muddy drinking water coming from household taps", "Water Supply"),
    ("Burst underground water main flooding street and wasting water", "Water Supply"),
    ("Low water pressure and irregular borewell supply in ward 4", "Water Supply"),
    ("Frequent power outage and blackout in residential sector", "Electricity"),
    ("Sparking electric transformer and hanging live wires near school", "Electricity"),
    ("Streetlights not working on highway causing dark dangerous road", "Electricity"),
    ("Voltage fluctuation damaging household electrical appliances", "Electricity"),
    ("Meter billing error and sudden electricity disconnection notice", "Electricity"),
    ("Deep potholes on arterial road causing vehicle damage and traffic", "Road & Transportation"),
    ("Broken traffic signal at main intersection causing gridlock", "Road & Transportation"),
    ("Damaged bridge railing and cracked asphalt on city flyover", "Road & Transportation"),
    ("Irregular public bus service and missing bus shelter signage", "Road & Transportation"),
    ("Unpaved muddy lane and broken footpath near railway station", "Road & Transportation"),
    ("Overflowing garbage dumpsters and uncollected waste on street", "Sanitation"),
    ("Blocked storm water drain causing sewage backflow and foul smell", "Sanitation"),
    ("Public toilet not cleaned and clogged drainage near market", "Sanitation"),
    ("Open garbage dumping lot attracting stray animals and flies", "Sanitation"),
    ("Municipal sweeper absent and litter piling up in neighborhood", "Sanitation"),
    ("Primary health center lacks essential medicines and doctor", "Healthcare"),
    ("Stagnant water breeding mosquitoes causing dengue outbreak", "Healthcare"),
    ("Government hospital emergency ward overcrowded and unhygienic", "Healthcare"),
    ("Shortage of vaccines and diagnostic kits at municipal clinic", "Healthcare"),
    ("Broken ambulance service and delayed patient care at clinic", "Healthcare"),
    ("Government school roof leaking and broken classroom desks", "Education"),
    ("Shortage of science teachers and textbooks in municipal school", "Education"),
    ("Delayed student scholarship disbursement and portal error", "Education"),
    ("No drinking water or clean washrooms in public high school", "Education"),
    ("School playground boundary wall damaged and unsafe for students", "Education"),
    ("Open uncovered manhole on busy pedestrian sidewalk", "Public Safety"),
    ("Collapsed building wall and unsafe construction debris on road", "Public Safety"),
    ("Fire hazard from illegal chemical storage near residential homes", "Public Safety"),
    ("Broken security lights and frequent theft near park entrance", "Public Safety"),
    ("Stray aggressive dogs and lack of police night patrol", "Public Safety"),
    ("Delay in issuing birth certificate from municipal office", "Other"),
    ("Noise pollution from late night commercial loudspeaker", "Other"),
    ("Request for new public park bench and tree plantation", "Other"),
    ("Property tax assessment correction request at civic center", "Other"),
    ("General administrative inquiry regarding municipal helpline", "Other"),
]

PRIORITY_TRAINING_DATA: list[tuple[str, GrievancePriority]] = [
    ("Request to install a new bench or plant trees in neighborhood park", "low"),
    ("Minor cosmetic paint peeling on community hall exterior wall", "low"),
    ("Suggestion to update municipal office visiting hours on notice board", "low"),
    ("General inquiry regarding property tax receipt download", "low"),
    ("Streetlight flickering occasionally on side lane", "medium"),
    ("Garbage collection delayed by one day in residential block", "medium"),
    ("Irregular bus timing and faded road markings near crossing", "medium"),
    ("School textbook distribution delayed for fifth grade students", "medium"),
    ("No drinking water supply for four days affecting entire ward", "high"),
    ("Large potholes damaging vehicles and blocking traffic on main road", "high"),
    ("Overflowing sewage drain causing severe health hazard near market", "high"),
    ("Frequent power outages for twelve hours daily in summer heat", "high"),
    ("Emergency sparking transformer and live fallen wire risking electrocution", "critical"),
    ("Collapsed bridge wall and flooding trapping residents in homes", "critical"),
    ("Open deep manhole on school route causing life-threatening accident risk", "critical"),
    ("Severe hospital oxygen shortage and fire hazard in emergency ward", "critical"),
]


@lru_cache(maxsize=1)
def _get_fallback_models() -> tuple[Pipeline, Pipeline]:
    cat_texts = [text for text, _ in CATEGORY_TRAINING_DATA]
    cat_labels = [label for _, label in CATEGORY_TRAINING_DATA]
    category_pipeline = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), stop_words="english")),
            ("clf", LogisticRegression(max_iter=1000, C=2.5)),
        ]
    )
    category_pipeline.fit(cat_texts, cat_labels)

    prio_texts = [text for text, _ in PRIORITY_TRAINING_DATA]
    prio_labels = [label for _, label in PRIORITY_TRAINING_DATA]
    priority_pipeline = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), stop_words="english")),
            ("clf", LogisticRegression(max_iter=1000, C=2.5)),
        ]
    )
    priority_pipeline.fit(prio_texts, prio_labels)

    return category_pipeline, priority_pipeline


def _extractive_summary(title: str, description: str) -> str:
    cleaned_desc = re.sub(r"\s+", " ", description).strip()
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned_desc) if s.strip()]
    first_sentence = sentences[0] if sentences else cleaned_desc
    if len(first_sentence) > 180:
        first_sentence = first_sentence[:177].rstrip() + "..."
    return f"{title.strip()}: {first_sentence}"


def _normalize_category(raw: str | None) -> str:
    if not raw:
        return "Other"
    cleaned = raw.strip().lower()
    for cat in VALID_CATEGORIES:
        if cat.lower() == cleaned:
            return cat
    aliases = {
        "electricity & power": "Electricity",
        "power": "Electricity",
        "roads & transport": "Road & Transportation",
        "roads": "Road & Transportation",
        "road": "Road & Transportation",
        "sanitation & waste": "Sanitation",
        "waste": "Sanitation",
        "public health": "Healthcare",
        "health": "Healthcare",
        "school": "Education",
        "safety": "Public Safety",
        "general administration": "Other",
        "general": "Other",
    }
    return aliases.get(cleaned, "Other")


def _normalize_priority(raw: str | None) -> GrievancePriority:
    if not raw:
        return "medium"
    cleaned = raw.strip().lower()
    if cleaned == "urgent":
        return "critical"
    if cleaned in VALID_PRIORITIES:
        return cleaned  # type: ignore[return-value]
    return "medium"


def _build_prompt(title: str, description: str) -> str:
    return (
        "Analyze the following public grievance and return ONLY a JSON object with keys: "
        '"category", "priority", "summary", "confidence".\n'
        f'Allowed "category" values: {list(VALID_CATEGORIES)}.\n'
        'Allowed "priority" values: ["low", "medium", "high", "critical"].\n'
        '"summary" must be a concise 1-2 sentence summary (max 220 characters).\n'
        '"confidence" must be a float between 0.0 and 1.0.\n\n'
        f"Title: {title}\n"
        f"Description: {description}\n"
    )


def _classify_with_gemini(title: str, description: str, settings: Settings) -> dict[str, Any]:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent?key={settings.gemini_api_key}"
    )
    payload = {
        "contents": [{"parts": [{"text": _build_prompt(title, description)}]}],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }
    response = httpx.post(url, json=payload, timeout=12.0)
    response.raise_for_status()
    data = response.json()
    text = data["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(text)
    parsed["model_used"] = settings.gemini_model
    return parsed


def _classify_with_openai(title: str, description: str, settings: Settings) -> dict[str, Any]:
    response = httpx.post(
        "https://api.openai.com/v1/chat/completions",
        headers={
            "Authorization": f"Bearer {settings.openai_api_key}",
            "Content-Type": "application/json",
        },
        json={
            "model": settings.openai_model,
            "temperature": 0.1,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": "You are a civic grievance triage classifier. Respond in JSON only."},
                {"role": "user", "content": _build_prompt(title, description)},
            ],
        },
        timeout=12.0,
    )
    response.raise_for_status()
    data = response.json()
    text = data["choices"][0]["message"]["content"]
    parsed = json.loads(text)
    parsed["model_used"] = settings.openai_model
    return parsed


def _classify_with_local_ml(
    title: str,
    description: str,
    fallback_reason: str | None = None,
) -> GrievanceClassifyResponse:
    category_model, priority_model = _get_fallback_models()
    text = f"{title.strip()}. {description.strip()}"

    cat_probs = category_model.predict_proba([text])[0]
    cat_idx = int(cat_probs.argmax())
    predicted_category = str(category_model.classes_[cat_idx])
    cat_conf = float(cat_probs[cat_idx])

    prio_probs = priority_model.predict_proba([text])[0]
    prio_idx = int(prio_probs.argmax())
    predicted_priority = _normalize_priority(str(priority_model.classes_[prio_idx]))
    prio_conf = float(prio_probs[prio_idx])

    dept_code, dept_name = CATEGORY_TO_DEPT[predicted_category]
    confidence = round(min(0.95, max(0.35, (cat_conf * 0.7) + (prio_conf * 0.3))), 3)

    return GrievanceClassifyResponse(
        category=predicted_category,
        department_code=dept_code,
        suggested_department=dept_name,
        priority=predicted_priority,
        summary=_extractive_summary(title, description),
        confidence=confidence,
        model_used="scikit-learn-tfidf-logreg",
        used_fallback=True,
        fallback_reason=fallback_reason,
    )


def classify_grievance(
    title: str,
    description: str,
    settings: Settings | None = None,
) -> GrievanceClassifyResponse:
    """Classify a grievance using configured LLM API with local TF-IDF ML fallback."""
    cfg = settings or get_settings()
    provider = cfg.ai_provider.strip().lower()

    raw_result: dict[str, Any] | None = None
    fallback_reason: str | None = None

    try:
        if provider == "openai" and cfg.openai_api_key:
            raw_result = _classify_with_openai(title, description, cfg)
        elif cfg.gemini_api_key:
            raw_result = _classify_with_gemini(title, description, cfg)
        elif cfg.openai_api_key:
            raw_result = _classify_with_openai(title, description, cfg)
        else:
            fallback_reason = "External AI API key not configured; using local TF-IDF NLP model."
    except Exception as exc:
        fallback_reason = f"External AI service unavailable ({type(exc).__name__}); using local TF-IDF NLP model."

    if raw_result is None:
        return _classify_with_local_ml(title, description, fallback_reason=fallback_reason)

    category = _normalize_category(raw_result.get("category"))
    priority = _normalize_priority(raw_result.get("priority"))
    dept_code, dept_name = CATEGORY_TO_DEPT[category]

    raw_summary = str(raw_result.get("summary") or "").strip()
    summary = raw_summary[:240] if raw_summary else _extractive_summary(title, description)

    try:
        confidence = float(raw_result.get("confidence", 0.8))
    except (TypeError, ValueError):
        confidence = 0.8
    confidence = round(min(1.0, max(0.0, confidence)), 3)

    return GrievanceClassifyResponse(
        category=category,
        department_code=dept_code,
        suggested_department=dept_name,
        priority=priority,
        summary=summary,
        confidence=confidence,
        model_used=str(raw_result.get("model_used") or provider),
        used_fallback=False,
        fallback_reason=None,
    )
