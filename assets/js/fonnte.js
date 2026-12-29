/**
 * Modul Notifikasi WhatsApp Fonnte (Non-Blocking)
 * Dipanggil terpisah setelah absensi tersimpan agar tidak menghambat UI/antrean
 */
window.FonnteNotifier = (() => {
  function formatPesanAbsensi(record) {
    const lines = [
      `*NOTIFIKASI ABSENSI BLUD*`,
      `UPTD Puskesmas Sampanahan`,
      `--------------------------------`,
      `Nama: *${record.nama}*`,
      `Jabatan: ${record.jabatan || "-"}`,
      `Jenis: *${record.jenis}* (${record.status})`,
      `Waktu: ${record.tanggal} | ${record.jam} WITA`,
      `Jarak GPS: ${record.jarak_meter ?? "-"} m (${record.gps_flag || "Normal"})`
    ];

    if (record.keterangan) {
      lines.push(`Keterangan: ${record.keterangan}`);
    }
    if (record.gps_flag && record.gps_flag !== "Normal") {
      lines.push(`⚠️ *Indikasi GPS:* ${record.gps_alasan || "Perlu verifikasi"}`);
    }
    return lines.join("\n");
  }

  async function kirimNotifikasi(record) {
    const cfg = window.APP_CONFIG?.fonnte || {};
    if (!cfg.enabled || !cfg.token || cfg.token.includes("ISI_TOKEN_FONNTE")) {
      return { ok: false, skipped: true };
    }
    if (!navigator.onLine) {
      return { ok: false, offline: true };
    }

    const target = (cfg.targetAdmin || "").trim();
    if (!target) {
      return { ok: false, skipped: true, reason: "Target WA belum diatur" };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const formData = new URLSearchParams();
      formData.append("target", target);
      formData.append("message", formatPesanAbsensi(record));

      const res = await fetch(cfg.apiUrl || "https://api.fonnte.com/send", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Authorization": cfg.token,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: formData.toString()
      });

      if (!res.ok) {
        return { ok: false, status: res.status };
      }
      return { ok: true };
    } catch (err) {
      // Sengaja tidak melempar error ke alur utama agar absensi tetap aman
      console.warn("Fonnte gagal/timeout (non-blocking):", err.message);
      return { ok: false, error: err.message };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    kirimNotifikasi
  };
})();
