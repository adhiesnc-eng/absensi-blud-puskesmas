/**
 * Koneksi Firebase Realtime Database (REST + Cache Lokal)
 * Menangani master pegawai, pengaturan jam/GPS, dan log absensi harian
 */
window.FirebaseDB = (() => {
  const CACHE_KEYS = {
    PEGAWAI: "blud_cache_pegawai",
    SETTINGS: "blud_cache_settings",
    ABSEN_PREFIX: "blud_cache_absen_"
  };

  function getBaseUrl() {
    const url = window.APP_CONFIG?.firebase?.databaseURL || "";
    return url.replace(/\/+$/, "");
  }

  function isConfigured() {
    const base = getBaseUrl();
    return Boolean(base && !base.includes("ISI_PROJECT_ID"));
  }

  async function request(path, method = "GET", body = null) {
    const base = getBaseUrl();
    if (!isConfigured()) {
      throw new Error("Firebase databaseURL belum dikonfigurasi di config.js");
    }

    const cleanPath = String(path).replace(/^\/+/, "");
    const endpoint = `${base}/${cleanPath}.json`;
    const options = { method, headers: {} };

    if (body !== null) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(body);
    }

    const res = await fetch(endpoint, options);
    if (!res.ok) {
      throw new Error(`Firebase HTTP ${res.status}`);
    }
    return await res.json();
  }

  // --- MASTER PEGAWAI ---
  function getCachedPegawai() {
    try {
      const raw = localStorage.getItem(CACHE_KEYS.PEGAWAI);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function setCachedPegawai(list) {
    try {
      localStorage.setItem(CACHE_KEYS.PEGAWAI, JSON.stringify(list || []));
    } catch (_) {}
  }

  async function fetchMasterPegawai() {
    if (!isConfigured() || !navigator.onLine) {
      return getCachedPegawai();
    }
    try {
      const data = await request("master_pegawai", "GET");
      const list = data
        ? Object.keys(data).map((key) => ({ id: key, ...data[key] }))
        : [];
      list.sort((a, b) => String(a.nama || "").localeCompare(String(b.nama || ""), "id"));
      setCachedPegawai(list);
      return list;
    } catch (err) {
      console.warn("Gagal ambil master_pegawai dari Firebase, pakai cache:", err.message);
      return getCachedPegawai();
    }
  }

  async function savePegawai(pegawai) {
    const id = pegawai.id || ("PEG-" + Date.now());
    const payload = {
      id,
      nip_nik: (pegawai.nip_nik || "").trim(),
      nama: (pegawai.nama || "").trim(),
      jabatan: (pegawai.jabatan || "").trim(),
      no_wa: (pegawai.no_wa || "").trim(),
      pin_hash: pegawai.pin_hash || "",
      status_aktif: Boolean(pegawai.status_aktif),
      updated_at: new Date().toISOString()
    };

    const current = getCachedPegawai();
    const idx = current.findIndex((item) => item.id === id);
    if (idx >= 0) current[idx] = payload;
    else current.push(payload);
    setCachedPegawai(current);

    if (isConfigured() && navigator.onLine) {
      await request(`master_pegawai/${encodeURIComponent(id)}`, "PUT", payload);
    }
    return payload;
  }

  // --- PENGATURAN JAM & GPS ---
  function getCachedSettings() {
    try {
      const raw = localStorage.getItem(CACHE_KEYS.SETTINGS);
      const defs = window.APP_CONFIG?.defaults || {};
      if (!raw) return defs;
      const parsed = JSON.parse(raw);
      return {
        ...defs,
        ...parsed,
        gps: { ...(defs.gps || {}), ...(parsed.gps || {}) }
      };
    } catch (_) {
      return window.APP_CONFIG?.defaults || {};
    }
  }

  function setCachedSettings(settings) {
    try {
      localStorage.setItem(CACHE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch (_) {}
  }

  async function fetchSettings() {
    if (!isConfigured() || !navigator.onLine) {
      return getCachedSettings();
    }
    try {
      const data = await request("settings", "GET");
      const defs = window.APP_CONFIG?.defaults || {};
      const merged = {
        ...defs,
        ...(data || {}),
        gps: { ...(defs.gps || {}), ...((data && data.gps) || {}) }
      };
      setCachedSettings(merged);
      return merged;
    } catch (err) {
      console.warn("Gagal ambil settings dari Firebase, pakai cache:", err.message);
      return getCachedSettings();
    }
  }

  async function saveSettings(newSettings) {
    const merged = {
      ...getCachedSettings(),
      ...newSettings,
      gps: {
        ...(getCachedSettings().gps || {}),
        ...((newSettings && newSettings.gps) || {})
      },
      updated_at: new Date().toISOString()
    };
    setCachedSettings(merged);

    if (isConfigured() && navigator.onLine) {
      await request("settings", "PUT", merged);
    }
    return merged;
  }

  // --- ABSENSI HARIAN ---
  function getCachedAbsenByDate(tanggal) {
    try {
      const raw = localStorage.getItem(CACHE_KEYS.ABSEN_PREFIX + tanggal);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function setCachedAbsenByDate(tanggal, list) {
    try {
      localStorage.setItem(CACHE_KEYS.ABSEN_PREFIX + tanggal, JSON.stringify(list || []));
    } catch (_) {}
  }

  async function fetchAbsenByDate(tanggal) {
    if (!isConfigured() || !navigator.onLine) {
      return getCachedAbsenByDate(tanggal);
    }
    try {
      const data = await request(`absensi/${encodeURIComponent(tanggal)}`, "GET");
      const list = data
        ? Object.keys(data).map((key) => ({ key, ...data[key] }))
        : [];
      setCachedAbsenByDate(tanggal, list);
      return list;
    } catch (err) {
      console.warn("Gagal ambil absensi harian dari Firebase, pakai cache:", err.message);
      return getCachedAbsenByDate(tanggal);
    }
  }

  async function upsertAbsenRecord(record) {
    const tanggal = record.tanggal || window.APP_CONFIG.getTodayKey();
    const txId = record.id_transaksi;
    if (!txId) throw new Error("id_transaksi wajib ada");

    const cached = getCachedAbsenByDate(tanggal);
    const idx = cached.findIndex((item) => item.id_transaksi === txId);
    if (idx >= 0) cached[idx] = record;
    else cached.push(record);
    setCachedAbsenByDate(tanggal, cached);

    if (!isConfigured()) {
      return { ok: false, offlineOrUnconfigured: true };
    }

    await request(`absensi/${encodeURIComponent(tanggal)}/${encodeURIComponent(txId)}`, "PUT", record);
    return { ok: true };
  }

  return {
    isConfigured,
    fetchMasterPegawai,
    savePegawai,
    getCachedPegawai,
    fetchSettings,
    saveSettings,
    getCachedSettings,
    fetchAbsenByDate,
    upsertAbsenRecord,
    getCachedAbsenByDate
  };
})();
