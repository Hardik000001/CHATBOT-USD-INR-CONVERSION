
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv
from google import genai
from google.genai.errors import APIError


# =====================================
# GEMINI API CONFIGURATION
# =====================================

BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"

MODEL = "gemini-3.5-flash-lite"

load_dotenv(ENV_FILE, override=True)

api_key = os.getenv("GEMINI_API_KEY")

print("\n" + "=" * 45)
print("       GEMINI API KEY TESTER")
print("=" * 45)

# =====================================
# CHECK 1: API KEY
# =====================================

if not api_key:
    print("\n[FAILED] API key not found!")
    print("Check your .env file.")
    raise SystemExit(1)

print("\n[OK] API key loaded successfully.")
print("[OK] API key is not displayed for security.")

# =====================================
# CHECK 2: CLIENT CONNECTION
# =====================================

try:
    client = genai.Client(api_key=api_key)
    print("[OK] Gemini client initialized.")

except Exception as error:
    print("[FAILED] Client initialization:", error)
    raise SystemExit(1)


# =====================================
# CHECK 3: ACTUAL API REQUEST
# =====================================

print("\nTesting actual Gemini API request...")
print("Selected model:", MODEL)

try:
    response = client.models.generate_content(
        model=MODEL,
        contents="Reply with exactly these words: GEMINI API WORKING"
    )

    if not response.text:
        print("[WARNING] API responded but returned no text.")
        raise SystemExit(1)

    print("\n" + "=" * 45)
    print("       API TEST SUCCESSFUL!")
    print("=" * 45)

    print("\nGemini response:")
    print(response.text)

except APIError as error:
    print("\n[API ERROR]")
    print("Error code:", error.code)
    print("Status:", error.status)
    print("Message:", error.message)

    if error.code == 429:
        print("\nReason: Quota or rate limit exceeded.")
    elif error.code in (401, 403):
        print("\nReason: Authentication or permission issue.")
    elif error.code == 404:
        print("\nReason: Model not found or unavailable.")

    raise SystemExit(1)

except httpx.TimeoutException:
    print("\n[NETWORK ERROR] Request timed out.")
    raise SystemExit(1)

except httpx.RequestError as error:
    print("\n[NETWORK ERROR]", error)
    raise SystemExit(1)

# =====================================
# CHECK 4: INTERACTIVE CHATBOT
# =====================================

print("\n=====================================")
print("       GEMINI AI CHATBOT")
print("=====================================")
print("Ask anything!")
print("Type 'exit' to close chatbot.\n")

chat = client.chats.create(model=MODEL)

while True:
    try:
        question = input("You: ").strip()

        if question.lower() == "exit":
            print("\nGemini: Goodbye! See you again.")
            break

        if not question:
            continue

        answer = chat.send_message(question)

        print("\nGemini:", answer.text or "[No text response]")
        print()

    except APIError as error:
        print("\nAPI ERROR:", error.code)
        print("Status:", error.status)
        print("Message:", error.message)

        if error.code == 429:
            print("Quota/rate limit reached. Try again later.")

    except KeyboardInterrupt:
        print("\n\nChatbot stopped.")
        break

    except Exception as error:
        print("\nUnexpected error:", error)