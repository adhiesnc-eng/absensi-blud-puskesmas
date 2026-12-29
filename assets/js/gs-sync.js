/**
 * Sinkronisasi ke Google Sheets via Google Apps Script Web App
 * Menggunakan mode no-cors agar tetap aman dari blokir CORS browser pada GAS
 */
window.GSSync = (() => {
  function getUrl() {
    return (window.APP_CONFIG?.gasWebAppUrl || "").trim();
  }

  function isConfigured() {
    const url = getUrl();
    return Boolean(url && url.startsWith("https://") && !url.includes("ISI_DEPLOYMENT_ID"));
  }

  async function postPayload(payload) {
    if (!isConfigured()) {
      return { ok: false, skipped: true, reason: "GAS URL belum dikonfigurasi" };
    }
    if (!navigator.onLine) {
      return { ok: false, offline: true, reason: "Perangkat sedang offline" };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      // GAS Web App sering me-redirect 302; mode 'no-cors' mengirim body JSON tanpa gagal CORS
      await fetch(getUrl(), {
        method: "POST",
        mode: "no-cors",
        signal: controller.signal,
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    } finally {
      clearTimeout(timer);
    }
  }

  async function kirimLogAbsensi(record) {
    return await postPayload({
      action: "log_absen",
      data: record
    });
  }

  async function sinkronMasterPegawai(listPegawai) {
    return await postPayload({
      action: "sync_pegawai",
      data: listPegawai || []
    });
  }

  return {
    isConfigured,
    kirimLogAbsensi,
    sinkronMasterPegawai
  };
})();
