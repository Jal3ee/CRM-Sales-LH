# Field dan workflow CRM Sales LH v0.4

19 Oktober 2026. Perubahan mengikuti permintaan terbaru pengguna; stage tidak lagi menentukan intensity secara otomatis.

## All Leads sebagai master perusahaan

Company ID memakai kode LD yang dihasilkan sistem, unik dan tidak bisa diketik ulang. Field profil: nama perusahaan, industri, skala, alamat dan Kota dari dropdown. PIC internal serta informasi kontak tetap tersedia. Tanggal masuk dan Week dicatat server otomatis, bukan field tanggal manual.

Source Awal dipilih dari katalog. In/Out dihitung melalui Pengaturan > Master Data > Pemetaan Source ke In/Out. Format setiap baris adalah Source|Inbound, Source|Outbound atau Source|Retensi. Default Outbound, BD Outbound dan LinkedIn B2B dipetakan Outbound; sumber lain pada katalog awal dipetakan Inbound, kecuali label retensi. Mapping ini dapat disesuaikan dengan klasifikasi bisnis. Source baru wajib dipetakan sebelum digunakan. In/Out tidak dapat ditimpa dari formulir/API lead.

Kota memakai katalog operasional awal kota-kota umum dan ibu kota provinsi. Ini bukan klaim daftar administrasi nasional lengkap; tambahkan kota/kabupaten layanan melalui Configuration sebelum dipilih. Katalog mendukung sampai 800 pilihan dan menghindari variasi ejaan manual.

## Potential: satu perusahaan, banyak proyek

Setiap Potential mendapat ID Project OPP sendiri, PIC, nama perusahaan/Company ID dari relasi All Leads, Funnel, Product Interest, PIC Client, nomor kontak, email, Budget IDR, Authority, Needs, Timeline, tindak lanjut dan catatan. Funnel awal Prospect/Decision mengikuti sumber Excel, terpisah dari stage dan intensity; dapat dikelola di master.

Tanggal masuk Potential adalah waktu proyek dibuat. Nilai tersebut tidak disalin dari tanggal masuk master perusahaan. Satu All Leads dapat memiliki banyak Potential dengan ID, tanggal masuk, Week, stage, BANT dan histori masing-masing. Nomor kontak manual dinormalisasi: 08... atau 62... menjadi +62..., sementara nomor internasional lain memakai +kode-negara; nomor ambigu ditolak. Email divalidasi. Nominal disimpan exact dua desimal dan ditampilkan Rupiah. Nomor Excel yang tidak valid tetap disimpan dalam provenance/legacyPhone untuk review, bukan dipaksakan menjadi nomor yang salah.

Form tambah/edit Potential dibagi menjadi Identitas & Kontak, Kualifikasi BANT, serta Pipeline & Catatan. Nilai tetap tersimpan ketika berpindah tab; validasi field mengarahkan ke bagian yang relevan. Detail drawer menyediakan Ringkasan, BANT, Meeting, Proposal/LoI, Handover & Closing, Riwayat Tahap, Aktivitas, Berkas dan Relasi. Tab dapat digeser horizontal ketika ruang terbatas.

## Stage dan intensity

Potential otomatis terlihat di Leads Tracking karena memakai record yang sama, bukan membuat salinan tracking. Stage dan intensity adalah dua dropdown terpisah:

- Stage: Pre-Meeting, Initial Meeting, Proposal Sent, Negotiation, LOI, CS/MoU; terminal melalui persetujuan Deal atau tindakan Lost Deal/Rejected.
- Intensity: Cold, Warm, Hot. Wajib memiliki nilai; default proyek baru Pre-Meeting/Cold.

Drag tahap mempertahankan intensity saat ini. Ubah tahap membuka kedua input berdampingan. Negotiation/Cold atau Initial Meeting/Hot dapat dipilih sesuai kondisi nyata. Warm/Hot tetap memerlukan Budget positif serta Authority, Needs dan Timeline lengkap. Persetujuan Deal tetap memerlukan BANT dan produk, lalu menutup outcome won/Hot. Perubahan intensity pada tahap yang sama tidak mereset SLA tahap.

Setiap perubahan stage/intensity/outcome/owner menyimpan actor, sumber command, tanggal/waktu, alasan, versi dan durasi. Riwayat menggunakan pagination cursor sehingga dapat dimuat kembali sampai awal proyek, tanpa terpotong pada 200 event terbaru. Histori yang tidak pernah tercatat pada workbook lama tidak direkayasa.

## Outbound

Field: PIC internal, nama perusahaan, PIC Client, LinkedIn HTTPS, WhatsApp internasional, email, status kontak, campaign, next action, catatan, tanggal masuk dan Week otomatis. Status kontak: Not contacted yet, Contacted, Connected, No response, Response. Stage terpisah: Awareness, Interest, Cold. Stage outbound tidak memakai stage Potential. Meneruskan prospect ke All Leads tetap mempertahankan hubungan asalnya.

## Meeting dan Google Calendar

Meeting mencatat jenis Initial Meeting/Negotiation Meeting/Follow-up/Closing, judul, nama PIC Client, mulai/selesai, zona waktu, lokasi/tautan, email peserta, catatan/evaluasi serta Scheduled/Completed/Cancelled. Jadwal tidak disamakan dengan tanggal meeting selesai dan tidak otomatis melompati stage. Hasil/status meeting dan perubahan tercatat pada timeline.

Meeting disimpan di CRM terlebih dahulu. Tombol sinkron mengirim event ke primary calendar akun Google workspace yang dihubungkan; ini kalender bersama aplikasi, bukan OAuth personal per salesperson. Undangan peserta memerlukan konfirmasi eksplisit. Event ID stabil mencegah event duplikat ketika retry. Edit/cancel di CRM memerlukan sinkron ulang; perubahan dari Calendar eksternal belum ditarik otomatis ke CRM. Tidak ada event/undangan nyata yang dikirim selama pengujian dummy.

Aktivasi pada Google Cloud project OAuth yang sama:

1. Aktifkan Google Calendar API.
2. Tambahkan Authorized redirect URI `http://127.0.0.1:5173/api/v1/calendar/callback` pada OAuth web client. Hosting lain memakai APP_ORIGIN masing-masing, atau GOOGLE_CALENDAR_REDIRECT_URI di environment eksternal.
3. Masuk console dengan MFA, buka Pengaturan > Integrasi > Hubungkan Google Calendar dan berikan consent Calendar events.
4. Kembali ke tab Meeting lalu sinkronkan jadwal yang dipilih.

Izin Drive tidak otomatis memberi akses Calendar. Fitur dibangun dan adapter/retry diuji dengan respons sintetis; Calendar live baru dapat berjalan setelah API, callback dan consent di akun Google diselesaikan. Error koneksi tidak menghilangkan meeting lokal.

Implementasi mengikuti [Events insert](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) dan [OAuth web server flow](https://developers.google.com/identity/protocols/oauth2/web-server): scope calendar.events, start/end timezone, client-generated ID dan sendUpdates.

## Proposal / LoI

Urutan wajib: catat jenis dan tanggal client request, simpan request, unggah lampiran ke Drive, lalu Konfirmasi pengiriman. Lampiran proposal belum tersedia sebelum request disimpan. File harus milik Potential yang sama. Tanggal request masa depan ditolak. Tanggal kirim diambil dari server saat operator mengonfirmasi bahwa file sudah dikirim, bukan tanggal yang diketik manual. CRM tidak mengirim email proposal otomatis. Proposal Sent tidak dapat diedit langsung; gunakan request baru untuk revisi. Draft dapat diedit/dibatalkan dan histori tetap tersimpan.

## Handover dan closing

Belum, Partial dan Full adalah status handover. Partial/Full wajib memilih CL permanen aktif. Partial mempertahankan PIC proyek; Full memindahkan PIC ke CL penerima. Tanggal handover diambil saat tindakan berhasil. Perubahan PIC biasa tidak dianggap handover CL. Histori handover append-only mencatat target, status, actor, waktu dan alasan. Aksi Deal ditahan ketika handover inline masih disimpan agar tidak memakai versi data lama.

Lost/Rejected tetap memakai dropdown kategori alasan dan catatan, dengan timestamp server. Semua milestone tetap berkaitan dengan Project ID masing-masing.

## Tanggal dan Week

Server menyimpan entered_at, entered_on, entered_week dan entered_week_year. Week menggunakan ISO-8601, awal Senin; misalnya 1 Oktober 2026 adalah W40. Tahun ISO ditampilkan untuk menghindari ambiguitas pergantian tahun. Tanggal/Week masuk tidak berubah saat edit atau saat pindah stage. Nilai baru mengikuti timezone workspace saat dibuat; perubahan timezone tidak menulis ulang histori lama. Tabel/detail/export menyertakan metadata masuk, dan histori menampilkan tanggal perjalanan stage.

Data bisnis asli belum diimpor. Dummy hanya berada pada schema test terisolasi dan dibersihkan. Batas produksi/TLS, backup dan role tetap mengikuti [OPERATIONS](OPERATIONS.md).
