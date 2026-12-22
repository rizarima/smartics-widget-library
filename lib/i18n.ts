import { ADMIN_D } from './i18n-admin';
import type { Lang, T, Vars } from './types';

// UI text in Indonesian (default), English and Vietnamese; the visitor's choice is kept in the "lang" cookie
export const LANGS: [Lang, string, string][] = [['id', 'ID', 'Bahasa Indonesia'], ['en', 'EN', 'English'], ['vi', 'VI', 'Tiếng Việt']];
export const DEFAULT_LANG: Lang = 'id';
export const LANG_COOKIE = 'lang';
export const normLang = (l?: string | null): Lang => (LANGS.some(([k]) => k === l) ? (l as Lang) : DEFAULT_LANG);
const LOCALE: Record<Lang, string> = { id: 'id-ID', en: 'en-GB', vi: 'vi-VN' };

const D: Record<string, string[]> = {
  'site.tagline': ['Widget untuk SCADA SmartICS', 'Widgets for SmartICS SCADA', 'Widget cho SCADA SmartICS'],
  'site.desc': ['Library widget SCADA SmartICS: lihat, simulasikan, dan unduh widget.', 'SmartICS SCADA widget library: browse, simulate and download widgets.', 'Thư viện widget SCADA SmartICS: xem, mô phỏng và tải widget.'],
  'nav.dashboard': ['Dashboard', 'Dashboard', 'Trang chủ'],
  'nav.widgets': ['Widget', 'Widgets', 'Widget'],
  'nav.news': ['Berita', 'News', 'Tin tức'],
  'nav.packages': ['Package', 'Packages', 'Gói'],
  'nav.updates': ['Update', 'Updates', 'Cập nhật'],
  'nav.create': ['Buat Widget', 'Create widget', 'Tạo widget'],
  'nav.admin': ['Admin', 'Admin', 'Admin'],
  'nav.login': ['Login', 'Log in', 'Đăng nhập'],
  'nav.register': ['Daftar Partner', 'Become a Partner', 'Đăng ký đối tác'],
  'nav.logout': ['Keluar', 'Log out', 'Đăng xuất'],
  'nav.profile': ['Profil saya', 'My profile', 'Hồ sơ của tôi'],
  'nav.language': ['Bahasa', 'Language', 'Ngôn ngữ'],
  'role.superadmin': ['Superadmin', 'Superadmin', 'Superadmin'],
  'role.member': ['Member', 'Member', 'Thành viên'],
  'role.partner': ['Partner', 'Partner', 'Đối tác'],
  'role.admin': ['Admin', 'Admin', 'Admin'],
  'role.pending': [' · menunggu persetujuan', ' · awaiting approval', ' · đang chờ duyệt'],
  'new': ['BARU', 'NEW', 'MỚI'],
  'notfound.title': ['Halaman tidak ditemukan', 'Page not found', 'Không tìm thấy trang'],
  'notfound.back': ['Kembali ke daftar widget', 'Back to the widget list', 'Quay lại danh sách widget'],

  'home.lead': ['{n} widget SCADA siap pakai untuk SmartICS. Cari widget, coba simulasinya langsung di browser, lalu unduh atau minta detailnya.', '{n} ready-to-use SCADA widgets for SmartICS. Find a widget, try its simulation right in the browser, then download it or request details.', '{n} widget SCADA sẵn dùng cho SmartICS. Tìm widget, thử mô phỏng ngay trên trình duyệt, rồi tải về hoặc yêu cầu chi tiết.'],
  'home.searchPh': ['Cari widget: valve, tank, pump…', 'Search widgets: valve, tank, pump…', 'Tìm widget: valve, tank, pump…'],
  'search': ['Cari', 'Search', 'Tìm'],
  'search.widget': ['Cari widget', 'Search widgets', 'Tìm widget'],
  'search.widgetPh': ['Cari widget…', 'Search widgets…', 'Tìm widget…'],
  'home.total': ['Total widget', 'Total widgets', 'Tổng số widget'],
  'home.latestWidgets': ['Widget terbaru', 'Latest widgets', 'Widget mới nhất'],
  'home.allWidgets': ['Semua widget', 'All widgets', 'Tất cả widget'],
  'home.latestPackages': ['Package terbaru', 'Latest packages', 'Gói mới nhất'],
  'home.allPackages': ['Semua package', 'All packages', 'Tất cả gói'],
  'home.latestUpdates': ['Update terbaru', 'Latest updates', 'Cập nhật mới nhất'],
  'home.latestNews': ['Berita terbaru', 'Latest news', 'Tin mới nhất'],
  'all': ['Semua', 'All', 'Tất cả'],
  'nWidgets': ['{n} widget', '{n} widgets', '{n} widget'],

  'list.summary': ['{n} widget', '{n} widgets', '{n} widget'],
  'list.inCat': [' di kategori {c}', ' in {c}', ' trong danh mục {c}'],
  'list.forQ': [' untuk "{q}"', ' for "{q}"', ' cho "{q}"'],
  'list.showing': [' · menampilkan {a}–{b}', ' · showing {a}–{b}', ' · hiển thị {a}–{b}'],
  'list.none': ['Tidak ada widget yang cocok.', 'No matching widgets.', 'Không có widget phù hợp.'],
  'list.showAll': ['Tampilkan semua', 'Show all', 'Hiện tất cả'],
  'list.pages': ['Halaman', 'Pages', 'Trang'],
  'list.prev': ['Sebelumnya', 'Previous', 'Trước'],
  'list.next': ['Berikutnya', 'Next', 'Tiếp'],

  'w.download': ['Download widget', 'Download widget', 'Tải widget'],
  'w.waiting': ['Menunggu persetujuan admin', 'Awaiting admin approval', 'Đang chờ admin duyệt'],
  'w.loginToDownload': ['Login untuk download', 'Log in to download', 'Đăng nhập để tải'],
  'w.file': ['File', 'File', 'Tệp'],
  'w.added': ['ditambahkan {d}', 'added {d}', 'thêm ngày {d}'],
  'w.downloadNote': ['Download untuk member SmartICS dan partner yang sudah disetujui.', 'Downloads are for SmartICS members and approved partners.', 'Chỉ thành viên SmartICS và đối tác đã được duyệt mới tải được.'],
  'w.registerPartner': ['Daftar sebagai partner', 'Register as a partner', 'Đăng ký làm đối tác'],
  'w.reviewing': ['Akun partner Anda sedang ditinjau admin. Anda akan menerima WhatsApp begitu disetujui.', 'Your partner account is being reviewed by an admin. You will get a WhatsApp message once it is approved.', 'Tài khoản đối tác của bạn đang được admin xem xét. Bạn sẽ nhận tin nhắn WhatsApp khi được duyệt.'],
  'w.properties': ['Properties', 'Properties', 'Thuộc tính'],
  'w.propsNote': ['Pengaturan yang muncul di SmartICS saat widget dipasang, dan apa yang bisa dilakukan dengannya.', 'Settings that appear in SmartICS when the widget is placed, and what they do.', 'Các thiết lập xuất hiện trong SmartICS khi đặt widget, và chức năng của chúng.'],
  'w.colProp': ['Properti', 'Property', 'Thuộc tính'],
  'w.colType': ['Tipe', 'Type', 'Kiểu'],
  'w.colDesc': ['Fungsi', 'Purpose', 'Chức năng'],
  'w.related': ['Widget terkait', 'Related widgets', 'Widget liên quan'],
  'w.seeCat': ['Lihat {c}', 'See {c}', 'Xem {c}'],

  'req.button': ['Request detail', 'Request details', 'Yêu cầu chi tiết'],
  'req.title': ['Request widget', 'Request a widget', 'Yêu cầu widget'],
  'req.note': ['Isi data Anda. Setelah dikirim, WhatsApp akan terbuka dengan pesan untuk widget', 'Fill in your details. WhatsApp will open with a message about the widget', 'Điền thông tin của bạn. WhatsApp sẽ mở với tin nhắn về widget'],
  'req.send': ['Kirim via WhatsApp', 'Send via WhatsApp', 'Gửi qua WhatsApp'],
  'req.msg': ['Hi! saya {name} ({email}) dari {company}, saya membutuhkan detail tentang widget {w} ({slug}).', 'Hi! I am {name} ({email}) from {company}, I would like details about the widget {w} ({slug}).', 'Xin chào! Tôi là {name} ({email}) từ {company}, tôi cần thông tin chi tiết về widget {w} ({slug}).'],
  'cancel': ['Batal', 'Cancel', 'Hủy'],
  'f.name': ['Nama', 'Name', 'Họ tên'],
  'f.fullName': ['Nama lengkap', 'Full name', 'Họ và tên'],
  'f.company': ['Perusahaan (PT)', 'Company', 'Công ty'],
  'f.companyPh': ['PT …', 'Company name…', 'Tên công ty…'],
  'f.phone': ['No. WhatsApp', 'WhatsApp number', 'Số WhatsApp'],
  'f.phoneHint': ['notifikasi persetujuan dikirim ke nomor ini', 'the approval notice is sent to this number', 'thông báo duyệt sẽ được gửi tới số này'],
  'f.phonePh': ['0812…', '+62 812…', '+84 9…'],
  'f.email': ['Email', 'Email', 'Email'],
  'f.password': ['Password', 'Password', 'Mật khẩu'],
  'f.passwordHint': ['minimal 6 karakter', 'at least 6 characters', 'tối thiểu 6 ký tự'],

  'auth.loginLead': ['Masuk sebagai member SmartICS atau partner untuk mengunduh widget.', 'Sign in as a SmartICS member or partner to download widgets.', 'Đăng nhập với tư cách thành viên hoặc đối tác SmartICS để tải widget.'],
  'auth.noAccount': ['Belum punya akun?', 'No account yet?', 'Chưa có tài khoản?'],
  'auth.registerLink': ['Daftar sebagai partner SmartICS', 'Register as a SmartICS partner', 'Đăng ký làm đối tác SmartICS'],
  'auth.memberNote': ['Akun member dibuat oleh tim SmartICS.', 'Member accounts are created by the SmartICS team.', 'Tài khoản thành viên do đội ngũ SmartICS tạo.'],
  'auth.registerTitle': ['Daftar Partner SmartICS', 'SmartICS Partner Registration', 'Đăng ký đối tác SmartICS'],
  'auth.registerLead': ['Setelah mendaftar, admin akan meninjau akun Anda. Begitu disetujui, Anda menerima WhatsApp dan bisa mengunduh semua widget.', 'After you register, an admin will review your account. Once approved, you get a WhatsApp message and can download all widgets.', 'Sau khi đăng ký, admin sẽ xem xét tài khoản của bạn. Khi được duyệt, bạn sẽ nhận tin nhắn WhatsApp và có thể tải tất cả widget.'],
  'auth.haveAccount': ['Sudah punya akun?', 'Already have an account?', 'Đã có tài khoản?'],
  'auth.disabled': ['Login belum aktif: database Supabase belum dihubungkan (lihat README).', 'Login is not active yet: the Supabase database is not connected (see README).', 'Chưa thể đăng nhập: cơ sở dữ liệu Supabase chưa được kết nối (xem README).'],
  'auth.busy': ['Memproses…', 'Processing…', 'Đang xử lý…'],
  'auth.submitRegister': ['Daftar sebagai partner', 'Register as partner', 'Đăng ký làm đối tác'],
  'auth.checkEmail': ['Pendaftaran berhasil. Cek email Anda untuk konfirmasi. Setelah itu admin akan meninjau akun Anda.', 'Registration successful. Check your email to confirm. After that an admin will review your account.', 'Đăng ký thành công. Hãy kiểm tra email để xác nhận. Sau đó admin sẽ xem xét tài khoản của bạn.'],
  'auth.err.Invalid login credentials': ['Email atau password salah.', 'Wrong email or password.', 'Sai email hoặc mật khẩu.'],
  'auth.err.User already registered': ['Email ini sudah terdaftar. Silakan login.', 'This email is already registered. Please log in.', 'Email này đã được đăng ký. Vui lòng đăng nhập.'],
  'auth.err.Email not confirmed': ['Email belum dikonfirmasi. Cek kotak masuk Anda.', 'Email not confirmed yet. Check your inbox.', 'Email chưa được xác nhận. Hãy kiểm tra hộp thư.'],
  'auth.err.email rate limit exceeded': ['Terlalu banyak email dikirim. Coba lagi nanti.', 'Too many emails sent. Please try again later.', 'Đã gửi quá nhiều email. Vui lòng thử lại sau.'],
  'pend.title': ['Pendaftaran diterima', 'Registration received', 'Đã nhận đăng ký'],
  'pend.activeTitle': ['Akun Anda sudah aktif', 'Your account is active', 'Tài khoản của bạn đã hoạt động'],
  'pend.active': ['Anda sudah bisa mengunduh semua widget.', 'You can now download all widgets.', 'Bạn đã có thể tải tất cả widget.'],
  'pend.thanks': ['Terima kasih{name}. Admin SmartICS sedang meninjau akun partner Anda. Notifikasi akan dikirim ke WhatsApp {phone} setelah disetujui.', 'Thank you{name}. A SmartICS admin is reviewing your partner account. A notification will be sent to WhatsApp {phone} once approved.', 'Cảm ơn{name}. Admin SmartICS đang xem xét tài khoản đối tác của bạn. Thông báo sẽ được gửi tới WhatsApp {phone} sau khi được duyệt.'],
  'pend.yourPhone': ['Anda', 'your number', 'của bạn'],
  'pend.see': ['Lihat widget', 'Browse widgets', 'Xem widget'],

  'prof.title': ['Profil saya', 'My profile', 'Hồ sơ của tôi'],
  'prof.lead': ['Ubah nama, foto, email, dan password akun Anda.', 'Change your name, photo, email and password.', 'Thay đổi tên, ảnh, email và mật khẩu của bạn.'],
  'prof.role': ['Peran', 'Role', 'Vai trò'],
  'prof.photo': ['Foto profil', 'Profile photo', 'Ảnh đại diện'],
  'prof.photoHint': ['PNG, JPG, WEBP, GIF atau AVIF, maksimal 5 MB', 'PNG, JPG, WEBP, GIF or AVIF, up to 5 MB', 'PNG, JPG, WEBP, GIF hoặc AVIF, tối đa 5 MB'],
  'prof.photoErrType': ['Format foto tidak didukung.', 'This photo format is not supported.', 'Định dạng ảnh không được hỗ trợ.'],
  'prof.photoErrSize': ['Foto lebih dari 5 MB.', 'The photo is larger than 5 MB.', 'Ảnh lớn hơn 5 MB.'],
  'prof.changePhoto': ['Ganti foto', 'Change photo', 'Đổi ảnh'],
  'prof.removePhoto': ['Hapus foto', 'Remove photo', 'Xóa ảnh'],
  'prof.photoSaved': ['Foto profil diperbarui.', 'Profile photo updated.', 'Đã cập nhật ảnh đại diện.'],
  'prof.data': ['Data diri', 'Personal details', 'Thông tin cá nhân'],
  'prof.save': ['Simpan', 'Save', 'Lưu'],
  'prof.saved': ['Profil tersimpan.', 'Profile saved.', 'Đã lưu hồ sơ.'],
  'prof.emailTitle': ['Ganti email', 'Change email', 'Đổi email'],
  'prof.currentEmail': ['Email saat ini', 'Current email', 'Email hiện tại'],
  'prof.newEmail': ['Email baru', 'New email', 'Email mới'],
  'prof.changeEmail': ['Ganti email', 'Change email', 'Đổi email'],
  'prof.emailSame': ['Email baru sama dengan email saat ini.', 'The new email is the same as the current one.', 'Email mới trùng với email hiện tại.'],
  'prof.emailSent': ['Link konfirmasi dikirim ke {e}. Email login berubah setelah link itu diklik.', 'A confirmation link was sent to {e}. Your login email changes once you click it.', 'Đã gửi liên kết xác nhận tới {e}. Email đăng nhập sẽ đổi sau khi bạn nhấp vào liên kết.'],
  'prof.emailChanged': ['Email login sekarang {e}.', 'Your login email is now {e}.', 'Email đăng nhập hiện là {e}.'],
  'prof.pwTitle': ['Ganti password', 'Change password', 'Đổi mật khẩu'],
  'prof.currentPw': ['Password saat ini', 'Current password', 'Mật khẩu hiện tại'],
  'prof.newPw': ['Password baru', 'New password', 'Mật khẩu mới'],
  'prof.confirmPw': ['Ulangi password baru', 'Repeat new password', 'Nhập lại mật khẩu mới'],
  'prof.pwMismatch': ['Password baru tidak sama.', 'The new passwords do not match.', 'Mật khẩu mới không khớp.'],
  'prof.pwWrong': ['Password saat ini salah.', 'The current password is wrong.', 'Mật khẩu hiện tại không đúng.'],
  'prof.pwChanged': ['Password berhasil diganti.', 'Password changed.', 'Đã đổi mật khẩu.'],
  'prof.changePw': ['Ganti password', 'Change password', 'Đổi mật khẩu'],

  'type.berita.label': ['Berita', 'News', 'Tin tức'],
  'type.berita.title': ['Berita terbaru', 'Latest news', 'Tin mới nhất'],
  'type.berita.desc': ['Kabar terbaru seputar SmartICS dan widget library.', 'The latest about SmartICS and the widget library.', 'Tin tức mới nhất về SmartICS và thư viện widget.'],
  'type.berita.none': ['Belum ada berita.', 'No news yet.', 'Chưa có tin tức.'],
  'type.berita.all': ['Semua berita', 'All news', 'Tất cả tin tức'],
  'type.package.label': ['Package', 'Package', 'Gói'],
  'type.package.title': ['Package widget', 'Widget packages', 'Gói widget'],
  'type.package.desc': ['Kumpulan widget yang dirilis bersama dalam satu paket.', 'Sets of widgets released together in one package.', 'Các bộ widget được phát hành cùng nhau trong một gói.'],
  'type.package.none': ['Belum ada package.', 'No packages yet.', 'Chưa có gói nào.'],
  'type.package.all': ['Semua package', 'All packages', 'Tất cả gói'],
  'type.update.label': ['Update', 'Update', 'Cập nhật'],
  'type.update.title': ['Update terbaru', 'Latest updates', 'Cập nhật mới nhất'],
  'type.update.desc': ['Catatan perubahan dan fitur baru pada widget.', 'Change notes and new widget features.', 'Ghi chú thay đổi và tính năng mới của widget.'],
  'type.update.none': ['Belum ada update.', 'No updates yet.', 'Chưa có cập nhật.'],
  'type.update.all': ['Semua update', 'All updates', 'Tất cả cập nhật'],
  'post.version': ['Versi {v}', 'Version {v}', 'Phiên bản {v}'],
  'post.inPackage': ['Widget dalam package ini ({n})', 'Widgets in this package ({n})', 'Widget trong gói này ({n})'],

  'sim.title': ['Simulasi', 'Simulation', 'Mô phỏng'],
  'sim.hint': ['Ubah nilai tag dan properti, widget langsung berubah', 'Change tag values and properties, the widget updates instantly', 'Thay đổi giá trị tag và thuộc tính, widget cập nhật ngay'],
  'sim.valueType': ['Tipe nilai', 'Value type', 'Kiểu giá trị'],
  'sim.number': ['Angka', 'Number', 'Số'],
  'sim.value': ['Nilai', 'Value', 'Giá trị'],
  'sim.alarm': ['Alarm', 'Alarm', 'Cảnh báo'],
  'sim.auto': ['Otomatis', 'Auto', 'Tự động'],
  'sim.normal': ['Normal', 'Normal', 'Bình thường'],
  'sim.acked': ['Alarm sudah di-acknowledge', 'Alarm acknowledged', 'Đã xác nhận cảnh báo'],
  'sim.bad': ['Bad quality', 'Bad quality', 'Chất lượng kém'],
  'sim.props': ['Properti widget', 'Widget properties', 'Thuộc tính widget'],
  'sim.click': ['Di SmartICS, klik membuka detail tag', 'In SmartICS, clicking opens the tag details', 'Trong SmartICS, nhấp sẽ mở chi tiết tag'],
};
Object.assign(D, ADMIN_D);
// extra texts of the version inside SmartICS (smartics/src/texts.ts)
export const addTexts = (more: Record<string, string[]>) => { Object.assign(D, more); };
const IX = { id: 0, en: 1, vi: 2 };

// t('key', { n: 3 }) in the given language
export function translator(lang?: string | null): T {
  const i = IX[normLang(lang)];
  return (key: string, vars?: Vars) => {
    let s = D[key] ? D[key][i] ?? D[key][0] : key;
    if (vars) for (const k in vars) s = s.split('{' + k + '}').join(String(vars[k]));
    return s;
  };
}
export const fmtDateL = (lang: string, d: string | number | Date) => new Date(d).toLocaleDateString(LOCALE[normLang(lang)], { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDateTimeL = (lang: string, d: string | number | Date, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }) => new Date(d).toLocaleString(LOCALE[normLang(lang)], opts);
// role name as shown in the admin pages
export const roleLabel = (t: T, r?: string | null) => (r ? t('a.role.' + r) : '').replace(/^a\.role\..*$/, r || '');
