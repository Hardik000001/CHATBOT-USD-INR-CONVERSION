import unittest
from decimal import Decimal
from unittest.mock import Mock, patch

import app
import currency


class CurrencyTests(unittest.TestCase):
    def test_decimal_conversion(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {
            "date": "2026-12-21",
            "base": "USD",
            "quote": "INR",
            "rate": 90,
        }
        with patch("currency.requests.get", return_value=response):
            result = currency.convert_usd_to_inr(Decimal("250.50"))

        self.assertTrue(result["success"])
        self.assertEqual(result["amount"], 250.5)
        self.assertEqual(result["converted_amount"], 22545.0)
        self.assertEqual(result["date"], "2026-12-21")

    def test_invalid_amount(self):
        result = currency.convert_usd_to_inr(-100)
        self.assertFalse(result["success"])
        self.assertEqual(result["error"]["code"], "INVALID_AMOUNT")

    def test_api_timeout(self):
        with patch("currency.requests.get", side_effect=currency.requests.Timeout):
            result = currency.convert_usd_to_inr(100)
        self.assertFalse(result["success"])
        self.assertEqual(result["error"]["code"], "FRANKFURTER_ERROR")

    def test_http_error(self):
        response = Mock()
        response.raise_for_status.side_effect = currency.requests.HTTPError(
            response=Mock(status_code=500)
        )
        with patch("currency.requests.get", return_value=response):
            result = currency.convert_usd_to_inr(100)
        self.assertFalse(result["success"])
        self.assertEqual(result["error"]["code"], "FRANKFURTER_ERROR")

    def test_invalid_json(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.side_effect = ValueError("invalid JSON")
        with patch("currency.requests.get", return_value=response):
            result = currency.convert_usd_to_inr(100)
        self.assertFalse(result["success"])
        self.assertEqual(result["error"]["code"], "FRANKFURTER_ERROR")

    def test_missing_rate(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {
            "date": "2026-12-21",
            "base": "USD",
            "quote": "INR",
        }
        with patch("currency.requests.get", return_value=response):
            result = currency.convert_usd_to_inr(100)
        self.assertFalse(result["success"])
        self.assertEqual(result["error"]["code"], "FRANKFURTER_ERROR")

    def test_intent_and_amounts(self):
        cases = {
            "Convert 100 USD to INR.": Decimal("100"),
            "Convert 250.50 USD to INR.": Decimal("250.50"),
            "Convert 1,000 dollars to INR.": Decimal("1000"),
            "What is the USD to INR exchange rate?": Decimal("1"),
            "What is 1 dollar in rupees?": Decimal("1"),
            "Convert 500 dollars into INR.": Decimal("500"),
        }
        for message, amount in cases.items():
            with self.subTest(message=message):
                self.assertTrue(currency.detect_usd_to_inr_intent(message))
                self.assertEqual(currency.extract_usd_amount(message), amount)

    def test_unrelated_messages_do_not_trigger(self):
        self.assertFalse(currency.detect_usd_to_inr_intent("Hello, how are you?"))
        self.assertFalse(currency.detect_usd_to_inr_intent("What is Python?"))
        self.assertFalse(
            currency.detect_usd_to_inr_intent(
                "I bought USD shares and INR rose 10 points."
            )
        )

    def test_currency_refusal_fallback(self):
        result = {
            "success": True,
            "amount": 100.0,
            "rate": 92.26,
            "converted_amount": 9226.0,
            "date": "2026-12-22",
            "base": "USD",
            "quote": "INR",
        }
        self.assertTrue(
            app._currency_refusal(
                "I do not have access to real-time financial data."
            )
        )
        reply = app._currency_fallback_reply(result)
        self.assertIn("100 USD", reply)
        self.assertIn("9,226.00 INR", reply)
        self.assertIn("92.26", reply)
        self.assertIn("2026-12-22", reply)

    def test_bidirectional_request_parsing(self):
        usd_request = currency.parse_currency_request("100 USD to INR")
        inr_request = currency.parse_currency_request("500 INR to USD")
        self.assertEqual(usd_request["direction"], "USD_TO_INR")
        self.assertEqual(usd_request["amount"], Decimal("100"))
        self.assertEqual(inr_request["direction"], "INR_TO_USD")
        self.assertEqual(inr_request["amount"], Decimal("500"))


if __name__ == "__main__":
    unittest.main()
