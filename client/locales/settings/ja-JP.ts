import type { LocaleResource } from '@nocobase/i18n';
import type settingsEnUS from '../system/settings-en-US.js';

// The template's Settings copy (client/locales/system/settings-en-US.ts): the
// prepared Users and Roles pages and the permission editor, in ja-JP.
const settings: LocaleResource<typeof settingsEnUS> = {
  listChanged: '一覧が変更されました。もう一度お試しください。',
  setup: {
    title: '機能の前提条件',
    checking: '現在の設定を確認しています…',
    checkAgain: '再確認',
    ready: '確認した前提条件はすべて整っています。',
    missing: '以下の設定項目を確認してください。',
    manageMembers: 'メンバーを管理',
    manageMembersFor: '「{{role}}」のメンバーを管理',
    unavailable: '現在確認できません。もう一度お試しください。',
    signIn:
      'セッションの有効期限が切れました。再ログインして設定を確認してください。',
    forbidden: 'この設定を確認する権限がありません。管理者に連絡してください。',
    invalid:
      'この前提条件を検証できませんでした。アプリケーションの管理者に設定の確認を依頼してください。',
  },
  permissionManagement: '権限管理',
  defaultAccess: {
    noResourcesShort: '設定できる業務オブジェクトはありません',
    scopeInvalid:
      '有効なデータ範囲を選択するか、フィルター条件を入力してください。',

    deleteChanged:
      'このルールは変更または削除されました。一覧を更新しましたので、確認してから削除してください。',
    filterDescription:
      'このルールの下書きに条件を適用します。ルールを保存すると有効になります。',
    fieldLabels: { name: '名前', id: 'ID' },
    delete: '削除',
    title: '既定のデータ範囲',
    description:
      '操作権限を持つユーザーにデータへのアクセスを追加します。ロールで付与された範囲と合わせて適用され、制限ルールに従います。',
    manage: '既定のデータ範囲を管理',
    new: '新規既定範囲',
    edit: '既定範囲の詳細',
    resource: '業務オブジェクト',
    chooseResource: '業務オブジェクトを選択',
    action: '操作',
    scope: 'データ範囲',
    scopes: '操作とデータ範囲',
    none: '既定範囲なし',
    all: 'すべてのレコード',
    custom: 'カスタムフィルター',
    records: '選択したレコード（{{count}} 件）',
    retained: '既存の設定を維持',
    search: '業務オブジェクトまたはキーを検索',
    noResources:
      '利用できる業務オブジェクトにはすべて既定のルールがあるか、設定できるオブジェクトが登録されていません。',
    unsupported:
      'このルールには現在のプラグインカタログにない設定が含まれています。設定は保持され、読み取り専用で表示されます。',
    changed:
      '編集中にこのルールが変更または削除されました。再読み込みしてから保存してください。下書きは保存されていません。',
    duplicate:
      'このキーまたは業務オブジェクトにはすでに既定のルールがあります。別のキーを使用するか、既存のルールを編集してください。',
    invalid:
      'この設定は受け付けられません。業務オブジェクト、操作、データ範囲を確認してください。',
    keyRequired: 'options、subjects、records 以外のキーを入力してください。',
    resourceRequired: '業務オブジェクトを選択してください。',
    reload: 'ルールを再読み込み',
    saved: '既定範囲「{{name}}」を保存しました',
    deleted: '既定範囲「{{name}}」を削除しました',
    deleteTitle: '既定範囲「{{name}}」を削除しますか？',
    deleteHint:
      'このルールで付与されていた基本のアクセスが削除されます。既存のロールの付与とほかのルールはそのままです。この操作は元に戻せません。',
    back: '既定範囲に戻る',
    open: '表示 / 編集',
    kindBusiness: 'business operations',
    kindTable: 'data table',
    kindLabel: '{{title}} ({{kind}})',
  },
  scopeHintFor: '「{{name}}」のデータ範囲について',
  scopeExplanation:
    '各範囲はそれぞれ対応するデータに適用されます。操作には、さらにその権限チェックを通過する必要があります。',
  noAdditionalScopeHint:
    'このロールはレコードを追加しません。実際のアクセスは他のロールや、既定・共有・制限のルールにもよります。',
  systemToolsHint:
    'システム設定とツールを管理します。付与する前に、各操作に含まれる機能を確認してください。',
  userAccountsHint:
    'ユーザー情報、アカウントのセキュリティ、ロールの割り当てを管理します。権限を 1 つずつ確認してください。',
  businessOperationsHint:
    'このロールが実行できる操作と、各操作で利用できるデータを選択します。',
  roleAssignment: 'ロールの割り当て',
  accountSecurity: 'アカウントのセキュリティ',
  userInformation: 'ユーザー情報',
  unnamedPage: '名前のないページ（{{path}}）',
  revokeRoles: 'ロールを取り消す',
  keyConflict: 'このロールキーはすでに使用されています。',
  userPermissions: 'ユーザーとアカウント',
  readUsers: 'ユーザーを表示',
  createUsers: 'ユーザーを作成',
  updateUsers: 'ユーザーを編集',
  inviteUsers: 'ユーザーを招待',
  deleteUsers: 'ユーザーを削除',
  resetUserPassword: 'パスワードをリセット',
  assignRole: 'ロールを割り当て',

  actionSaved: '「{{name}}」のアクセスを更新しました',

  identityConflict:
    'このメールアドレスまたはユーザー名はすでに使用されています。',
  signInAgain: '再ログイン',

  reload: 'ロールを再読み込み',
  title: 'システム設定',
  home: {
    empty: '利用できる設定はまだありません。',
  },
  permissionManagementDescription:
    '各ロールが開けるページ、実行できる操作、閲覧できるデータを設定します。',
  users: 'ユーザー',
  roles: 'ロールと権限',
  rolesDescription: '各ロールがアクセスでき、実行できることを定義します。',
  roleSearch: 'ロール名を検索',
  newUser: '新規ユーザー',
  newRole: '新規ロール',
  editRole: 'ロールを編集',
  name: '名前',
  username: 'ユーザー名',
  email: 'メールアドレス',
  password: '初期パスワード',
  roleType: 'ロールの種類',
  roleName: 'ロール名',
  key: 'キー',
  status: 'ステータス',
  actions: '操作',
  actionsFor: '「{{name}}」の操作',
  all: 'すべてのステータス',
  enabled: '有効',
  disabled: '無効',
  clear: 'フィルターをクリア',
  noResults: '一致する結果はありません',
  clearHint: '別の条件で検索するか、フィルターをクリアしてください。',
  noUsers: 'ユーザーはまだいません',
  noRoles: 'ロールはまだありません',
  create: '作成',
  edit: '編集',
  save: '保存',
  cancel: 'キャンセル',
  saving: '保存中…',
  confirm: '確認',
  enable: '有効にする',
  disable: '無効にする',
  revokeSessions: 'セッションを取り消す',
  created: 'ユーザー「{{name}}」を作成しました',
  saved: '「{{name}}」を保存しました',
  rolesSaved: '「{{name}}」のロールを更新しました',
  required: 'この項目を入力してください',
  protected: '保護',
  custom: 'カスタム',
  protectedHint:
    'このロールは保護されています。明示的に許可された変更のみ行えます。',
  unsaved: '未保存の変更があります',
  discardTitle: '変更を破棄しますか？',
  discardHint: '未保存の変更は失われます。',
  failed: 'リクエストを完了できませんでした。もう一度お試しください。',
  retry: '再試行',
  loading: '読み込み中',
  denied: 'アクセス権がありません。管理者にお問い合わせください。',
  missing: 'このレコードは存在しないか、削除されています。',
  conflict:
    'リクエストが現在のデータと競合しています。最新のレコードを確認してから再試行してください。',
  sessionEnded: 'セッションが終了しました。再ログインしてください。',
  previous: '前へ',
  next: '次へ',
  total_one: '{{count}} 人のユーザー',
  total_other: '{{count}} 人のユーザー',
  access: 'アクセス',
  permissionSearch: 'カテゴリ、グループ、権限を検索',
  enabledOnly: '有効のみ',
  noPermissions: '設定できる権限はありません',
  permissionCategories: '権限カテゴリ',
  selectAllPermissions: 'すべて',
  dataRanges: 'データ範囲（{{count}}）',
  selectVisiblePermissions: '「{{name}}」で表示中の権限を選択',
  permissionSummary: '{{total}} 件中 {{enabled}} 件が有効',
  permissionAll: 'すべて',
  permissionGranted: '付与済み',
  permissionUngranted: '未付与',
  permissionStatus: '付与状況',
  permissionClearSearch: '検索をクリア',
  permissionCollapseAll: 'すべて折りたたむ',
  permissionExpandAll: 'すべて展開',
  preservedRecordScope: '既存の設定を維持',
  noRecordScope: '既定のルールを使う',
  permissionFilter: {
    limit: '最大 20 件の条件',
    configure: '条件',
    title: 'レコードフィルターを設定',
    description:
      'ロールの下書きに条件を適用します。ロールを保存すると有効になります。',
    all: 'すべての条件に一致',
    any: 'いずれかの条件に一致',
    field: 'フィールド',
    operator: '演算子',
    valueType: '値の種類',
    value: '値',
    text: 'テキスト',
    number: '数値',
    boolean: '真偽値',
    true: 'はい',
    false: 'いいえ',
    add: '条件を追加',
    remove: '削除',
    cancel: 'キャンセル',
    apply: '適用',
    invalid:
      '有効なフィールドを選択し、すべての値を入力してください。条件は 1 件以上必要です。',
    advanced:
      'この既存のフィルターは高度な条件を使用しています。明示的に設定し直さない限り、そのまま保持されます。',
    reconfigure: '設定し直す',
    operators: {
      $eq: '等しい',
      $ne: '等しくない',
      $includes: '含む',
      $gt: 'より大きい',
      $gte: '以上',
      $lt: 'より小さい',
      $lte: '以下',
      $empty: '空である',
      $notEmpty: '空ではない',
    },
  },
  recordScope: 'レコード範囲',
  levelFor: '「{{name}}」の範囲',
  editUserFor: '{{name}} を編集',
  invalidRequest:
    '一部の値が無効です。入力内容またはフィルターを確認して、もう一度お試しください。',
  expandPermissionGroup: '{{name}} を展開',
  collapsePermissionGroup: '{{name}} を折りたたむ',
  pagesOutsideNavigation: 'ナビゲーション外のページ',
  configurationPermissions: '設定の権限',
  configurationPermissionsHint:
    'システム設定、ユーザー管理、業務設定へのアクセスと操作を管理します。アプリケーションに実際にある機能だけが表示されます。',
  permissionEmptyHint:
    'このロールで設定できる権限を公開するよう、アプリケーションの開発者に依頼してください。',
  permissionReadOnlyHint: 'これらの権限は読み取り専用です。',
  permissionManagedHint: 'この権限はアプリケーションが管理しています。',
  permissionSaveHint: '権限の変更は保存後に有効になります。',
  // Template 2.0.0-beta.7: System and personal settings, Workflow
  // management and the permission editor.
  workflows: {
    title: 'ワークフロー管理',
    description: 'ワークフローの定義と実行履歴を表示します。',
    definitions: '定義',
    executions: '実行履歴',
    managementHint:
      'プロジェクトのリポジトリで、作成・変更・削除したいワークフローを Agent に伝えてください。',
    documentation: 'ドキュメントを見る',
    emptyExecutions: 'ワークフローの実行記録はまだありません。',
  },
  back: '戻る',
  navigation: '設定ナビゲーション',
  personal: {
    title: '個人設定',
    navigation: '個人設定ナビゲーション',
    empty: '個人設定はまだありません。',
    appearance: {
      title: '環境設定',
      description:
        'アカウントメニューの「言語」と「テーマ」と同じ設定です。このブラウザーでのみ適用されます。',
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
    enableAll: 'すべてオン',
    viewOnly: '閲覧のみ',
    disableAll: 'すべてオフ',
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
