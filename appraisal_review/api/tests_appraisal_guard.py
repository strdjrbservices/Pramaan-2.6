import base64
import pymupdf
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from api.models import AppraisalReport


def _make_sample_pdf_bytes() -> bytes:
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 100), "Uniform Residential Appraisal Report", fontsize=14)
    page.insert_text((72, 130), "Finished area above grade contains: 10 Rooms 6 Bedrooms 3.0 Bath(s) 2256 Square Feet", fontsize=10)
    data = doc.tobytes()
    doc.close()
    return data


class AppraisalGuardIntegrationTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_appraisal_guard_audit_xml_endpoint(self):
        pdf_b64 = base64.b64encode(_make_sample_pdf_bytes()).decode("ascii")
        xml_bytes = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<VALUATION_RESPONSE MISMOVersionID="2.6">'
            '<PROPERTY><_IDENTIFICATION _City="Bronx" _PostalCode="10466" _State="NY" _StreetAddress="2132 Edenwald Ave"/>'
            '<_STRUCTURE GrossLivingAreaSquareFeetCount="2256" TotalRoomCount="10" TotalBedroomCount="6" TotalBathroomCount="3.0"/>'
            '</PROPERTY>'
            f'<REPORT><EMBEDDED_FILE _EncodingType="Base64" MIMEType="application/pdf"><DOCUMENT>{pdf_b64}</DOCUMENT></EMBEDDED_FILE></REPORT>'
            '<VALUATION _AppraisedValueAmount="1062000"/>'
            '</VALUATION_RESPONSE>'
        ).encode("utf-8")
        uploaded = SimpleUploadedFile('sample_appraisal.xml', xml_bytes, content_type='application/xml')
        resp = self.client.post(
            '/api/appraisal-guard-audit/',
            {'file': uploaded, 'include_images': 'false', 'include_excel': 'true'},
            format='multipart',
        )
        self.assertEqual(resp.status_code, 200, resp.content)
        data = resp.json()
        self.assertEqual(data['status'], 'success')
        self.assertEqual(data['metadata']['bedrooms'], 6)
        self.assertEqual(data['metadata']['total_rooms'], 10)
        self.assertIn('reconciliation', data)
        self.assertIn('excel_report_base64', data)
        self.assertTrue(len(data['excel_report_base64']) > 100)

    def test_appraisal_guard_audit_pdf_endpoint(self):
        uploaded = SimpleUploadedFile('sample_appraisal.pdf', _make_sample_pdf_bytes(), content_type='application/pdf')
        resp = self.client.post(
            '/api/appraisal-guard-audit/',
            {'file': uploaded, 'include_images': 'false', 'include_excel': 'false'},
            format='multipart',
        )
        self.assertEqual(resp.status_code, 200, resp.content)
        data = resp.json()
        self.assertEqual(data['status'], 'success')
        self.assertEqual(data['report_type'], 'PDF')
        self.assertEqual(data['stats']['total_pages_scanned'], 1)

    def test_bulk_delete_reports_selected_and_all(self):
        r1 = AppraisalReport.objects.create(user_name='u1', file_name='a.xml', report_data={}, status='completed')
        r2 = AppraisalReport.objects.create(user_name='u2', file_name='b.xml', report_data={}, status='completed')
        r3 = AppraisalReport.objects.create(user_name='u3', file_name='c.xml', report_data={}, status='completed')

        # Delete selected (r1 only)
        resp = self.client.post(
            '/api/bulk-delete-reports/',
            {'action': 'delete_selected', 'selected_ids': [str(r1.id)]},
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()['deleted_count'], 1)
        self.assertEqual(AppraisalReport.objects.count(), 2)

        # Clear all remaining (r2, r3)
        resp_all = self.client.post(
            '/api/bulk-delete-reports/',
            {'action': 'clear_all'},
            format='json',
        )
        self.assertEqual(resp_all.status_code, 200)
        self.assertEqual(resp_all.json()['deleted_count'], 2)
        self.assertEqual(AppraisalReport.objects.count(), 0)
