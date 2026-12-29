/**
 * Backend Google Sheets untuk Absensi BLUD UPTD Puskesmas Sampanahan
 * Cara pakai:
 * 1. Buat Spreadsheet baru -> Extensions -> Apps Script
 * 2. Paste kode ini -> Deploy -> New deployment -> Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 3. Copy Web App URL ke assets/js/config.js (gasWebAppUrl)
 */

const SHEET_ABSEN = 'Absensi_BLUD';
const SHEET_PEGAWAI = 'Master_Pegawai';

function getOrCreateSheet(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, message: 'GAS Absensi BLUD aktif' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    const action = payload.action || 'log_absen';

    if (action === 'log_absen') {
      return handleLogAbsen(payload.data || {});
    }

    if (action === 'sync_pegawai') {
      return handleSyncPegawai(payload.data || []);
    }

    return jsonResponse({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function handleLogAbsen(d) {
  const headers = [
    'id_transaksi', 'tanggal', 'jam', 'id_pegawai', 'nama', 'jabatan',
    'jenis', 'status', 'selisih_menit', 'keterangan',
    'lat', 'lng', 'jarak_meter', 'gps_flag', 'gps_alasan',
    'device_id', 'user_agent', 'recorded_at', 'selfie_base64'
  ];
  const sheet = getOrCreateSheet(SHEET_ABSEN, headers);

  // Cegah duplikasi berdasarkan id_transaksi (kolom A)
  const lastRow = sheet.getLastRow();
  if (lastRow > 1 && d.id_transaksi) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues().flat();
    if (ids.includes(d.id_transaksi)) {
      return jsonResponse({ ok: true, duplicate: true, id_transaksi: d.id_transaksi });
    }
  }

  // Batasi panjang selfie agar tidak melebihi batas sel Google Sheets (50.000 karakter)
  let selfie = d.selfie_base64 || '';
  if (selfie.length > 48000) {
    selfie = '[FOTO_TERLALU_BESAR_TERSIMPAN_DI_FIREBASE]';
  }

  sheet.appendRow([
    d.id_transaksi || '',
    d.tanggal || '',
    d.jam || '',
    d.id_pegawai || '',
    d.nama || '',
    d.jabatan || '',
    d.jenis || '',
    d.status || '',
    d.selisih_menit || 0,
    d.keterangan || '',
    d.lat || '',
    d.lng || '',
    d.jarak_meter !== undefined ? d.jarak_meter : '',
    d.gps_flag || 'Normal',
    d.gps_alasan || '',
    d.device_id || '',
    d.user_agent || '',
    d.recorded_at || new Date().toISOString(),
    selfie
  ]);

  return jsonResponse({ ok: true, id_transaksi: d.id_transaksi });
}

function handleSyncPegawai(list) {
  const headers = ['id', 'nip_nik', 'nama', 'jabatan', 'no_wa', 'status_aktif', 'updated_at'];
  const sheet = getOrCreateSheet(SHEET_PEGAWAI, headers);

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }

  if (Array.isArray(list) && list.length > 0) {
    const rows = list.map((p) => [
      p.id || '',
      p.nip_nik || '',
      p.nama || '',
      p.jabatan || '',
      p.no_wa || '',
      p.status_aktif ? 'Aktif' : 'Nonaktif',
      new Date().toISOString()
    ]);
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }

  return jsonResponse({ ok: true, count: Array.isArray(list) ? list.length : 0 });
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
