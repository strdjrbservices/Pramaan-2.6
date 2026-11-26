"""
reconciler.py
Self-contained AppraisalGuard audit runner, slot group classifier,
and multi-source reconciliation builder for Pramaan API responses.
"""

import base64
import os
import tempfile
from typing import Any, Dict, List, Optional

import pymupdf

from .pipeline import AppraisalReportPipeline


ROOM_KEYWORDS = (
    "bedroom",
    "bed",
    "kitchen",
    "living",
    "dining",
    "family",
    "den",
    "office",
    "sunroom",
    "solarium",
    "mudroom",
    "mud room",
)

TOTAL_ROOM_EXCLUSION_KEYWORDS = (
    "foyer",
    "hall",
    "room",
    "area",
    "nook",
    "great room",
    "library",
    "bonus",
    "loft",
)

BASEMENT_KEYWORDS = (
    "basement",
    "bsmt",
    "cellar",
    "lower level",
    "rec room",
    "recreation room",
    "below grade",
)


def classify_photo_slot_groups(raw_label: str, normalized_label: str) -> List[str]:
    """Classifies a photo slot into UI filter groups consistently."""
    raw_l = (raw_label or "").lower()
    norm_l = (normalized_label or "").lower()

    is_bsmt = any(w in raw_l or w in norm_l for w in BASEMENT_KEYWORDS)
    is_bed = any(b in raw_l for b in ("bedroom", "bed", "bdrm", "br")) or norm_l == "bedroom"
    is_bath = any(b in raw_l for b in ("bath", "bathroom", "bth", "lavatory", "powder")) or norm_l == "bathroom"
    is_rec = any(w in raw_l for w in ("rec", "recreation", "playroom")) or (
        is_bsmt and any(w in raw_l for w in ("living", "family", "den"))
    )
    is_comp = any(c in raw_l or c in norm_l for c in ("comparable", "comp ", "rental"))
    is_garage = (any(g in raw_l or g in norm_l for g in ("garage", "carport")) or norm_l == "garage") and not is_comp
    is_subject_exterior = (
        norm_l in ("exterior front", "exterior rear", "street view")
        or any(k in raw_l for k in ("front view", "rear view", "street scene", "subject front", "subject rear", "subject street"))
    ) and not is_comp

    groups: List[str] = []
    if is_bsmt:
        if is_bed:
            groups.append("basement_br")
        elif is_bath:
            groups.append("basement_ba")
        elif is_rec:
            groups.append("basement_rr")
        else:
            groups.append("basement_other")

    if is_bed:
        groups.append("bedrooms")
    if is_bath:
        groups.append("bathrooms")
    if is_garage:
        groups.append("garage")
    if is_subject_exterior:
        groups.append("subject_exterior")

    # Total Rooms photo modal excludes br, ba, and basement rr/br/ba
    excluded_from_total_rooms = is_bed or is_bath or (is_bsmt and is_rec) or (is_bsmt and is_bed) or (is_bsmt and is_bath)
    is_room_keyword = any(k in raw_l or k in norm_l for k in ROOM_KEYWORDS + TOTAL_ROOM_EXCLUSION_KEYWORDS)
    if not excluded_from_total_rooms and (
        is_room_keyword or norm_l in ("kitchen", "living room", "dining room", "family room", "den", "office", "solarium", "mudroom")
    ):
        groups.append("total_rooms")

    return groups


def _expected_bath_rooms(val: float) -> int:
    whole = int(val)
    tenths = int(round((val - whole) * 10))
    return whole + (1 if tenths == 5 else tenths)


def _encode_file_data_url(file_path: Optional[str]) -> Optional[str]:
    if not file_path or not os.path.exists(file_path):
        return None
    try:
        ext = os.path.splitext(file_path)[1].lower().lstrip(".")
        mime = "image/jpeg" if ext in ("jpg", "jpeg") else f"image/{ext or 'png'}"
        with open(file_path, "rb") as fh:
            b64 = base64.b64encode(fh.read()).decode("ascii")
        return f"data:{mime};base64,{b64}"
    except Exception:
        return None


def _build_reconciliation(meta: Dict[str, Any], counts: Dict[str, Any]) -> Dict[str, Any]:
    sections = meta.get("sections", {}) or {}
    sk = sections.get("sketch", {}) or {}
    imp = sections.get("improvements", {}) or {}
    grid = sections.get("sales_grid", {}) or {}
    has_sections = bool(sections)

    # 1. GLA / GBA
    sketch_gla = sk.get("gla")
    imp_gla = imp.get("gla") if has_sections else meta.get("gross_living_area")
    grid_gla = grid.get("gla") if has_sections else meta.get("gross_living_area")
    gla_vals = [v for v in (sketch_gla, imp_gla, grid_gla) if v is not None and v > 0]
    if not gla_vals:
        gla_status, gla_severity = "N/A", "neutral"
    elif len(gla_vals) == 1:
        gla_status, gla_severity = "Single Source", "info"
    elif max(gla_vals) - min(gla_vals) <= 5:
        gla_status = "3-Way Match" if len(gla_vals) == 3 else "Matched"
        gla_severity = "success"
    else:
        gla_status = f"Variance ({int(round(max(gla_vals) - min(gla_vals)))} sf)"
        gla_severity = "error"

    # 2. Bedrooms
    sketch_beds = sk.get("bedrooms")
    imp_beds = imp.get("bedrooms") if imp.get("bedrooms") is not None else meta.get("bedrooms")
    grid_beds = grid.get("bedrooms") if has_sections else meta.get("bedrooms")
    bed_form_vals = [v for v in (sketch_beds, imp_beds, grid_beds) if v is not None]
    photo_beds = counts["bedrooms"]
    if not bed_form_vals:
        bed_status, bed_severity = "N/A", "neutral"
    elif len(set(bed_form_vals)) > 1:
        bed_status, bed_severity = "Form Discrepancy", "error"
    elif bed_form_vals[0] == photo_beds:
        bed_status = "4-Way Match" if len(bed_form_vals) == 3 else ("3-Way Match" if len(bed_form_vals) == 2 else "Photo Match")
        bed_severity = "success"
    else:
        bed_status, bed_severity = "Photo Variance", "warning"

    # 3. Bathrooms
    sketch_baths = sk.get("bathrooms")
    imp_baths = imp.get("bathrooms") if imp.get("bathrooms") is not None else meta.get("bathrooms")
    grid_baths = grid.get("bathrooms") if has_sections else meta.get("bathrooms")
    bath_form_vals = [v for v in (sketch_baths, imp_baths, grid_baths) if v is not None]
    photo_baths = counts["bathrooms"]
    if not bath_form_vals:
        bath_status, bath_severity = "N/A", "neutral"
    elif len(set(round(float(v), 2) for v in bath_form_vals)) > 1:
        bath_status, bath_severity = "Form Discrepancy", "error"
    else:
        declared_bath = float(bath_form_vals[0])
        expected_bath = _expected_bath_rooms(declared_bath)
        if photo_baths < int(declared_bath):
            bath_status, bath_severity = "Missing Bath Photos", "warning"
        elif photo_baths == expected_bath:
            bath_status, bath_severity = "Verified Match", "success"
        else:
            bath_status, bath_severity = "Photo Variance", "warning"

    # 4. Total Rooms
    sketch_rooms = sk.get("rooms")
    imp_rooms = imp.get("rooms") if imp.get("rooms") is not None else meta.get("total_rooms")
    grid_rooms = grid.get("rooms") if has_sections else meta.get("total_rooms")
    room_form_vals = [v for v in (sketch_rooms, imp_rooms, grid_rooms) if v is not None]
    photo_rooms = counts["room_photos_identified"]
    if not room_form_vals:
        room_status, room_severity = "N/A", "neutral"
    elif len(set(room_form_vals)) > 1:
        room_status, room_severity = "Form Discrepancy", "error"
    elif room_form_vals[0] == photo_rooms:
        room_status, room_severity = "Verified Match", "success"
    else:
        room_status, room_severity = "Photo Variance", "warning"

    # 5. Basement Rooms Below Grade
    imp_bsmt_sqft = meta.get("basement_total_sqft") if meta.get("basement_total_sqft") is not None else imp.get("basement_sqft")
    imp_bsmt_fin = meta.get("basement_finished_sqft")
    bsmt_rr = meta.get("basement_rr")
    bsmt_br = meta.get("basement_br")
    bsmt_ba = meta.get("basement_ba")
    bsmt_other = meta.get("basement_other")

    if bsmt_rr is None and not meta.get("basement_rooms_summary") and imp_bsmt_sqft is None:
        bsmt_status, bsmt_severity = ("Unlisted Photos", "warning") if counts["basement_total"] > 0 else ("N/A", "neutral")
    elif imp_bsmt_sqft == 0 and bsmt_rr is None:
        bsmt_status, bsmt_severity = ("No Basement", "success") if counts["basement_total"] == 0 else ("Photo Variance", "warning")
    elif bsmt_rr is not None:
        matches_all = (
            counts["basement_rr"] == (bsmt_rr or 0)
            and counts["basement_br"] == (bsmt_br or 0)
            and counts["basement_ba"] >= int(bsmt_ba or 0)
            and counts["basement_other"] == (bsmt_other or 0)
        )
        bsmt_status, bsmt_severity = ("Grid ↔ Photo Match", "success") if matches_all else ("Photo Variance", "warning")
    else:
        bsmt_status, bsmt_severity = "Grid Verified", "info"

    return {
        "gla": {
            "sketch": sketch_gla,
            "sketch_page": sk.get("page"),
            "imp": imp_gla,
            "grid": grid_gla,
            "status": gla_status,
            "severity": gla_severity,
        },
        "bedrooms": {
            "sketch": sketch_beds,
            "imp": imp_beds,
            "grid": grid_beds,
            "photos": photo_beds,
            "status": bed_status,
            "severity": bed_severity,
        },
        "bathrooms": {
            "sketch": sketch_baths,
            "imp": imp_baths,
            "grid": grid_baths,
            "photos": photo_baths,
            "status": bath_status,
            "severity": bath_severity,
        },
        "total_rooms": {
            "sketch": sketch_rooms,
            "imp": imp_rooms,
            "grid": grid_rooms,
            "photos": photo_rooms,
            "status": room_status,
            "severity": room_severity,
        },
        "basement": {
            "sketch_sqft": sk.get("basement_sqft"),
            "imp_sqft": imp_bsmt_sqft,
            "imp_fin_sqft": imp_bsmt_fin,
            "grid_summary": meta.get("basement_rooms_summary"),
            "rr": bsmt_rr,
            "br": bsmt_br,
            "ba": bsmt_ba,
            "other": bsmt_other,
            "photo_total": counts["basement_total"],
            "photo_rec": counts["basement_rr"],
            "photo_bed": counts["basement_br"],
            "photo_bath": counts["basement_ba"],
            "photo_other": counts["basement_other"],
            "status": bsmt_status,
            "severity": bsmt_severity,
        },
    }


def run_appraisal_guard_audit(
    file_path: str,
    original_filename: Optional[str] = None,
    include_images: bool = True,
    include_excel: bool = True,
) -> Dict[str, Any]:
    """
    Runs full AppraisalGuard pipeline (Photo & Missing Label Audit, OpenCV Blank Pages,
    Basement Grid, Sketch/Improvements/Sales Grid Reconciliation) and returns a
    JSON-serializable payload with inline image thumbnails and Excel report export.
    """
    pipeline = AppraisalReportPipeline()
    display_name = original_filename or os.path.basename(file_path)

    with tempfile.TemporaryDirectory() as work_dir:
        photos_dir = os.path.join(work_dir, "extracted_photos")
        os.makedirs(photos_dir, exist_ok=True)

        report_data = pipeline.run(file_path, tasks=["all"], output_dir=photos_dir)
        summary = report_data.get("summary", {})
        findings = summary.get("findings", {})
        meta = summary.get("xml_property_metadata", {}) or {}
        photo_details = report_data.get("photo_details", {}) or {}
        blank_details = report_data.get("blank_details", []) or []

        raw_slots = photo_details.get("slots", []) or []
        serialized_slots: List[Dict[str, Any]] = []
        counts = {
            "room_photos_identified": 0,
            "bedrooms": 0,
            "bathrooms": 0,
            "garage": 0,
            "subject_exterior": 0,
            "total_rooms": 0,
            "basement_total": 0,
            "basement_rr": 0,
            "basement_br": 0,
            "basement_ba": 0,
            "basement_other": 0,
        }
        categories: Dict[str, int] = {}

        for idx, s in enumerate(raw_slots):
            has_image = bool(s.get("has_image"))
            raw_label = s.get("raw_label", "") or ""
            status = s.get("status", "EMPTY_SLOT")
            if not has_image and (not raw_label or raw_label == "[MISSING LABEL]" or status == "EMPTY_SLOT"):
                continue

            norm_label = s.get("normalized_label", "") or ""
            if norm_label:
                categories[norm_label] = categories.get(norm_label, 0) + 1

            groups = classify_photo_slot_groups(raw_label, norm_label)
            if has_image:
                lbl_combined = f"{norm_label} {raw_label}".lower()
                if any(k in lbl_combined for k in ROOM_KEYWORDS):
                    counts["room_photos_identified"] += 1

            if any(g in groups for g in ("basement_rr", "basement_br", "basement_ba", "basement_other")):
                counts["basement_total"] += 1
            for g in groups:
                if g in counts:
                    counts[g] += 1

            img_data_url = _encode_file_data_url(s.get("photo_path")) if include_images else None
            serialized_slots.append({
                "id": idx + 1,
                "page_number": s.get("page_number"),
                "slot_name": s.get("slot_name", ""),
                "raw_label": raw_label,
                "normalized_label": norm_label,
                "status": status,
                "has_image": has_image,
                "is_missing_label": bool(s.get("is_missing_label")),
                "width": s.get("width"),
                "height": s.get("height"),
                "blur_score": s.get("blur_score"),
                "brightness": s.get("brightness"),
                "is_blurry": bool(s.get("is_blurry")),
                "verification_note": s.get("verification_note", ""),
                "groups": groups,
                "image_data_url": img_data_url,
            })

        # Blank page preview rendering (only for flagged blank pages)
        pdf_analyzed_path = None
        if file_path.lower().endswith(".pdf"):
            pdf_analyzed_path = file_path
        elif file_path.lower().endswith(".xml"):
            base_pdf = os.path.splitext(file_path)[0] + ".pdf"
            ext_pdf = os.path.splitext(file_path)[0] + "_extracted.pdf"
            if os.path.exists(base_pdf):
                pdf_analyzed_path = base_pdf
            elif os.path.exists(ext_pdf):
                pdf_analyzed_path = ext_pdf

        flagged_pages_nums = {b.get("page_number") for b in blank_details if b.get("is_blank")}
        preview_map: Dict[int, str] = {}
        if include_images and flagged_pages_nums and pdf_analyzed_path and os.path.exists(pdf_analyzed_path):
            try:
                pdoc = pymupdf.open(pdf_analyzed_path)
                for pnum in flagged_pages_nums:
                    if 1 <= pnum <= len(pdoc):
                        pix = pdoc[pnum - 1].get_pixmap(dpi=80)
                        b64_prev = base64.b64encode(pix.tobytes("png")).decode("ascii")
                        preview_map[pnum] = f"data:image/png;base64,{b64_prev}"
                pdoc.close()
            except Exception:
                pass

        serialized_blanks = [
            {
                "page_number": b.get("page_number"),
                "is_blank": bool(b.get("is_blank")),
                "classification": b.get("classification", "NON_BLANK"),
                "content_pixel_pct": b.get("content_pixel_pct", 0.0),
                "laplacian_var": b.get("laplacian_var", 0.0),
                "edge_density_pct": b.get("edge_density_pct", 0.0),
                "total_text_lines": b.get("total_text_lines", 0),
                "sample_header": b.get("sample_header", ""),
                "preview_data_url": preview_map.get(b.get("page_number")),
            }
            for b in blank_details
        ]

        reconciliation = _build_reconciliation(meta, counts)

        excel_base64 = None
        excel_filename = f"{os.path.splitext(display_name)[0]}_appraisal_guard_audit.xlsx"
        if include_excel:
            excel_path = os.path.join(work_dir, excel_filename)
            try:
                pipeline.generate_excel(report_data, excel_path)
                with open(excel_path, "rb") as ef:
                    excel_base64 = base64.b64encode(ef.read()).decode("ascii")
            except Exception:
                excel_base64 = None

        p_task = findings.get("task1_photo_and_label_inventory", {})
        m_task = findings.get("task2_missing_photo_labels", {})
        b_task = findings.get("task3_blank_pages", {})

        total_rooms_decl = meta.get("total_rooms")
        total_beds_decl = meta.get("bedrooms")
        total_baths_decl = meta.get("bathrooms")
        bsmt_rr = meta.get("basement_rr")
        bsmt_br = meta.get("basement_br")
        bsmt_ba = meta.get("basement_ba")
        bsmt_other = meta.get("basement_other")

        has_any_discrepancy = any([
            total_rooms_decl is not None and counts["room_photos_identified"] != total_rooms_decl,
            total_beds_decl is not None and counts["bedrooms"] != total_beds_decl,
            total_baths_decl is not None and counts["bathrooms"] < int(total_baths_decl),
            bsmt_rr is not None and counts["basement_rr"] != bsmt_rr,
            bsmt_br is not None and counts["basement_br"] != bsmt_br,
            bsmt_ba is not None and counts["basement_ba"] < int(bsmt_ba),
            bsmt_other is not None and counts["basement_other"] != bsmt_other,
        ])

        return {
            "status": "success",
            "file_name": display_name,
            "report_type": "XML" if file_path.lower().endswith(".xml") else "PDF",
            "execution_time_seconds": summary.get("execution_time_seconds", 0.0),
            "metadata": {
                "address": meta.get("address"),
                "city": meta.get("city"),
                "state": meta.get("state"),
                "zip_code": meta.get("zip_code"),
                "appraised_value": meta.get("appraised_value"),
                "gross_living_area": meta.get("gross_living_area"),
                "total_rooms": total_rooms_decl,
                "bedrooms": total_beds_decl,
                "bathrooms": total_baths_decl,
                "basement_rr": bsmt_rr,
                "basement_br": bsmt_br,
                "basement_ba": bsmt_ba,
                "basement_other": bsmt_other,
                "basement_total_sqft": meta.get("basement_total_sqft"),
                "basement_finished_sqft": meta.get("basement_finished_sqft"),
                "basement_rooms_summary": meta.get("basement_rooms_summary"),
                "sections": meta.get("sections", {}),
            },
            "stats": {
                "total_slots_scanned": p_task.get("total_photo_slots", photo_details.get("total_slots_scanned", 0)),
                "labeled_photos_count": p_task.get("labeled_photos_count", photo_details.get("labeled_photos_count", 0)),
                "missing_label_count": m_task.get("missing_label_count", photo_details.get("missing_label_count", 0)),
                "total_pages_scanned": b_task.get("total_pages_scanned", len(blank_details)),
                "blank_pages_count": b_task.get("blank_pages_count", len(flagged_pages_nums)),
                "has_discrepancy": has_any_discrepancy,
                "group_counts": counts,
                "categories": categories,
            },
            "reconciliation": reconciliation,
            "photo_slots": serialized_slots,
            "blank_pages": serialized_blanks,
            "excel_report_base64": excel_base64,
            "excel_filename": excel_filename,
        }
