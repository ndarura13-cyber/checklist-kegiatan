// =========================================================================
// GOOGLE APPS SCRIPT - BACKEND CHECKLIST KEGIATAN TIM
// =========================================================================
const SHEET_AKTIF = 'Checklist_Aktif';
const SHEET_MASTER = 'Master_Template';
const SHEET_META = 'Pengaturan';
const RESET_PIN = '123456'; // Ganti kata kunci reset di sini sesuai keinginan

function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetAktif = ss.getSheetByName(SHEET_AKTIF);
  const sheetMeta = ss.getSheetByName(SHEET_META);
  
  // Ambil nama kegiatan dari tab Pengaturan (sel B1)
  let namaKegiatan = 'Kajian Rutin Bulanan';
  if (sheetMeta) {
    const val = sheetMeta.getRange('B1').getValue();
    if (val) namaKegiatan = val.toString();
  }

  const rows = sheetAktif.getDataRange().getValues();
  rows.shift(); // Buang header

  const tasks = rows
    .filter(r => r[0] !== '') // Abaikan baris kosong
    .map(r => ({
      id: r[0].toString(),
      fase: r[1].toString(),
      subBagian: r[2].toString(),
      jobdesk: r[3].toString(),
      tipe: r[4].toString(),
      status: r[5].toString(),
      pic: r[6] ? r[6].toString() : ''
    }));

  return jsonResponse({
    status: 'ok',
    namaKegiatan: namaKegiatan,
    tasks: tasks
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.tryLock(10000);

  try {
    const body = JSON.parse(e.postData.contents);
    const action = body.action;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheetAktif = ss.getSheetByName(SHEET_AKTIF);

    // 1. UPDATE STATUS / PIC TUGAS
    if (action === 'updateTask') {
      const data = sheetAktif.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        if (data[i][0].toString() === body.id.toString()) {
          sheetAktif.getRange(i + 1, 6).setValue(body.status);
          sheetAktif.getRange(i + 1, 7).setValue(body.pic);
          break;
        }
      }
      return jsonResponse({ status: 'ok', message: 'Status diperbarui' });
    }

    // 2. TAMBAH TUGAS BARU DI FASE TERTENTU
    if (action === 'addTask') {
      const newId = 'ADD-' + new Date().getTime().toString().slice(-5);
      sheetAktif.appendRow([
        newId,
        body.fase,
        body.subBagian || 'Tugas Tambahan',
        body.jobdesk,
        'Tambahan',
        'Belum',
        ''
      ]);
      return jsonResponse({ status: 'ok', message: 'Tugas ditambahkan', id: newId });
    }

    // 3. UBAH NAMA KEGIATAN
    if (action === 'updateTitle') {
      let sheetMeta = ss.getSheetByName(SHEET_META);
      if (!sheetMeta) {
        sheetMeta = ss.insertSheet(SHEET_META);
        sheetMeta.getRange('A1').setValue('Nama Kegiatan');
      }
      sheetMeta.getRange('B1').setValue(body.namaKegiatan);
      return jsonResponse({ status: 'ok', message: 'Nama kegiatan disimpan' });
    }

    // 4. RESET KEGIATAN BARU (DENGAN KATA KUNCI)
    if (action === 'resetChecklist') {
      if (body.pin !== RESET_PIN) {
        return jsonResponse({ status: 'error', message: 'Kata kunci salah! Reset dibatalkan.' });
      }

      const sheetMaster = ss.getSheetByName(SHEET_MASTER);
      if (!sheetMaster) {
        return jsonResponse({ status: 'error', message: 'Tab Master_Template tidak ditemukan.' });
      }

      const masterValues = sheetMaster.getDataRange().getValues();
      sheetAktif.clearContents();
      sheetAktif.getRange(1, 1, masterValues.length, masterValues[0].length).setValues(masterValues);

      if (body.namaKegiatan && body.namaKegiatan.trim() !== '') {
        let sheetMeta = ss.getSheetByName(SHEET_META);
        if (!sheetMeta) {
          sheetMeta = ss.insertSheet(SHEET_META);
          sheetMeta.getRange('A1').setValue('Nama Kegiatan');
        }
        sheetMeta.getRange('B1').setValue(body.namaKegiatan.trim());
      }

      return jsonResponse({ status: 'ok', message: 'Checklist berhasil di-reset untuk kegiatan baru!' });
    }

    return jsonResponse({ status: 'error', message: 'Aksi tidak dikenali' });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
