import json
import unittest
from unittest.mock import MagicMock, patch

import httpx
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import app
from app.services.ai_classifier import classify_grievance


class AIClassifierTests(unittest.TestCase):
    def test_local_ml_classifier_all_eight_categories(self):
        cfg = Settings(gemini_api_key="", openai_api_key="")
        cases = [
            ("Broken water pipe", "Drinking water pipeline is leaking on main road.", "Water Supply"),
            ("Power outage", "Frequent electricity blackout and transformer issue.", "Electricity"),
            ("Deep potholes", "Damaged asphalt road and sunken pavement near city bridge.", "Public Works"),
            ("Broken traffic signal", "Irregular public bus service and broken traffic signal.", "Transportation"),
            ("Overflowing garbage", "Garbage bins overflowing and blocked drainage.", "Sanitation"),
            ("Clinic medicine shortage", "Government hospital lacks medicines and dengue care.", "Healthcare"),
            ("School roof leak", "Public high school classroom roof is leaking.", "Education"),
            ("Open manhole hazard", "Uncovered manhole on pedestrian sidewalk near park.", "Public Safety"),
            ("Park bench request", "Request for new park bench and tree plantation.", "Other"),
        ]

        for title, description, expected_category in cases:
            with self.subTest(expected_category=expected_category):
                result = classify_grievance(title, description, settings=cfg)
                self.assertEqual(result.category, expected_category)
                self.assertTrue(result.used_fallback)
                self.assertEqual(result.model_used, "scikit-learn-tfidf-logreg")
                self.assertTrue(len(result.summary) > 10)
                self.assertGreaterEqual(result.confidence, 0.0)
                self.assertLessEqual(result.confidence, 1.0)

    def test_local_ml_classifier_priority_levels(self):
        cfg = Settings(gemini_api_key="", openai_api_key="")
        cases = [
            ("Park bench suggestion", "Minor cosmetic paint peeling on community hall wall.", "low"),
            ("Delayed garbage pickup", "Garbage collection delayed by one day in block B.", "medium"),
            ("Water supply outage", "No drinking water supply for four days in our ward.", "high"),
            ("Live electric wire", "Emergency sparking transformer and fallen wire risking electrocution.", "critical"),
        ]

        for title, description, expected_priority in cases:
            with self.subTest(expected_priority=expected_priority):
                result = classify_grievance(title, description, settings=cfg)
                self.assertEqual(result.priority, expected_priority)

    @patch("app.services.ai_classifier.httpx.post")
    def test_gemini_api_primary_classification(self, mock_post: MagicMock):
        mock_response = MagicMock()
        mock_response.raise_for_status.return_value = None
        mock_response.json.return_value = {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": json.dumps(
                                    {
                                        "category": "Electricity",
                                        "priority": "critical",
                                        "summary": "Live transformer sparking creates an immediate electrical hazard.",
                                        "confidence": 0.94,
                                    }
                                )
                            }
                        ]
                    }
                }
            ]
        }
        mock_post.return_value = mock_response

        cfg = Settings(ai_provider="gemini", gemini_api_key="test-key", gemini_model="gemini-2.5-flash")
        result = classify_grievance(
            "Sparking transformer",
            "Transformer near school is sparking heavily.",
            settings=cfg,
        )

        self.assertEqual(result.category, "Electricity")
        self.assertEqual(result.priority, "critical")
        self.assertEqual(result.department_code, "ELEC")
        self.assertEqual(result.suggested_department, "Electricity")
        self.assertFalse(result.used_fallback)
        self.assertEqual(result.model_used, "gemini-2.5-flash")
        self.assertAlmostEqual(result.confidence, 0.94)

    @patch("app.services.ai_classifier.httpx.post", side_effect=httpx.ConnectError("Network down"))
    def test_fallback_triggered_when_external_ai_unavailable(self, _mock_post: MagicMock):
        cfg = Settings(ai_provider="gemini", gemini_api_key="test-key")
        result = classify_grievance(
            "Water pipe burst",
            "Main drinking water pipeline burst on avenue.",
            settings=cfg,
        )

        self.assertEqual(result.category, "Water Supply")
        self.assertTrue(result.used_fallback)
        self.assertIn("ConnectError", result.fallback_reason or "")

    def test_classify_endpoint_returns_summary_and_department(self):
        client = TestClient(app)
        res = client.post(
            "/api/grievances/classify",
            json={
                "title": "Potholes on highway",
                "description": "Deep potholes on main road are damaging vehicles.",
            },
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn("category", body)
        self.assertIn("priority", body)
        self.assertIn("summary", body)
        self.assertIn("suggested_department", body)
        self.assertIn("confidence", body)


if __name__ == "__main__":
    unittest.main()
