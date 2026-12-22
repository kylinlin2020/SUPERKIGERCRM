import type { AiTexts } from './en-US.js';

// The AI's words in Indonesian (see en-US.ts).
export const idID: AiTexts = {
  opportunitySuffix: ' – Peluang',
  planHeadings: {
    prep: 'Untuk disiapkan',
    questions: 'Untuk ditanyakan',
    email: 'Draf email',
  },
  stageNames: {
    contact: 'Kontak awal',
    qualification: 'Kualifikasi',
    validation: 'Validasi',
    proposal: 'Proposal',
    negotiation: 'Negosiasi',
    contract: 'Kontrak',
    won: 'Menang',
    lost: 'Kalah',
    paused: 'Dijeda',
  },
  topicNames: {
    discount: 'Diskon',
    paymentTerms: 'Ketentuan pembayaran',
    contractTerms: 'Ketentuan kontrak',
    commitment: 'Komitmen',
    other: 'Lainnya',
  },
  statusNames: {
    draft: 'Draf',
    pending: 'Menunggu persetujuan',
    approved: 'Disetujui',
    rejected: 'Ditolak',
    withdrawn: 'Ditarik',
  },
  roleNames: {
    decisionMaker: 'Pengambil keputusan',
    champion: 'Champion',
    evaluator: 'Evaluator',
    influencer: 'Pemberi pengaruh',
    user: 'Pengguna akhir',
    blocker: 'Penghambat',
    other: 'Lainnya',
  },
  dealWords: {
    noChange: 'Tidak ada perubahan',
    none: 'Tidak ada',
    termNeedsApproval:
      '. Melampaui standar persetujuan: jangan menjanjikannya sebelum disetujui.',
    resume: 'lanjutkan tindak lanjut',
    revisit: 'hubungi kembali',
  },
  leadWords: {
    nurtureReview: 'tinjauan pembinaan',
    taskNameQuote: '“{{name}}”',
    noChange: 'Tidak ada perubahan',
    none: 'Tidak ada',
    editionExample: 'Profesional',
    originalMessage: 'pesan asli',
    comment: 'komentar',
  },
  feedbackHeadings: {
    feedback: 'Masukan pelanggan',
    facts: 'Fakta yang dikonfirmasi',
    agreed: 'Disepakati',
    next: 'Langkah berikutnya',
  },
  mergeLabels: {
    callIt: 'Sebut sebagai',
    unsaved: 'prospek yang baru dirapikan',
    thisLead: 'prospek ini',
    otherLead: 'prospek lainnya',
    unsavedSummary:
      'Baru saja dirapikan oleh AI dari teks yang ditempelkan tenaga penjual; belum disimpan sebagai prospek, tanpa tugas atau komentar',
    createdOn: 'prospek yang dibuat pada {{date}}/{{month}}/{{year}}',
    leadSummary:
      'Dibuat {{created}}, diperbarui {{updated}}; {{tasks}} tugas, {{comments}} komentar',
  },
  guidance: {
    companyLabel: 'Nama perusahaan',
    profile: `# Profil perusahaan
- Nama perusahaan: (isi di sini)
- Produk dan layanan: (isi apa yang Anda jual dan masalah apa yang diselesaikannya bagi pelanggan)
- Edisi dan harga: (isi edisi dan harga yang boleh ditawarkan kepada pelanggan; AI tidak menyebutkan harga yang tidak tertulis di sini)
- Pelanggan sasaran: (isi industri, ukuran, dan situasi yang paling cocok)
- Peran pengambil keputusan yang umum: (misalnya kepala TI, penanggung jawab bisnis, pengadaan, dan bagian hukum)`,
    followUp: `# Tindak lanjut dan persetujuan
- Syarat untuk memajukan peluang ke setiap tahap ada di skill "Tindak lanjut peluang"; tanpa bukti yang cukup, tahap tidak dimajukan, dan langkah berikutnya adalah tugas untuk mendapatkan bukti tersebut.
- Prospek baru yang tidak dihubungi lebih dari {{uncontacted}} hari: sarankan membuat tugas kontak pertama.
- Prospek atau peluang tanpa kontak (tidak ada tugas yang selesai, komentar, atau email) lebih dari {{stale}} hari: sarankan menjadwalkan percakapan berikutnya.
- Tanggal perkiraan penutupan dalam {{closing}} hari sementara peluang masih terbuka: sarankan memastikan perkembangannya atau memindahkan tanggalnya.
- Saat pelanggan meminta syarat di luar standar persetujuan (lihat skill "Tindak lanjut peluang" dan "Peninjauan persetujuan"), sarankan mengajukan persetujuan, dan jangan menjanjikan apa pun kepada pelanggan sampai disetujui.
- Judul tugas: apa yang harus dilakukan, tanpa nama perusahaan (tugas terhubung ke datanya, yang ditampilkan di sampingnya), misalnya "Demo solusi".
- Apa yang dibahas ditulis sebagai komentar, dan hasil tugas saat tugas selesai: poin-poin utama dengan kata-kata pelanggan sendiri dan fakta yang dikonfirmasi; dugaan ditandai terpisah; diakhiri dengan langkah berikutnya dan penanggung jawabnya.`,
    boundaries: `# Batasan pencatatan
- Jangan menebak anggaran, pengambil keputusan, pesaing, atau perkembangan proyek; dugaan harus ditandai "Asumsi", dengan dasarnya disebutkan.
- Jangan menyebutkan harga yang tidak tercantum di profil perusahaan, dan jangan menjanjikan fitur atau tanggal rilis yang belum ada.
- Nama peluang: produk atau layanan yang diinginkan pelanggan, dengan edisinya jika ada; jumlah mengikuti harga di profil perusahaan, dan dibiarkan kosong jika profil tidak mencantumkan harga.
- Setiap tindakan membuat, memperbarui, menghapus, mengonversi prospek, dan persetujuan menunggu konfirmasi pengguna.`,
  },
};
