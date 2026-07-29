import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cfg = window.SIKEUDES_CONFIG;
const supabase = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

const rupiah = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');

const PAGES = [
  { id: 'dashboard', label: 'Ringkasan' },
  { id: 'transaksi', label: 'Transaksi' },
  { id: 'bukubesar', label: 'Buku Besar' },
  { id: 'investor', label: 'Investor & SHU' },
  { id: 'laporan', label: 'Laporan' },
  { id: 'pengaturan', label: 'Pengaturan' },
];

let state = {
  unitUsaha: [],
  coa: [],
  pengaturan: null,
  txPage: 1,
  txPerPage: 10,
  chart: null,
};

// ---------- NAV ----------
function renderNav() {
  const navLinks = document.getElementById('nav-links');
  const bottomNav = document.getElementById('bottom-nav');
  navLinks.innerHTML = '';
  bottomNav.innerHTML = '';
  PAGES.forEach(p => {
    const a = document.createElement('a');
    a.href = '#' + p.id;
    a.className = 'sidebar-link';
    a.textContent = p.label;
    a.dataset.page = p.id;
    navLinks.appendChild(a);

    const b = document.createElement('a');
    b.href = '#' + p.id;
    b.className = 'text-[11px] text-gray-500 flex flex-col items-center';
    b.textContent = p.label;
    b.dataset.page = p.id;
    bottomNav.appendChild(b);
  });
}

function goTo(pageId) {
  document.querySelectorAll('.page-section').forEach(s => s.classList.add('hidden'));
  document.getElementById('page-' + pageId)?.classList.remove('hidden');
  document.querySelectorAll('#nav-links [data-page]').forEach(el => {
    el.classList.toggle('active', el.dataset.page === pageId);
  });
  document.querySelectorAll('#bottom-nav [data-page]').forEach(el => {
    el.style.color = el.dataset.page === pageId ? 'var(--forest)' : '';
  });
  const loaders = { dashboard: loadDashboard, transaksi: loadTransaksiPage, bukubesar: loadBukuBesar, investor: loadInvestor, laporan: loadLaporan, pengaturan: loadPengaturan };
  loaders[pageId]?.();
}
window.addEventListener('hashchange', () => goTo(location.hash.replace('#', '') || 'dashboard'));

// ---------- AUTH ----------
async function checkSession() {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) showApp(); else showLogin();
}

function showLogin() {
  document.getElementById('view-login').classList.remove('hidden');
  document.getElementById('view-app').classList.add('hidden');
}
async function showApp() {
  document.getElementById('view-login').classList.add('hidden');
  document.getElementById('view-app').classList.remove('hidden');
  renderNav();
  await Promise.all([loadRefData(), loadPengaturanIntoSidebar()]);
  goTo(location.hash.replace('#', '') || 'dashboard');
}

document.getElementById('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  errEl.classList.add('hidden');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) { errEl.textContent = 'Login gagal: ' + error.message; errEl.classList.remove('hidden'); return; }
  showApp();
});
async function doLogout() { await supabase.auth.signOut(); showLogin(); }
document.getElementById('btn-logout-desktop').addEventListener('click', doLogout);
document.getElementById('btn-logout-mobile').addEventListener('click', doLogout);

// ---------- REF DATA ----------
async function loadRefData() {
  const [{ data: units }, { data: coa }] = await Promise.all([
    supabase.from('unit_usaha').select('*').order('nama'),
    supabase.from('coa').select('*').order('kode'),
  ]);
  state.unitUsaha = units || [];
  state.coa = coa || [];

  const unitSel = document.getElementById('tx-unit');
  unitSel.innerHTML = '<option value="">- Unit Usaha -</option>' + state.unitUsaha.map(u => `<option value="${u.id}">${u.nama}</option>`).join('');
  const coaSel = document.getElementById('tx-coa');
  coaSel.innerHTML = state.coa.map(c => `<option value="${c.kode}">${c.kode} - ${c.nama}</option>`).join('');
}

async function loadPengaturanIntoSidebar() {
  const { data } = await supabase.from('pengaturan').select('*').eq('id', 1).single();
  state.pengaturan = data;
  if (data) document.getElementById('sidebar-bumdes-name').textContent = data.nama_bumdes;
}

// ---------- DASHBOARD ----------
async function populateYearSelect(selectEl) {
  const { data } = await supabase.from('transaksi').select('tanggal').order('tanggal', { ascending: true }).limit(1);
  const firstYear = data && data[0] ? new Date(data[0].tanggal).getFullYear() : new Date().getFullYear();
  const thisYear = new Date().getFullYear();
  selectEl.innerHTML = '';
  for (let y = thisYear; y >= firstYear; y--) {
    const opt = document.createElement('option'); opt.value = y; opt.textContent = y;
    selectEl.appendChild(opt);
  }
}

async function loadDashboard() {
  const yearSel = document.getElementById('dash-year');
  if (!yearSel.dataset.loaded) { await populateYearSelect(yearSel); yearSel.dataset.loaded = '1'; }
  const year = yearSel.value || new Date().getFullYear();

  const { data: allTx } = await supabase.from('transaksi').select('jenis,nominal,tanggal,kode_coa');
  const { data: investors } = await supabase.from('investor').select('nominal_modal');

  const totalModal = (investors || []).reduce((s, i) => s + Number(i.nominal_modal), 0);
  const saldoKas = (allTx || []).reduce((s, t) => s + (t.jenis === 'Pemasukan' ? Number(t.nominal) : -Number(t.nominal)), 0);
  const totalAset = saldoKas + totalModal;

  const now = new Date();
  const txThisMonth = (allTx || []).filter(t => {
    const d = new Date(t.tanggal);
    return t.jenis === 'Pemasukan' && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const pendapatanBulanIni = txThisMonth.reduce((s, t) => s + Number(t.nominal), 0);

  const txYear = (allTx || []).filter(t => new Date(t.tanggal).getFullYear() == year);
  const pemasukanYear = txYear.filter(t => t.jenis === 'Pemasukan').reduce((s, t) => s + Number(t.nominal), 0);
  const pengeluaranYear = txYear.filter(t => t.jenis === 'Pengeluaran').reduce((s, t) => s + Number(t.nominal), 0);
  const shu = pemasukanYear - pengeluaranYear;

  document.getElementById('kpi-aset').textContent = rupiah(totalAset);
  document.getElementById('kpi-kas').textContent = rupiah(saldoKas);
  document.getElementById('kpi-pendapatan').textContent = rupiah(pendapatanBulanIni);
  document.getElementById('kpi-shu').textContent = rupiah(shu);

  const monthly = Array.from({ length: 12 }, (_, i) => ({ in: 0, out: 0 }));
  txYear.forEach(t => {
    const m = new Date(t.tanggal).getMonth();
    if (t.jenis === 'Pemasukan') monthly[m].in += Number(t.nominal); else monthly[m].out += Number(t.nominal);
  });
  drawChart(monthly);
  yearSel.onchange = loadDashboard;
}

function drawChart(monthly) {
  const ctx = document.getElementById('chart-trend');
  if (state.chart) state.chart.destroy();
  state.chart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'],
      datasets: [
        { label: 'Pemasukan', data: monthly.map(m => m.in), backgroundColor: '#2F6F4E' },
        { label: 'Pengeluaran', data: monthly.map(m => m.out), backgroundColor: '#B3432B' },
      ],
    },
    options: { responsive: true, scales: { y: { ticks: { callback: v => (v/1000)+'k' } } } },
  });
}

// ---------- TRANSAKSI ----------
document.getElementById('form-transaksi').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { data: { user } } = await supabase.auth.getUser();
  const payload = {
    tanggal: document.getElementById('tx-tanggal').value,
    jenis: document.getElementById('tx-jenis').value,
    unit_usaha_id: document.getElementById('tx-unit').value || null,
    kode_coa: document.getElementById('tx-coa').value,
    nominal: Number(document.getElementById('tx-nominal').value),
    deskripsi: document.getElementById('tx-deskripsi').value,
    created_by: user?.id,
  };
  const { error } = await supabase.from('transaksi').insert(payload);
  if (error) return alert('Gagal menyimpan: ' + error.message);
  e.target.reset();
  loadTransaksiPage();
});

async function loadTransaksiPage() {
  if (!document.getElementById('tx-tanggal').value) document.getElementById('tx-tanggal').value = new Date().toISOString().slice(0,10);
  await renderTransaksiTable();
  ['tx-search','tx-filter-jenis','tx-per-page'].forEach(id => {
    document.getElementById(id).onchange = () => { state.txPage = 1; renderTransaksiTable(); };
  });
  document.getElementById('tx-search').oninput = () => { state.txPage = 1; renderTransaksiTable(); };
  document.getElementById('btn-export-xlsx').onclick = exportTransaksiXlsx;
}

async function renderTransaksiTable() {
  const search = document.getElementById('tx-search').value.trim();
  const jenis = document.getElementById('tx-filter-jenis').value;
  state.txPerPage = Number(document.getElementById('tx-per-page').value);

  let query = supabase.from('transaksi').select('*, coa(nama)', { count: 'exact' }).order('tanggal', { ascending: false });
  if (search) query = query.ilike('deskripsi', `%${search}%`);
  if (jenis) query = query.eq('jenis', jenis);
  const from = (state.txPage - 1) * state.txPerPage;
  query = query.range(from, from + state.txPerPage - 1);

  const { data, count } = await query;
  const tbody = document.getElementById('tx-table-body');
  tbody.innerHTML = (data || []).map(t => `
    <tr>
      <td>${t.tanggal}</td>
      <td><span class="px-2 py-0.5 rounded text-xs ${t.jenis === 'Pemasukan' ? 'badge-in' : 'badge-out'}">${t.jenis}</span></td>
      <td>${t.kode_coa} - ${t.coa?.nama || ''}</td>
      <td>${t.deskripsi || ''}</td>
      <td class="text-right font-mono">${rupiah(t.nominal)}</td>
      <td><button data-id="${t.id}" class="btn-del-tx text-xs text-red-600">Hapus</button></td>
    </tr>`).join('');
  tbody.querySelectorAll('.btn-del-tx').forEach(btn => btn.addEventListener('click', async () => {
    if (!confirm('Hapus transaksi ini?')) return;
    await supabase.from('transaksi').delete().eq('id', btn.dataset.id);
    renderTransaksiTable();
  }));

  const totalPages = Math.max(1, Math.ceil((count || 0) / state.txPerPage));
  document.getElementById('tx-summary').textContent = `${count || 0} transaksi ditemukan`;
  const pag = document.getElementById('tx-pagination');
  pag.innerHTML = '';
  for (let p = 1; p <= totalPages; p++) {
    const btn = document.createElement('button');
    btn.textContent = p;
    btn.className = 'px-2 py-1 rounded ' + (p === state.txPage ? 'bg-gray-800 text-white' : 'border');
    btn.onclick = () => { state.txPage = p; renderTransaksiTable(); };
    pag.appendChild(btn);
  }
}

async function exportTransaksiXlsx() {
  const { data } = await supabase.from('transaksi').select('tanggal,jenis,kode_coa,nominal,deskripsi').order('tanggal');
  const ws = XLSX.utils.json_to_sheet(data || []);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Transaksi');
  XLSX.writeFile(wb, `transaksi-bumdes-${Date.now()}.xlsx`);
}

// ---------- BUKU BESAR ----------
async function loadBukuBesar() {
  const { data } = await supabase.from('v_saldo_coa').select('*').order('kode');
  const grid = document.getElementById('bukubesar-grid');
  grid.innerHTML = (data || []).map(c => `
    <div class="kpi-card">
      <p class="text-xs text-gray-500">${c.kode} · ${c.kategori}</p>
      <p class="font-medium mb-2">${c.nama}</p>
      <div class="grid grid-cols-3 gap-2 text-xs">
        <div><p class="text-gray-500">Debit</p><p class="font-mono badge-in inline-block px-1 rounded">${rupiah(c.total_debit)}</p></div>
        <div><p class="text-gray-500">Kredit</p><p class="font-mono badge-out inline-block px-1 rounded">${rupiah(c.total_kredit)}</p></div>
        <div><p class="text-gray-500">Saldo</p><p class="font-mono font-semibold">${rupiah(c.saldo_akhir)}</p></div>
      </div>
    </div>`).join('');
}

// ---------- INVESTOR ----------
document.getElementById('form-investor').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    nama: document.getElementById('inv-nama').value,
    nominal_modal: Number(document.getElementById('inv-nominal').value),
    tanggal: document.getElementById('inv-tanggal').value || new Date().toISOString().slice(0,10),
  };
  const { error } = await supabase.from('investor').insert(payload);
  if (error) return alert(error.message);
  e.target.reset();
  loadInvestor();
});

async function loadInvestor() {
  const { data: investors } = await supabase.from('investor').select('*').order('created_at');
  const { data: allTx } = await supabase.from('transaksi').select('jenis,nominal,tanggal');
  const year = new Date().getFullYear();
  const shuTahunIni = (allTx || []).filter(t => new Date(t.tanggal).getFullYear() === year)
    .reduce((s, t) => s + (t.jenis === 'Pemasukan' ? Number(t.nominal) : -Number(t.nominal)), 0);
  const totalModal = (investors || []).reduce((s, i) => s + Number(i.nominal_modal), 0) || 1;

  const list = document.getElementById('investor-list');
  list.innerHTML = (investors || []).map(inv => {
    const pct = (inv.nominal_modal / totalModal) * 100;
    const proyeksi = shuTahunIni > 0 ? (inv.nominal_modal / totalModal) * shuTahunIni : 0;
    return `
    <div class="kpi-card">
      <div class="flex justify-between items-center mb-2">
        <div>
          <p class="font-medium">${inv.nama}</p>
          <p class="text-xs text-gray-500">Modal: ${rupiah(inv.nominal_modal)} · ${pct.toFixed(1)}% kepemilikan</p>
        </div>
        <div class="text-right">
          <p class="text-xs text-gray-500">Proyeksi SHU ${year}</p>
          <p class="font-mono font-semibold" style="color:var(--gold)">${rupiah(proyeksi)}</p>
        </div>
      </div>
      <div class="w-full bg-gray-100 rounded-full h-2"><div class="h-2 rounded-full" style="width:${pct}%;background:var(--forest)"></div></div>
      <button data-id="${inv.id}" class="btn-del-inv text-xs text-red-600 mt-2">Hapus</button>
    </div>`;
  }).join('');
  list.querySelectorAll('.btn-del-inv').forEach(btn => btn.addEventListener('click', async () => {
    if (!confirm('Hapus investor ini?')) return;
    await supabase.from('investor').delete().eq('id', btn.dataset.id);
    loadInvestor();
  }));
}

// ---------- LAPORAN ----------
async function loadLaporan() {
  const yearSel = document.getElementById('laporan-year');
  if (!yearSel.dataset.loaded) { await populateYearSelect(yearSel); yearSel.dataset.loaded = '1'; }
  yearSel.onchange = renderLaporan;
  document.getElementById('btn-print-laporan').onclick = () => window.print();
  await renderLaporan();
}

async function renderLaporan() {
  const year = document.getElementById('laporan-year').value || new Date().getFullYear();
  const { data: tx } = await supabase.from('transaksi').select('jenis,nominal,kode_coa,tanggal');
  const { data: investors } = await supabase.from('investor').select('nominal_modal');
  const p = state.pengaturan || {};

  const txYear = (tx || []).filter(t => new Date(t.tanggal).getFullYear() == year);
  const byCoa = code => txYear.filter(t => t.kode_coa === code).reduce((s,t) => s + Number(t.nominal), 0);
  const pendapatanUsaha = byCoa('401');
  const pendapatanNonOp = byCoa('402');
  const bebanGaji = byCoa('501');
  const bebanOperasional = byCoa('502');
  const pph = byCoa('503');
  const kontribusiPAD = byCoa('504');
  const totalPendapatan = pendapatanUsaha + pendapatanNonOp;
  const totalBeban = bebanGaji + bebanOperasional + pph + kontribusiPAD;
  const labaBersih = totalPendapatan - totalBeban;

  const saldoKas = (tx || []).reduce((s, t) => s + (t.jenis === 'Pemasukan' ? Number(t.nominal) : -Number(t.nominal)), 0);
  const totalModal = (investors || []).reduce((s, i) => s + Number(i.nominal_modal), 0);

  const qrId = `SIKEUDES-${p.nama_bumdes || 'BUMDES'}-${year}-${Date.now()}`.replace(/\s+/g,'-');
  const target = document.getElementById('laporan-print');
  target.innerHTML = `
    <div class="text-center border-b pb-4 mb-4" style="border-color:var(--line)">
      ${p.logo_base64 ? `<img src="${p.logo_base64}" class="h-14 mx-auto mb-2" />` : ''}
      <p class="font-display text-lg" style="color:var(--forest)">${(p.nama_bumdes || 'BUMDES').toUpperCase()}</p>
      <p class="text-xs text-gray-500">${p.alamat || ''} ${p.desa ? '· Desa ' + p.desa : ''} ${p.kecamatan ? '· Kec. ' + p.kecamatan : ''}</p>
      <p class="text-sm font-medium mt-2">Laporan Keuangan Periode 1 Januari ${year} - 31 Desember ${year}</p>
    </div>

    <div>
      <p class="font-medium mb-2">Laporan Laba Rugi</p>
      <table class="w-full text-sm">
        <tr><td class="py-1">Pendapatan Usaha Unit</td><td class="text-right font-mono">${rupiah(pendapatanUsaha)}</td></tr>
        <tr><td class="py-1">Pendapatan Non-Operasional</td><td class="text-right font-mono">${rupiah(pendapatanNonOp)}</td></tr>
        <tr class="border-t" style="border-color:var(--line)"><td class="py-1 font-medium">Total Pendapatan</td><td class="text-right font-mono font-medium">${rupiah(totalPendapatan)}</td></tr>
        <tr><td class="py-1">Beban Gaji &amp; Honor Pegawai</td><td class="text-right font-mono">(${rupiah(bebanGaji)})</td></tr>
        <tr><td class="py-1">Beban Operasional &amp; ATK</td><td class="text-right font-mono">(${rupiah(bebanOperasional)})</td></tr>
        <tr><td class="py-1">Kontribusi PAD Desa</td><td class="text-right font-mono">(${rupiah(kontribusiPAD)})</td></tr>
        <tr><td class="py-1">Pajak Penghasilan (PPh)</td><td class="text-right font-mono">(${rupiah(pph)})</td></tr>
        <tr class="border-t-2" style="border-color:var(--ink)"><td class="py-1 font-semibold">Laba Bersih / SHU</td><td class="text-right font-mono font-semibold">${rupiah(labaBersih)}</td></tr>
      </table>
    </div>

    <div>
      <p class="font-medium mb-2 mt-4">Laporan Posisi Keuangan (Neraca) - Per 31 Desember ${year}</p>
      <div class="grid grid-cols-2 gap-6 text-sm">
        <div>
          <p class="text-xs text-gray-500 mb-1">ASET</p>
          <div class="flex justify-between"><span>Kas &amp; Setara Kas</span><span class="font-mono">${rupiah(saldoKas)}</span></div>
          <div class="flex justify-between border-t mt-1 pt-1 font-medium" style="border-color:var(--line)"><span>Total Aset</span><span class="font-mono">${rupiah(saldoKas)}</span></div>
        </div>
        <div>
          <p class="text-xs text-gray-500 mb-1">KEWAJIBAN &amp; EKUITAS</p>
          <div class="flex justify-between"><span>Modal Penyertaan Desa/Investor</span><span class="font-mono">${rupiah(totalModal)}</span></div>
          <div class="flex justify-between"><span>Laba Ditahan (SHU periode ini)</span><span class="font-mono">${rupiah(labaBersih)}</span></div>
          <div class="flex justify-between border-t mt-1 pt-1 font-medium" style="border-color:var(--line)"><span>Total Kewajiban &amp; Ekuitas</span><span class="font-mono">${rupiah(totalModal + labaBersih)}</span></div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-5 gap-2 text-center text-xs mt-8 pt-6 border-t" style="border-color:var(--line)">
      ${['Sekretaris (Penyusun)','Direktur BUMDes','Ketua Pengawas','Kepala Desa','Camat'].map((label, i) => {
        const names = [p.nama_sekretaris, p.nama_direktur, p.nama_ketua_pengawas, p.nama_kepala_desa, p.nama_camat];
        return `<div><p class="text-gray-500 mb-8">${label}</p><p class="font-medium border-t pt-1" style="border-color:var(--line)">${names[i] || '(...................)'}</p></div>`;
      }).join('')}
    </div>

    <div class="flex justify-end mt-4">
      <div class="text-center">
        <canvas id="qr-canvas" width="80" height="80"></canvas>
        <p class="text-[10px] text-gray-400 mt-1">Validasi Dokumen</p>
      </div>
    </div>
  `;
  const qrCanvas = document.getElementById('qr-canvas');
  if (qrCanvas && window.QRCode) QRCode.toCanvas(qrCanvas, qrId, { width: 80, margin: 0 });
}

// ---------- PENGATURAN ----------
async function loadPengaturan() {
  const { data } = await supabase.from('pengaturan').select('*').eq('id', 1).single();
  state.pengaturan = data;
  if (data) {
    document.getElementById('set-nama').value = data.nama_bumdes || '';
    document.getElementById('set-alamat').value = data.alamat || '';
    document.getElementById('set-desa').value = data.desa || '';
    document.getElementById('set-kecamatan').value = data.kecamatan || '';
    document.getElementById('set-sekretaris').value = data.nama_sekretaris || '';
    document.getElementById('set-direktur').value = data.nama_direktur || '';
    document.getElementById('set-pengawas').value = data.nama_ketua_pengawas || '';
    document.getElementById('set-kades').value = data.nama_kepala_desa || '';
    document.getElementById('set-camat').value = data.nama_camat || '';
  }
  await renderUnitList();
}

let pendingLogoBase64 = null;
document.getElementById('set-logo').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 500 * 1024) { alert('Ukuran logo maksimal 500KB'); e.target.value = ''; return; }
  const reader = new FileReader();
  reader.onload = () => { pendingLogoBase64 = reader.result; };
  reader.readAsDataURL(file);
});

document.getElementById('form-pengaturan').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    id: 1,
    nama_bumdes: document.getElementById('set-nama').value,
    alamat: document.getElementById('set-alamat').value,
    desa: document.getElementById('set-desa').value,
    kecamatan: document.getElementById('set-kecamatan').value,
    nama_sekretaris: document.getElementById('set-sekretaris').value,
    nama_direktur: document.getElementById('set-direktur').value,
    nama_ketua_pengawas: document.getElementById('set-pengawas').value,
    nama_kepala_desa: document.getElementById('set-kades').value,
    nama_camat: document.getElementById('set-camat').value,
    updated_at: new Date().toISOString(),
  };
  if (pendingLogoBase64) payload.logo_base64 = pendingLogoBase64;
  const { error } = await supabase.from('pengaturan').upsert(payload);
  if (error) return alert(error.message);
  alert('Pengaturan disimpan');
  loadPengaturanIntoSidebar();
});

document.getElementById('form-unit').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nama = document.getElementById('unit-nama').value.trim();
  if (!nama) return;
  await supabase.from('unit_usaha').insert({ nama });
  e.target.reset();
  await loadRefData();
  renderUnitList();
});

async function renderUnitList() {
  const list = document.getElementById('unit-list');
  list.innerHTML = state.unitUsaha.map(u => `
    <div class="flex justify-between items-center text-sm border-b py-1.5" style="border-color:var(--line)">
      <span>${u.nama}</span>
      <button data-id="${u.id}" class="btn-del-unit text-xs text-red-600">Hapus</button>
    </div>`).join('');
  list.querySelectorAll('.btn-del-unit').forEach(btn => btn.addEventListener('click', async () => {
    if (!confirm('Hapus unit usaha ini?')) return;
    await supabase.from('unit_usaha').delete().eq('id', btn.dataset.id);
    await loadRefData();
    renderUnitList();
  }));
}

document.getElementById('form-password').addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = document.getElementById('new-password').value;
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return alert(error.message);
  alert('Kata sandi berhasil diubah');
  e.target.reset();
});

// ---------- BOOT ----------
checkSession();
