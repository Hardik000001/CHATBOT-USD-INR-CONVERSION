import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from numbers import Real
from typing import Any

import requests


FRANKFURTER_BASE_URL = "https://api.frankfurter.dev/v2/rate"
REQUEST_TIMEOUT_SECONDS = 10

CURRENCY_ALIASES = {
    "USD": ("usd", "dollar", "dollars", "us dollar", "us dollars"),
    "INR": ("inr", "rupee", "rupees", "indian rupee", "indian rupees"),
    "EUR": ("eur", "euro", "euros"),
    "GBP": ("gbp", "pound", "pounds", "british pound", "british pounds", "sterling"),
    "JPY": ("jpy", "yen"),
    "AUD": ("aud", "australian dollar", "australian dollars"),
    "CAD": ("cad", "canadian dollar", "canadian dollars"),
    "CHF": ("chf", "swiss franc", "swiss francs"),
    "CNY": ("cny", "yuan", "renminbi"),
    "NZD": ("nzd", "new zealand dollar", "new zealand dollars"),
    "SGD": ("sgd", "singapore dollar", "singapore dollars"),
    "HKD": ("hkd", "hong kong dollar", "hong kong dollars"),
}

_CONVERSION_VERB_RE = re.compile(
    r"\b(convert|conversion|exchange|how much|what is|what(?:'s)|give me)\b",
    re.IGNORECASE,
)


def _error(code: str, message: str) -> dict[str, Any]:
    return {"success": False, "error": {"code": code, "message": message}}


def _amount_to_decimal(amount: Any) -> Decimal:
    if isinstance(amount, bool) or not isinstance(amount, (Real, str, Decimal)):
        raise ValueError("Amount must be numeric.")
    if isinstance(amount, str):
        amount = amount.replace(",", "").strip()
    try:
        value = Decimal(str(amount))
    except (InvalidOperation, ValueError):
        raise ValueError("Amount must be numeric.") from None
    if not value.is_finite():
        raise ValueError("Amount must be finite.")
    if value <= 0:
        raise ValueError("Amount must be greater than zero.")
    return value


def _currency_pattern(code: str) -> str:
    aliases = sorted(CURRENCY_ALIASES[code], key=len, reverse=True)
    return "|".join(re.escape(alias) for alias in (code.lower(), *aliases))


def _find_currency(text: str) -> str | None:
    for code, aliases in CURRENCY_ALIASES.items():
        pattern = rf"\b(?:{re.escape(code.lower())}|{'|'.join(re.escape(alias) for alias in aliases)})\b"
        if re.search(pattern, text, re.IGNORECASE):
            return code
    return None


def parse_currency_request(message: str) -> dict[str, Any] | None:
    text = message.strip()
    if not text:
        return None

    codes = list(CURRENCY_ALIASES)
    currencies = []
    for code in codes:
        if re.search(rf"\b(?:{_currency_pattern(code)})\b", text, re.IGNORECASE):
            currencies.append(code)

    if len(currencies) < 2:
        return None

    pair_match = re.search(
        rf"\b({_currency_pattern(currencies[0])})\b\s*(?:/|\s*(?:to|into|in)\s*)"
        rf"\b({_currency_pattern(currencies[1])})\b",
        text,
        re.IGNORECASE,
    )
    reverse_pair_match = re.search(
        rf"\b({_currency_pattern(currencies[1])})\b\s*(?:/|\s*(?:to|into|in)\s*)"
        rf"\b({_currency_pattern(currencies[0])})\b",
        text,
        re.IGNORECASE,
    )

    if pair_match:
        source = currencies[0]
        target = currencies[1]
    elif reverse_pair_match:
        source = currencies[1]
        target = currencies[0]
    else:
        return None

    source_alias = _currency_pattern(source)
    amount_match = re.search(
        rf"(?<![\w])(-?\d[\d,]*(?:\.\d+)?)\s*(?:{source_alias})\b",
        text,
        re.IGNORECASE,
    )
    if amount_match:
        amount_text = amount_match.group(1)
    else:
        amount_text = "1"

    try:
        amount = _amount_to_decimal(amount_text)
    except ValueError as error:
        return {"direction": "INVALID", "amount": amount_text, "error": str(error),
                "source": source, "target": target}

    return {"direction": f"{source}_TO_{target}", "amount": amount,
            "source": source, "target": target}


def convert_currency(source: str, target: str, amount: Any) -> dict[str, Any]:
    try:
        source_amount = _amount_to_decimal(amount)
    except ValueError as error:
        return _error("INVALID_AMOUNT", str(error))

    source = source.upper()
    target = target.upper()
    if source not in CURRENCY_ALIASES or target not in CURRENCY_ALIASES:
        return _error("INVALID_CURRENCY", "Unsupported currency.")

    url = f"{FRANKFURTER_BASE_URL}/{source}/{target}"
    try:
        response = requests.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
        response.raise_for_status()
        payload = response.json()
    except requests.Timeout:
        return _error("FRANKFURTER_ERROR", "Unable to fetch the latest exchange rate from Frankfurter. Please try again.")
    except requests.ConnectionError:
        return _error("FRANKFURTER_ERROR", "Unable to fetch the latest exchange rate from Frankfurter. Please try again.")
    except requests.HTTPError:
        return _error("FRANKFURTER_ERROR", "Unable to fetch the latest exchange rate from Frankfurter. Please try again.")
    except requests.RequestException:
        return _error("FRANKFURTER_ERROR", "Unable to fetch the latest exchange rate from Frankfurter. Please try again.")
    except (requests.exceptions.JSONDecodeError, ValueError):
        return _error("FRANKFURTER_ERROR", "Unable to fetch the latest exchange rate from Frankfurter. Please try again.")

    if not isinstance(payload, dict):
        return _error("FRANKFURTER_ERROR", "Unable to fetch the latest exchange rate from Frankfurter. Please try again.")

    rate_value = payload.get("rate")
    date = payload.get("date")
    base = payload.get("base")
    quote = payload.get("quote")
    if base != source or quote != target or not isinstance(date, str) or not date:
        return _error("FRANKFURTER_ERROR", "Unable to fetch the latest exchange rate from Frankfurter. Please try again.")

    try:
        rate = Decimal(str(rate_value))
    except (InvalidOperation, ValueError, TypeError):
        return _error("FRANKFURTER_ERROR", "Unable to fetch the latest exchange rate from Frankfurter. Please try again.")
    if not rate.is_finite() or rate <= 0:
        return _error("FRANKFURTER_ERROR", "Unable to fetch the latest exchange rate from Frankfurter. Please try again.")

    converted = (source_amount * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {
        "success": True,
        "amount": float(source_amount),
        "rate": float(rate),
        "converted_amount": float(converted),
        "date": date,
        "base": base,
        "quote": quote,
        "api_response": payload,
    }


def convert_currency_request(message: str) -> dict[str, Any]:
    request = parse_currency_request(message)
    if request is None:
        return _error("NOT_CURRENCY_REQUEST", "Not a currency request.")
    if request.get("direction") == "INVALID":
        return _error("INVALID_AMOUNT", request["error"])
    return convert_currency(request["source"], request["target"], request["amount"])


def convert_usd_to_inr(amount: Any) -> dict[str, Any]:
    return convert_currency("USD", "INR", amount)


def extract_usd_amount(message: str) -> Decimal:
    request = parse_currency_request(message)
    if request and request.get("amount"):
        value = request["amount"]
        return value if isinstance(value, Decimal) else Decimal(str(value))
    return Decimal("1")


def detect_usd_to_inr_intent(message: str) -> bool:
    request = parse_currency_request(message)
    return bool(request and request.get("source") == "USD" and request.get("target") == "INR")
