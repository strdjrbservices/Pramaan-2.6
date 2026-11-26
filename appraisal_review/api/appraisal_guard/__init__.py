"""
Appraisal Analyzer PoC Package
Analyzes XML/PDF appraisal reports for:
1. Photo and label extraction & bed/bath identification.
2. Missing photo label detection.
3. Blank page detection via OpenCV.
"""

from .xml_parser import XMLAppraisalParser
from .blank_detector import BlankPageDetector
from .photo_verifier import PhotoVerifier
from .excel_generator import ExcelReportGenerator, generate_excel_report
from .pipeline import AppraisalReportPipeline
from .reconciler import classify_photo_slot_groups, run_appraisal_guard_audit

__all__ = [
    "XMLAppraisalParser",
    "BlankPageDetector",
    "PhotoVerifier",
    "ExcelReportGenerator",
    "generate_excel_report",
    "AppraisalReportPipeline",
    "classify_photo_slot_groups",
    "run_appraisal_guard_audit",
]
