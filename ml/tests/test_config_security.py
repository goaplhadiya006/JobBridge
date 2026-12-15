"""Tests for production-only ML service token requirements."""
import unittest

from config import validate_security_config


class SecurityConfigTests(unittest.TestCase):
    def test_production_rejects_missing_token(self):
        with self.assertRaisesRegex(RuntimeError, "ML_SERVICE_TOKEN is required"):
            validate_security_config("production", None, None)

    def test_production_rejects_empty_or_whitespace_token(self):
        for value in ("", "   "):
            with self.subTest(value="empty" if not value else "whitespace"):
                with self.assertRaisesRegex(RuntimeError, "ML_SERVICE_TOKEN is required"):
                    validate_security_config(None, "production", value)

    def test_configured_production_token_passes(self):
        validate_security_config("production", "production", "unit-test-token")

    def test_development_and_test_keep_token_optional(self):
        validate_security_config("development", None, None)
        validate_security_config("test", None, "")

    def test_vercel_production_is_detected_without_node_env(self):
        with self.assertRaisesRegex(RuntimeError, "ML_SERVICE_TOKEN is required"):
            validate_security_config(None, "production", None)


if __name__ == "__main__":
    unittest.main()
