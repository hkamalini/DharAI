"""
DisasterGuardAI — Streamlit Emergency Assessment Prototype
Compatible with Python 3.13 on Windows, macOS, and Linux.
"""

from __future__ import annotations

import io
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import folium
import numpy as np
import pandas as pd
import streamlit as st
from fpdf import FPDF
from PIL import Image, ImageDraw, ImageFont
from streamlit_folium import st_folium

try:
    from google import genai
    from google.genai import types as genai_types
    HAS_GENAI_SDK = True
except ImportError:
    HAS_GENAI_SDK = False

st.set_page_config(
    page_title="DisasterGuardAI — Emergency Assessment",
    page_icon="🛡️",
    layout="wide",
    initial_sidebar_state="expanded",
)

ROOT_DIR = Path(__file__).resolve().parent.parent
ASSET_DIR = ROOT_DIR / "src" / "assets" / "images"

SAMPLE_SCENARIOS: list[dict[str, Any]] = [
    {
        "id": "INC-SAMPLE-01",
        "title": "Downtown Riverwalk Flash Flood",
        "location_label": "Houston Commercial District (Sample)",
        "latitude": 29.7604,
        "longitude": -95.3698,
        "coordinate_source": "SAMPLE",
        "glob_pattern": "sample_urban_flood*.jpg",
        "fallback_rgb": (78, 95, 112),
    },
    {
        "id": "INC-SAMPLE-02",
        "title": "Multi-Story Concrete Structural Failure",
        "location_label": "Gaziantep Commercial Block (Sample)",
        "latitude": 37.0662,
        "longitude": 37.3833,
        "coordinate_source": "SAMPLE",
        "glob_pattern": "sample_structural_collapse*.jpg",
        "fallback_rgb": (118, 118, 118),
    },
    {
        "id": "INC-SAMPLE-03",
        "title": "Wildland-Urban Interface Fire Front",
        "location_label": "Foothill Ridge Sector 4 (Sample)",
        "latitude": 34.1478,
        "longitude": -118.1445,
        "coordinate_source": "SAMPLE",
        "glob_pattern": "sample_wildfire_smoke*.jpg",
        "fallback_rgb": (175, 92, 48),
    },
]

BOX_COLORS = [
    (220, 38, 38),
    (217, 119, 6),
    (2, 132, 199),
    (22, 163, 74),
    (124, 58, 237),
]


def load_sample_image(scenario: dict[str, Any]) -> Image.Image:
    if ASSET_DIR.exists():
        matches = list(ASSET_DIR.glob(scenario["glob_pattern"]))
        if matches:
            return Image.open(matches[0]).convert("RGB")
    # Standalone synthetic fallback canvas if run outside repo
    img = Image.new("RGB", (800, 600), scenario["fallback_rgb"])
    draw = ImageDraw.Draw(img)
    draw.rectangle([80, 120, 720, 480], outline=(240, 240, 240), width=4)
    draw.text((110, 280), f"Sample Scenario: {scenario['title']}", fill=(255, 255, 255))
    return img


def get_gemini_key() -> str:
    return os.environ.get("GEMINI_API_KEY", "").strip()


def run_gemini_vision_analysis(
    image: Image.Image,
    title: str,
    location_label: str,
    latitude: float,
    longitude: float,
) -> dict[str, Any]:
    api_key = get_gemini_key()
    if not HAS_GENAI_SDK or not api_key or api_key == "MY_GEMINI_API_KEY":
        raise RuntimeError("GEMINI_API_KEY not configured or google-genai SDK unavailable.")

    buf = io.BytesIO()
    image.convert("RGB").save(buf, format="JPEG", quality=88)
    img_bytes = buf.getvalue()

    client = genai.Client(api_key=api_key)
    prompt = f"""
You are an emergency management and disaster image assessment specialist.
Analyze this disaster image for incident "{title}" at "{location_label}" (Lat: {latitude:.5f}, Lon: {longitude:.5f}).
Return ONLY valid JSON with this exact structure:
{{
  "disaster_type": "string",
  "severity_level": "Critical | High | Moderate | Low",
  "severity_score": 0-100 integer,
  "severity_explanation": "concise multi-factor explanation",
  "executive_summary": "2-4 sentence tactical summary",
  "detected_objects": [
    {{
      "label": "string",
      "category": "string",
      "confidence": 0.55-0.98 float,
      "hazard_note": "string",
      "box2d": [ymin, xmin, ymax, xmax]
    }}
  ],
  "severity_factors": [
    {{"factor": "string", "score": 0-100 integer, "detail": "string"}}
  ],
  "recommendations": [
    {{"timeframe": "Immediate (0-2h) | Short-Term (2-12h) | Recovery (12-48h)", "priority": "Urgent | High | Standard", "agency": "string", "action": "string"}}
  ]
}}
Use 0-1000 normalized coordinates for box2d [ymin, xmin, ymax, xmax].
""".strip()

    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=[
            genai_types.Part.from_bytes(data=img_bytes, mime_type="image/jpeg"),
            prompt,
        ],
        config=genai_types.GenerateContentConfig(
            response_mime_type="application/json",
        ),
    )
    data = json.loads(response.text)
    data["analysis_mode"] = "Gemini Vision API (gemini-2.5-flash)"
    return data


def run_demonstration_fallback(
    image: Image.Image,
    title: str,
    location_label: str,
) -> dict[str, Any]:
    """
    Transparently labelled Demonstration Fallback using Pillow + NumPy
    pixel luminance, RGB color dominance, and spatial edge-gradient clustering.
    """
    small = image.convert("RGB").resize((240, 180))
    arr = np.asarray(small, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    fire_mask = (r > 185) & (g > 75) & (g < 210) & (b < 110) & ((r - b) > 85)
    smoke_mask = (lum > 45) & (lum < 135) & (np.abs(r - g) < 28) & (r >= b)
    water_mask = ((b >= r - 8) & (lum > 55) & (lum < 165)) | (
        (np.abs(r - g) < 16) & (np.abs(g - b) < 18) & (lum < 120)
    )
    edge_x = np.abs(np.diff(lum, axis=1, prepend=lum[:, :1]))

    rows, cols = 9, 12
    cell_h, cell_w = 180 // rows, 240 // cols

    grid: list[dict[str, float]] = []
    for row in range(rows):
        for col in range(cols):
            y0, y1 = row * cell_h, (row + 1) * cell_h
            x0, x1 = col * cell_w, (col + 1) * cell_w
            grid.append(
                {
                    "r": row,
                    "c": col,
                    "fire": float(fire_mask[y0:y1, x0:x1].mean()),
                    "smoke": float(smoke_mask[y0:y1, x0:x1].mean()),
                    "water": float(water_mask[y0:y1, x0:x1].mean()),
                    "debris": float(min(1.0, edge_x[y0:y1, x0:x1].mean() / 38.0)),
                }
            )

    detections: list[dict[str, Any]] = []

    def add_cluster(metric: str, thresh: float, label: str, category: str, note: str) -> None:
        active = [cell for cell in grid if cell[metric] >= thresh]
        if not active:
            return
        min_r = min(c["r"] for c in active)
        max_r = max(c["r"] for c in active)
        min_c = min(c["c"] for c in active)
        max_c = max(c["c"] for c in active)
        peak = max(c[metric] for c in active)
        detections.append(
            {
                "label": label,
                "category": category,
                "confidence": round(min(0.89, max(0.52, 0.50 + peak * 0.42)), 2),
                "hazard_note": note,
                "box2d": [
                    max(15, int((min_r / rows) * 1000)),
                    max(15, int((min_c / cols) * 1000)),
                    min(985, int(((max_r + 1) / rows) * 1000)),
                    min(985, int(((max_c + 1) / cols) * 1000)),
                ],
            }
        )

    add_cluster(
        "fire",
        0.12,
        "High-Thermal Flame Region (Heuristic)",
        "Thermal Signal",
        "Elevated red-amber luminance cluster detected.",
    )
    add_cluster(
        "smoke",
        0.38,
        "Dense Smoke / Haze Zone (Heuristic)",
        "Atmospheric Plume",
        "Low-saturation mid-dark tonal region identified.",
    )
    add_cluster(
        "debris",
        0.42,
        "High-Edge Structural Debris (Heuristic)",
        "Structural Texture",
        "High horizontal edge-gradient density detected.",
    )
    add_cluster(
        "water",
        0.46,
        "Surface Sheen / Flood Zone (Heuristic)",
        "Hydrological Texture",
        "Broad cool-slate tonal plane consistent with surface water.",
    )

    if not detections:
        peak_cell = max(grid, key=lambda c: c["debris"])
        detections.append(
            {
                "label": "Primary High-Contrast Region (Heuristic)",
                "category": "Visual Anomaly",
                "confidence": 0.61,
                "hazard_note": "Highest local edge-density zone detected by fallback scanner.",
                "box2d": [
                    max(40, int((max(0, peak_cell["r"] - 1) / rows) * 1000)),
                    max(40, int((max(0, peak_cell["c"] - 2) / cols) * 1000)),
                    min(960, int((min(rows, peak_cell["r"] + 3) / rows) * 1000)),
                    min(960, int((min(cols, peak_cell["c"] + 3) / cols) * 1000)),
                ],
            }
        )

    avg_fire = float(fire_mask.mean())
    avg_smoke = float(smoke_mask.mean())
    avg_water = float(water_mask.mean())
    avg_debris = float(min(1.0, edge_x.mean() / 38.0))

    if avg_fire > 0.035:
        disaster_type = "Thermal / Wildfire Hazard (Demo Heuristic)"
    elif avg_debris > 0.34:
        disaster_type = "Structural Debris / Collapse Risk (Demo Heuristic)"
    elif avg_water > 0.38:
        disaster_type = "Flooding / Surface Inundation (Demo Heuristic)"
    else:
        disaster_type = "General Surface Hazard (Demo Heuristic)"

    score = int(min(94, max(38, 35 + avg_fire * 360 + avg_debris * 65 + avg_water * 42 + avg_smoke * 35)))
    severity_level = (
        "Critical" if score >= 82 else "High" if score >= 66 else "Moderate" if score >= 45 else "Low"
    )

    return {
        "analysis_mode": "Demonstration Fallback (Pillow/NumPy Pixel Heuristic — Not Live AI)",
        "disaster_type": disaster_type,
        "severity_level": severity_level,
        "severity_score": score,
        "severity_explanation": (
            f"DEMONSTRATION FALLBACK ONLY: Pixel-level color/edge scan on '{title}' at {location_label} "
            f"measured fire/amber {avg_fire*100:.1f}%, edge-texture density {avg_debris*100:.1f}%, "
            f"and surface water/slate {avg_water*100:.1f}%."
        ),
        "executive_summary": (
            f"Demonstration Fallback assessment for '{title}' ({location_label}): Local heuristic "
            f"flagged {len(detections)} region(s) with composite score {score}/100 ({severity_level}). "
            "Configure GEMINI_API_KEY to enable live multimodal semantic summaries."
        ),
        "detected_objects": detections,
        "severity_factors": [
            {"factor": "Thermal / Flame Signal", "score": min(100, int(avg_fire * 500 + 18)), "detail": "Red-to-blue luminance cluster."},
            {"factor": "Structural Edge Density", "score": min(100, int(avg_debris * 140)), "detail": "Horizontal pixel gradient variance."},
            {"factor": "Surface Water / Runoff", "score": min(100, int(avg_water * 120)), "detail": "Cool-slate reflective ratio."},
            {"factor": "Smoke / Obscuration", "score": min(100, int(avg_smoke * 115)), "detail": "Mid-low desaturated pixel coverage."},
        ],
        "recommendations": [
            {"timeframe": "Immediate (0-2h)", "priority": "Urgent", "agency": "Field Recon Officer", "action": "Verify visual hazard conditions on-site before committing heavy apparatus."},
            {"timeframe": "Immediate (0-2h)", "priority": "High", "agency": "Incident Command", "action": f"Establish initial safety perimeter around {location_label}."},
            {"timeframe": "Short-Term (2-12h)", "priority": "High", "agency": "GIS & Utility Liaison", "action": "Overlay coordinates against local power, gas, and hospital access corridors."},
            {"timeframe": "Recovery (12-48h)", "priority": "Standard", "agency": "Damage Assessment", "action": "Capture follow-up imagery to verify hazard recession prior to re-entry."},
        ],
    }


def draw_annotated_image(image: Image.Image, detections: list[dict[str, Any]]) -> Image.Image:
    annotated = image.convert("RGB").copy()
    draw = ImageDraw.Draw(annotated)
    w, h = annotated.size
    try:
        font = ImageFont.load_default(size=16)
    except TypeError:
        font = ImageFont.load_default()

    for idx, det in enumerate(detections):
        ymin, xmin, ymax, xmax = det.get("box2d", [100, 100, 900, 900])
        x0, y0 = int((xmin / 1000) * w), int((ymin / 1000) * h)
        x1, y1 = int((xmax / 1000) * w), int((ymax / 1000) * h)
        color = BOX_COLORS[idx % len(BOX_COLORS)]
        draw.rectangle([x0, y0, x1, y1], outline=color, width=max(3, w // 240))
        label = f"{det['label']} ({int(det['confidence'] * 100)}%)"
        text_bbox = draw.textbbox((x0, y0), label, font=font)
        tw = text_bbox[2] - text_bbox[0] + 10
        th = text_bbox[3] - text_bbox[1] + 8
        ty = max(0, y0 - th)
        draw.rectangle([x0, ty, x0 + tw, ty + th], fill=color)
        draw.text((x0 + 5, ty + 3), label, fill=(255, 255, 255), font=font)
    return annotated


def build_csv_bytes(incident: dict[str, Any]) -> bytes:
    a = incident["assessment"]
    rows = [
        {"Section": "Incident", "Key": "ID", "Value": incident["id"], "Notes": incident["timestamp"]},
        {"Section": "Incident", "Key": "Title", "Value": incident["title"], "Notes": incident["location_label"]},
        {"Section": "Incident", "Key": "Coordinates", "Value": f"{incident['latitude']:.5f}, {incident['longitude']:.5f}", "Notes": incident["coordinate_source"]},
        {"Section": "Assessment", "Key": "Mode", "Value": a["analysis_mode"], "Notes": ""},
        {"Section": "Assessment", "Key": "Disaster Type", "Value": a["disaster_type"], "Notes": ""},
        {"Section": "Assessment", "Key": "Severity", "Value": f"{a['severity_level']} ({a['severity_score']}/100)", "Notes": a["severity_explanation"]},
        {"Section": "Assessment", "Key": "Executive Summary", "Value": a["executive_summary"], "Notes": ""},
    ]
    for det in a["detected_objects"]:
        rows.append(
            {
                "Section": "Detection",
                "Key": det["label"],
                "Value": f"{det['confidence']*100:.1f}% ({det['category']})",
                "Notes": f"Box {det['box2d']} | {det['hazard_note']}",
            }
        )
    for rec in a["recommendations"]:
        rows.append(
            {
                "Section": "Recommendation",
                "Key": f"{rec['timeframe']} [{rec['priority']}]",
                "Value": rec["agency"],
                "Notes": rec["action"],
            }
        )
    return pd.DataFrame(rows).to_csv(index=False).encode("utf-8")


def _ascii(text: str) -> str:
    return str(text).encode("latin-1", "replace").decode("latin-1")


def build_pdf_bytes(incident: dict[str, Any], annotated_img: Image.Image) -> bytes:
    a = incident["assessment"]
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    pdf.set_fill_color(15, 23, 42)
    pdf.rect(0, 0, 210, 22, style="F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 14)
    pdf.set_xy(12, 6)
    pdf.cell(0, 6, _ascii("DisasterGuardAI - Emergency Situation Report"), ln=True)
    pdf.set_font("Helvetica", "", 9)
    pdf.set_x(12)
    pdf.cell(0, 5, _ascii(f"Incident {incident['id']} | {incident['timestamp']}"), ln=True)

    pdf.set_text_color(15, 23, 42)
    pdf.set_y(28)
    pdf.set_font("Helvetica", "B", 12)
    pdf.cell(0, 7, _ascii(incident["title"]), ln=True)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.multi_cell(
        0,
        5,
        _ascii(
            f"Location: {incident['location_label']} [{incident['coordinate_source']}] | "
            f"Lat: {incident['latitude']:.5f}, Lon: {incident['longitude']:.5f}\n"
            f"Engine: {a['analysis_mode']}\n"
            f"Severity: {a['severity_level']} ({a['severity_score']}/100) - {a['disaster_type']}"
        ),
    )
    pdf.ln(3)

    tmp_buf = io.BytesIO()
    annotated_img.save(tmp_buf, format="JPEG", quality=85)
    tmp_buf.seek(0)
    pdf.image(tmp_buf, x=12, w=130)
    pdf.ln(4)

    pdf.set_font("Helvetica", "B", 10.5)
    pdf.cell(0, 6, _ascii("Executive Summary"), ln=True)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.multi_cell(0, 5, _ascii(a["executive_summary"]))
    pdf.ln(2)

    pdf.set_font("Helvetica", "B", 10.5)
    pdf.cell(0, 6, _ascii("Severity Explanation"), ln=True)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.multi_cell(0, 5, _ascii(a["severity_explanation"]))
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 10.5)
    pdf.cell(0, 6, _ascii(f"Detected Objects ({len(a['detected_objects'])})"), ln=True)
    pdf.set_font("Helvetica", "", 9)
    for det in a["detected_objects"]:
        pdf.multi_cell(
            0,
            4.5,
            _ascii(
                f"- {det['label']} [{det['category']}] ({det['confidence']*100:.0f}%): "
                f"{det['hazard_note']} Box={det['box2d']}"
            ),
        )
    pdf.ln(2)

    pdf.set_font("Helvetica", "B", 10.5)
    pdf.cell(0, 6, _ascii("Emergency Response Recommendations"), ln=True)
    pdf.set_font("Helvetica", "", 9)
    for rec in a["recommendations"]:
        pdf.multi_cell(
            0,
            4.5,
            _ascii(f"[{rec['timeframe']}] {rec['priority']} | {rec['agency']}: {rec['action']}"),
        )

    return bytes(pdf.output())


def render_login_page() -> None:
    st.title("DisasterGuardAI")
    st.caption("Emergency Operations & Multimodal Disaster Assessment Prototype")
    st.divider()

    col_info, col_form = st.columns([1.3, 1], gap="large")
    with col_info:
        st.subheader("Operational Capabilities")
        st.markdown(
            """
- **JPG / PNG Disaster Ingestion**: Upload field photos or launch pre-loaded flood, earthquake, and wildfire scenarios.
- **Object Detection & Bounding Boxes**: Highlights hazards with confidence scores using Gemini Vision or transparent Demonstration Fallback.
- **Explainable Severity Scoring**: Multi-factor breakdown across life-safety, structural damage, infrastructure, and secondary hazards.
- **Interactive Folium Mapping**: Plots clearly labelled `[SAMPLE]` and `[UPLOADED]` coordinates.
- **Instant CSV & PDF SitReps**: Export formatted assessment reports in one click.
            """.strip()
        )
        key_present = bool(get_gemini_key() and get_gemini_key() != "MY_GEMINI_API_KEY")
        if key_present:
            st.success("GEMINI_API_KEY detected in environment — Live Gemini Vision ready.")
        else:
            st.info("GEMINI_API_KEY not set — Clearly labelled Demonstration Fallback ready.")

    with col_form:
        st.subheader("Responder Sign In")
        with st.form("login_form"):
            name = st.text_input("Operator Name", value="Elena Vance")
            badge = st.text_input("Badge / Unit ID", value="EOC-409")
            role = st.selectbox("Role", ["Incident Commander", "Field Analyst", "GIS Specialist"])
            submitted = st.form_submit_button("Sign In to Command Console", type="primary", use_container_width=True)
            if submitted:
                if not name.strip() or not badge.strip():
                    st.error("Please enter both Operator Name and Badge ID.")
                else:
                    st.session_state["operator"] = {
                        "name": name.strip(),
                        "badge": badge.strip().upper(),
                        "role": role,
                    }
                    st.rerun()

        if st.button("Quick Launch: Enter Demo Workspace", use_container_width=True):
            st.session_state["operator"] = {
                "name": "Demo Responder",
                "badge": "DEMO-01",
                "role": "Incident Commander",
            }
            st.rerun()


def init_incidents() -> None:
    if "incidents" in st.session_state:
        return
    loaded = []
    for s in SAMPLE_SCENARIOS:
        img = load_sample_image(s)
        assessment = run_demonstration_fallback(img, s["title"], s["location_label"])
        loaded.append(
            {
                "id": s["id"],
                "title": s["title"],
                "location_label": s["location_label"],
                "latitude": s["latitude"],
                "longitude": s["longitude"],
                "coordinate_source": s["coordinate_source"],
                "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
                "image": img,
                "assessment": assessment,
            }
        )
    st.session_state["incidents"] = loaded
    st.session_state["active_idx"] = 0


def main() -> None:
    if "operator" not in st.session_state:
        render_login_page()
        return

    init_incidents()
    incidents: list[dict[str, Any]] = st.session_state["incidents"]
    active_idx: int = st.session_state.get("active_idx", 0)
    op = st.session_state["operator"]

    with st.sidebar:
        st.header("DisasterGuardAI")
        st.caption(f"{op['name']} | {op['role']} ({op['badge']})")
        if st.button("Sign Out", use_container_width=True):
            del st.session_state["operator"]
            st.rerun()

        st.divider()
        st.subheader("Incident Queue")
        titles = [f"{i['title']} [{i['coordinate_source']}]" for i in incidents]
        chosen = st.radio(
            "Select Incident",
            options=list(range(len(incidents))),
            format_func=lambda idx: titles[idx],
            index=active_idx,
        )
        if chosen != active_idx:
            st.session_state["active_idx"] = chosen
            st.rerun()

        st.divider()
        st.subheader("Upload New Image")
        uploaded_file = st.file_uploader("Upload JPG or PNG", type=["jpg", "jpeg", "png"])
        up_lat = st.number_input("Uploaded Latitude", value=37.7749, format="%.5f")
        up_lon = st.number_input("Uploaded Longitude", value=-122.4194, format="%.5f")
        up_loc = st.text_input("Uploaded Location Label", value="Field Sector Alpha (Uploaded)")
        if uploaded_file is not None and st.button("Ingest Uploaded Image", type="primary", use_container_width=True):
            img = Image.open(uploaded_file).convert("RGB")
            title = Path(uploaded_file.name).stem.replace("_", " ").title()
            new_inc = {
                "id": f"INC-UP-{len(incidents)+1:02d}",
                "title": title or "Uploaded Field Image",
                "location_label": up_loc,
                "latitude": float(up_lat),
                "longitude": float(up_lon),
                "coordinate_source": "UPLOADED",
                "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
                "image": img,
                "assessment": run_demonstration_fallback(img, title, up_loc),
            }
            incidents.insert(0, new_inc)
            st.session_state["active_idx"] = 0
            st.rerun()

    inc = incidents[st.session_state["active_idx"]]
    a = inc["assessment"]
    annotated_img = draw_annotated_image(inc["image"], a["detected_objects"])

    # KPI Row
    k1, k2, k3, k4 = st.columns(4)
    k1.metric("Incidents Logged", len(incidents))
    k2.metric("Active Severity", a["severity_level"], f"{a['severity_score']}/100")
    k3.metric("Detected Objects", len(a["detected_objects"]))
    mean_conf = (
        sum(d["confidence"] for d in a["detected_objects"]) / max(1, len(a["detected_objects"])) * 100
    )
    k4.metric("Mean Confidence", f"{mean_conf:.1f}%")

    # Analysis Controls + Export Buttons
    c_act1, c_act2, c_exp1, c_exp2 = st.columns(4)
    with c_act1:
        if st.button("Analyze with Gemini Vision", type="primary", use_container_width=True):
            try:
                with st.spinner("Running Gemini Vision multimodal analysis..."):
                    inc["assessment"] = run_gemini_vision_analysis(
                        inc["image"], inc["title"], inc["location_label"], inc["latitude"], inc["longitude"]
                    )
                st.rerun()
            except Exception as exc:
                st.warning(f"Gemini unavailable ({exc}). Using Demonstration Fallback below.")
    with c_act2:
        if st.button("Run Demonstration Fallback", use_container_width=True):
            inc["assessment"] = run_demonstration_fallback(inc["image"], inc["title"], inc["location_label"])
            st.rerun()
    with c_exp1:
        st.download_button(
            "Download CSV Report",
            data=build_csv_bytes(inc),
            file_name=f"DisasterGuardAI_{inc['id']}.csv",
            mime="text/csv",
            use_container_width=True,
        )
    with c_exp2:
        st.download_button(
            "Download PDF SitRep",
            data=build_pdf_bytes(inc, annotated_img),
            file_name=f"DisasterGuardAI_{inc['id']}.pdf",
            mime="application/pdf",
            use_container_width=True,
        )

    st.info(f"Analysis Engine: {a['analysis_mode']} | Coordinates: [{inc['coordinate_source']}] {inc['latitude']:.5f}, {inc['longitude']:.5f}")

    # Annotated Image + Severity
    col_img, col_sev = st.columns([1.2, 1], gap="large")
    with col_img:
        st.subheader("Annotated Visual Detections")
        st.image(annotated_img, caption=f"{inc['title']} — Bounding Boxes & Confidence", use_container_width=True)

    with col_sev:
        st.subheader(f"Severity: {a['severity_level']} ({a['severity_score']}/100)")
        st.markdown(f"**Disaster Type:** {a['disaster_type']}")
        st.markdown(f"**Explanation:** {a['severity_explanation']}")
        st.markdown("**Executive Summary:**")
        st.write(a["executive_summary"])
        st.markdown("**Severity Factor Breakdown:**")
        for sf in a["severity_factors"]:
            st.progress(min(100, max(0, int(sf["score"]))) / 100.0, text=f"{sf['factor']}: {sf['score']}/100 — {sf['detail']}")

    st.divider()
    st.subheader("Detected Objects & Confidence Scores")
    det_df = pd.DataFrame(
        [
            {
                "Object / Hazard": d["label"],
                "Category": d["category"],
                "Confidence (%)": round(d["confidence"] * 100, 1),
                "Bounding Box [ymin,xmin,ymax,xmax]": str(d["box2d"]),
                "Hazard Note": d["hazard_note"],
            }
            for d in a["detected_objects"]
        ]
    )
    st.dataframe(det_df, use_container_width=True, hide_index=True)

    st.divider()
    col_map, col_rec = st.columns([1.15, 1], gap="large")
    with col_map:
        st.subheader("Interactive Folium Map (Sample & Uploaded Coordinates)")
        fmap = folium.Map(location=[inc["latitude"], inc["longitude"]], zoom_start=11)
        for item in incidents:
            sev = item["assessment"]["severity_level"]
            color = "red" if sev == "Critical" else "orange" if sev == "High" else "blue"
            popup_text = (
                f"[{item['coordinate_source']}] {item['title']} | "
                f"{item['location_label']} | Severity: {sev} "
                f"({item['latitude']:.4f}, {item['longitude']:.4f})"
            )
            folium.Marker(
                location=[item["latitude"], item["longitude"]],
                popup=popup_text,
                tooltip=f"[{item['coordinate_source']}] {item['title']}",
                icon=folium.Icon(color=color, icon="info-sign"),
            ).add_to(fmap)
        st_folium(fmap, width=None, height=380, use_container_width=True)

    with col_rec:
        st.subheader("Emergency Response Recommendations")
        for idx, rec in enumerate(a["recommendations"]):
            st.checkbox(
                f"[{rec['timeframe']}] **{rec['priority']}** · {rec['agency']} — {rec['action']}",
                key=f"rec_{inc['id']}_{idx}",
            )


if __name__ == "__main__":
    main()
