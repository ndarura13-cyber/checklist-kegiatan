// =========================================================================
// KONFIGURASI URL GOOGLE APPS SCRIPT
// Ganti teks di bawah ini dengan Web App URL dari hasil Deploy Apps Script Anda
// =========================================================================
const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbw_jHytOeTffg5REaM6voJVw74bRYoj_UpBJS_fJGhXal4DUuv-p3szEFJn0jEsrFrw/exec';

// STATE APLIKASI
let allTasks = [];
let activeFase = 'ALL';
let isModeRutin = true;        // Default: Acara Rutin
let statusFilter = 'ALL';      // 'ALL' | 'BELUM' | 'SELESAI'
let pendingTaskAction = null;  // Menyimpan aksi tugas tertunda saat pop-up nama muncul

// DOM ELEMENTS
const inputNamaKegiatan = document.getElementById('inputNamaKegiatan');
const btnSaveTitle = document.getElementById('btnSaveTitle');
const inputNamaPetugas = document.getElementById('inputNamaPetugas');
const toggleModeRutin = document.getElementById('toggleModeRutin');
const labelAcaraBesar = document.getElementById('labelAcaraBesar');
const labelAcaraRutin = document.getElementById('labelAcaraRutin');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const taskListContainer = document.getElementById('taskListContainer');
const syncIndicator = document.getElementById('syncIndicator');
const btnRefresh = document.getElementById('btnRefresh');
const iconRefresh = document.getElementById('iconRefresh');
const btnExportPdf = document.getElementById('btnExportPdf');

// INISIALISASI AWAL
document.addEventListener('DOMContentLoaded', () => {
  // Set default toggle Acara Rutin
  toggleModeRutin.checked = true;
  updateModeLabels();

  // Muat nama petugas dari localStorage HP
  const savedPic = localStorage.getItem('checklist_pic_name');
  if (savedPic) {
    inputNamaPetugas.value = savedPic;
  }

  inputNamaPetugas.addEventListener('input', () => {
    localStorage.setItem('checklist_pic_name', inputNamaPetugas.value.trim());
  });

  // Event Filter Fase
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeFase = btn.dataset.fase;
      renderTasks();
    });
  });

  // Event Filter Status (Semua / Belum / Selesai)
  document.querySelectorAll('.pill-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      statusFilter = btn.dataset.statusFilter;
      renderTasks();
    });
  });

  // Event Toggle Mode Rutin vs Besar
  toggleModeRutin.addEventListener('change', () => {
    isModeRutin = toggleModeRutin.checked;
    updateModeLabels();
    renderTasks();
  });

  // Event Simpan Judul Kegiatan
  btnSaveTitle.addEventListener('click', saveEventTitle);

  // Event Refresh & Export PDF
  btnRefresh.addEventListener('click', () => fetchTasks(true));
  btnExportPdf.addEventListener('click', prepareAndPrintPdf);

  // Event Modal Tambah Tugas (Satu tombol di atas)
  document.getElementById('btnOpenAddGlobal').addEventListener('click', () => openAddModal('1. Pra-Acara'));
  document.getElementById('formAddTask').addEventListener('submit', handleAddTask);

  // Event Modal Reset
  document.getElementById('btnOpenReset').addEventListener('click', () => {
    document.getElementById('modalReset').classList.remove('hidden');
  });
  document.getElementById('formReset').addEventListener('submit', handleResetChecklist);

  // Event Modal Identitas Petugas (Pengganti prompt standar browser)
  document.getElementById('formPicPrompt').addEventListener('submit', handlePicPromptSubmit);

  // Tutup Modal
  document.querySelectorAll('.btn-close-modal').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetModal = btn.dataset.close;
      document.getElementById(targetModal).classList.add('hidden');
      if (targetModal === 'modalPicPrompt') {
        pendingTaskAction = null;
      }
    });
  });

  // Muat data pertama kali
  fetchTasks(false);
});

function updateModeLabels() {
  if (isModeRutin) {
    labelAcaraRutin.classList.add('active-mode');
    labelAcaraBesar.classList.remove('active-mode');
  } else {
    labelAcaraBesar.classList.add('active-mode');
    labelAcaraRutin.classList.remove('active-mode');
  }
}

// AMBIL DATA DARI GOOGLE SHEETS
async function fetchTasks(showManualToast = false) {
  setSyncState(true);
  try {
    const res = await fetch(SCRIPT_URL);
    const data = await res.json();
    if (data.status === 'ok') {
      allTasks = data.tasks;
      inputNamaKegiatan.value = data.namaKegiatan || 'Kajian Rutin Bulanan';
      renderTasks();
      if (showManualToast) showToast('Data terbaru berhasil dimuat');
    }
  } catch (err) {
    console.error(err);
    showToast('Gagal terhubung ke Google Sheets');
  } finally {
    setSyncState(false);
  }
}

// RENDER TAMPILAN KARTU & PROGRESS BAR
function renderTasks() {
  // Filter tugas aktif berdasarkan Mode (Rutin vs Besar)
  const relevantTasks = allTasks.filter(t => {
    if (isModeRutin && t.tipe.toLowerCase() === 'non-rutin') return false;
    return true;
  });

  // Hitung Progres
  const totalCount = relevantTasks.length;
  const doneCount = relevantTasks.filter(t => t.status === 'Selesai').length;
  const percent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  progressFill.style.width = `${percent}%`;
  progressText.textContent = `${doneCount} / ${totalCount} SELESAI (${percent}%)`;

  // Filter berdasarkan tab fase & filter status (ALL / BELUM / SELESAI)
  const displayedTasks = relevantTasks.filter(t => {
    if (activeFase !== 'ALL' && t.fase !== activeFase) return false;
    if (statusFilter === 'BELUM' && t.status === 'Selesai') return false;
    if (statusFilter === 'SELESAI' && t.status !== 'Selesai') return false;
    return true;
  });

  taskListContainer.innerHTML = '';

  const fases = ['1. Pra-Acara', '2. Acara', '3. Pasca-Acara'];
  const fasesToRender = activeFase === 'ALL' ? fases : [activeFase];

  fasesToRender.forEach(faseName => {
    const tasksInFase = displayedTasks.filter(t => t.fase === faseName);

    const groupDiv = document.createElement('div');
    groupDiv.className = 'fase-group';

    // Header Fase Bersih
    const headerDiv = document.createElement('div');
    headerDiv.className = 'fase-group-header';
    headerDiv.innerHTML = `<h2>${faseName.toUpperCase()}</h2>`;
    groupDiv.appendChild(headerDiv);

    if (tasksInFase.length === 0) {
      const emptyP = document.createElement('p');
      emptyP.style.fontSize = '0.8rem';
      emptyP.style.color = '#6E665F';
      emptyP.style.padding = '6px 4px';
      emptyP.textContent = 'Tidak ada tugas pada filter ini.';
      groupDiv.appendChild(emptyP);
    } else {
      // Kelompokkan per Sub-Bagian
      const subBagians = [...new Set(tasksInFase.map(t => t.subBagian))];
      subBagians.forEach(sub => {
        const subTitle = document.createElement('div');
        subTitle.className = 'sub-bagian-title';
        subTitle.textContent = sub;
        groupDiv.appendChild(subTitle);

        tasksInFase
          .filter(t => t.subBagian === sub)
          .forEach(task => {
            groupDiv.appendChild(createTaskCard(task));
          });
      });
    }

    taskListContainer.appendChild(groupDiv);
  });
}

// BUAT ELEMEN KARTU TUGAS
function createTaskCard(task) {
  const card = document.createElement('div');
  card.className = 'task-card';
  if (task.status === 'Proses') card.classList.add('status-proses');
  if (task.status === 'Selesai') card.classList.add('status-selesai');

  // Badges
  let badgesHtml = '';
  if (!task.pic && task.status === 'Belum') {
    badgesHtml += `<span class="badge badge-nopic"><i class="fa-solid fa-circle-exclamation"></i> BELUM ADA PIC</span>`;
  }
  if (task.tipe.toLowerCase() === 'opsional') {
    badgesHtml += `<span class="badge badge-opsional">OPSIONAL</span>`;
  }
  if (task.tipe.toLowerCase() === 'non-rutin') {
    badgesHtml += `<span class="badge badge-nonrutin">NON-RUTIN</span>`;
  }
  if (task.tipe.toLowerCase() === 'tambahan') {
    badgesHtml += `<span class="badge badge-tambahan">TAMBAHAN</span>`;
  }

  // Info PIC
  const picInfoHtml = task.pic
    ? `<div class="task-pic-text"><i class="fa-solid fa-user-check"></i> PIC: ${escapeHtml(task.pic)}</div>`
    : '';

  // Tombol Aksi sesuai status
  let actionHtml = '';
  if (task.status === 'Belum') {
    actionHtml = `
      <button type="button" class="btn-soft btn-apricot" onclick="changeTaskStatus('${task.id}', 'Proses')">
        <i class="fa-solid fa-hand-pointer"></i> AMBIL
      </button>
    `;
  } else if (task.status === 'Proses') {
    actionHtml = `
      <button type="button" class="btn-soft btn-ochre" onclick="changeTaskStatus('${task.id}', 'Selesai')">
        <i class="fa-solid fa-check"></i> SELESAIKAN
      </button>
      <button type="button" class="btn-undo" onclick="changeTaskStatus('${task.id}', 'Belum')">
        <i class="fa-solid fa-rotate-left"></i> BATAL
      </button>
    `;
  } else {
    actionHtml = `
      <span class="btn-soft btn-surface" style="cursor:default; box-shadow:none;">
        <i class="fa-solid fa-circle-check"></i> SELESAI
      </span>
      <button type="button" class="btn-undo" onclick="changeTaskStatus('${task.id}', 'Belum')">
        <i class="fa-solid fa-rotate-left"></i> ULANG
      </button>
    `;
  }

  card.innerHTML = `
    <div class="task-info">
      <div class="badge-row">${badgesHtml}</div>
      <div class="task-title">${escapeHtml(task.jobdesk)}</div>
      ${picInfoHtml}
    </div>
    <div class="task-actions">
      ${actionHtml}
    </div>
  `;

  return card;
}

// UBAH STATUS TUGAS (AMBIL / SELESAI / BATAL)
async function changeTaskStatus(taskId, newStatus) {
  let picName = inputNamaPetugas.value.trim();

  // Jika nama petugas belum diisi, buka pop-up custom Soft Brutalism
  if (newStatus !== 'Belum' && !picName) {
    pendingTaskAction = { taskId, newStatus };
    const modalInput = document.getElementById('inputModalPicName');
    modalInput.value = '';
    document.getElementById('modalPicPrompt').classList.remove('hidden');
    setTimeout(() => modalInput.focus(), 80);
    return;
  }

  const finalPic = newStatus === 'Belum' ? '' : picName;

  // Optimistic UI update
  const target = allTasks.find(t => t.id === taskId);
  if (target) {
    target.status = newStatus;
    target.pic = finalPic;
    renderTasks();
  }

  setSyncState(true);
  try {
    await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'updateTask',
        id: taskId,
        status: newStatus,
        pic: finalPic
      })
    });
    showToast(`Status diperbarui: ${newStatus}`);
  } catch (err) {
    console.error(err);
    showToast('Gagal menyimpan perubahan ke server');
  } finally {
    setSyncState(false);
  }
}

// SUBMIT MODAL IDENTITAS PETUGAS & LANJUTKAN AKSI TERTUNDA
function handlePicPromptSubmit(e) {
  e.preventDefault();
  const modalInput = document.getElementById('inputModalPicName');
  const enteredName = modalInput.value.trim();
  if (!enteredName) return;

  inputNamaPetugas.value = enteredName;
  localStorage.setItem('checklist_pic_name', enteredName);
  document.getElementById('modalPicPrompt').classList.add('hidden');

  if (pendingTaskAction) {
    const { taskId, newStatus } = pendingTaskAction;
    pendingTaskAction = null;
    changeTaskStatus(taskId, newStatus);
  }
}

// BUKA MODAL TAMBAH TUGAS
function openAddModal(defaultFase) {
  document.getElementById('selectFaseBaru').value = defaultFase;
  document.getElementById('inputJobdeskBaru').value = '';
  document.getElementById('modalAdd').classList.remove('hidden');
}

// SIMPAN TUGAS BARU
async function handleAddTask(e) {
  e.preventDefault();
  const btn = document.getElementById('btnSubmitAdd');
  btn.disabled = true;

  const payload = {
    action: 'addTask',
    fase: document.getElementById('selectFaseBaru').value,
    subBagian: document.getElementById('inputSubBagianBaru').value.trim(),
    jobdesk: document.getElementById('inputJobdeskBaru').value.trim()
  };

  try {
    const res = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (result.status === 'ok') {
      document.getElementById('modalAdd').classList.add('hidden');
      showToast('Tugas baru berhasil ditambahkan');
      await fetchTasks(false);
    }
  } catch (err) {
    console.error(err);
    showToast('Gagal menambah tugas baru');
  } finally {
    btn.disabled = false;
  }
}

// SIMPAN PERUBAHAN JUDUL KEGIATAN
async function saveEventTitle() {
  const newTitle = inputNamaKegiatan.value.trim();
  if (!newTitle) return;

  setSyncState(true);
  try {
    await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'updateTitle',
        namaKegiatan: newTitle
      })
    });
    showToast('Nama kegiatan berhasil disimpan');
  } catch (err) {
    console.error(err);
    showToast('Gagal menyimpan nama kegiatan');
  } finally {
    setSyncState(false);
  }
}

// RESET CHECKLIST DENGAN KATA KUNCI
async function handleResetChecklist(e) {
  e.preventDefault();
  const btn = document.getElementById('btnSubmitReset');
  const pin = document.getElementById('inputResetPin').value.trim();
  const namaBaru = document.getElementById('inputNamaKegiatanBaru').value.trim();

  btn.disabled = true;
  try {
    const res = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'resetChecklist',
        pin: pin,
        namaKegiatan: namaBaru
      })
    });
    const result = await res.json();
    if (result.status === 'ok') {
      document.getElementById('modalReset').classList.add('hidden');
      document.getElementById('inputResetPin').value = '';
      document.getElementById('inputNamaKegiatanBaru').value = '';
      showToast(result.message);
      await fetchTasks(false);
    } else {
      showToast(result.message);
    }
  } catch (err) {
    console.error(err);
    showToast('Terjadi kesalahan saat reset');
  } finally {
    btn.disabled = false;
  }
}

// SIAPKAN DOKUMEN & EXPORT PDF
function prepareAndPrintPdf() {
  const relevantTasks = allTasks.filter(t => {
    if (isModeRutin && t.tipe.toLowerCase() === 'non-rutin') return false;
    return true;
  });

  const totalCount = relevantTasks.length;
  const doneCount = relevantTasks.filter(t => t.status === 'Selesai').length;
  const notDoneCount = totalCount - doneCount;
  const percent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const todayStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const modeStr = isModeRutin ? 'Acara Rutin' : 'Acara Besar';

  document.getElementById('pdfMetaInfo').textContent =
    `Nama Kegiatan: ${inputNamaKegiatan.value} | Tanggal Cetak: ${todayStr} | Mode: ${modeStr}`;

  document.getElementById('pdfTotalTugas').textContent = totalCount;
  document.getElementById('pdfTotalSelesai').textContent = `${doneCount} (${percent}%)`;
  document.getElementById('pdfTotalBelum').textContent = notDoneCount;

  const picName = inputNamaPetugas.value.trim();
  document.getElementById('pdfSignName').textContent = picName
    ? `( ${picName} )`
    : '( _______________________ )';

  const container = document.getElementById('pdfTablesContainer');
  container.innerHTML = '';

  const fases = ['1. Pra-Acara', '2. Acara', '3. Pasca-Acara'];
  let rowNumber = 1;

  fases.forEach(faseName => {
    const items = relevantTasks.filter(t => t.fase === faseName);
    if (items.length === 0) return;

    const block = document.createElement('div');
    block.className = 'pdf-fase-block';

    let rowsHtml = '';
    items.forEach(item => {
      const statusLabel = item.status === 'Selesai'
        ? 'SELESAI'
        : (item.status === 'Proses' ? 'PROSES' : 'BELUM');
      rowsHtml += `
        <tr>
          <td style="width:36px; text-align:center;">${rowNumber++}</td>
          <td>${escapeHtml(item.jobdesk)} <small>(${escapeHtml(item.subBagian)})</small></td>
          <td style="width:95px; font-weight:700;">${statusLabel}</td>
          <td style="width:110px;">${item.pic ? escapeHtml(item.pic) : '-'}</td>
        </tr>
      `;
    });

    block.innerHTML = `
      <div class="pdf-fase-title">${faseName.toUpperCase()}</div>
      <table class="pdf-table">
        <thead>
          <tr>
            <th style="width:36px; text-align:center;">No</th>
            <th>Jobdesk</th>
            <th style="width:95px;">Status</th>
            <th style="width:110px;">PIC</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
    container.appendChild(block);
  });

  window.print();
}

// HELPER UI
function setSyncState(isLoading) {
  if (isLoading) {
    syncIndicator.classList.remove('ready');
    syncIndicator.innerHTML = `<i class="fa-solid fa-rotate fa-spin"></i> MENYINKRONKAN...`;
    iconRefresh.classList.add('fa-spin');
  } else {
    syncIndicator.classList.add('ready');
    syncIndicator.innerHTML = `<i class="fa-solid fa-circle-check"></i> TERHUBUNG`;
    iconRefresh.classList.remove('fa-spin');
  }
}

function showToast(msg) {
  const toast = document.getElementById('toastBox');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  setTimeout(() => {
    toast.classList.add('hidden');
  }, 2600);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
