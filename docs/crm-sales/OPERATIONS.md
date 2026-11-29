# Produksi VPS â€” 19 Oktober 2026

Produksi aktif pada 19 Oktober 2026: https://crm-43-157-224-125.sslip.io/login. PostgreSQL 16.15/TLS, 22 tabel/10 migration, 1 akun/0 record bisnis dipindahkan dengan hitungan cocok. Backup VPS Drive terverifikasi; systemd aktif dan task Windows Disabled. Impor bisnis Excel asli belum di-commit. Callback Google Cloud produksi dan otorisasi Calendar belum dilakukan. Lihat VPS-DEPLOYMENT.md.

## Catatan sebelumnya (status hosting/backup lama digantikan pembaruan di atas)

# Operasional CRM Sales LH v0.4

19 Oktober 2026. Panduan perilaku yang telah dibangun; [IMPLEMENTATION](IMPLEMENTATION.md) menjadi acuan status, sedangkan PRD/desain/arsitektur memuat target yang lebih luas.

## Pipeline dan kualifikasi

Leads Tracking menggunakan record Potential yang sama. Drag, tombol Ubah tahap, detail Potential, pencarian dan laporan membaca satu status canonical; tidak ada salinan tracking yang perlu disinkronkan terpisah.

Stage dan intensity sekarang independen. Stage baru default Pre-Meeting, intensity default Cold. Initial Meeting/Proposal Sent/Negotiation/LOI/CS-MoU tidak menaikkan intensity secara otomatis; drag mempertahankan intensity. Dropdown Ubah tahap menyediakan kedua nilai wajib. Detail field, pertemuan, proposal dan handover terbaru ada pada [FIELDS-WORKFLOW](FIELDS-WORKFLOW.md).

Warm dan Hot wajib BANT lengkap: Budget numerik positif, Authority, Needs dan Timeline bermakna. Placeholder kosong, tanda strip, N/A, unknown atau belum tidak memenuhi kualifikasi. Form perpindahan melengkapi BANT sekaligus mengubah tahap dalam satu transaksi. Validasi berlaku di API dan trigger/constraint PostgreSQL. Perubahan gagal tidak menyisakan budget atau status parsial.

Tahap mundur meminta alasan. Deal tetap melalui persetujuan Lead/Manager dengan produk, nilai, lingkup dan referensi persetujuan. Lost/Rejected meminta kategori katalog dan alasan. Reopen yang disetujui Lead/Manager kembali Pre-Meeting/Cold, memulai SLA baru; riwayat closure lama tetap tersimpan. Stage operasional tambahan dapat dikonfigurasi, dengan temperatur yang dipertahankan dan SLA default; nama terminal tidak boleh dimasukkan sebagai tahap biasa.

## Tanggal, histori dan SLA

Record memiliki entered_at, stage_entered_at, handover_at, closed_at, lost_at dan rejected_at. Handover_at dan timestamp penutupan menunjukkan kejadian terbaru; seluruh perubahan stage tetap di stage_history append-only; status/target CL juga dicatat di handover_history append-only. Histori menyimpan perubahan tahap/temperatur/outcome/owner, actor, waktu, sumber command, alasan, versi, durasi tahap sebelumnya serta snapshot SLA. Data lama tidak diberi tanggal milestone rekaan; entered_at awal mengikuti created_at ketika migration diterapkan.

SLA default 72 **jam kalender**, dapat diatur per tahap di Pengaturan > SLA & Kalender. Saat masuk tahap, nilai SLA disalin menjadi snapshot stage_sla_hours dan sla_due_at. Perubahan pengaturan berlaku pada perpindahan berikutnya, tanpa mengubah deadline record yang sudah berjalan. Outcome terminal menghentikan deadline berjalan. Perhitungan business hours, hari libur, reminder dan eskalasi otomatis belum diimplementasikan.

## CRUD, tabel dan laporan

Tabel bisnis menyediakan pencarian, filter owner/temperatur/outcome/source/produk/rentang tanggal/SLA/arsip/nominal, urutan whitelist, ukuran halaman dan ekspor mengikuti filter. URL menyimpan filter. Tanggal periode bisa berdasarkan masuk, closed, handover atau diperbarui. Secara default laporan mencakup semua waktu; filter periode memilih cohort berdasarkan tanggal tersebut, bukan mengklaim seluruh event historis dalam periode.

Laporan seluruh salesperson mencakup leads, Potential, won/lost/rejected, handover, overdue, nilai Deal aktual dan durasi penutupan; ringkasan keuangan mengikuti akses role. User nonaktif tetap bisa dipilih untuk pelaporan historis. Kanban memuat 20 kartu awal per kolom, lalu Muat lagi; jumlah kolom berasal dari seluruh hasil filter.

Delete operasional berupa arsip dengan alasan, bukan penghapusan permanen. Arsip tersembunyi secara default, tetap memiliki relasi/berkas/audit dan tidak bisa dimutasi. Induk tidak dapat diarsipkan jika masih memiliki turunan aktif. Potential terbuka harus ditutup dahulu. Restore hanya Lead/Manager dan induk harus aktif. Arsip Deal memerlukan Lead/Manager. Piutang terbit/saldo awal tidak diarsipkan untuk menyembunyikan outstanding.

Invoice Draft dapat dikoreksi. Invoice terbit tidak mengizinkan perubahan langsung atas nominal, nomor atau jatuh tempo; gunakan void hanya jika belum ada pembayaran, lalu buat pengganti. Payment reversal tetap append-only. Amendemen nilai/scope Deal memerlukan Lead/Manager, alasan dan histori before/after; nilai tidak boleh turun di bawah invoice terbit. Snapshot persetujuan awal dipertahankan. Closing Deal membuat Admin Dokumen dan billing draft; invoice diterbitkan melalui tindakan eksplisit.

## Akun magang

Login `/intern/login`. Magang adalah account_type sementara dengan salah satu role QL/CL/BD, nama, username, pembimbing permanen aktif dan expiry. Undang dari Users & Teams, bagikan tautan aktivasi melalui kanal terverifikasi; user menetapkan password sendiri. Tidak mengirim email otomatis.

Akun magang hanya membaca/mengubah record operasional milik atau buatannya, tanpa Sales Deal, Piutang, Admin Dokumen, console/configuration, impor massal atau handover. Katalog owner/laporan/search/download dibatasi di server. Sesi berakhir paling lambat saat expiry dan ditolak bila mentor nonaktif/tidak lagi memenuhi role pembimbing. Perubahan akses mencabut sesi. Perpanjangan memerlukan tanggal masa depan.

## Backup harian Google Drive

Snapshot konsisten PostgreSQL dikompresi gzip, lalu dienkripsi AES-256-GCM dengan BACKUP_ENCRYPTION_KEY terpisah. File `.crmbak` hanya disimpan di `04_Backup` di root Drive runtime. Metadata status, count, ukuran dan hash disimpan di backup_runs. Setelah upload, aplikasi mengunduh ulang, mencocokkan SHA-256 dan memverifikasi dekripsi sebelum menandai completed. Lease mencegah job paralel; satu completed per tanggal workspace, retry failed diizinkan. Kegagalan tampil di console dan action logs.

Default jadwal 03:00 Asia/Makassar, dapat diubah di Pengaturan > Operasional. Server memeriksa saat startup dan setiap jam; job menangkap jadwal yang terlewat pada hari yang sama. Scheduled Task Windows `CRM-Sales-LH-DailyBackup` juga terpasang dengan pemeriksaan setiap jam, sehingga worker bisa berjalan saat web ditutup. **Komputer harus menyala, jaringan tersedia dan user Windows login.** Ini bukan cron hosting produksi. Jam eksekusi aktual mengikuti pemeriksaan pertama setelah jadwal dan ketersediaan mesin.

```powershell
npm run backup:run
npm run backup:verify -- <run-id>
npm run backup:drill -- <run-id>
npm run backup:schedule
```

Backup/restore drill pertama nyata berhasil dari Drive: run `d872b17e-df7f-4cf5-831d-20105ac1ca71`, 19 tabel/0 record bisnis. Drill memulihkan ke schema test baru dan menghapus schema tersebut setelah pemeriksaan; tidak menimpa schema operasional. Restore penuh saat bencana memerlukan operator dan cutover terencana. Tidak ada tombol restore yang menimpa database aktif.

Snapshot mencakup tabel bisnis, user/hash, audit, konfigurasi dan metadata file/integrasi terenkripsi. Session, token aktivasi, percobaan auth, state OAuth, lease dan key idempotency tidak dipulihkan. Snapshot pertama dibuat sebelum migration 008; restore memakai migration sesuai versi backup. Binary dokumen di Drive tidak digandakan ke setiap snapshot, jadi kebijakan akses/retensi Drive tetap perlu dijaga. Job tidak menghapus backup lama otomatis; pantau kuota Drive dan arsipkan sesuai kebijakan operator.

Simpan BACKUP_ENCRYPTION_KEY dan APP_ENCRYPTION_KEY dalam secret store terpisah dari Drive/source. Backup key diperlukan untuk membuka snapshot; app key diperlukan membaca integrasi terenkripsi setelah recovery. Kunci tidak disertakan pada paket handoff atau file backup. Kehilangan kunci tidak dapat diperbaiki dengan reset password aplikasi.

## Kontrol dan keterbatasan

Dropdown katalog, kalender, modal, dialog konfirmasi, toast dan error memakai komponen aplikasi; focus/keyboard/reduced motion didukung. Pemilihan file dan password autofill tetap memakai fasilitas sistem/browser yang sesuai. Source/channel/industri/produk/kategori alasan tidak menerima teks arbitrer; katalog diatur terpusat dan default referensi diambil dari Configuration sumber tanpa mengimpor akun/data bisnis.

Development di `http://127.0.0.1:5173`; API port 3001. Secret berada di `~/.config/crm-sales-lh/.env`, bukan `.env.example`. OAuth aplikasi telah terhubung ke root Drive pilihan user. Produksi belum dideploy: endpoint database saat ini tidak mendukung TLS, sedangkan mode production mewajibkan TLS terverifikasi. Tidak ada data bisnis Excel asli yang dipindah otomatis.

Skill Context/Bend tidak tersedia di sesi; checkpoint, invariant, review dan pengujian menjadi metode kerja. Ponytail tidak ada di pets terhubung. Kontrol auto-resume/reset usage cap tidak tersedia; checkpoint pekerjaan ada di [WORK-CONTEXT](WORK-CONTEXT.md).


## Stagnant dan rotten days

Stagnant days menghitung hari penuh (24 jam) di stage Potential yang sama. Perpindahan stage mereset stagnant; perubahan intensity, owner dan edit administratif tidak. Rotten days menghitung hari penuh tanpa aktivitas client tercatat: aktivitas Tracking, meeting berstatus Completed, atau proposal/LoI yang telah dikonfirmasi terkirim. Membuat jadwal meeting, mengunggah lampiran, membaca kartu dan mengedit catatan tidak mereset rotten. Jika belum ada aktivitas, baseline adalah tanggal masuk Potential sendiri, bukan tanggal All Leads. Perhitungan bukan jumlah hari kerja dan terpisah dari SLA.

Default ambang peringatan stagnant 7 hari dan rotten 14 hari, dapat diubah di Pengaturan > Pipeline. Perubahan ambang berlaku langsung pada pembacaan berikutnya. Deal/Lost/Rejected dan arsip tidak menghasilkan peringatan aktif. Badge dengan ikon peringatan tampil di tabel Potential, Kanban dan detail; filter kesehatan, sortir usia, ringkasan serta laporan salesperson/ekspor mengikuti akses dan filter yang sama. Tampilan daftar/Kanban/laporan memuat ulang setiap menit selama aktif. Nilai berasal dari database dan histori aktivitas; timestamp updated_at tidak dipakai sebagai bukti interaksi client.
