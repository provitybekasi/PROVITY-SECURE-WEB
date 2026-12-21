(() => {
  'use strict';
  const config = window.PROVITY_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const names = {
    sales_cabang: 'Sales Cabang',
    sales_custab: 'Sales Custab',
    mg_toko: '%MG Toko',
    departement: 'Toko Per Departement',
    stock_sembako: 'Stock Sembako',
    project_tracking: 'Project Tracking'
  };
  const menu = new URLSearchParams(location.search).get('menu');
  const nextPortal = 'Portal.html' + (names[menu] ? '?menu=' + encodeURIComponent(menu) : '');
  const showStatus = (message, good = false) => {
    const node = $('status');
    if (!node) return;
    node.textContent = message;
    node.classList.toggle('ok', good);
  };

  if (!window.supabase || !config.url || !config.key || config.url.includes('YOUR_') || config.key.includes('YOUR_')) {
    showStatus('Login V4: Konfigurasi Supabase belum lengkap. Periksa config.js.');
    return;
  }

  const sb = window.supabase.createClient(config.url, config.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  async function getProfile() {
    const { data: { user }, error: authError } = await sb.auth.getUser();
    if (authError || !user) throw new Error('Sesi login tidak ditemukan.');
    const { data, error } = await sb.from('user_profiles')
      .select('user_id,login_id,full_name,role,area_code,is_active,must_change_password')
      .eq('user_id', user.id).single();
    if (error || !data || !data.is_active) throw new Error('Akun tidak aktif atau profil belum terdaftar.');
    return data;
  }

  async function signInByUserId(userId, password) {
    const endpoint = config.url.replace(/\/$/, '') + '/functions/v1/login-by-id';
    let response;
    try { response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': config.key },
      body: JSON.stringify({ login_id: userId, password })
    }); } catch (_) { throw new Error('Login V4: koneksi ke login-by-id gagal. Periksa koneksi, Origin, atau konfigurasi Edge Function.'); }
    let payload = {};
    try { payload = await response.json(); } catch (_) {}
    if (!response.ok || !payload.session?.access_token || !payload.session?.refresh_token) {
      throw new Error('Login V4 (' + response.status + '): ' + (payload.error || 'User ID atau password tidak sesuai, atau akun belum aktif.'));
    }
    const { error } = await sb.auth.setSession({
      access_token: payload.session.access_token,
      refresh_token: payload.session.refresh_token
    });
    if (error) throw new Error('Login berhasil divalidasi, tetapi sesi tidak dapat disimpan. Silakan coba lagi.');
    return payload.profile || null;
  }

  if ($('login')) {
    if(new URLSearchParams(location.search).get('changed')==='1') showStatus('Password berhasil diubah. Silakan masuk kembali.',true);
    const pw = $('pw');
    $('show').addEventListener('click', () => {
      const visible = pw.type === 'password';
      pw.type = visible ? 'text' : 'password';
      $('show').textContent = visible ? 'SEMBUNYI' : 'LIHAT';
      $('show').setAttribute('aria-label', visible ? 'Sembunyikan password' : 'Tampilkan password');
    });

    // If an authenticated session already exists, skip the login form.
    sb.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      try { const p = await getProfile(); location.replace(p.must_change_password ? 'Account.html' : nextPortal); }
      catch (_) { await sb.auth.signOut(); }
    });

    $('login').addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = $('submit');
      const userId = $('uid').value.trim().replace(/\s+/g, ' ').toUpperCase();
      const password = pw.value;
      if (!userId || !password) return;
      button.disabled = true;
      button.textContent = 'MEMVERIFIKASI...';
      showStatus('Memeriksa User ID dan password...');
      try {
        await signInByUserId(userId, password);
        const profile = await getProfile();
        showStatus('Login berhasil. Mengarahkan ke portal...', true);
        // Keep role and active-state enforcement on every protected page too.
        if (profile.must_change_password) location.replace('Account.html');
        else if (profile.role === 'ADMIN') location.replace(nextPortal);
        else location.replace(nextPortal);
      } catch (error) {
        await sb.auth.signOut();
        showStatus(error.message || 'Login gagal. Periksa kembali User ID dan password.');
      } finally {
        button.disabled = false;
        button.textContent = 'MASUK DASHBOARD';
      }
    });
    return;
  }

  async function protectPage() {
    let profile;
    try { profile = await getProfile(); }
    catch (_) {
      await sb.auth.signOut();
      location.replace('index.html' + (names[menu] ? '?menu=' + encodeURIComponent(menu) : ''));
      return;
    }

    if (profile.must_change_password && !$('changeForm')) { location.replace('Account.html'); return; }
    if ($('userForm') && profile.role !== 'ADMIN') { location.replace('Portal.html'); return; }
    const main = document.querySelector('main');
    if (main) main.hidden = false;
    const status = $('status');
    if (status) status.textContent = '';
    if ($('account')) $('account').textContent = (profile.full_name || profile.login_id || 'Pengguna') + ' · ' + profile.role;

    if ($('logout')) {
      $('logout').hidden = false;
      $('logout').onclick = async () => {
        await sb.auth.signOut();
        location.replace('index.html');
      };
    }

    if ($('changeForm')) { initChange(profile); return; }
    if ($('userForm')) { await initUsers(profile); return; }
    if ($('admin')) $('admin').hidden = profile.role !== 'ADMIN';
    if ($('upload') && profile.role !== 'ADMIN') {
      location.replace('Portal.html');
      return;
    }

    if (names[menu] && $('detail')) {
      $('detail').hidden = false;
      $('detailTitle').textContent = names[menu];
      $('detail').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    document.querySelectorAll('[data-key]').forEach((card) => {
      const key = card.dataset.key;
      const url = new URL('Portal.html?menu=' + encodeURIComponent(key), location.href).href;
      const wa = card.querySelector('[data-wa]');
      if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent('PROVITY - ' + names[key] + '\n' + url);
      const copy = card.querySelector('[data-copy]');
      if (copy) copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(url);
          card.querySelector('.notice').textContent = 'Link portal berhasil disalin.';
        } catch (_) {
          window.prompt('Salin link portal:', url);
        }
      };
      const download = card.querySelector('[data-download]');
      if (download) download.onclick = () => {
        const shortcut = '<!doctype html><html lang="id"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=' + url + '"><title>' + names[key] + ' | PROVITY</title><body><p>Menghubungkan ke PROVITY SECURE...</p><a href="' + url + '">Buka portal</a></body></html>';
        const blob = new Blob([shortcut], { type: 'text/html;charset=utf-8' });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = key + '-shortcut.html';
        document.body.append(anchor); anchor.click(); anchor.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1200);
        card.querySelector('.notice').textContent = 'Shortcut portal berhasil dibuat.';
      };
    });

    if (!$('upload')) return;
    let page = 0;
    async function loadHistory(reset = true) {
      if (reset) { page = 0; $('history').replaceChildren(); }
      const { data, error } = await sb.from('portal_upload_history').select('*')
        .order('id', { ascending: false }).range(page * 50, page * 50 + 49);
      if (error) { $('uploadStatus').textContent = 'Gagal membaca riwayat: ' + error.message; return; }
      for (const row of data || []) {
        const tr = document.createElement('tr');
        const values = [new Date(row.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }), names[row.dataset] || row.dataset, row.actor_name, row.file_name, row.status, row.commit_sha || row.note || ''];
        values.forEach((value) => { const td = document.createElement('td'); td.textContent = value ?? ''; tr.append(td); });
        $('history').append(tr);
      }
      $('more').disabled = !data || data.length < 50;
      page++;
    }
    $('refresh').onclick = () => loadHistory(true);
    $('more').onclick = () => loadHistory(false);
    $('upload').onsubmit = async (event) => {
      event.preventDefault();
      const file = $('file').files[0];
      const button = event.submitter;
      if (!file || !window.confirm('File master akan di-replace. Lanjutkan?')) return;
      button.disabled = true;
      $('uploadStatus').textContent = 'Mengirim file ke backend...';
      try {
        const form = new FormData();
        form.append('file', file);
        form.append('dataset', $('dataset').value);
        const { data: { session } } = await sb.auth.getSession();
        if (!session) throw new Error('Sesi berakhir. Silakan login kembali.');
        const endpoint = form.get('dataset') === 'mg_toko' ? 'portal-mg' : form.get('dataset') === 'sales_custab' ? 'portal-custab' : form.get('dataset') === 'stock_sembako' ? 'portal-stock' : form.get('dataset') === 'project_tracking' ? 'portal-project' : 'portal-data';
        const response = await fetch(config.url.replace(/\/$/, '') + '/functions/v1/' + endpoint, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + session.access_token, apikey: config.key },
          body: form
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Upload gagal.');
        $('uploadStatus').textContent = (result.message || 'Upload berhasil.') + ' Commit GitHub: ' + result.commit + (result.history_saved === false ? ' Riwayat gagal diperbarui.' : '');
      } catch (error) {
        $('uploadStatus').textContent = error.message || 'Upload gagal.';
      } finally {
        button.disabled = false;
        await loadHistory(true);
      }
    };
    await loadHistory(true);
  }

  async function passwordApi(body) {
    const {data:{session}} = await sb.auth.getSession();
    if (!session?.access_token) throw new Error('Sesi telah berakhir. Silakan login kembali.');
    let response;
    try {
      response = await fetch(config.url.replace(/\/$/, '') + '/functions/v1/account-password', {
        method:'POST', headers:{'Content-Type':'application/json',apikey:config.key,Authorization:'Bearer '+session.access_token},
        body: JSON.stringify(body), cache:'no-store'
      });
    } catch (_) { throw new Error('Koneksi ke account-password gagal. Periksa deployment dan Origin.'); }
    const result = await response.json().catch(()=>({}));
    if(!response.ok || !result.ok) throw new Error('('+response.status+') '+(result.error||'Permintaan gagal.'));
    return result;
  }

  function validateNew(p, c) {
    if(p!==c) throw new Error('Konfirmasi password tidak sama.');
    if(p.length<12 || new TextEncoder().encode(p).length>64 || !/[A-Z]/.test(p) || !/[a-z]/.test(p) || !/[0-9]/.test(p) || !/[!@#$%^&*()_+=.\-]/.test(p)) {
      throw new Error('Gunakan minimal 12 karakter, maksimal 64 byte, huruf besar/kecil, angka dan simbol.');
    }
  }

  function wireToggle() {
    document.querySelectorAll('[data-toggle]').forEach(b => b.onclick=()=>{
      const input=$(b.dataset.toggle); input.type=input.type==='password'?'text':'password';
      b.textContent=input.type==='password'?'Lihat':'Sembunyikan';
    });
  }
  function info(id,msg,good=false) { $(id).textContent=msg; $(id).classList.toggle('ok',good); }
  function initChange(profile) {
    wireToggle();
    $('requiredChange').hidden=!profile.must_change_password;
    $('backPortal').hidden=!!profile.must_change_password;
    $('changeForm').onsubmit=async e=>{
      e.preventDefault(); const button=$('changeSubmit'); button.disabled=true;
      try{
        validateNew($('newPw').value,$('confirmPw').value);
        if($('currentPw').value===$('newPw').value) throw new Error('Password baru harus berbeda.');
        info('changeStatus','Memperbarui password...');
        await passwordApi({action:'change',current_password:$('currentPw').value,new_password:$('newPw').value});
        $('changeForm').reset();
        info('changeStatus','Password berhasil diubah. Silakan login kembali.',true);
        await sb.auth.signOut({scope:'local'}).catch(()=>{});
        location.replace('index.html?changed=1');
      } catch(error){info('changeStatus',error.message);}
      finally{button.disabled=false;}
    };
  }

  async function initUsers(profile) {
    wireToggle(); const select=$('targetUser'); const table=$('usersBody');
    async function load(){
      const result=await passwordApi({action:'list'});
      table.replaceChildren(); select.replaceChildren(new Option('Pilih akun',''));
      for(const u of result.users||[]){
        const row=document.createElement('tr');
        for(const value of [u.login_id,u.full_name,u.role,u.area_code,u.is_active?'Aktif':'Nonaktif',u.must_change_password?'Perlu ganti':'Sudah ganti']){
          const td=document.createElement('td'); td.textContent=value??'—'; row.append(td);
        }
        table.append(row);
        if(u.is_active && u.user_id!==profile.user_id) select.add(new Option(u.login_id+' · '+u.role,u.user_id));
      }
      $('userCount').textContent=(result.users||[]).length+' akun';
    }
    $('reloadUsers').onclick=()=>load().catch(e=>info('resetStatus',e.message));
    $('userForm').onsubmit=async e=>{
      e.preventDefault(); const btn=$('resetSubmit'); btn.disabled=true;
      try{
        validateNew($('newPw').value,$('confirmPw').value);
        if(!select.value) throw new Error('Pilih akun yang akan direset.');
        if(!confirm('Reset password akun terpilih? Pengguna harus menggunakan password sementara baru.')) return;
        info('resetStatus','Memproses reset...');
        await passwordApi({action:'reset',target_user_id:select.value,current_password:$('currentPw').value,new_password:$('newPw').value});
        $('userForm').reset(); info('resetStatus','Reset berhasil. Bagikan password sementara secara privat.',true);
        try{await load();}catch(_){info('resetStatus','Reset berhasil, tetapi daftar belum dimuat ulang.',true);}
      }catch(error){info('resetStatus',error.message);}
      finally{btn.disabled=false;}
    };
    await load().catch(e=>info('resetStatus',e.message));
  }

  protectPage().catch((error) => showStatus(error.message || 'Terjadi kesalahan sistem.'));
})();
