
"""
Cross-Team Contract Verification Test (Member-02 Frontend <-> Member-03 Backend)

Required keys:
mouseSpeed, pauseTime, rageClicks, fieldName

Optional key:
userInput (defaults to an empty string)
"""

import unittest
from typing import Any, Tuple


class TeammateContractValidator:
    REQUIRED_KEYS = ["mouseSpeed", "pauseTime", "rageClicks", "fieldName"]

    @classmethod
    def validate_payload(cls, data: Any) -> Tuple[bool, str]:
        if not isinstance(data, dict):
            return False, "Request body must be a JSON object dictionary."

        for key in cls.REQUIRED_KEYS:
            if key not in data:
                return False, f"Missing required key: '{key}'."

        if not isinstance(data["mouseSpeed"], (int, float)) or isinstance(data["mouseSpeed"], bool) or data["mouseSpeed"] < 0:
            return False, "Invalid 'mouseSpeed': must be a non-negative number."

        if not isinstance(data["pauseTime"], (int, float)) or isinstance(data["pauseTime"], bool) or data["pauseTime"] < 0:
            return False, "Invalid 'pauseTime': must be a non-negative number."

        if not isinstance(data["rageClicks"], int) or isinstance(data["rageClicks"], bool) or data["rageClicks"] < 0:
            return False, "Invalid 'rageClicks': must be a non-negative integer."

        if not isinstance(data["fieldName"], str):
            return False, "Invalid 'fieldName': must be a string."

        user_input = data.get("userInput", "")
        if not isinstance(user_input, str):
            return False, "Invalid 'userInput': must be a string."

        return True, "Valid payload"


class Member03ScoringReference:
    @staticmethod
    def calculate_score(speed: float, pause: float, rage: int) -> int:
        speed_pts = 0 if speed < 20 else (5 if speed < 100 else (10 if speed <= 350 else 15))
        pause_pts = min(35, int(pause) * 7)
        rage_pts = min(40, rage * 10)
        return speed_pts + pause_pts + rage_pts


class TestCrossTeamContract(unittest.TestCase):

    def test_exact_contract_payload_and_score(self):
        sample = {
            "mouseSpeed": 120,
            "pauseTime": 5,
            "rageClicks": 4,
            "fieldName": "panNumber",
            "userInput": "ABCDE1234F"
        }

        valid, msg = TeammateContractValidator.validate_payload(sample)
        self.assertTrue(valid, msg)

        score = Member03ScoringReference.calculate_score(
            sample["mouseSpeed"],
            sample["pauseTime"],
            sample["rageClicks"]
        )

        self.assertEqual(score, 85)
        self.assertTrue(score >= 70)

        print(f"  [PASS] Teammate Contract: Score {score}, triggerAI: True")

    def test_missing_mandatory_key_rejection(self):
        bad_sample = {
            "mouseSpeed": 50,
            "pauseTime": 2,
            "rageClicks": 1,
            "userInput": ""
        }

        valid, err = TeammateContractValidator.validate_payload(bad_sample)

        self.assertFalse(valid)
        self.assertIn("fieldName", err)

        print("  [PASS] Missing mandatory fieldName rejected")

    def test_optional_user_input(self):
        sample = {
            "mouseSpeed": 50,
            "pauseTime": 2,
            "rageClicks": 1,
            "fieldName": "annualIncome"
        }

        valid, msg = TeammateContractValidator.validate_payload(sample)

        self.assertTrue(valid, msg)
        print("  [PASS] Optional userInput accepted")

    def test_invalid_user_input_type(self):
        sample = {
            "mouseSpeed": 50,
            "pauseTime": 2,
            "rageClicks": 1,
            "fieldName": "annualIncome",
            "userInput": 123
        }

        valid, err = TeammateContractValidator.validate_payload(sample)

        self.assertFalse(valid)
        self.assertIn("userInput", err)

        print("  [PASS] Invalid userInput type rejected")

    def test_invalid_type_rejection(self):
        bad_sample = {
            "mouseSpeed": "fast",
            "pauseTime": 2,
            "rageClicks": 1,
            "fieldName": "panNumber",
            "userInput": ""
        }

        valid, err = TeammateContractValidator.validate_payload(bad_sample)

        self.assertFalse(valid)
        self.assertIn("mouseSpeed", err)

        print("  [PASS] Invalid mouseSpeed type rejected")


if __name__ == "__main__":
    print("=" * 70)
    print(" CROSS-TEAM INTEGRATION: FRONTEND (M-02) <-> BACKEND (M-03) CONTRACT")
    print("=" * 70)
    unittest.main(verbosity=1)
