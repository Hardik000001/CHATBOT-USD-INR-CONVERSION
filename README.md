# Gemini USD/INR Chatbot

A Flask chatbot with Gemini AI, SQLite persistent memory, and Frankfurter
currency conversion support.

## Requirements

- Python 3.10 or newer
- A Google Gemini API key

## Setup

1. Create a virtual environment:

   ```powershell
   py -m venv .venv
   ```

2. Activate the virtual environment:

   ```powershell
   .\.venv\Scripts\Activate.ps1
   ```

3. Install dependencies:

   ```powershell
   pip install -r requirements.txt
   ```

4. Create a file named `.env` in the project root.

5. Add your Gemini API key to `.env`:

   ```text
   GEMINI_API_KEY=your_gemini_api_key_here
   ```

Replace `your_gemini_api_key_here` with your actual key. Do not commit the
`.env` file or share your key publicly. The repository `.gitignore` excludes
`.env`, the virtual environment, Python caches, and SQLite database files.

## Run

Start the Flask application:

```powershell
python app.py
```

Open <http://127.0.0.1:5000>.

## Currency examples

The Frankfurter-backed currency feature supports queries such as:

- `USD to INR`
- `100 USD to INR`
- `500 INR to USD`
- `50 EUR to INR`
- `100 GBP to INR`

Currency requests fetch the current available Frankfurter rate and calculate
the converted amount. Normal non-currency questions continue to use Gemini.

## Tests

Run the currency tests:

```powershell
python -m unittest -v test_currency.py
```

## Security

- Keep `GEMINI_API_KEY` only in the local `.env` file.
- Never place a real key in README examples or source code.
- If a key may have been exposed, revoke it and create a replacement in your
  Gemini/Google AI account.
