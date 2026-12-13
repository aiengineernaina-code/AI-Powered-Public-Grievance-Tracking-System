from functools import lru_cache
import json
import re
from typing import Any

import httpx
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline

from app.core.config import Settings, get_settings
from app.schemas.grievance import GrievanceClassifyResponse, GrievancePriority

CATEGORY_TO_DEPT: dict[str, tuple[str, str]] = {
    "Water Supply": ("WATER", "Water Supply"),
    "Electricity": ("ELEC", "Electricity"),
    "Public Works": ("PWD", "Public Works"),
    "Transportation": ("TRANS", "Transportation"),
    "Sanitation": ("SANIT", "Sanitation"),
    "Healthcare": ("HEALTH", "Healthcare"),
    "Education": ("EDU", "Education"),
    "Public Safety": ("SAFETY", "Public Safety"),
    "Other": ("OTHER", "Other"),
}

VALID_CATEGORIES = tuple(CATEGORY_TO_DEPT.keys())
VALID_PRIORITIES: tuple[GrievancePriority, ...] = ("low", "medium", "high", "critical")
LOW_CONFIDENCE_THRESHOLD = 0.55

# Balanced, realistic public grievance corpus (16 samples per category)
CATEGORY_TRAINING_DATA: list[tuple[str, str]] = [
    # Water Supply (16)
    ("Broken water pipeline leaking clean drinking water on main road", "Water Supply"),
    ("No municipal tap water supply in our colony for three days", "Water Supply"),
    ("Contaminated muddy drinking water coming from household taps", "Water Supply"),
    ("Burst underground water main flooding street and wasting water", "Water Supply"),
    ("Low water pressure and irregular borewell supply in ward four", "Water Supply"),
    ("Water supply tank overflowing and leaking near residential block", "Water Supply"),
    ("Foul smelling tap water supplied to sector two apartments", "Water Supply"),
    ("Drinking water pipe damaged during excavation work", "Water Supply"),
    ("Municipal water valve broken causing continuous water wastage", "Water Supply"),
    ("Irregular morning water supply schedule in eastern neighborhood", "Water Supply"),
    ("Rusty and discolored tap water unsuitable for drinking", "Water Supply"),
    ("Public water handpump not working in village square", "Water Supply"),
    ("Leaking main water distribution line near market junction", "Water Supply"),
    ("Water tanker supply not arriving in dry summer zone", "Water Supply"),
    ("Broken water meter connection flooding apartment basement", "Water Supply"),
    ("Shortage of clean drinking water at municipal standpost", "Water Supply"),
    # Electricity (16)
    ("Frequent power outage and blackout in residential sector", "Electricity"),
    ("Sparking electric transformer and hanging live wires near school", "Electricity"),
    ("Streetlights not working on main avenue causing dark road", "Electricity"),
    ("Voltage fluctuation damaging household electrical appliances", "Electricity"),
    ("Electricity pole tilted and threatening to fall on footpath", "Electricity"),
    ("Unannounced power cut lasting ten hours in summer heat", "Electricity"),
    ("Burnt electrical junction box emitting smoke near market", "Electricity"),
    ("Faulty electricity meter showing wrong power consumption", "Electricity"),
    ("Exposed overhead power cables hanging low over lane", "Electricity"),
    ("Transformer oil leak and loud buzzing noise in substation", "Electricity"),
    ("Whole street in darkness due to fused LED streetlights", "Electricity"),
    ("High voltage surge damaged refrigerator and television", "Electricity"),
    ("Snapped power line lying on road after heavy wind", "Electricity"),
    ("Frequent tripping of feeder line in industrial area", "Electricity"),
    ("Delayed restoration of electricity after storm outage", "Electricity"),
    ("Short circuit in public lamp post near bus stop", "Electricity"),
    # Public Works (16)
    ("Deep potholes on main road causing vehicle damage", "Public Works"),
    ("Broken asphalt road and sunken pavement near city bridge", "Public Works"),
    ("Damaged footpath tiles making walking difficult for pedestrians", "Public Works"),
    ("Cracked flyover expansion joint and damaged bridge railing", "Public Works"),
    ("Unpaved muddy road turning into swamp during rain", "Public Works"),
    ("Road cave in creating large crater near intersection", "Public Works"),
    ("Broken speed breaker without paint markings on colony road", "Public Works"),
    ("Collapsing retaining wall along municipal canal road", "Public Works"),
    ("Damaged storm culvert slab on arterial highway", "Public Works"),
    ("Waterlogged road surface due to uneven road grading", "Public Works"),
    ("Peeling tar and loose gravel on newly laid street", "Public Works"),
    ("Broken pedestrian footbridge steps near railway crossing", "Public Works"),
    ("Unfinished road repair trench left open for weeks", "Public Works"),
    ("Damaged community hall roof and cracked boundary wall", "Public Works"),
    ("Sunken road patch around utility trench causing accidents", "Public Works"),
    ("Severe road damage after monsoon flooding on ring road", "Public Works"),
    # Transportation (16)
    ("Broken traffic signal at main intersection causing gridlock", "Transportation"),
    ("Irregular public bus service and overcrowding on route twelve", "Transportation"),
    ("Damaged bus shelter roof and missing route timetable", "Transportation"),
    ("Malfunctioning pedestrian crosswalk signal near school zone", "Transportation"),
    ("Lack of morning public buses for office commuters", "Transportation"),
    ("Faded zebra crossing and missing traffic signage at rotary", "Transportation"),
    ("Public transit bus skipping scheduled stops in evening", "Transportation"),
    ("Congestion at bus terminal due to poor lane management", "Transportation"),
    ("Broken metro feeder shuttle service on weekend", "Transportation"),
    ("Traffic light stuck on red causing long vehicle queue", "Transportation"),
    ("Illegal auto rickshaw parking blocking bus bay", "Transportation"),
    ("Need additional public bus frequency during peak hours", "Transportation"),
    ("Bus stop bench broken and poor lighting at transit hub", "Transportation"),
    ("Faulty smart card recharge machine at city bus station", "Transportation"),
    ("Delayed evening city bus leaving commuters stranded", "Transportation"),
    ("Missing directional signboard at highway exit ramp", "Transportation"),
    # Sanitation (16)
    ("Overflowing garbage dumpsters and uncollected waste on street", "Sanitation"),
    ("Blocked storm water drain causing sewage backflow and foul smell", "Sanitation"),
    ("Public toilet not cleaned and clogged drainage near market", "Sanitation"),
    ("Open garbage dumping lot attracting stray animals and flies", "Sanitation"),
    ("Municipal sweeper absent and litter piling up in neighborhood", "Sanitation"),
    ("Door to door garbage collection van not visiting for four days", "Sanitation"),
    ("Choked sewer line overflowing onto residential street", "Sanitation"),
    ("Rotting organic waste dumped beside park boundary", "Sanitation"),
    ("Unclean public washroom with broken flush at bus stand", "Sanitation"),
    ("Stagnant gutter water breeding insects behind shops", "Sanitation"),
    ("Overflowing community dustbin spilling trash onto road", "Sanitation"),
    ("Drain silt left piled on roadside after cleaning", "Sanitation"),
    ("Foul odor from open waste collection point near homes", "Sanitation"),
    ("Dead animal carcass not removed from side street", "Sanitation"),
    ("Clogged rainwater drain causing sewage backup in lane", "Sanitation"),
    ("Plastic waste burning in open municipal dump yard", "Sanitation"),
    # Healthcare (16)
    ("Primary health center lacks essential medicines and doctor", "Healthcare"),
    ("Stagnant water breeding mosquitoes causing dengue outbreak", "Healthcare"),
    ("Government hospital emergency ward overcrowded and unhygienic", "Healthcare"),
    ("Shortage of vaccines and diagnostic kits at municipal clinic", "Healthcare"),
    ("Broken ambulance service and delayed patient care at clinic", "Healthcare"),
    ("No pediatrician available at community health center", "Healthcare"),
    ("Expired medicines found in municipal dispensary stock", "Healthcare"),
    ("Malaria and dengue fogging not conducted in affected ward", "Healthcare"),
    ("Hospital blood bank running short of critical blood units", "Healthcare"),
    ("Faulty X-ray machine at district government hospital", "Healthcare"),
    ("Long waiting queue at outpatient clinic registration desk", "Healthcare"),
    ("Lack of clean drinking water and beds in maternity ward", "Healthcare"),
    ("Urgent need for mobile medical camp in flood affected area", "Healthcare"),
    ("Biomedical waste improperly disposed behind public clinic", "Healthcare"),
    ("Power backup failure inside district hospital ICU", "Healthcare"),
    ("Pharmacy counter closed early at government health center", "Healthcare"),
    # Education (16)
    ("Government school roof leaking and broken classroom desks", "Education"),
    ("Shortage of science teachers and textbooks in municipal school", "Education"),
    ("Delayed student scholarship disbursement and portal error", "Education"),
    ("No drinking water or clean washrooms in public high school", "Education"),
    ("School playground boundary wall damaged and unsafe for students", "Education"),
    ("Broken fans and poor ventilation in primary school classrooms", "Education"),
    ("Midday meal quality poor at government elementary school", "Education"),
    ("Computer lab equipment non-functional in public school", "Education"),
    ("Teacher absenteeism affecting tenth grade board preparation", "Education"),
    ("Lack of library books and laboratory apparatus in school", "Education"),
    ("School admission portal showing error for economically weaker quota", "Education"),
    ("Broken blackboards and missing benches in sixth grade room", "Education"),
    ("Unsafe exposed wiring inside municipal school corridor", "Education"),
    ("Delayed exam mark sheet issuance from education board office", "Education"),
    ("No female washroom facility in rural government school", "Education"),
    ("Overcrowded classrooms lacking basic seating furniture", "Education"),
    # Public Safety (16)
    ("Open uncovered manhole on busy pedestrian sidewalk", "Public Safety"),
    ("Collapsed building wall and unsafe construction debris on road", "Public Safety"),
    ("Fire hazard from illegal chemical storage near residential homes", "Public Safety"),
    ("Broken security lights and frequent theft near park entrance", "Public Safety"),
    ("Stray aggressive dogs and lack of police night patrol", "Public Safety"),
    ("Dilapidated abandoned building threatening to collapse onto lane", "Public Safety"),
    ("Missing guardrails along deep canal embankment", "Public Safety"),
    ("Unfenced deep excavation pit near children playground", "Public Safety"),
    ("Non-functional CCTV cameras at crime prone market square", "Public Safety"),
    ("Illegal fireworks stored in residential basement", "Public Safety"),
    ("Gas cylinder leak smell from unauthorized roadside stall", "Public Safety"),
    ("Uprooted large tree leaning dangerously over parked cars", "Public Safety"),
    ("Frequent chain snatching incidents due to poor night patrolling", "Public Safety"),
    ("Broken fire hydrant near crowded commercial complex", "Public Safety"),
    ("Dangerous overhanging hoarding board loose in high wind", "Public Safety"),
    ("Open electrical pit without warning barricade on footpath", "Public Safety"),
    # Other (16)
    ("Delay in issuing birth certificate from municipal office", "Other"),
    ("Noise pollution from late night commercial loudspeaker", "Other"),
    ("Request for new public park bench and tree plantation", "Other"),
    ("Property tax assessment correction request at civic center", "Other"),
    ("General administrative inquiry regarding municipal helpline", "Other"),
    ("Marriage certificate verification pending for two months", "Other"),
    ("Request to update house owner name in municipal records", "Other"),
    ("Complaint about unauthorized loud music after midnight", "Other"),
    ("Suggestion to install shade canopy in senior citizen park", "Other"),
    ("Delayed trade license renewal at ward office", "Other"),
    ("Request for stray tree trimming permission inside compound", "Other"),
    ("Error in online civic portal grievance receipt download", "Other"),
    ("Ration card address correction application stuck in review", "Other"),
    ("Inquiry about community hall booking refund status", "Other"),
    ("Request for public library membership card renewal", "Other"),
    ("Misbehavior by counter clerk at municipal citizen desk", "Other"),
]

# Balanced priority corpus (16 samples per priority level)
PRIORITY_TRAINING_DATA: list[tuple[str, GrievancePriority]] = [
    # Low (16)
    ("Request to install a new bench or plant trees in neighborhood park", "low"),
    ("Minor cosmetic paint peeling on community hall exterior wall", "low"),
    ("Suggestion to update municipal office visiting hours on notice board", "low"),
    ("General inquiry regarding property tax receipt download", "low"),
    ("Request for additional shade canopy in senior citizen garden", "low"),
    ("Faded directional signboard paint near library entrance", "low"),
    ("Suggestion to add online feedback option on civic portal", "low"),
    ("Request for public library membership card renewal", "low"),
    ("Minor crack in decorative park boundary curb", "low"),
    ("Inquiry about community hall booking refund status", "low"),
    ("Request for tree plantation drive along avenue", "low"),
    ("Typo in ward office notice board announcement", "low"),
    ("Request to trim ornamental hedge inside park", "low"),
    ("Suggestion to extend evening park closing time by thirty minutes", "low"),
    ("General administrative inquiry regarding municipal helpline", "low"),
    ("Cosmetic plaster touch up needed on civic center pillar", "low"),
    # Medium (16)
    ("Streetlight flickering occasionally on side lane", "medium"),
    ("Garbage collection delayed by one day in residential block", "medium"),
    ("Irregular bus timing and faded road markings near crossing", "medium"),
    ("School textbook distribution delayed for fifth grade students", "medium"),
    ("Low water pressure during evening hours in apartment block", "medium"),
    ("Broken bus shelter bench at sector three stop", "medium"),
    ("Delay in issuing birth certificate from municipal office", "medium"),
    ("Community dustbin lid broken causing minor littering", "medium"),
    ("Pothole forming on quiet residential side street", "medium"),
    ("Long waiting queue at outpatient clinic registration desk", "medium"),
    ("Broken classroom fan in government middle school", "medium"),
    ("Noise pollution from late night commercial loudspeaker", "medium"),
    ("Faulty smart card recharge machine at bus station", "medium"),
    ("Meter billing error in monthly electricity statement", "medium"),
    ("Delayed student scholarship portal verification", "medium"),
    ("Public park washroom tap dripping continuously", "medium"),
    # High (16)
    ("No drinking water supply for four days affecting entire ward", "high"),
    ("Large potholes damaging vehicles and blocking traffic on main road", "high"),
    ("Overflowing sewage drain causing severe health hazard near market", "high"),
    ("Frequent power outages for twelve hours daily in summer heat", "high"),
    ("Contaminated muddy drinking water coming from household taps", "high"),
    ("Primary health center lacks essential medicines and doctor", "high"),
    ("Broken traffic signal at busy intersection causing gridlock", "high"),
    ("Government school roof leaking heavily onto classroom desks", "high"),
    ("Choked sewer line overflowing onto residential street", "high"),
    ("Stagnant water breeding mosquitoes causing dengue outbreak", "high"),
    ("Deep road cave in blocking half of arterial lane", "high"),
    ("Uncollected rotting garbage piling up for a week", "high"),
    ("Whole avenue in total darkness due to failed streetlights", "high"),
    ("Broken water pipeline wasting thousands of liters daily", "high"),
    ("No clean washrooms or drinking water in public high school", "high"),
    ("Frequent chain snatching incidents due to broken security lights", "high"),
    # Critical (16)
    ("Emergency sparking transformer and live fallen wire risking electrocution", "critical"),
    ("Collapsed bridge wall and flooding trapping residents in homes", "critical"),
    ("Open deep manhole on school route causing life-threatening accident risk", "critical"),
    ("Severe hospital oxygen shortage and fire hazard in emergency ward", "critical"),
    ("Gas cylinder leak smell from unauthorized stall near crowded market", "critical"),
    ("Burst underground water main flooding houses and electrical panels", "critical"),
    ("Snapped live high tension power line lying across busy road", "critical"),
    ("Dilapidated abandoned building collapsing onto pedestrian sidewalk", "critical"),
    ("Fire hazard from illegal chemical storage beside residential apartments", "critical"),
    ("Power backup failure inside district hospital intensive care unit", "critical"),
    ("Unsafe exposed live electrical wiring inside school corridor", "critical"),
    ("Unfenced deep excavation pit filled with water near playground", "critical"),
    ("Burnt electrical substation box emitting heavy smoke and sparks", "critical"),
    ("Uprooted giant tree leaning dangerously over school bus stop", "critical"),
    ("Severe sewage contamination in municipal drinking water line causing illness", "critical"),
    ("Broken fire hydrant during active blaze near commercial complex", "critical"),
]


def preprocess_text(text: str) -> str:
    """Normalize complaint text by removing URLs, excess punctuation, and extra whitespace."""
    cleaned = text.lower()
    cleaned = re.sub(r"https?://\S+|www\.\S+", " ", cleaned)
    cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _build_tfidf_features(max_word_features: int = 5000) -> FeatureUnion:
    return FeatureUnion(
        [
            (
                "word",
                TfidfVectorizer(
                    preprocessor=preprocess_text,
                    ngram_range=(1, 2),
                    sublinear_tf=True,
                    min_df=1,
                    max_features=max_word_features,
                    stop_words="english",
                ),
            ),
            (
                "char",
                TfidfVectorizer(
                    preprocessor=preprocess_text,
                    analyzer="char_wb",
                    ngram_range=(3, 5),
                    sublinear_tf=True,
                    min_df=2,
                    max_features=8000,
                ),
            ),
        ]
    )


def _build_category_pipeline(c_param: float = 4.0) -> Pipeline:
    base_clf = LogisticRegression(
        max_iter=1500,
        C=c_param,
        class_weight="balanced",
        random_state=42,
    )
    calibrated = CalibratedClassifierCV(estimator=base_clf, method="sigmoid", cv=3)
    return Pipeline([("features", _build_tfidf_features(5000)), ("clf", calibrated)])


def _build_priority_pipeline(c_param: float = 3.5) -> Pipeline:
    base_clf = LogisticRegression(
        max_iter=1500,
        C=c_param,
        class_weight="balanced",
        random_state=42,
    )
    calibrated = CalibratedClassifierCV(estimator=base_clf, method="sigmoid", cv=3)
    return Pipeline([("features", _build_tfidf_features(4000)), ("clf", calibrated)])


@lru_cache(maxsize=1)
def _get_fallback_models() -> tuple[Pipeline, Pipeline]:
    cat_texts = [text for text, _ in CATEGORY_TRAINING_DATA]
    cat_labels = [label for _, label in CATEGORY_TRAINING_DATA]
    category_pipeline = _build_category_pipeline()
    category_pipeline.fit(cat_texts, cat_labels)

    prio_texts = [text for text, _ in PRIORITY_TRAINING_DATA]
    prio_labels = [label for _, label in PRIORITY_TRAINING_DATA]
    priority_pipeline = _build_priority_pipeline()
    priority_pipeline.fit(prio_texts, prio_labels)

    return category_pipeline, priority_pipeline


def evaluate_local_models(test_size: float = 0.25, random_state: int = 42) -> dict[str, Any]:
    """Evaluate category and priority models using stratified train/test splits."""
    cat_texts = [text for text, _ in CATEGORY_TRAINING_DATA]
    cat_labels = [label for _, label in CATEGORY_TRAINING_DATA]
    x_train_c, x_test_c, y_train_c, y_test_c = train_test_split(
        cat_texts,
        cat_labels,
        test_size=test_size,
        stratify=cat_labels,
        random_state=random_state,
    )
    cat_model = _build_category_pipeline()
    cat_model.fit(x_train_c, y_train_c)
    y_pred_c = cat_model.predict(x_test_c)

    prio_texts = [text for text, _ in PRIORITY_TRAINING_DATA]
    prio_labels = [label for _, label in PRIORITY_TRAINING_DATA]
    x_train_p, x_test_p, y_train_p, y_test_p = train_test_split(
        prio_texts,
        prio_labels,
        test_size=test_size,
        stratify=prio_labels,
        random_state=random_state,
    )
    prio_model = _build_priority_pipeline()
    prio_model.fit(x_train_p, y_train_p)
    y_pred_p = prio_model.predict(x_test_p)

    return {
        "category": {
            "accuracy": round(float(accuracy_score(y_test_c, y_pred_c)), 4),
            "report": classification_report(y_test_c, y_pred_c, output_dict=True, zero_division=0),
            "confusion_matrix": confusion_matrix(y_test_c, y_pred_c, labels=list(VALID_CATEGORIES)).tolist(),
            "labels": list(VALID_CATEGORIES),
        },
        "priority": {
            "accuracy": round(float(accuracy_score(y_test_p, y_pred_p)), 4),
            "report": classification_report(y_test_p, y_pred_p, output_dict=True, zero_division=0),
            "confusion_matrix": confusion_matrix(y_test_p, y_pred_p, labels=list(VALID_PRIORITIES)).tolist(),
            "labels": list(VALID_PRIORITIES),
        },
    }


def _summarize_complaint(title: str, description: str) -> str:
    """Create a concise, faithful summary of the citizen's complaint without altering meaning."""
    clean_title = re.sub(r"\s+", " ", title).strip().rstrip(".")
    clean_desc = re.sub(r"\s+", " ", description).strip()
    if not clean_desc:
        return clean_title

    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", clean_desc) if s.strip()]
    selected = sentences[0] if sentences else clean_desc
    if len(sentences) > 1 and len(selected) < 90:
        selected = f"{selected} {sentences[1]}"

    if clean_title.lower() in selected.lower():
        summary = selected
    else:
        summary = f"{clean_title} — {selected}"

    if len(summary) > 220:
        summary = summary[:217].rstrip() + "..."
    return summary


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
        "roads & transport": "Public Works",
        "road & transportation": "Public Works",
        "roads": "Public Works",
        "road": "Public Works",
        "sanitation & waste": "Sanitation",
        "waste": "Sanitation",
        "public health": "Healthcare",
        "health": "Healthcare",
        "school": "Education",
        "transit": "Transportation",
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
        '"summary" must be a concise, faithful 1-2 sentence summary (max 220 characters).\n'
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


def _build_confidence_flags(confidence: float) -> tuple[bool, str | None]:
    if confidence < LOW_CONFIDENCE_THRESHOLD:
        return True, "Low confidence – Manual verification recommended"
    return False, None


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

    dept_code, dept_name = CATEGORY_TO_DEPT[predicted_category]
    confidence = round(min(1.0, max(0.0, cat_conf)), 3)
    low_conf, warning = _build_confidence_flags(confidence)

    return GrievanceClassifyResponse(
        category=predicted_category,
        department_code=dept_code,
        suggested_department=dept_name,
        priority=predicted_priority,
        summary=_summarize_complaint(title, description),
        confidence=confidence,
        low_confidence=low_conf,
        confidence_warning=warning,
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
    summary = raw_summary[:240] if raw_summary else _summarize_complaint(title, description)

    try:
        confidence = float(raw_result.get("confidence", 0.8))
    except (TypeError, ValueError):
        confidence = 0.8
    confidence = round(min(1.0, max(0.0, confidence)), 3)
    low_conf, warning = _build_confidence_flags(confidence)

    return GrievanceClassifyResponse(
        category=category,
        department_code=dept_code,
        suggested_department=dept_name,
        priority=priority,
        summary=summary,
        confidence=confidence,
        low_confidence=low_conf,
        confidence_warning=warning,
        model_used=str(raw_result.get("model_used") or provider),
        used_fallback=False,
        fallback_reason=None,
    )
