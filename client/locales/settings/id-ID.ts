import type { LocaleResource } from '@nocobase/i18n';
import type settingsEnUS from '../system/settings-en-US.js';

// The template's Settings copy (client/locales/system/settings-en-US.ts): the
// prepared Users and Roles pages and the permission editor, in id-ID.
const settings: LocaleResource<typeof settingsEnUS> = {
  listChanged: 'Daftar telah berubah. Coba lagi.',
  setup: {
    title: 'Prasyarat fitur',
    checking: 'Memeriksa konfigurasi saat ini…',
    checkAgain: 'Periksa lagi',
    ready: 'Prasyarat yang diperiksa sudah siap.',
    missing: 'Tinjau item konfigurasi di bawah ini.',
    manageMembers: 'Kelola anggota',
    manageMembersFor: 'Kelola anggota {{role}}',
    unavailable: 'Tidak dapat memeriksa saat ini. Coba lagi.',
    signIn: 'Sesi Anda telah berakhir. Masuk lagi untuk memeriksa konfigurasi.',
    forbidden:
      'Anda tidak memiliki akses untuk memeriksa konfigurasi ini. Hubungi administrator.',
    invalid:
      'Prasyarat ini tidak dapat diverifikasi. Minta pengelola aplikasi untuk memeriksa konfigurasinya.',
  },
  permissionManagement: 'Manajemen izin',
  defaultAccess: {
    noResourcesShort: 'Tidak ada objek yang dapat dikonfigurasi',
    scopeInvalid:
      'Pilih cakupan data yang valid atau lengkapi kondisi filternya.',

    deleteChanged:
      'Aturan ini telah diubah atau dihapus. Daftar telah dimuat ulang; periksa lagi sebelum menghapus.',
    filterDescription:
      'Terapkan kondisi pada draf aturan ini, lalu simpan aturan agar kondisinya berlaku.',
    fieldLabels: { name: 'Nama', id: 'ID' },
    delete: 'Hapus',
    title: 'Cakupan data default',
    description:
      'Menambahkan akses data bagi pengguna yang memiliki izin operasi, digabungkan dengan cakupan dari peran dan tetap tunduk pada aturan pembatasan.',
    manage: 'Kelola cakupan data default',
    new: 'Cakupan default baru',
    edit: 'Detail cakupan default',
    resource: 'Objek bisnis',
    chooseResource: 'Pilih objek bisnis',
    action: 'Operasi',
    scope: 'Cakupan data',
    scopes: 'Operasi dan cakupan data',
    none: 'Tanpa cakupan default',
    all: 'Semua data',
    custom: 'Filter kustom',
    records: 'Data terpilih ({{count}})',
    retained: 'Pertahankan konfigurasi yang ada',
    search: 'Cari objek bisnis atau kunci',
    noResources:
      'Setiap objek bisnis yang tersedia sudah memiliki aturan default, atau tidak ada objek yang dapat dikonfigurasi.',
    unsupported:
      'Aturan ini berisi konfigurasi yang tidak ada di katalog plugin saat ini. Konfigurasi tersebut dipertahankan dan hanya dapat dilihat.',
    changed:
      'Aturan ini diubah atau dihapus saat Anda mengedit. Muat ulang sebelum menyimpan. Draf Anda belum disimpan.',
    duplicate:
      'Kunci atau objek bisnis ini sudah memiliki aturan default. Gunakan kunci lain atau edit aturan yang ada.',
    invalid:
      'Konfigurasi tidak diterima. Periksa objek bisnis, operasi, dan cakupan datanya.',
    keyRequired: 'Masukkan kunci selain options, subjects, atau records.',
    resourceRequired: 'Pilih objek bisnis.',
    reload: 'Muat ulang aturan',
    saved: 'Cakupan default “{{name}}” disimpan',
    deleted: 'Cakupan default “{{name}}” dihapus',
    deleteTitle: 'Hapus cakupan default “{{name}}”?',
    deleteHint:
      'Ini menghapus akses dasar yang diberikan aturan ini. Pemberian dari peran dan aturan lain tetap ada. Tindakan ini tidak dapat dibatalkan.',
    back: 'Kembali ke cakupan default',
    open: 'Lihat / edit',
    kindBusiness: 'business operations',
    kindTable: 'data table',
    kindLabel: '{{title}} ({{kind}})',
  },
  scopeHintFor: 'Tentang rentang data untuk {{name}}',
  scopeExplanation:
    'Setiap rentang berlaku untuk datanya masing-masing. Operasinya juga harus lolos pemeriksaan otorisasinya.',
  noAdditionalScopeHint:
    'Peran ini tidak menambahkan data. Akses sebenarnya juga bergantung pada peran lain serta aturan default, berbagi, dan pembatasan.',
  systemToolsHint:
    'Kelola konfigurasi dan alat sistem. Periksa kemampuan yang dicakup setiap tindakan sebelum memberikan akses.',
  userAccountsHint:
    'Kelola informasi pengguna, keamanan akun, dan penetapan peran. Periksa setiap izin secara terpisah.',
  businessOperationsHint:
    'Pilih operasi yang dapat dilakukan peran ini dan data yang dapat digunakan setiap operasi.',
  roleAssignment: 'Penetapan peran',
  accountSecurity: 'Keamanan akun',
  userInformation: 'Informasi pengguna',
  unnamedPage: 'Halaman tanpa nama ({{path}})',
  revokeRoles: 'Cabut peran',
  keyConflict: 'Kunci peran ini sudah digunakan.',
  userPermissions: 'Pengguna dan akun',
  readUsers: 'Lihat pengguna',
  createUsers: 'Buat pengguna',
  updateUsers: 'Edit pengguna',
  inviteUsers: 'Undang pengguna',
  deleteUsers: 'Hapus pengguna',
  resetUserPassword: 'Atur ulang kata sandi',
  assignRole: 'Tetapkan peran',

  actionSaved: 'Akses untuk "{{name}}" diperbarui',

  identityConflict: 'Email atau nama pengguna ini sudah digunakan.',
  signInAgain: 'Masuk lagi',

  reload: 'Muat ulang peran',
  title: 'Pengaturan sistem',
  home: {
    empty: 'Belum ada pengaturan yang tersedia untuk Anda.',
  },
  permissionManagementDescription:
    'Atur apa yang dapat dibuka dan dilakukan setiap peran, serta data yang dapat dilihatnya.',
  users: 'Pengguna',
  roles: 'Peran dan izin',
  rolesDescription:
    'Tentukan apa yang dapat diakses dan dilakukan setiap peran.',
  roleSearch: 'Cari nama peran',
  newUser: 'Pengguna baru',
  newRole: 'Peran baru',
  editRole: 'Edit peran',
  name: 'Nama',
  username: 'Nama pengguna',
  email: 'Email',
  password: 'Kata sandi awal',
  roleType: 'Jenis peran',
  roleName: 'Nama peran',
  key: 'Kunci',
  status: 'Status',
  actions: 'Tindakan',
  actionsFor: 'Tindakan untuk {{name}}',
  all: 'Semua status',
  enabled: 'Aktif',
  disabled: 'Nonaktif',
  clear: 'Hapus filter',
  noResults: 'Tidak ada hasil yang cocok',
  clearHint: 'Coba pencarian lain atau hapus filter.',
  noUsers: 'Belum ada pengguna',
  noRoles: 'Belum ada peran',
  create: 'Buat',
  edit: 'Edit',
  save: 'Simpan',
  cancel: 'Batal',
  saving: 'Menyimpan…',
  confirm: 'Konfirmasi',
  enable: 'Aktifkan',
  disable: 'Nonaktifkan',
  revokeSessions: 'Cabut sesi',
  created: 'Pengguna "{{name}}" dibuat',
  saved: '"{{name}}" disimpan',
  rolesSaved: 'Peran "{{name}}" diperbarui',
  required: 'Masukkan nilai untuk kolom ini',
  protected: 'Dilindungi',
  custom: 'Kustom',
  protectedHint:
    'Peran ini dilindungi. Hanya perubahan yang diizinkan secara eksplisit yang tersedia.',
  unsaved: 'Perubahan belum disimpan',
  discardTitle: 'Buang perubahan?',
  discardHint: 'Perubahan Anda yang belum disimpan akan hilang.',
  failed: 'Permintaan tidak dapat diselesaikan. Coba lagi.',
  retry: 'Coba lagi',
  loading: 'Memuat',
  denied: 'Anda tidak memiliki akses. Hubungi administrator.',
  missing: 'Data ini tidak ada atau telah dihapus.',
  conflict:
    'Permintaan bertentangan dengan data saat ini. Tinjau data terbaru sebelum mencoba lagi.',
  sessionEnded: 'Sesi Anda telah berakhir. Masuk lagi.',
  previous: 'Sebelumnya',
  next: 'Berikutnya',
  total_one: '{{count}} pengguna',
  total_other: '{{count}} pengguna',
  access: 'Akses',
  permissionSearch: 'Cari kategori, grup, atau izin',
  enabledOnly: 'Hanya yang aktif',
  noPermissions: 'Tidak ada izin untuk dikonfigurasi',
  permissionCategories: 'Kategori izin',
  selectAllPermissions: 'Semua',
  dataRanges: 'Rentang data ({{count}})',
  selectVisiblePermissions: 'Pilih izin yang terlihat di {{name}}',
  permissionSummary: '{{enabled}} dari {{total}} aktif',
  permissionAll: 'Semua',
  permissionGranted: 'Diberikan',
  permissionUngranted: 'Belum diberikan',
  permissionStatus: 'Status otorisasi',
  permissionClearSearch: 'Hapus pencarian',
  permissionCollapseAll: 'Ciutkan semua',
  permissionExpandAll: 'Bentangkan semua',
  preservedRecordScope: 'Pertahankan konfigurasi yang ada',
  noRecordScope: 'Gunakan aturan default',
  permissionFilter: {
    limit: 'Maksimal 20 kondisi',
    configure: 'Kondisi',
    title: 'Konfigurasi filter data',
    description:
      'Terapkan kondisi pada draf peran, lalu simpan peran agar kondisinya berlaku.',
    all: 'Cocok dengan semua kondisi',
    any: 'Cocok dengan salah satu kondisi',
    field: 'Kolom',
    operator: 'Operator',
    valueType: 'Jenis nilai',
    value: 'Nilai',
    text: 'Teks',
    number: 'Angka',
    boolean: 'Boolean',
    true: 'Ya',
    false: 'Tidak',
    add: 'Tambah kondisi',
    remove: 'Hapus',
    cancel: 'Batal',
    apply: 'Terapkan',
    invalid:
      'Pilih kolom yang valid dan lengkapi semua nilai. Sertakan minimal satu kondisi.',
    advanced:
      'Filter yang ada ini memakai kondisi lanjutan. Filter ini dipertahankan kecuali Anda mengonfigurasinya ulang secara eksplisit.',
    reconfigure: 'Konfigurasi ulang',
    operators: {
      $eq: 'Sama dengan',
      $ne: 'Tidak sama dengan',
      $includes: 'Berisi',
      $gt: 'Lebih dari',
      $gte: 'Minimal',
      $lt: 'Kurang dari',
      $lte: 'Maksimal',
      $empty: 'Kosong',
      $notEmpty: 'Tidak kosong',
    },
  },
  recordScope: 'Cakupan data',
  levelFor: 'Cakupan "{{name}}"',
  editUserFor: 'Edit {{name}}',
  invalidRequest:
    'Beberapa nilai tidak valid. Periksa masukan atau filter Anda, lalu coba lagi.',
  expandPermissionGroup: 'Bentangkan {{name}}',
  collapsePermissionGroup: 'Ciutkan {{name}}',
  pagesOutsideNavigation: 'Halaman di luar navigasi',
  configurationPermissions: 'Izin konfigurasi',
  configurationPermissionsHint:
    'Mengatur akses dan tindakan untuk pengaturan sistem, pengelolaan pengguna, dan konfigurasi bisnis. Hanya fitur aplikasi yang benar-benar ada yang ditampilkan.',
  permissionEmptyHint:
    'Minta pengembang aplikasi membuka izin yang dapat dikonfigurasi untuk peran ini.',
  permissionReadOnlyHint: 'Izin ini hanya baca.',
  permissionManagedHint: 'Izin ini dikelola oleh aplikasi.',
  permissionSaveHint: 'Perubahan izin berlaku setelah disimpan.',
  // Template 2.0.0-beta.7: System and personal settings, Workflow
  // management and the permission editor.
  workflows: {
    title: 'Manajemen alur kerja',
    description: 'Lihat definisi alur kerja dan riwayat eksekusi.',
    definitions: 'Definisi',
    executions: 'Eksekusi',
    managementHint:
      'Di repositori proyek Anda, beri tahu Agen alur kerja yang ingin Anda buat, ubah, atau hapus.',
    documentation: 'Lihat dokumentasi',
    emptyExecutions: 'Belum ada eksekusi alur kerja yang tercatat.',
  },
  back: 'Kembali',
  navigation: 'Navigasi pengaturan',
  personal: {
    title: 'Pengaturan pribadi',
    navigation: 'Navigasi pengaturan pribadi',
    empty: 'Belum ada pengaturan pribadi.',
    appearance: {
      title: 'Preferensi',
      description:
        'Pilihan yang sama dengan Bahasa dan Tema di menu akun; berlaku untuk Anda di browser ini.',
    },
  },
  copyOfRole: '{{name}} (copy)',
  selectRole: 'Select a role',
  duplicateRole: 'Duplicate as new role',
  discardChanges: 'Discard changes',
  unrestrictedRole: 'All permissions',
  openPage: 'Open page',
  escalation: {
    roles:
      'Anyone who can create or change roles can give any role, including their own, any permission. The server does not limit them to the permissions they hold, so grant this only to trusted administrators.',
    users:
      'Assigning roles gives users everything those roles allow, including administrator roles. Grant it only to trusted administrators.',
  },
  permissionEditor: {
    menusTab: 'Page access',
    objectsTab: 'Operations',
    settingsTab: 'System settings',
    tabCount: '{{count}} / {{total}}',
    noMenus: 'No pages',
    emptyPage:
      '“{{menu}}” is open to this role, but it cannot view {{object}} yet, so the page opens empty.',
    openView: 'Turn on “{{action}}”',
    opensWith: 'Shown with “{{action}}”',
    attention_one: '{{count}} page needs attention',
    attention_other: '{{count}} pages need attention',
    objects: 'Operations',
    search: 'Search objects or operations',
    clearSearch: 'Clear search',
    noResults: 'No matching objects or operations',
    empty:
      'This application declares no operations yet. Operations such as “View customers” are declared when a business feature is built, and then show here to be turned on with a data scope.',
    objectEnabled: '{{enabled}} of {{total}} on',
    objectOff: 'Off',
    enableAll: 'Aktifkan semua',
    viewOnly: 'Hanya lihat',
    disableAll: 'Nonaktifkan semua',
    sameAsView: 'Same as view ({{scope}})',
    sameAsObjectView: 'Same as {{object}} view ({{scope}})',
    needsView: 'Needs {{object}} view',
    scopeFor: 'Data scope of {{action}}',
    scopeForSlot: '{{action}}: {{scope}}',
    managed: 'Managed by the application',
    unrestrictedTitle: 'All permissions (unrestricted)',
    unrestrictedDescription:
      'This role opens every page and performs every operation on all data, including pages and operations added later. There is nothing to set.',
    confirmDisable_one:
      'Turning off {{actions}} also turns off {{dependents}}, which needs it.',
    confirmDisable_other:
      'Turning off {{actions}} also turns off {{dependents}}, which need it.',
    confirm: 'Turn off',
    dismiss: 'Dismiss',
    noticeScopeReset_one:
      '{{actions}} now follows the view scope ({{view}}) again.',
    noticeScopeReset_other:
      '{{actions}} now follow the view scope ({{view}}) again.',
    noticeAutoEnabled: 'Also turned on {{actions}}, which this needs.',
    noticeStaysOff: '{{action}} stays off.',
    noticeTurnOnFirst_one:
      'It needs {{actions}}, which is never turned on automatically. Turn it on first.',
    noticeTurnOnFirst_other:
      'It needs {{actions}}, which are never turned on automatically. Turn them on first.',
    noticeManagedRequirement_one:
      'It needs {{actions}}, which is managed by the application and cannot be turned on here.',
    noticeManagedRequirement_other:
      'It needs {{actions}}, which are managed by the application and cannot be turned on here.',
    noticeManagedDependent_one:
      'Nothing was turned off: {{actions}} is managed by the application and needs it.',
    noticeManagedDependent_other:
      'Nothing was turned off: {{actions}} are managed by the application and need it.',
  },
};
export default settings;
