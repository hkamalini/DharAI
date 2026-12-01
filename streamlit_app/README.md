# DisasterGuardAI — Streamlit Prototype (Python 3.13 / Windows)

## Quick Start on Windows (Command Prompt / PowerShell)

```powershell
cd streamlit_app
python -m venv .venv
.venv\Scripts\activate
pip install --upgrade pip
pip install -r requirements.txt
```

Optional: Enable live Gemini multimodal analysis by setting `GEMINI_API_KEY`:

```powershell
set GEMINI_API_KEY=your_api_key_here
```

(In PowerShell: `$env:GEMINI_API_KEY="your_api_key_here"`)

Run the application:

```powershell
streamlit run app.py
```

If `GEMINI_API_KEY` is omitted or unavailable, the application runs with a clearly labelled **Demonstration Fallback** (Pillow + NumPy spatial RGB/luminance/edge heuristic) so all bounding boxes, severity explanations, Folium maps, and CSV/PDF reports remain 100% functional.
