import React, { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  InputAdornment,
  Paper,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CloseIcon from '@mui/icons-material/Close';
import CollectionsIcon from '@mui/icons-material/Collections';
import DownloadIcon from '@mui/icons-material/Download';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import FindInPageIcon from '@mui/icons-material/FindInPage';
import PhotoCameraIcon from '@mui/icons-material/PhotoCamera';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

const GROUP_LABELS = {
  total_rooms: 'Total Room Photos (Excl. Bed/Bath/Bsmt)',
  bedrooms: 'Bedroom Photos',
  bathrooms: 'Bathroom Photos',
  garage: 'Garage Photos',
  subject_exterior: 'Subject Front, Rear & Street Photos',
  basement_rr: 'Basement Rec Room (rr) Photos',
  basement_br: 'Basement Bedroom (br) Photos',
  basement_ba: 'Basement Bathroom (ba) Photos',
  basement_other: 'Basement Other (o) Photos',
};

const GROUP_MATCHERS = {
  total_rooms: (slot) => Array.isArray(slot.groups) && slot.groups.includes('total_rooms'),
  bedrooms: (slot) => Array.isArray(slot.groups) && slot.groups.includes('bedrooms'),
  bathrooms: (slot) => Array.isArray(slot.groups) && slot.groups.includes('bathrooms'),
  garage: (slot) => Array.isArray(slot.groups) && slot.groups.includes('garage'),
  subject_exterior: (slot) => Array.isArray(slot.groups) && slot.groups.includes('subject_exterior'),
  basement_rr: (slot) => Array.isArray(slot.groups) && slot.groups.includes('basement_rr'),
  basement_br: (slot) => Array.isArray(slot.groups) && slot.groups.includes('basement_br'),
  basement_ba: (slot) => Array.isArray(slot.groups) && slot.groups.includes('basement_ba'),
  basement_other: (slot) => Array.isArray(slot.groups) && slot.groups.includes('basement_other'),
};

function SeverityChip({ status, severity }) {
  const colorMap = {
    success: 'success',
    warning: 'warning',
    error: 'error',
    info: 'info',
  };
  return (
    <Chip
      size="small"
      color={colorMap[severity] || 'default'}
      variant={severity === 'info' ? 'outlined' : 'filled'}
      label={status || 'N/A'}
      sx={{ fontWeight: 700, fontSize: '0.74rem' }}
    />
  );
}

function downloadBase64Excel(base64Data, filename) {
  if (!base64Data) return;
  const byteChars = atob(base64Data);
  const byteNums = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i += 1) {
    byteNums[i] = byteChars.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNums)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'AppraisalGuard_Audit.xlsx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function AppraisalGuardAuditSection({
  id = 'appraisal-guard-audit-section',
  auditResult,
  loading,
  error,
  onRunAudit,
  hasUploadedFile,
}) {
  const [activeTab, setActiveTab] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [groupModalKey, setGroupModalKey] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);

  const meta = auditResult?.metadata || {};
  const stats = auditResult?.stats || {};
  const groupCounts = stats.group_counts || {};
  const recon = auditResult?.reconciliation || {};
  const photoSlots = useMemo(() => auditResult?.photo_slots || [], [auditResult]);
  const blankPages = useMemo(() => auditResult?.blank_pages || [], [auditResult]);

  const missingLabelSlots = useMemo(
    () => photoSlots.filter((s) => s.is_missing_label || s.status === 'MISSING_LABEL' || s.status === 'MISSING_BOTH'),
    [photoSlots]
  );

  const flaggedBlankPages = useMemo(
    () => blankPages.filter((b) => b.is_blank || b.classification !== 'CONTENT_PAGE'),
    [blankPages]
  );

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return photoSlots.filter((slot) => {
      if (statusFilter !== 'ALL' && slot.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (slot.raw_label || '').toLowerCase().includes(q) ||
        (slot.normalized_label || '').toLowerCase().includes(q) ||
        (slot.slot_name || '').toLowerCase().includes(q) ||
        String(slot.page_number || '').includes(q)
      );
    });
  }, [photoSlots, searchQuery, statusFilter]);

  const groupModalSlots = useMemo(() => {
    if (!groupModalKey || !GROUP_MATCHERS[groupModalKey]) return [];
    return photoSlots.filter(GROUP_MATCHERS[groupModalKey]);
  }, [groupModalKey, photoSlots]);

  const roomTiles = [
    {
      key: 'total_rooms',
      label: 'Total Rooms',
      xmlVal: meta.total_rooms ?? '—',
      photoCount: groupCounts.room_photos_identified ?? groupCounts.total_rooms ?? 0,
    },
    {
      key: 'bedrooms',
      label: 'Bedrooms',
      xmlVal: meta.bedrooms ?? '—',
      photoCount: groupCounts.bedrooms ?? 0,
    },
    {
      key: 'bathrooms',
      label: 'Bathrooms',
      xmlVal: meta.bathrooms ?? '—',
      photoCount: groupCounts.bathrooms ?? 0,
    },
    {
      key: 'garage',
      label: 'Garage Photos',
      xmlVal: null,
      photoCount: groupCounts.garage ?? 0,
    },
    {
      key: 'basement_rr',
      label: 'Bsmt Rec (rr)',
      xmlVal: meta.basement_rr ?? 0,
      photoCount: groupCounts.basement_rr ?? 0,
    },
    {
      key: 'basement_br',
      label: 'Bsmt Bed (br)',
      xmlVal: meta.basement_br ?? 0,
      photoCount: groupCounts.basement_br ?? 0,
    },
    {
      key: 'basement_ba',
      label: 'Bsmt Bath (ba)',
      xmlVal: meta.basement_ba ?? 0,
      photoCount: groupCounts.basement_ba ?? 0,
    },
    {
      key: 'basement_other',
      label: 'Bsmt Other (o)',
      xmlVal: meta.basement_other ?? 0,
      photoCount: groupCounts.basement_other ?? 0,
    },
  ];

  const renderBadgeBtn = (count, groupKey) => (
    <Button
      size="small"
      variant="outlined"
      color="primary"
      startIcon={<CollectionsIcon sx={{ fontSize: '0.9rem !important' }} />}
      onClick={() => setGroupModalKey(groupKey)}
      sx={{
        textTransform: 'none',
        fontWeight: 700,
        fontSize: '0.72rem',
        py: 0.2,
        px: 1,
        borderRadius: 1.5,
        minWidth: 'auto',
        bgcolor: '#e0f2fe',
        borderColor: '#7dd3fc',
        color: '#0369a1',
        '&:hover': { bgcolor: '#bae6fd', borderColor: '#38bdf8' },
      }}
    >
      {count} Photos
    </Button>
  );

  return (
    <Box id={id} sx={{ mt: 3, mb: 4 }}>
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: 3,
          border: '1px solid #cbd5e1',
          background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
        }}
      >
        {/* Header Bar */}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 1.5,
            mb: 2,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <FactCheckIcon sx={{ color: '#0f172a', fontSize: 28 }} />
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
                AppraisalGuard — Photo, Label, Blank Page & Room Audit
              </Typography>
              <Typography variant="caption" sx={{ color: '#64748b' }}>
                {auditResult
                  ? `${auditResult.file_name} • ${auditResult.report_type} • Audited in ${auditResult.execution_time_seconds}s`
                  : 'OpenCV Blank Page Scanner + MISMO Photo Label Auditor + Multi-Source Cross-Section Reconciliation'}
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            {auditResult?.excel_report_base64 && (
              <Button
                variant="contained"
                size="small"
                color="success"
                startIcon={<DownloadIcon />}
                onClick={() => downloadBase64Excel(auditResult.excel_report_base64, auditResult.excel_filename)}
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
              >
                Download Excel (.xlsx)
              </Button>
            )}
            <Button
              variant="outlined"
              size="small"
              startIcon={loading ? <CircularProgress size={16} /> : <RefreshIcon />}
              disabled={loading || !hasUploadedFile}
              onClick={() => onRunAudit && onRunAudit()}
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
            >
              {loading ? 'Auditing...' : auditResult ? 'Re-Run Audit' : 'Run Audit'}
            </Button>
          </Box>
        </Box>

        {error && (
          <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
            {error}
          </Alert>
        )}

        {!auditResult && loading && (
          <Box sx={{ py: 5, textAlign: 'center' }}>
            <CircularProgress size={32} sx={{ mb: 1.5 }} />
            <Typography variant="body2" color="text.secondary">
              Running AppraisalGuard audit (extracting embedded photos, scanning PDF pages with OpenCV, reconciling Sketch / Improvements / Sales Grid)...
            </Typography>
          </Box>
        )}

        {!auditResult && !loading && !error && (
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            Upload an XML or PDF appraisal report above to run the automated AppraisalGuard photo, label, blank page, and room reconciliation audit.
          </Alert>
        )}

        {auditResult && (
          <>
            {/* Property & KPI Strip */}
            <Paper
              variant="outlined"
              sx={{
                p: 1.5,
                mb: 2,
                borderRadius: 2,
                bgcolor: '#f8fafc',
                borderColor: '#e2e8f0',
              }}
            >
              <Grid container spacing={1.5}>
                {[
                  { label: 'APPRAISED VALUE', value: meta.appraised_value || 'N/A' },
                  { label: 'GROSS LIVING AREA', value: meta.gross_living_area || 'N/A' },
                  { label: 'TOTAL ROOMS', value: meta.total_rooms ?? 'N/A' },
                  { label: 'BEDROOMS (XML)', value: meta.bedrooms ?? 'N/A' },
                  { label: 'BATHROOMS (XML)', value: meta.bathrooms ?? 'N/A' },
                  { label: 'BASEMENT GRID (SUBJECT)', value: meta.basement_rooms_summary || 'None' },
                  { label: 'PHOTO SLOTS', value: `${stats.total_slots_scanned ?? 0} (${stats.labeled_photos_count ?? 0} labeled)` },
                  { label: 'BLANK PAGES (OPENCV)', value: `${stats.blank_pages_count ?? 0} / ${stats.total_pages_scanned ?? 0}` },
                ].map((kpi) => (
                  <Grid item xs={6} sm={3} md={1.5} key={kpi.label}>
                    <Typography variant="caption" sx={{ display: 'block', fontSize: '0.66rem', fontWeight: 700, color: '#64748b' }}>
                      {kpi.label}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 800, color: '#0f172a', wordBreak: 'break-word' }}>
                      {String(kpi.value)}
                    </Typography>
                  </Grid>
                ))}
              </Grid>
            </Paper>

            {/* 3 Audit Summary Cards */}
            <Grid container spacing={2} sx={{ mb: 2.5 }}>
              {/* Card 1: Room & Bed/Bath Audit (Minimized 2-col x 4-row + Subject Front/Rear/Street row) */}
              <Grid item xs={12} lg={6}>
                <Card
                  variant="outlined"
                  sx={{
                    height: '100%',
                    borderRadius: 2.5,
                    borderColor: stats.has_discrepancy ? '#38bdf8' : '#86efac',
                    borderWidth: 1.5,
                  }}
                >
                  <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.25 }}>
                      <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a' }}>
                        Room & Bed/Bath Audit
                      </Typography>
                      <Chip
                        size="small"
                        icon={stats.has_discrepancy ? <WarningAmberIcon /> : <CheckCircleOutlineIcon />}
                        color={stats.has_discrepancy ? 'warning' : 'success'}
                        label={stats.has_discrepancy ? 'Discrepancy' : 'Matched'}
                        sx={{ fontWeight: 700 }}
                      />
                    </Box>

                    <Grid container spacing={1}>
                      {roomTiles.map((tile) => (
                        <Grid item xs={12} sm={6} key={tile.key}>
                          <Box
                            sx={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              px: 1.25,
                              py: 0.65,
                              borderRadius: 1.5,
                              border: '1px solid #e2e8f0',
                              bgcolor: '#f8fafc',
                            }}
                          >
                            <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569' }}>
                              {tile.label}:
                            </Typography>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                              {tile.xmlVal !== null && (
                                <Typography variant="caption" sx={{ fontWeight: 800, color: '#0f172a' }}>
                                  {tile.xmlVal} XML ↔
                                </Typography>
                              )}
                              {renderBadgeBtn(tile.photoCount, tile.key)}
                            </Box>
                          </Box>
                        </Grid>
                      ))}

                      {/* Full-width Subject Front, Rear & Street row (separated from Total Rooms) */}
                      <Grid item xs={12}>
                        <Box
                          sx={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            px: 1.25,
                            py: 0.7,
                            borderRadius: 1.5,
                            border: '1px solid #bae6fd',
                            bgcolor: '#f0f9ff',
                          }}
                        >
                          <Typography variant="caption" sx={{ fontWeight: 800, color: '#0369a1' }}>
                            Subject Front, Rear & Street (Excluded from Total Rooms):
                          </Typography>
                          {renderBadgeBtn(groupCounts.subject_exterior ?? 0, 'subject_exterior')}
                        </Box>
                      </Grid>
                    </Grid>
                  </CardContent>
                </Card>
              </Grid>

              {/* Card 2: Photo Label Audit */}
              <Grid item xs={12} sm={6} lg={3}>
                <Card
                  variant="outlined"
                  sx={{
                    height: '100%',
                    borderRadius: 2.5,
                    borderColor: (stats.missing_label_count ?? 0) > 0 ? '#fca5a5' : '#86efac',
                    borderWidth: 1.5,
                  }}
                >
                  <CardContent sx={{ p: 2 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                      <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a' }}>
                        Photo Label Audit
                      </Typography>
                      <Chip
                        size="small"
                        color={(stats.missing_label_count ?? 0) > 0 ? 'error' : 'success'}
                        label={(stats.missing_label_count ?? 0) > 0 ? `${stats.missing_label_count} Missing` : 'All Labeled'}
                        sx={{ fontWeight: 700 }}
                      />
                    </Box>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                      {(stats.missing_label_count ?? 0) > 0
                        ? `${stats.missing_label_count} photo slot(s) are missing appraiser labels or images across ${stats.total_slots_scanned ?? 0} total slots.`
                        : `All ${stats.total_slots_scanned ?? 0} attached photos contain corresponding appraiser text labels.`}
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                      Blurry Photos Flagged: <strong>{stats.categories?.BLURRY ?? 0}</strong> • Missing Photos: <strong>{stats.categories?.MISSING_PHOTO ?? 0}</strong>
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>

              {/* Card 3: OpenCV Blank Pages */}
              <Grid item xs={12} sm={6} lg={3}>
                <Card
                  variant="outlined"
                  sx={{
                    height: '100%',
                    borderRadius: 2.5,
                    borderColor: (stats.blank_pages_count ?? 0) > 0 ? '#fcd34d' : '#86efac',
                    borderWidth: 1.5,
                  }}
                >
                  <CardContent sx={{ p: 2 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                      <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a' }}>
                        OpenCV Blank Pages
                      </Typography>
                      <Chip
                        size="small"
                        color={(stats.blank_pages_count ?? 0) > 0 ? 'warning' : 'success'}
                        label={`${stats.blank_pages_count ?? 0} Blank Pages`}
                        sx={{ fontWeight: 700 }}
                      />
                    </Box>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                      Scanned {stats.total_pages_scanned ?? 0} document pages using dynamic header-cropped OpenCV pixel variance & Canny edge density.
                    </Typography>
                    {(stats.blank_pages_count ?? 0) > 0 && (
                      <Button
                        size="small"
                        variant="outlined"
                        color="warning"
                        onClick={() => setActiveTab(2)}
                        sx={{ textTransform: 'none', fontWeight: 700 }}
                      >
                        Inspect Blank Pages
                      </Button>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            </Grid>

            {/* Multi-Source Cross-Section Reconciliation Table */}
            <Paper variant="outlined" sx={{ borderRadius: 2.5, mb: 2.5, overflow: 'hidden' }}>
              <Box
                sx={{
                  px: 2,
                  py: 1.25,
                  bgcolor: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 1,
                }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
                  Multi-Source Cross-Section Reconciliation
                </Typography>
                <Chip
                  size="small"
                  variant="outlined"
                  label="GLA • Beds • Baths • Total Rooms • Basement Grid"
                  sx={{ fontWeight: 600, fontSize: '0.72rem' }}
                />
              </Box>

              <TableContainer>
                <Table size="small">
                  <TableHead sx={{ bgcolor: '#f1f5f9' }}>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>APPRAISAL METRIC</TableCell>
                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>BUILDING SKETCH CANVAS</TableCell>
                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>IMPROVEMENTS SECTION</TableCell>
                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>SALES GRID (SUBJECT)</TableCell>
                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>PHOTO ADDENDUM (LABELS)</TableCell>
                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }} align="right">AUDIT STATUS</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {/* GLA */}
                    <TableRow hover>
                      <TableCell sx={{ fontWeight: 700 }}>Gross Living Area (GLA)</TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {recon.gla?.sketch || '—'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {recon.gla?.sketch_page ? `Sketch Page ${recon.gla.sketch_page}` : 'Not Labeled on Sketch'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{recon.gla?.imp || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">Form Finished / GBA</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{recon.gla?.grid || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">Grid Subject Column</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">—</Typography>
                        <Typography variant="caption" color="text.secondary">Visual Only (Non-GLA)</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <SeverityChip status={recon.gla?.status} severity={recon.gla?.severity} />
                      </TableCell>
                    </TableRow>

                    {/* Bedrooms */}
                    <TableRow hover>
                      <TableCell sx={{ fontWeight: 700 }}>Bedrooms</TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {recon.bedrooms?.sketch || '—'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {recon.bedrooms?.sketch ? 'Labeled on Sketch' : 'Not Labeled on Sketch'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{recon.bedrooms?.imp || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">Form Finished Area</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{recon.bedrooms?.grid || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">Grid Subject Column</Typography>
                      </TableCell>
                      <TableCell>
                        <Button
                          size="small"
                          sx={{ p: 0, textTransform: 'none', fontWeight: 700, justifyContent: 'flex-start' }}
                          onClick={() => setGroupModalKey('bedrooms')}
                        >
                          {recon.bedrooms?.photos || '0 Beds'}
                        </Button>
                        <Typography variant="caption" color="text.secondary" display="block">
                          Photo Addendum Labels
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <SeverityChip status={recon.bedrooms?.status} severity={recon.bedrooms?.severity} />
                      </TableCell>
                    </TableRow>

                    {/* Bathrooms */}
                    <TableRow hover>
                      <TableCell sx={{ fontWeight: 700 }}>Bathrooms</TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {recon.bathrooms?.sketch || '—'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {recon.bathrooms?.sketch ? 'Labeled on Sketch' : 'Not Labeled on Sketch'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{recon.bathrooms?.imp || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">Form Finished Area</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{recon.bathrooms?.grid || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">Grid Subject Column</Typography>
                      </TableCell>
                      <TableCell>
                        <Button
                          size="small"
                          sx={{ p: 0, textTransform: 'none', fontWeight: 700, justifyContent: 'flex-start' }}
                          onClick={() => setGroupModalKey('bathrooms')}
                        >
                          {recon.bathrooms?.photos || '0 Bath(s)'}
                        </Button>
                        <Typography variant="caption" color="text.secondary" display="block">
                          Photo Addendum Labels
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <SeverityChip status={recon.bathrooms?.status} severity={recon.bathrooms?.severity} />
                      </TableCell>
                    </TableRow>

                    {/* Total Rooms */}
                    <TableRow hover>
                      <TableCell sx={{ fontWeight: 700 }}>Total Rooms</TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {recon.total_rooms?.sketch || '—'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {recon.total_rooms?.sketch ? 'Living + Bed + Kitchen + Dining' : 'Not Labeled on Sketch'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{recon.total_rooms?.imp || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">Form Finished Area</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{recon.total_rooms?.grid || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">Grid Subject Column</Typography>
                      </TableCell>
                      <TableCell>
                        <Button
                          size="small"
                          sx={{ p: 0, textTransform: 'none', fontWeight: 700, justifyContent: 'flex-start' }}
                          onClick={() => setGroupModalKey('total_rooms')}
                        >
                          {recon.total_rooms?.photos || '0 Rooms'}
                        </Button>
                        <Typography variant="caption" color="text.secondary" display="block">
                          Room Labels (Excl. Exterior & Bsmt)
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <SeverityChip status={recon.total_rooms?.status} severity={recon.total_rooms?.severity} />
                      </TableCell>
                    </TableRow>

                    {/* Basement Rooms Below Grade */}
                    <TableRow hover>
                      <TableCell sx={{ fontWeight: 700 }}>
                        Basement Rooms Below Grade
                        <Typography variant="caption" color="text.secondary" display="block">
                          (rr: Rec • br: Bed • ba: Bath • o: Other)
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">—</Typography>
                        <Typography variant="caption" color="text.secondary">Subgrade / Non-GLA</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {recon.basement?.imp_sqft ? `${recon.basement.imp_sqft}${recon.basement?.imp_fin_sqft ? ` / ${recon.basement.imp_fin_sqft}` : ''}` : '—'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">Basement Area</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={800} color="primary.main">
                          {recon.basement?.grid_summary || 'None'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Rec: {recon.basement?.rr ?? 0} • Bed: {recon.basement?.br ?? 0} • Bath: {recon.basement?.ba ?? 0} • Other: {recon.basement?.other ?? 0}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {recon.basement?.photo_total ?? 0} Photo(s)
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Rec: {recon.basement?.photo_rec ?? 0} • Bed: {recon.basement?.photo_bed ?? 0} • Bath: {recon.basement?.photo_bath ?? 0} • Other: {recon.basement?.photo_other ?? 0}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <SeverityChip status={recon.basement?.status} severity={recon.basement?.severity} />
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>

            {/* Detailed Audit Tabs */}
            <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }}>
              <Tabs value={activeTab} onChange={(_, v) => setActiveTab(v)} variant="scrollable" scrollButtons="auto">
                <Tab
                  icon={<PhotoCameraIcon fontSize="small" />}
                  iconPosition="start"
                  label={`Photo Gallery (${photoSlots.length})`}
                  sx={{ textTransform: 'none', fontWeight: 700 }}
                />
                <Tab
                  icon={<ErrorOutlineIcon fontSize="small" />}
                  iconPosition="start"
                  label={`Missing Labels (${missingLabelSlots.length})`}
                  sx={{ textTransform: 'none', fontWeight: 700 }}
                />
                <Tab
                  icon={<FindInPageIcon fontSize="small" />}
                  iconPosition="start"
                  label={`Blank Pages (${flaggedBlankPages.length} / ${blankPages.length})`}
                  sx={{ textTransform: 'none', fontWeight: 700 }}
                />
              </Tabs>
            </Box>

            {/* Tab 0: Photo Gallery with Quick Group Filters */}
            {activeTab === 0 && (
              <Box>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2, alignItems: 'center' }}>
                  <TextField
                    size="small"
                    placeholder="Search label, slot name, page..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    sx={{ minWidth: 250 }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" />
                        </InputAdornment>
                      ),
                    }}
                  />
                  {['ALL', 'VALID', 'BLURRY', 'MISSING_LABEL', 'MISSING_PHOTO'].map((st) => (
                    <Chip
                      key={st}
                      label={st}
                      size="small"
                      clickable
                      color={statusFilter === st ? 'primary' : 'default'}
                      variant={statusFilter === st ? 'filled' : 'outlined'}
                      onClick={() => setStatusFilter(st)}
                      sx={{ fontWeight: 700 }}
                    />
                  ))}
                </Box>

                <Grid container spacing={1.5}>
                  {filteredPhotos.map((slot) => (
                    <Grid item xs={12} sm={6} md={4} lg={3} key={slot.id}>
                      <Card variant="outlined" sx={{ borderRadius: 2, height: '100%', display: 'flex', flexDirection: 'column' }}>
                        <Box
                          sx={{
                            height: 155,
                            bgcolor: '#0f172a',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                            cursor: slot.image_data_url ? 'pointer' : 'default',
                          }}
                          onClick={() =>
                            slot.image_data_url &&
                            setLightboxImage({
                              src: slot.image_data_url,
                              title: slot.raw_label || slot.slot_name || `Page ${slot.page_number}`,
                              subtitle: `Page ${slot.page_number} • ${slot.status} • Blur ${slot.blur_score}`,
                            })
                          }
                        >
                          {slot.image_data_url ? (
                            <img
                              src={slot.image_data_url}
                              alt={slot.raw_label || slot.slot_name}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <Typography variant="caption" sx={{ color: '#94a3b8' }}>
                              No Embedded Image
                            </Typography>
                          )}
                        </Box>
                        <CardContent sx={{ p: 1.25, flexGrow: 1 }}>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5, gap: 0.5 }}>
                            <Chip
                              size="small"
                              label={slot.status}
                              color={
                                slot.status === 'VALID'
                                  ? 'success'
                                  : slot.status === 'BLURRY'
                                  ? 'warning'
                                  : 'error'
                              }
                              sx={{ fontSize: '0.66rem', fontWeight: 800, height: 20 }}
                            />
                            <Typography variant="caption" color="text.secondary">
                              Page {slot.page_number}
                            </Typography>
                          </Box>
                          <Typography variant="body2" sx={{ fontWeight: 700, fontSize: '0.82rem', mb: 0.25 }}>
                            {slot.raw_label || 'MISSING LABEL'}
                          </Typography>
                          {slot.verification_note && (
                            <Tooltip title={slot.verification_note}>
                              <Typography variant="caption" color="text.secondary" noWrap display="block">
                                {slot.verification_note}
                              </Typography>
                            </Tooltip>
                          )}
                        </CardContent>
                      </Card>
                    </Grid>
                  ))}
                </Grid>
              </Box>
            )}

            {/* Tab 1: Missing Labels */}
            {activeTab === 1 && (
              <Box>
                {missingLabelSlots.length === 0 ? (
                  <Alert severity="success" sx={{ borderRadius: 2 }}>
                    No missing photo labels detected across all scanned slots.
                  </Alert>
                ) : (
                  <Grid container spacing={1.5}>
                    {missingLabelSlots.map((slot) => (
                      <Grid item xs={12} sm={6} md={4} key={slot.id}>
                        <Card variant="outlined" sx={{ borderRadius: 2, borderColor: '#fca5a5' }}>
                          {slot.image_data_url && (
                            <Box
                              sx={{ height: 150, bgcolor: '#0f172a', cursor: 'pointer' }}
                              onClick={() =>
                                setLightboxImage({
                                  src: slot.image_data_url,
                                  title: slot.slot_name || 'Missing Label Photo',
                                  subtitle: `Page ${slot.page_number}`,
                                })
                              }
                            >
                              <img
                                src={slot.image_data_url}
                                alt={slot.slot_name}
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            </Box>
                          )}
                          <CardContent sx={{ p: 1.5 }}>
                            <Chip size="small" color="error" label={slot.status} sx={{ mb: 0.5, fontWeight: 700 }} />
                            <Typography variant="body2" fontWeight={700}>
                              {slot.slot_name || `Photo Slot #${slot.id}`}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              Page {slot.page_number} • {slot.verification_note || 'Missing appraiser text label'}
                            </Typography>
                          </CardContent>
                        </Card>
                      </Grid>
                    ))}
                  </Grid>
                )}
              </Box>
            )}

            {/* Tab 2: Blank Pages (OpenCV) */}
            {activeTab === 2 && (
              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
                  Showing {flaggedBlankPages.length} flagged blank/header-only page(s) out of {blankPages.length} scanned pages.
                </Typography>
                {flaggedBlankPages.length === 0 ? (
                  <Alert severity="success" sx={{ borderRadius: 2 }}>
                    0 blank or header-only blank pages found in this document.
                  </Alert>
                ) : (
                  <Grid container spacing={1.5}>
                    {flaggedBlankPages.map((bp) => (
                      <Grid item xs={12} sm={6} md={4} key={bp.page_number}>
                        <Card variant="outlined" sx={{ borderRadius: 2, borderColor: '#fcd34d' }}>
                          {bp.preview_data_url && (
                            <Box
                              sx={{ height: 180, bgcolor: '#f8fafc', cursor: 'pointer', borderBottom: '1px solid #e2e8f0' }}
                              onClick={() =>
                                setLightboxImage({
                                  src: bp.preview_data_url,
                                  title: `Page ${bp.page_number} — ${bp.classification}`,
                                  subtitle: `Content ${bp.content_pixel_pct}% • Edge ${bp.edge_density_pct}%`,
                                })
                              }
                            >
                              <img
                                src={bp.preview_data_url}
                                alt={`Blank page ${bp.page_number}`}
                                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                              />
                            </Box>
                          )}
                          <CardContent sx={{ p: 1.5 }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                              <Typography variant="subtitle2" fontWeight={800}>
                                Page {bp.page_number}
                              </Typography>
                              <Chip size="small" color="warning" label={bp.classification} sx={{ fontWeight: 700 }} />
                            </Box>
                            <Typography variant="caption" color="text.secondary" display="block">
                              Body Content: {bp.content_pixel_pct}% • Edge Density: {bp.edge_density_pct}% • Laplacian: {bp.laplacian_var}
                            </Typography>
                            {bp.sample_header && (
                              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                                Header: {bp.sample_header}
                              </Typography>
                            )}
                          </CardContent>
                        </Card>
                      </Grid>
                    ))}
                  </Grid>
                )}
              </Box>
            )}
          </>
        )}
      </Paper>

      {/* Group Photos Modal */}
      <Dialog open={Boolean(groupModalKey)} onClose={() => setGroupModalKey(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 800 }}>
          <span>
            {GROUP_LABELS[groupModalKey] || 'Group Photos'} ({groupModalSlots.length})
          </span>
          <IconButton size="small" onClick={() => setGroupModalKey(null)}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {groupModalSlots.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No photos matched this category in the uploaded report.
            </Typography>
          ) : (
            <Grid container spacing={1.5}>
              {groupModalSlots.map((slot) => (
                <Grid item xs={12} sm={6} md={4} key={slot.id}>
                  <Card variant="outlined" sx={{ borderRadius: 2 }}>
                    {slot.image_data_url && (
                      <Box
                        sx={{ height: 145, bgcolor: '#0f172a', cursor: 'pointer' }}
                        onClick={() =>
                          setLightboxImage({
                            src: slot.image_data_url,
                            title: slot.raw_label || slot.slot_name,
                            subtitle: `Page ${slot.page_number} • ${slot.normalized_label}`,
                          })
                        }
                      >
                        <img
                          src={slot.image_data_url}
                          alt={slot.raw_label || slot.slot_name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </Box>
                    )}
                    <CardContent sx={{ p: 1.25 }}>
                      <Typography variant="body2" fontWeight={700}>
                        {slot.raw_label || slot.slot_name || 'Unlabeled'}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Normalized: {slot.normalized_label || 'N/A'} • Page {slot.page_number}
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          )}
        </DialogContent>
      </Dialog>

      {/* Photo Lightbox Modal */}
      <Dialog open={Boolean(lightboxImage)} onClose={() => setLightboxImage(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Box>
            <Typography variant="subtitle1" fontWeight={800}>
              {lightboxImage?.title}
            </Typography>
            {lightboxImage?.subtitle && (
              <Typography variant="caption" color="text.secondary">
                {lightboxImage.subtitle}
              </Typography>
            )}
          </Box>
          <IconButton size="small" onClick={() => setLightboxImage(null)}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ textAlign: 'center', bgcolor: '#0f172a' }}>
          {lightboxImage?.src && (
            <img
              src={lightboxImage.src}
              alt={lightboxImage.title}
              style={{ maxWidth: '100%', maxHeight: '72vh', objectFit: 'contain' }}
            />
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
}
