<div align="center">

<img src="assets/icon.png" alt="Logo VaultKeep" width="96" height="96">

# VaultKeep

Pengelola kata sandi lokal, terenkripsi, dan offline untuk Windows, macOS, dan Linux.

Kata sandimu disimpan dalam satu berkas terenkripsi di komputermu sendiri. Tidak ada akun, server, sinkronisasi, maupun pelacakan.

[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6)](LICENSE)
[![Electron 45](https://img.shields.io/badge/Electron-45-47848f)](https://www.electronjs.org/)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-3b4a54)

[English](README.md) | Bahasa Indonesia

<br>

<img src="docs/screenshots/id/vault.png" alt="VaultKeep berbahasa Indonesia dengan tema gelap dan aksen amber: daftar lima entri di kiri dan rincian satu entri di kanan, berisi nama pengguna, kata sandi yang disembunyikan, kode sekali pakai dengan hitung mundur, dan tag" width="49%">
<img src="docs/screenshots/id/vault-light.png" alt="Jendela yang sama dengan tema terang dan warna aksen mawar" width="49%">

<sub>Data pada gambar ini hanya contoh. Saat online, VaultKeep mengambil logo asli tiap situs. Gambar ini dibuat saat offline, jadi yang tampil adalah kotak huruf.</sub>

</div>

<br>

> [!WARNING]
> **Kata sandi utama yang terlupa tidak bisa dipulihkan siapa pun, termasuk pembuat aplikasi ini.** VaultKeep tidak punya akun, server, atau reset lewat email. Vault-mu adalah satu berkas terenkripsi di komputermu, dan kata sandi utama adalah satu-satunya kuncinya.
>
> Memasang ulang aplikasi tidak membantu. Berkas vault tetap ada di disk setelah aplikasi dihapus, dan aplikasi yang baru dipasang akan meminta kata sandi utama yang sama. Layar kunci hanya punya satu jalan keluar, **Lupa kata sandi utama?**, dan jalan itu menghapus vault supaya kamu bisa mulai dari awal. Semua isinya hilang.
>
> Tulis kata sandi utamamu di kertas dan simpan di tempat aman. Simpan juga cadangan terenkripsi sesekali (Pengaturan > Data-mu > Cadangan terenkripsi).

## Fitur

| Bagian | Isinya |
| --- | --- |
| Kata sandi | Nama, situs web, nama pengguna, kata sandi, catatan, hingga 8 tag, dan bintang favorit untuk tiap entri. Pencarian mencakup nama, situs, nama pengguna, dan tag. |
| Kode sekali pakai | Tempel kunci rahasia atau tautan `otpauth://` dari pengaturan verifikasi dua langkah sebuah situs. VaultKeep menampilkan kode saat ini dengan hitung mundur (TOTP, RFC 6238). |
| Pembuat kata sandi | Karakter acak (hingga 128, dengan atau tanpa karakter yang mirip seperti 0 dan O) atau frasa sandi 3 sampai 12 kata dari daftar panjang EFF. |
| Kesehatan | Menandai kata sandi yang lemah atau dipakai ulang, semuanya di komputermu. Satu tombol memeriksa kebocoran yang diketahui tanpa mengirim kata sandinya (lihat Pertanyaan). |
| Logo situs | Ikon asli tiap situs, diambil langsung dari situsnya dan disimpan di dalam vault terenkripsi. Bisa dimatikan di Pengaturan. |
| Pindah data | Impor CSV dari Chrome, Firefox, Edge, Bitwarden, LastPass, 1Password, dan KeePass. Simpan cadangan terenkripsi. Vault buatan VaultKeep v1 ditingkatkan di tempat. |
| Penguncian | Terkunci setelah 1 sampai 30 menit tidak aktif (tidak ada pilihan "tidak pernah"), saat jendela diminimalkan, dan saat komputer tidur. |
| Tampilan | Tema gelap, terang, atau mengikuti sistem, empat warna aksen, bahasa Inggris dan Indonesia. |

## Tampilan aplikasi

Klik gambar untuk melihat ukuran penuhnya.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/id/setup.png"><img src="docs/screenshots/id/setup.png" alt="Pertama kali dibuka: cincin yang terisi saat kata sandi utama diketik, dua kolom kata sandi, kotak centang, dan tombol Buat vault"></a>
      <br><sub><b>Pertama kali dibuka.</b> Cincin terisi saat kamu mengetik. Tombolnya baru aktif setelah kata sandi melewati takik dan kamu menyatakan paham bahwa kata sandi yang hilang tidak bisa dipulihkan.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/id/unlock.png"><img src="docs/screenshots/id/unlock.png" alt="Layar kunci: cincin kosong dengan gembok, kolom kata sandi utama, tombol Buka, dan tautan Lupa kata sandi utama"></a>
      <br><sub><b>Layar kunci.</b> Kata sandi utama adalah satu-satunya jalan masuk. Tebakan yang salah diperlambat mulai dari yang ketiga.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/id/generator.png"><img src="docs/screenshots/id/generator.png" alt="Dialog Kata sandi baru dengan pembuat kata sandi terbuka: karakter acak, penggeser panjang, jenis karakter, dan usulan kata sandi beserta kekuatannya dalam bit"></a>
      <br><sub><b>Entri baru.</b> Pembuat kata sandi menghasilkan karakter acak atau frasa sandi, lengkap dengan kekuatannya dalam bit.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/id/attention.png"><img src="docs/screenshots/id/attention.png" alt="Daftar Perlu perhatian berisi dua entri yang diperingatkan karena kata sandinya dipakai ulang dan mudah ditebak, dengan tombol pemeriksaan kebocoran"></a>
      <br><sub><b>Perlu perhatian.</b> Kata sandi yang lemah atau dipakai ulang ditemukan di komputermu. Pemeriksaan kebocoran hanya mengirim awalan hash yang pendek, dan hanya saat kamu menekan tombolnya.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/id/settings.png"><img src="docs/screenshots/id/settings.png" alt="Pengaturan: tema, warna aksen, bahasa, waktu kunci otomatis, pengatur waktu papan klip, dan kata sandi utama"></a>
      <br><sub><b>Pengaturan.</b> Tema, warna aksen, bahasa, waktu kunci otomatis, dan waktu pengosongan papan klip.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/id/forgot.png"><img src="docs/screenshots/id/forgot.png" alt="Dialog Setel ulang vault: kata sandi utama yang terlupa tidak bisa dipulihkan, dan vault dihapus setelah kata ERASE diketik"></a>
      <br><sub><b>Lupa kata sandi utama?</b> Satu-satunya jalan keluar menghapus vault, dan kamu harus mengetik ERASE dulu.</sub>
    </td>
  </tr>
</table>

## Mulai pakai

1. Pasang VaultKeep atau jalankan dari kode sumber (di bawah).
2. Saat pertama dibuka, aplikasi meminta kamu membuat kata sandi utama. Setiap orang yang memasang VaultKeep membuat kata sandi utamanya sendiri: program ini tidak membawa vault maupun kata sandi bawaan.
3. Cincin di layar terisi saat kamu mengetik. Cincin itu harus melewati takik (sekitar 56 bit, dan minimal 12 karakter) sebelum tombolnya aktif. **Buatkan frasa sandi** memilih enam kata acak, sekitar 77 bit, pilihan yang bagus kalau kamu bisa menuliskannya.
4. Tambahkan entri pertamamu, atau impor berkas CSV dari browser.

## Unduh

Installer jadi dilampirkan pada setiap rilis di halaman [Releases](../../releases).

| Sistem | Berkas | Catatan |
| --- | --- | --- |
| Windows (x64) | `VaultKeep-<versi>-win-x64-setup.exe`, atau `-portable.exe` | Belum ditandatangani. SmartScreen memberi peringatan saat pertama dijalankan: More info, lalu Run anyway. |
| macOS | `.dmg` atau `.zip`, x64 untuk Intel dan arm64 untuk Apple Silicon | Belum ditandatangani dan belum dinotarisasi. macOS meminta konfirmasi saat pertama dibuka. |
| Linux (x64) | `.AppImage` atau `.deb` | AppImage butuh `libfuse2` di Debian dan Kali. `.deb` dipasang dengan `sudo apt install ./berkas.deb`. |

Periksa unduhanmu sebelum dibuka: `sha256sum -c SHA256SUMS.txt` (macOS: `shasum -a 256 -c SHA256SUMS.txt`). Untuk rilis yang dibuat oleh workflow repositori ini, `gh attestation verify <berkas> --repo albatany/vaultkeep` membuktikan dari mana berkas itu berasal. [docs/BUILD.md](docs/BUILD.md) (dalam bahasa Inggris) berisi langkah rinci untuk tiap sistem, termasuk cara membuat installer sendiri.

## Jalankan dari kode sumber

Kamu butuh [Node.js](https://nodejs.org/) 22 atau lebih baru dan Git.

```bash
git clone https://github.com/albatany/vaultkeep.git
cd vaultkeep
npm install
npm start
```

Untuk membuat installer, jalankan perintah sesuai sistem yang kamu pakai. Hasilnya ada di folder `dist/`.

```bash
npm run dist:win     # Windows: setup dan portable .exe
npm run dist:mac     # macOS: .dmg dan .zip untuk Intel dan Apple Silicon
npm run dist:linux   # Linux: .AppImage dan .deb
```

Satu sistem membangun untuk dirinya sendiri: .exe dibuat di Windows, .dmg di macOS, .AppImage dan .deb di Linux. Kalau kamu tidak punya ketiganya, workflow GitHub Actions di repositori ini membangun ketiganya sekaligus setiap kali kamu mendorong tag `v*`.

### Ringkasan per sistem

**Windows 11** (PowerShell):

```powershell
winget install OpenJS.NodeJS.LTS Git.Git
# tutup lalu buka lagi terminalnya, lalu:
git clone https://github.com/albatany/vaultkeep.git
cd vaultkeep
npm install
npm start
npm run dist:win
```

**Debian dan Kali** (pakai pengguna biasa, bukan root):

```bash
node -v            # harus v22 atau lebih baru; kalau lebih lama, pasang lewat nodejs.org/en/download
git clone https://github.com/albatany/vaultkeep.git
cd vaultkeep
npm install
npm start
npm run dist:linux
sudo apt install ./dist/VaultKeep-*-linux-amd64.deb
```

Untuk menjalankan AppImage: `sudo apt install libfuse2` (di Debian 13 dan Kali terbaru namanya `libfuse2t64`), lalu `chmod +x VaultKeep-*.AppImage && ./VaultKeep-*.AppImage`. Masalah umum dan cara mengeceknya ada di [docs/BUILD.md](docs/BUILD.md).

## Cara VaultKeep melindungi vault-mu

- Vault dienkripsi dengan AES-256-GCM. Kuncinya berasal dari kata sandi utamamu lewat scrypt, yang butuh memori 128 MiB untuk setiap tebakan. Menebak secara offline jadi lambat dan sulit dipercepat dengan kartu grafis.
- Perubahan apa pun pada berkas, termasuk header-nya, membuat berkas gagal dibuka. Kata sandi salah dan berkas rusak sengaja dibuat tampak sama.
- Kunci dan data yang sudah didekripsi hanya ada di proses utama program, dan hanya selama vault terbuka. Jendela menerima nama dan nama pengguna untuk daftar. Kata sandi baru sampai ke jendela saat kamu menekan Tampilkan.
- Penyalinan juga terjadi di proses utama. Papan klip dikosongkan setelah 10 sampai 60 detik (bawaan 20) dan saat kamu mengunci atau keluar, kecuali kamu sudah menyalin hal lain.
- Jendela tidak bisa menjangkau internet, membuka halaman lain, atau menjalankan kode dari tempat selain aplikasi itu sendiri. Kebijakan keamanan konten yang ketat, sandbox Chromium, dan lapisan pesan yang diperiksa menegakkan hal itu.
- Percobaan buka kunci yang gagal diperlambat mulai dari yang ketiga, oleh proses utama.
- Kamu bisa membuka berkas vault tanpa VaultKeep: [docs/verify-vault.py](docs/verify-vault.py) mendekripsinya dengan alat Python standar, jadi datamu tidak pernah terikat pada program ini.

Semua ini tidak membuat vault mustahil ditembus. Malware yang berjalan di komputermu sebagai kamu, orang yang duduk di depan komputermu yang sedang terbuka, dan kata sandi utama yang lemah semuanya bisa melewatinya. [SECURITY.md](SECURITY.md) (dalam bahasa Inggris) menjelaskan apa yang dilindungi, apa yang tidak, dan batas-batas yang sudah diketahui.

## Dibuat dengan

| Bagian | Yang dipakai |
| --- | --- |
| Bahasa | JavaScript (ES modules). Python 3 hanya muncul di `docs/verify-vault.py` yang opsional. |
| Cangkang aplikasi | [Electron](https://www.electronjs.org/) 45, yang membawa Chromium 156 dan Node.js 24 |
| Antarmuka | HTML, CSS, dan JavaScript biasa. Tanpa framework, tanpa bundler, dan tanpa dependensi runtime. |
| Kriptografi | `node:crypto` bawaan Node: scrypt, AES-256-GCM, dan HMAC. |
| Font | Bricolage Grotesque, Instrument Sans, dan JetBrains Mono, disertakan (SIL Open Font License). |
| Pengemasan | [electron-builder](https://www.electron.build/): NSIS dan portable (Windows), DMG dan ZIP (macOS), AppImage dan deb (Linux). |
| Pengujian | `node:test` untuk unit, [Playwright](https://playwright.dev/) untuk menjalankan aplikasi aslinya. |
| Otomatisasi | GitHub Actions di Linux, Windows, dan macOS. |

## Data di disk

| Sistem | Folder |
| --- | --- |
| Windows | `%APPDATA%\VaultKeep` |
| macOS | `~/Library/Application Support/VaultKeep` |
| Linux | `~/.config/VaultKeep` |

Pengaturan > Data-mu > Folder vault membukanya. Berkas yang penting:

| Berkas | Isinya |
| --- | --- |
| `vault.vk` | Vault terenkripsi. Ini berkas yang perlu dicadangkan. |
| `vault.vk.bak` | Versi sebelum penyimpanan terakhir, juga terenkripsi. Dihapus saat kamu mengganti kata sandi utama. |
| `state.json` | Hitungan percobaan buka kunci yang gagal. |
| `prefs.json` | Tema, bahasa, dan pengaturan lain. Tidak berisi rahasia. |

Folder itu juga berisi berkas pendukung milik Chromium. Menghapus program tidak menyentuh folder ini, dengan sengaja, supaya memasang ulang tidak pernah menghapus vault.

## Pintasan keyboard

Di macOS pakai ⌘ di tempat tabel menulis Ctrl.

| Tombol | Fungsi |
| --- | --- |
| Ctrl F | Cari |
| Ctrl N | Kata sandi baru |
| Ctrl L | Kunci |
| Ctrl Shift C | Salin kata sandi entri yang dipilih |
| Ctrl Shift U | Salin nama penggunanya |
| Esc | Tutup dialog atau kosongkan pencarian |

## Pertanyaan

<details>
<summary>Apakah mustahil ditembus?</summary>

Tidak, dan berhati-hatilah pada alat apa pun yang mengklaim begitu. Kriptografinya standar dan dipakai dengan cara yang lazim, tetapi bagian yang paling lemah adalah kata sandi utama yang kamu pilih. Orang yang menyalin berkas vault-mu bisa mencoba kata sandi di perangkat kerasnya sendiri selama ia mau. scrypt membuat tiap percobaan mahal, dan frasa sandi acak yang panjang membuat jumlah percobaan yang dibutuhkan tidak masuk akal. Malware yang berjalan di komputermu saat vault terbuka bisa melihat apa yang kamu lihat. [SECURITY.md](SECURITY.md) berisi rinciannya.

</details>

<details>
<summary>Saya lupa kata sandi utama. Bisakah direset?</summary>

Vault tidak bisa dibuka tanpa kata sandi itu, dan tidak ada yang bisa membukanya untukmu. Satu-satunya pilihan adalah tautan **Lupa kata sandi utama?** di layar kunci. Tautan itu meminta kamu mengetik ERASE, menghapus vault, lalu membiarkan kamu membuat yang baru. Semua kata sandi di vault lama hilang. Cadangan yang kamu simpan sebelumnya tetap butuh kata sandi utama yang dipakai saat cadangan itu dibuat.

</details>

<details>
<summary>Apakah aplikasi ini terhubung ke internet?</summary>

Hanya untuk dua hal, dan keduanya kamu yang mengatur. Pertama, logo situs: aplikasi meminta ikon ke setiap situs, dan itu bisa dimatikan di Pengaturan > Privasi. Kedua, pemeriksaan kebocoran, yang hanya berjalan saat kamu menekan tombolnya. Pemeriksaan itu mengirim lima karakter pertama dari hash SHA-1 tiap kata sandi ke [Have I Been Pwned](https://haveibeenpwned.com/Passwords), lalu layanan itu membalas dengan semua hash yang diawali sama, jadi ia tidak pernah tahu kata sandinya atau hash lengkapnya. Tidak ada akun, telemetri, atau pengecekan pembaruan. Jendela aplikasinya sendiri tidak bisa membuat permintaan jaringan.

</details>

<details>
<summary>Kenapa Windows atau macOS memberi peringatan saat saya membukanya?</summary>

Installernya belum ditandatangani kode. Penandatanganan butuh sertifikat berbayar atas nama penerbit, dan proyek ini belum punya. Windows SmartScreen menampilkan "Windows protected your PC" (pilih More info, lalu Run anyway). Gatekeeper di macOS meminta kamu menyetujui aplikasi di Pengaturan Sistem > Privasi & Keamanan. Cocokkan dulu unduhanmu dengan `SHA256SUMS.txt`. [docs/BUILD.md](docs/BUILD.md) menjelaskan keduanya langkah demi langkah.

</details>

<details>
<summary>Bagaimana cara memindahkan vault ke komputer lain?</summary>

Simpan cadangan terenkripsi (Pengaturan > Data-mu > Cadangan terenkripsi), salin berkas `.vk` ke komputer baru, lalu di layar pertama pilih **Pulihkan dari cadangan**. Kamu butuh kata sandi utama yang dipakai saat cadangan dibuat.

</details>

<details>
<summary>Apakah ada sinkronisasi, ekstensi browser, atau aplikasi ponsel?</summary>

Tidak ada. VaultKeep sengaja tetap di satu komputer, karena setiap layanan sinkronisasi dan setiap sambungan ke browser adalah satu tempat lagi tempat vault bisa bocor. Kalau mau memakai vault yang sama di dua komputer, salin cadangannya sendiri.

</details>

<details>
<summary>Kenapa saya bisa mengimpor CSV tetapi tidak bisa mengekspornya?</summary>

Berkas CSV menyimpan setiap kata sandi sebagai teks biasa, dan ekspor yang bocor adalah salah satu cara paling umum vault kata sandi terbongkar. VaultKeep membaca CSV supaya kamu bisa pindah masuk, tetapi tidak pernah menulisnya. Pakai cadangan terenkripsi untuk pindah keluar. Setelah impor, hapus berkas CSV-nya.

</details>

<details>
<summary>Apakah sudah diaudit?</summary>

Belum ada profesional keamanan dari luar yang meninjaunya. Aplikasi ini ditulis berdasarkan model ancaman tertulis, dan pengujian otomatis menjalankan aplikasi aslinya untuk memeriksa perilaku yang dijelaskan di sini. Penulis juga menjalankan tinjauan kode terstruktur dengan asisten AI. Hasilnya dua masalah nyata yang sudah diperbaiki, dan [laporannya](docs/security-audit/REPORT.md) (dalam bahasa Inggris) menyebutkan apa adanya apa yang tidak tercakup oleh tinjauan satu pihak itu. Baca [SECURITY.md](SECURITY.md) sebelum kamu mempercayakan sesuatu yang tidak bisa diganti.

</details>

## Pengujian

```bash
npm test                  # uji unit
npm run contrast          # kontras teks di setiap tema (WCAG 2.2 AA)
npm run test:e2e          # menjalankan aplikasi aslinya dengan Playwright; butuh layar
npm run test:packaged -- dist/linux-unpacked/vaultkeep   # uji cepat aplikasi hasil build
```

Di mesin Linux tanpa layar, taruh `xvfb-run -a` di depan perintah end-to-end.

## Struktur proyek

```
main.js        proses utama: jendela, pesan, penguncian, papan klip
preload.cjs    jembatan kecil yang dibekukan antara jendela dan proses utama
src/           format vault, entri, kode sekali pakai, CSV, ikon, pemeriksaan kebocoran, pemeriksaan input
renderer/      antarmuka (HTML, CSS, JavaScript) dan penilai kekuatan kata sandi
test/          uji unit dan uji end-to-end
scripts/       tangkapan layar, daftar kata, dan pemeriksaan kontras
docs/          BUILD.md, verify-vault.py, dan gambar yang dipakai di sini
```

## Lisensi dan kredit

Lisensi MIT. Hak cipta © 2026 Albatany. Lihat [LICENSE](LICENSE).

Daftar kata untuk frasa sandi adalah EFF Large Wordlist (CC BY 3.0 US). Font memakai SIL Open Font License. Pengukur kekuatan belajar dari daftar kata turunan zxcvbn-ts, data kata sandi bocor milik Mark Burnett, dan OpenSubtitles. [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) memuat daftar lengkap dan lisensinya.

<div align="center">

<sub>© 2026 Albatany</sub>

</div>
