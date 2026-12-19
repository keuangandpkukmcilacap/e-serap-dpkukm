/* E-SERAP — klien SPA ringan. Logika bisnis ada di server; klien hanya menampilkan. */
(() => {
  'use strict';

  const TOKEN_KEY = 'eserap_token';
  const CACHE_TTL = 30 * 1000;          // data basi > 30 dtk disegarkan di latar
  const memoriData = new Map();         // cache SWR per aksi+payload
  const sedangJalan = new Map();        // dedupe permintaan in-flight
  const $ = (id) => document.getElementById(id);
  const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  const persen = (n) => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const BULAN = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];

  let sesi = { token: sessionStorage.getItem(TOKEN_KEY) || '', user: null, menu: [] };
  let versiHalaman = 0;

  /* ---------- Klien API: POST text/plain (tanpa preflight CORS) ---------- */
  async function panggil(action, payload = {}) {
    const res = await fetch(CONFIG.GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token: sesi.token, payload })
    });
    const json = await res.json();
    if (!json.ok) {
      if (json.error && json.error.code === 'UNAUTH') keluar(true);
      const err = new Error(json.error ? json.error.message : 'Gagal memproses permintaan.');
      err.code = json.error && json.error.code;
      err.fields = json.error && json.error.fields;
      throw err;
    }
    return json.data;
  }

  /* Baca dengan SWR: tampilkan cache seketika, segarkan di latar bila basi. */
  function baca(action, payload = {}, { fresh = false } = {}) {
    const kunci = action + '|' + JSON.stringify(payload);
    const hit = memoriData.get(kunci);
    if (hit && !fresh) {
      if (Date.now() - hit.t > CACHE_TTL) ambilUlang(kunci, action, payload);
      return Promise.resolve(hit.data);
    }
    return ambilUlang(kunci, action, payload);
  }
  function ambilUlang(kunci, action, payload) {
    if (sedangJalan.has(kunci)) return sedangJalan.get(kunci);
    const p = panggil(action, payload)
      .then(data => { memoriData.set(kunci, { t: Date.now(), data }); return data; })
      .finally(() => sedangJalan.delete(kunci));
    sedangJalan.set(kunci, p);
    return p;
  }
  /* Setelah tulis, hapus cache baca agar layar langsung terbarui. */
  function bersihkanCache() { memoriData.clear(); }

  /* ---------- Util UI ---------- */
  function toast(pesan) {
    const t = $('toast');
    t.textContent = pesan;
    t.classList.remove('hidden');
    clearTimeout(toast._h);
    toast._h = setTimeout(() => t.classList.add('hidden'), 2600);
  }
  function lampuChip(warna) {
    const label = { hijau: 'Hijau', kuning: 'Kuning', merah: 'Merah', abu: 'Belum ada target' }[warna] || '-';
    const kelas = { hijau: 'chip-hijau', kuning: 'chip-kuning', merah: 'chip-merah', abu: 'chip-abu' }[warna] || 'chip-abu';
    return `<span class="chip ${kelas}"><span class="lampu lampu-${warna}"></span>${label}</span>`;
  }
  function setGalatLogin(msg) {
    const g = $('login-galat');
    g.textContent = msg || '';
    g.classList.toggle('hidden', !msg);
  }

  /* ---------- Login & keluar ---------- */
  function tampilkanLogin() {
    $('app').classList.add('hidden');
    $('layar-login').classList.remove('hidden');
  }
  function tampilkanApp() {
    $('layar-login').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('profil-nama').textContent = sesi.user.nama || sesi.user.username;
    $('profil-peran').textContent = sesi.user.peran.replace(/_/g, ' ');
    $('avatar').textContent = (sesi.user.nama || sesi.user.username).trim().charAt(0).toUpperCase();
    $('menu').innerHTML = sesi.menu.map(m =>
      `<button class="menu-item" type="button" data-hal="${esc(m.id)}">${esc(m.nama)}<span aria-hidden="true">&#8250;</span></button>`
    ).join('');
  }
  function keluar(paksa) {
    sessionStorage.removeItem(TOKEN_KEY);
    sesi = { token: '', user: null, menu: [] };
    bersihkanCache();
    tutupDrawer();
    tampilkanLogin();
    if (paksa) setGalatLogin('Sesi berakhir. Silakan masuk kembali.');
  }

  $('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    setGalatLogin('');
    const user = $('in-user').value.trim();
    const pin = $('in-pin').value;
    if (!user || !pin) return setGalatLogin('Username dan PIN wajib diisi.');
    const btn = e.submitter || e.target.querySelector('button');
    btn.disabled = true;
    try {
      const data = await panggil('auth.login', { username: user, pin });
      sesi.token = data.token;
      sessionStorage.setItem(TOKEN_KEY, data.token);
      $('in-pin').value = '';
      await muatAwal();
    } catch (err) {
      setGalatLogin(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  $('btn-keluar').addEventListener('click', () => keluar(false));

  /* Boot: satu panggilan untuk profil + menu. */
  async function muatAwal() {
    const data = await baca('auth.boot');
    sesi.user = data.user;
    sesi.menu = data.menu;
    $('label-tahun').textContent = 'E-SERAP DPKUKM • TA ' + data.tahun;
    tampilkanApp();
    navigasi(location.hash.replace('#', '') || 'dashboard');
  }

  /* ---------- Drawer (mobile) ---------- */
  function bukaDrawer() { $('sidebar').classList.add('terbuka'); $('latar-drawer').classList.remove('hidden'); }
  function tutupDrawer() { $('sidebar').classList.remove('terbuka'); $('latar-drawer').classList.add('hidden'); }
  $('btn-drawer').addEventListener('click', bukaDrawer);
  $('latar-drawer').addEventListener('click', tutupDrawer);

  /* ---------- Router ---------- */
  $('menu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-hal]');
    if (!b) return;
    location.hash = b.dataset.hal;
    tutupDrawer();
  });
  window.addEventListener('hashchange', () => {
    if (sesi.user) navigasi(location.hash.replace('#', '') || 'dashboard');
  });

  function navigasi(hal) {
    const item = sesi.menu.find(m => m.id === hal) || sesi.menu[0];
    if (!item) return;
    document.querySelectorAll('.menu-item').forEach(b => {
      b.toggleAttribute('aria-current', b.dataset.hal === item.id);
      if (b.dataset.hal === item.id) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    $('judul-halaman').textContent = item.nama;
    const v = ++versiHalaman;
    const render = { dashboard: halDashboard, subkeg: halSubkeg, pagu: halPagu }[item.id];
    if (render) render(v);
  }

  /* ---------- HALAMAN: DASHBOARD ---------- */
  async function halDashboard(v) {
    const halaman = $('halaman');
    const tampilSkeleton = !memoriData.has('dash.data|{}');
    if (tampilSkeleton) halaman.innerHTML = '<div class="kartu kosong">Memuat data…</div>';
    const d = await baca('dash.data');
    if (v !== versiHalaman) return;
    const t = d.total;
    const seriMaks = Math.max(1, ...d.seri.map(s => Math.max(s.target, s.realisasi)));
    halaman.innerHTML = `
      <section class="grid-atas">
        <div class="kartu kartu-total">
          <p class="eyebrow">Total Serapan</p>
          <p class="muted">Tahun ${d.tahun} • DPKUKM Cilacap</p>
          <p class="angka-besar">${persen(t.serapan)}</p>
          <p style="font-weight:800;margin:0">${rp(t.realisasi)} dari ${rp(t.pagu)}</p>
          <div style="margin-top:18px;border-top:2px solid var(--ink);padding-top:14px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <span class="chip chip-abu">Sisa pagu ${rp(t.sisa)}</span>
            <span class="chip chip-abu">Diproses ${rp(t.proses)}</span>
          </div>
        </div>
        <div class="kartu kartu-biru">
          <p class="eyebrow">Angkas vs Realisasi</p>
          <p class="muted">Bulanan • ${d.jumlahSubkeg} subkegiatan</p>
          ${grafikGaris(d.seri, seriMaks)}
          <div style="display:flex;justify-content:space-between;margin-top:8px;font-size:12px">
            <span>Realisasi ${rp(d.seri.find(s => s.bulan === d.bulanIni)?.realisasi)}</span>
            <span>Target ${rp(d.seri.find(s => s.bulan === d.bulanIni)?.target)}</span>
          </div>
        </div>
      </section>
      <section class="grid-kpi">
        <div class="kartu"><p class="muted">Lampu Angkas bulan ini</p><p class="kpi-angka">${lampuChip(d.lampu)}</p></div>
        <div class="kartu"><p class="muted">Sisa pagu</p><p class="kpi-angka">${rp(t.sisa)}</p></div>
        <div class="kartu"><p class="muted">Subkegiatan</p><p class="kpi-angka">${d.jumlahSubkeg}</p></div>
      </section>
      <p class="muted">Tabel subkegiatan tersedia di menu <strong>Master &amp; Pagu</strong>.</p>`;
  }

  function grafikGaris(seri, maks) {
    const W = 560, H = 220, pl = 12, pr = 12, pt = 16, pb = 28;
    const x = (i) => pl + (i * (W - pl - pr)) / (seri.length - 1);
    const y = (n) => H - pb - (n / maks) * (H - pb - pt);
    const garis = (key) => seri.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(' ');
    const label = seri.map((s, i) => `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#fff" font-size="11" font-weight="700">${BULAN[i]}</text>`).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik target dan realisasi bulanan">
      <path d="${garis('target')}" fill="none" stroke="#FDDF6D" stroke-width="2" stroke-dasharray="6 6"/>
      <path d="${garis('realisasi')}" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>
      ${label}
    </svg>`;
  }

  /* ---------- HALAMAN: MASTER & PAGU (tabel subkegiatan) ---------- */
  let filterCari = '';
  async function halSubkeg(v) {
    const halaman = $('halaman');
    const daftar = await baca('subkeg.list');
    if (v !== versiHalaman) return;
    halaman.innerHTML = `
      <section class="kartu kartu-tabel">
        <div class="bar-tabel">
          <input id="cari-subkeg" class="cari" type="search" placeholder="Cari subkegiatan, PPTK, atau BPP…" value="${esc(filterCari)}">
        </div>
        <div id="isi-subkeg"></div>
      </section>`;
    const render = () => {
      const q = filterCari.trim().toLowerCase();
      const baris = daftar.filter(s => !q || (s.nama + ' ' + s.pptk + ' ' + s.bpp + ' ' + s.nomor_dpa).toLowerCase().includes(q));
      if (!baris.length) { $('isi-subkeg').innerHTML = '<p class="kosong">Belum ada subkegiatan yang cocok.</p>'; return; }
      $('isi-subkeg').innerHTML = `
        <div class="tabel-desktop"><table>
          <thead><tr><th>Subkegiatan</th><th>PPTK</th><th class="angka">Pagu</th><th class="angka">Realisasi</th><th class="angka">Sisa</th><th>Serapan</th></tr></thead>
          <tbody>${baris.map(s => `<tr>
            <td><div class="nama-subkeg">${esc(s.nama)}</div><div class="kode-kecil">DPA ${esc(s.nomor_dpa)}</div></td>
            <td>${esc(s.pptk)}</td>
            <td class="angka">${rp(s.pagu)}</td>
            <td class="angka"><strong>${rp(s.realisasi)}</strong></td>
            <td class="angka">${rp(s.sisa)}</td>
            <td><span class="chip ${s.serapan >= 95 ? 'chip-hijau' : s.serapan >= 80 ? 'chip-kuning' : 'chip-merah'}">${persen(s.serapan)}</span></td>
          </tr>`).join('')}</tbody>
        </table></div>
        <div class="kartu-mobile">${baris.map(s => `
          <button class="item-mobile" type="button" data-pagu="${esc(s.id)}">
            <span><span class="nama-subkeg">${esc(s.nama)}</span><br><span class="kode-kecil">${esc(s.pptk)}</span></span>
            <span class="nilai-kanan">${rp(s.realisasi)}</span>
          </button>`).join('')}</div>`;
    };
    render();
    $('cari-subkeg').addEventListener('input', (e) => { filterCari = e.target.value; render(); });
    $('isi-subkeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pagu]');
      if (!b) return;
      location.hash = 'pagu';
      pilihSubkegPagu = b.dataset.pagu;
    });
  }

  /* ---------- HALAMAN: VERSI PAGU ---------- */
  function opsiPagu(list) {
    return list.map(s => `<option value="${esc(s.id)}" ${s.id === pilihSubkegPagu ? 'selected' : ''}>${esc(s.nama)}</option>`).join('');
  }
  let pilihSubkegPagu = '';
  async function halPagu(v) {
    const halaman = $('halaman');
    const daftar = await baca('subkeg.list');
    if (v !== versiHalaman) return;
    if (!daftar.length) { halaman.innerHTML = '<div class="kartu kosong">Belum ada subkegiatan dalam cakupan Anda.</div>'; return; }
    if (!daftar.find(s => s.id === pilihSubkegPagu)) pilihSubkegPagu = daftar[0].id;
    const bisaTambah = sesi.user.peran === 'BENDAHARA';

    halaman.innerHTML = `
      <section class="kartu kartu-tabel" style="margin-bottom:20px">
        <div class="bar-tabel">
          <label style="display:flex;flex-direction:column;gap:6px;flex:1 1 320px;font-weight:700">Cari subkegiatan
            <input id="cari-pagu" class="cari" type="search" placeholder="Ketik nama subkegiatan, PPTK, atau DPA…" autocomplete="off">
          </label>
          <label style="display:flex;flex-direction:column;gap:6px;flex:1 1 320px;font-weight:700">Subkegiatan
            <select id="pilih-subkeg" class="cari">${opsiPagu(daftar)}</select>
          </label>
        </div>
        <div id="isi-pagu"><p class="kosong">Memuat versi pagu…</p></div>
      </section>
      ${bisaTambah ? `
      <section class="kartu kartu-tabel">
        <div class="bar-tabel"><div><p class="eyebrow">Tambah versi</p><p class="muted" style="margin:4px 0 0">Versi lama tidak ditimpa. Pagu pergeseran tidak boleh di bawah realisasi.</p></div></div>
        <form id="form-pagu" class="form-pagu" novalidate>
          <label class="field"><span>Rekening</span><select name="kode_rekening" id="pilih-rek"></select></label>
          <label class="field"><span>Versi</span>
            <select name="versi"><option>Murni</option><option>Pergeseran I</option><option>Pergeseran II</option><option>Perubahan</option></select></label>
          <label class="field"><span>Nilai pagu (Rp)</span><input name="nilai" type="number" min="0" step="1" required></label>
          <label class="field"><span>Tanggal berlaku</span><input name="tanggal_berlaku" type="date" required></label>
          <label class="field"><span>Catatan</span><input name="catatan" maxlength="300"></label>
          <button class="tombol tombol-kuning" type="submit">Simpan versi</button>
        </form>
      </section>` : ''}`;

    const muatPagu = async () => {
      const id = $('pilih-subkeg').value;
      if (!id) return;
      pilihSubkegPagu = id;
      const d = await baca('pagu.list', { id_subkeg: id });
      if (v !== versiHalaman) return;
      const rek = d.perRekening || [];
      const pilRek = $('pilih-rek');
      if (pilRek) pilRek.innerHTML = rek.length
        ? rek.map(r => `<option value="${esc(r.kode_rekening)}">${esc(r.kode_rekening)} · ${esc(r.uraian)}</option>`).join('')
        : '<option value="">Belum ada rekening</option>';
      $('isi-pagu').innerHTML = `
        <div style="padding:16px 20px;display:flex;gap:12px;align-items:baseline;flex-wrap:wrap">
          <span class="muted">Pagu efektif subkegiatan</span><span class="kpi-angka" style="margin:0">${rp(d.efektif)}</span>
        </div>
        ${rek.length ? `<table><thead><tr><th>Rekening</th><th class="angka">Pagu</th><th class="angka">Realisasi</th><th class="angka">Diproses</th><th class="angka">Sisa</th></tr></thead><tbody>
          ${rek.map(r => `<tr><td><div class="nama-subkeg">${esc(r.kode_rekening)}</div><div class="kode-kecil">${esc(r.uraian)}</div></td>
            <td class="angka">${rp(r.pagu)}</td><td class="angka">${rp(r.realisasi)}</td><td class="angka">${rp(r.proses)}</td><td class="angka">${rp(r.sisa)}</td></tr>`).join('')}
        </tbody></table>` : '<p class="kosong">Belum ada rekening untuk subkegiatan ini. Isi tab MASTER_REKENING terlebih dulu.</p>'}
        <p class="eyebrow" style="padding:16px 20px 0;margin:0">Riwayat versi</p>
        ${d.riwayat.length ? `<table><thead><tr><th>Rekening</th><th>Versi</th><th>Berlaku</th><th class="angka">Nilai</th><th>Catatan</th></tr></thead><tbody>
          ${d.riwayat.map(r => `<tr><td>${esc(r.kode_rekening)}</td><td><strong>${esc(r.versi)}</strong></td><td>${esc(r.tanggal_berlaku)}</td><td class="angka">${rp(r.nilai)}</td><td>${esc(r.catatan)}</td></tr>`).join('')}
        </tbody></table>` : '<p class="kosong">Belum ada versi pagu.</p>'}`;
    };
    $('pilih-subkeg').addEventListener('change', muatPagu);
    $('cari-pagu').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      const hasil = daftar.filter(s => !q || (s.nama + ' ' + s.pptk + ' ' + s.nomor_dpa).toLowerCase().includes(q));
      if (!hasil.length) {
        $('pilih-subkeg').innerHTML = '<option value="">Tidak ditemukan</option>';
        $('isi-pagu').innerHTML = '<p class="kosong">Tidak ada subkegiatan yang cocok.</p>';
        return;
      }
      if (!hasil.find(s => s.id === pilihSubkegPagu)) pilihSubkegPagu = hasil[0].id;
      $('pilih-subkeg').innerHTML = opsiPagu(hasil);
      muatPagu();
    });
    await muatPagu();

    const form = $('form-pagu');
    if (form) form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(form).entries());
      const btn = form.querySelector('button');
      btn.disabled = true;
      try {
        await panggil('pagu.tambah', { ...fd, id_subkeg: $('pilih-subkeg').value });
        bersihkanCache();
        toast('Versi pagu tersimpan.');
        form.reset();
        await muatPagu();
      } catch (err) {
        toast(err.message);
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ---------- Mulai ---------- */
  (async function mulai() {
    if (!sesi.token) return tampilkanLogin();
    try { await muatAwal(); }
    catch (err) { keluar(true); }
  })();
})();
