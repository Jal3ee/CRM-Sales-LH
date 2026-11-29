# Impor Excel per modul — v0.2

19 Oktober 2026. Fitur telah dibangun; data bisnis pengguna belum dimigrasikan.

## Format sumber

Gunakan **Impor Excel** pada toolbar modul atau Configuration. File harus `.xlsx`, tanpa password/macro, maksimal 10 MB atau batas upload workspace bila lebih kecil. Nama file boleh berubah; nama worksheet, judul dan posisi kolom harus mengikuti sumber. Catatan dalam workbook dianggap data, bukan instruksi aplikasi.

| Halaman | Worksheet | Header | Identitas | Relasi wajib |
| --- | --- | --- | --- | --- |
| All Leads | All Leads | 1 | C perusahaan | Tidak ada |
| Potential | Potential | 1 | E perusahaan | All Leads |
| Ideation | Dashboard Ideation | 1 | B company | All Leads |
| BD | Dashboard BD | 1–2 | D organisasi atau C nama | All Leads |
| Request Documents | (pake ini per w35) Request Docu | 1 | B pemohon | Potential |
| Sales Deal | All Deal Client 2026 | 1 | F perusahaan | Potential |
| Admin Dokumen | Admin 2026 | 1 | B perusahaan | Sales Deal |
| Piutang | PAKAI Piutang 2026 | 2 | B company-no | Sales Deal |
| Configuration | Configuration | 1 | Daftar per kolom independen | Tidak ada |

Outbound dan Leads Tracking belum memiliki format impor karena file sumbernya belum diberikan. Tombol impor tidak ditampilkan untuk keduanya; input manual tetap tersedia.

## Langkah operator

1. Pilih file lalu **Preview data**. Ini belum membuat record bisnis. Browser mempertahankan file; database hanya menyimpan metadata preview/baris.
2. Periksa error, catatan dan **Lihat seluruh data**. Formula hanya dibaca dari cache, tidak dihitung atau dijalankan. Cache nol dibedakan dari cache kosong. Formula-only template dilewati; literal tanpa identitas menjadi baris review yang tidak dapat dipilih.
3. Pilih pemilik akun aktif per baris atau seluruh batch. Default pemilik adalah pengguna yang mengimpor dan terlihat sebelum konfirmasi. PIC Excel dipertahankan sebagai referensi; tidak membuat akun login.
4. Pilih relasi induk yang benar. Nama sama hanya kandidat. Tombol **Isi kandidat relasi tunggal** mengisi setelah tindakan operator dan tetap perlu diperiksa. Kandidat ambigu bisa dicari manual. Aplikasi tidak membuat lead/opportunity/deal palsu untuk melengkapi relasi.
5. Pilih baris, centang pernyataan review, lalu **Impor N baris**. Pilihan berlaku untuk semua halaman tabel, bukan hanya 20 baris yang terlihat. Error atau relasi kosong menghalangi pemilihan baris tersebut.
6. Sumber XLSX persis seperti diunggah dan laporan keputusan JSON disimpan ke **02_Arsip_Impor** Google Drive terlebih dahulu. Setelah arsip berhasil, semua baris terpilih, key deduplikasi, timeline dan log disimpan dalam satu transaksi. Satu kegagalan membatalkan seluruh perubahan bisnis batch.
7. **Riwayat** menampilkan 30 batch milik akun ini, status/count serta unduhan sumber/laporan. Arsip yang sudah berhasil tetap dapat ditelusuri jika transaksi bisnis kemudian gagal.

Urutan praktis: Configuration → All Leads → Potential → Ideation/BD/Request Documents/Sales Deal → Admin Dokumen/Piutang. Data yang belum mempunyai induk nyata menunggu rekonsiliasi.

## Perlakuan data lama

- Semua nilai sel, kolom tambahan, header, legacy ID, PIC, nomor baris, hash dan referensi formula/cache dipertahankan sebagai provenance. Detail record menampilkan data sumber lengkap. Hyperlink lama disimpan sebagai referensi tanpa otomatis mengunduh binary lampiran. Workbook asli tidak diubah.
- Nominal numerik memakai IDR dua desimal. Budget berupa teks/perkiraan/rentang tetap menjadi catatan; budget numerik kosong. Sales Deal/Piutang tanpa nominal terverifikasi ditahan, bukan diubah menjadi nol.
- Status yang tidak cocok masuk **Legacy Review**; label asli dipertahankan. Sales Deal memakai **Legacy Deal**. Import deal tidak menjalankan command won atau otomatis membuat Admin/invoice; import Admin dilakukan terpisah sesuai sheet.
- Checklist Admin H:O dan R mengikuti centang lama, dengan applicability awal opsional karena kewajiban dokumen belum dapat disimpulkan. Operator dapat menandai wajib/tidak berlaku saat review. Centang lama tidak membuktikan file sudah tersedia di Drive.
- Piutang memakai **Legacy Opening**: amount adalah **Kurang bayar**, termasuk nol untuk saldo lunas. Sudah bayar, pajak, periode dan KPI dipertahankan sebagai evidence. Tidak ada invoice, pembayaran bank, tanggal pelunasan atau tax allocation fiktif. Saldo awal masuk ringkasan outstanding; command pembayaran invoice biasa tidak berlaku pada snapshot ini. Rekonsiliasi menjadi ledger operasional masih pekerjaan lanjutan.
- Configuration masuk **Katalog legacy** yang dapat dilihat dalam wizard Configuration. Tidak menimpa pengaturan aktif, mengaktifkan Person/Closer sebagai user, atau mengubah role. Aktivasi master/workflow dilakukan terpisah melalui Configuration berversi setelah review.

## Identitas, akses dan batas

Key deduplikasi adalah `(module, SHA-256 file, worksheet, source row)`. Retry batch selesai mengembalikan hasil sebelumnya. Preview baru file sama menandai baris yang sudah tersimpan; baris yang sebelumnya dilewati masih bisa diimpor. File revisi dengan hash berbeda **tidak otomatis di-upsert atau di-merge**: operator wajib memeriksa perusahaan/legacy alias/proyek untuk menghindari duplikasi. Nomor baris dan ID formula bukan primary key canonical.

Lease database per module/hash mencegah commit paralel dan kompatibel dengan transaction pooling. Bulk SQL menghindari ribuan round trip. Batas: 5.000 baris bisnis, 25.000 baris worksheet, 120 kolom, 4.000 ZIP entries dan total uncompressed 60 MB. Tidak ada ekstraksi file ke disk. `imports.batchSize` mengatur batch metadata preview.

Izin impor mengikuti izin tulis. Analyst read-only operasional. Piutang/Admin Dokumen diimpor Lead/Admin/Manager. Configuration hanya Lead/Analyst/Manager dengan MFA console. API memeriksa session, CSRF, role, akun pemilik aktif, jenis relasi, kepemilikan preview dan hash pada commit. Log menyimpan ID/count tanpa menyalin isi sel/credential. Pemilik lain menerima notifikasi penugasan jika notifikasi aktif.

## Verifikasi dan kesiapan

Parser diuji read-only pada sembilan workbook asli; [hasil agregat dan hash](import-source-verification.json). Anchor cocok dengan inventaris awal: All Leads 1.116; Potential 588; Ideation 107; BD 153; Request Documents 300; Sales Deal 79; Admin 79; Piutang 55. Configuration menghasilkan 169 item katalog. Orphan tambahan sengaja ditahan sehingga total preview dapat melebihi jumlah anchor.

Pengujian meliputi header/worksheet, cached zero, orphan, kolom ekstra, role/CSRF/MFA, Drive belum terhubung, perubahan sumber, relasi wajib, retry/deduplikasi, rollback, saldo awal tanpa invoice, Configuration tanpa akun baru, bulk 1.116 baris dan commit paralel. Uji browser mencakup preview/detail/error Drive serta mobile dark dan izin Analyst.

**OAuth Google Drive aplikasi telah terhubung pada development.** Backup live telah diuji dengan Drive asli. Commit impor bisnis asli belum dijalankan: alur sukses arsip impor tetap diuji menggunakan adapter sintetis dalam schema terisolasi; penolakan saat Drive tidak terhubung tetap diuji. Koneksi Drive percakapan berbeda dari OAuth server CRM. Akun magang tidak memperoleh akses impor massal.

Tidak ada data bisnis pengguna yang otomatis diimpor. Matching manual, crosswalk file revisi, merge perusahaan, binary lampiran lama, financial sign-off dan cutover masih diperlukan sebelum menggantikan Excel penuh. Parser memakai [ExcelJS](https://github.com/exceljs/exceljs) dengan pelengkap pembacaan literal XML cache; tidak memuat DTD/entitas eksternal. Dependensi dikunci, dan audit npm pada rilis ini tidak melaporkan vulnerability.
