import type { LocaleResource } from '@nocobase/i18n';
import type settingsEnUS from '../system/settings-en-US.js';

// The template's Settings copy (client/locales/system/settings-en-US.ts): the
// prepared Users and Roles pages and the permission editor, in ru-RU.
const settings: LocaleResource<typeof settingsEnUS> = {
  listChanged: 'Список изменился. Повторите попытку.',
  setup: {
    title: 'Предварительные условия функции',
    checking: 'Проверка текущей конфигурации…',
    checkAgain: 'Проверить снова',
    ready: 'Проверенные предварительные условия выполнены.',
    missing: 'Проверьте пункты конфигурации ниже.',
    manageMembers: 'Управление участниками',
    manageMembersFor: 'Управление участниками роли {{role}}',
    unavailable: 'Сейчас проверить не удаётся. Повторите попытку.',
    signIn: 'Ваш сеанс истёк. Войдите снова, чтобы проверить конфигурацию.',
    forbidden:
      'У вас нет доступа для проверки этой конфигурации. Обратитесь к администратору.',
    invalid:
      'Это предварительное условие не удалось проверить. Попросите разработчиков приложения проверить его конфигурацию.',
  },
  permissionManagement: 'Управление разрешениями',
  defaultAccess: {
    noResourcesShort: 'Нет настраиваемых объектов',
    scopeInvalid:
      'Выберите допустимую область данных или заполните её условия фильтра.',

    deleteChanged:
      'Это правило изменено или удалено. Список обновлён; проверьте его перед удалением.',
    filterDescription:
      'Примените условия к черновику правила, затем сохраните правило, чтобы они вступили в силу.',
    fieldLabels: { name: 'Название', id: 'ID' },
    delete: 'Удалить',
    title: 'Области данных по умолчанию',
    description:
      'Добавляет доступ к данным для пользователей с разрешением на операцию; сочетается с областями, выданными ролями, и подчиняется правилам ограничений.',
    manage: 'Управление областями данных по умолчанию',
    new: 'Новая область по умолчанию',
    edit: 'Сведения об области по умолчанию',
    resource: 'Бизнес-объект',
    chooseResource: 'Выберите бизнес-объект',
    action: 'Операция',
    scope: 'Область данных',
    scopes: 'Операции и области данных',
    none: 'Нет области по умолчанию',
    all: 'Все записи',
    custom: 'Пользовательский фильтр',
    records: 'Выбранные записи ({{count}})',
    retained: 'Сохранить текущую конфигурацию',
    search: 'Поиск бизнес-объектов или ключей',
    noResources:
      'У каждого доступного бизнес-объекта уже есть правило по умолчанию, или настраиваемые объекты не зарегистрированы.',
    unsupported:
      'Это правило содержит конфигурацию, отсутствующую в текущем каталоге плагинов. Она сохраняется и показывается только для чтения.',
    changed:
      'Это правило было изменено или удалено во время редактирования. Перезагрузите его перед сохранением. Ваш черновик не сохранён.',
    duplicate:
      'Для этого ключа или бизнес-объекта уже есть правило по умолчанию. Используйте другой ключ или измените существующее правило.',
    invalid:
      'Конфигурация не принята. Проверьте бизнес-объект, операцию и область данных.',
    keyRequired: 'Введите ключ, отличный от options, subjects и records.',
    resourceRequired: 'Выберите бизнес-объект.',
    reload: 'Перезагрузить правило',
    saved: 'Область по умолчанию «{{name}}» сохранена',
    deleted: 'Область по умолчанию «{{name}}» удалена',
    deleteTitle: 'Удалить область по умолчанию «{{name}}»?',
    deleteHint:
      'Будет удалён базовый доступ, который даёт это правило. Существующие разрешения ролей и другие правила сохранятся. Это действие нельзя отменить.',
    back: 'Назад к областям по умолчанию',
    open: 'Просмотр / изменение',
    kindBusiness: 'business operations',
    kindTable: 'data table',
    kindLabel: '{{title}} ({{kind}})',
  },
  scopeHintFor: 'О диапазоне данных: {{name}}',
  scopeExplanation:
    'Каждый диапазон применяется к соответствующим данным. Операция также должна пройти свои проверки авторизации.',
  noAdditionalScopeHint:
    'Эта роль не добавляет записей. Фактический доступ также зависит от других ролей и правил по умолчанию, совместного доступа и ограничений.',
  systemToolsHint:
    'Управление конфигурацией системы и инструментами. Перед выдачей доступа проверьте, какие возможности включает каждое действие.',
  userAccountsHint:
    'Управление данными пользователей, безопасностью учётных записей и назначением ролей. Проверяйте каждое разрешение отдельно.',
  businessOperationsHint:
    'Выберите операции, которые может выполнять эта роль, и данные, доступные каждой операции.',
  roleAssignment: 'Назначение ролей',
  accountSecurity: 'Безопасность учётной записи',
  userInformation: 'Данные пользователя',
  unnamedPage: 'Страница без названия ({{path}})',
  revokeRoles: 'Отозвать роли',
  keyConflict: 'Этот ключ роли уже используется.',
  userPermissions: 'Пользователи и учётные записи',
  readUsers: 'Просмотр пользователей',
  createUsers: 'Создание пользователей',
  updateUsers: 'Редактирование пользователей',
  inviteUsers: 'Приглашение пользователей',
  deleteUsers: 'Удаление пользователей',
  resetUserPassword: 'Сброс пароля',
  assignRole: 'Назначение ролей',

  actionSaved: 'Доступ для «{{name}}» обновлён',

  identityConflict: 'Эта эл. почта или имя пользователя уже используется.',
  signInAgain: 'Войти снова',

  reload: 'Перезагрузить роль',
  title: 'Системные настройки',
  home: {
    empty: 'Доступных вам настроек пока нет.',
  },
  permissionManagementDescription:
    'Задайте, что каждая роль может открывать и делать и какие данные видеть.',
  users: 'Пользователи',
  roles: 'Роли и разрешения',
  rolesDescription:
    'Определите, к чему у каждой роли есть доступ и что она может делать.',
  roleSearch: 'Поиск по названию роли',
  newUser: 'Новый пользователь',
  newRole: 'Новая роль',
  editRole: 'Изменить роль',
  name: 'Имя',
  username: 'Имя пользователя',
  email: 'Эл. почта',
  password: 'Начальный пароль',
  roleType: 'Тип роли',
  roleName: 'Название роли',
  key: 'Ключ',
  status: 'Статус',
  actions: 'Действия',
  actionsFor: 'Действия: {{name}}',
  all: 'Все статусы',
  enabled: 'Включён',
  disabled: 'Отключён',
  clear: 'Сбросить фильтры',
  noResults: 'Подходящих результатов нет',
  clearHint: 'Попробуйте другой запрос или сбросьте фильтры.',
  noUsers: 'Пользователей пока нет',
  noRoles: 'Ролей пока нет',
  create: 'Создать',
  edit: 'Изменить',
  save: 'Сохранить',
  cancel: 'Отмена',
  saving: 'Сохранение…',
  confirm: 'Подтвердить',
  enable: 'Включить',
  disable: 'Отключить',
  revokeSessions: 'Завершить сеансы',
  created: 'Пользователь «{{name}}» создан',
  saved: 'Сохранено: «{{name}}»',
  rolesSaved: 'Роли пользователя «{{name}}» обновлены',
  required: 'Заполните это поле',
  protected: 'Защищённая',
  custom: 'Пользовательская',
  protectedHint:
    'Эта роль защищена. Доступны только явно разрешённые изменения.',
  unsaved: 'Несохранённые изменения',
  discardTitle: 'Отменить изменения?',
  discardHint: 'Ваши несохранённые изменения будут потеряны.',
  failed: 'Не удалось выполнить запрос. Повторите попытку.',
  retry: 'Повторить',
  loading: 'Загрузка',
  denied: 'У вас нет доступа. Обратитесь к администратору.',
  missing: 'Эта запись не существует или удалена.',
  conflict:
    'Запрос конфликтует с текущими данными. Проверьте актуальную запись, прежде чем повторить попытку.',
  sessionEnded: 'Ваш сеанс завершён. Войдите снова.',
  previous: 'Назад',
  next: 'Далее',
  total_one: 'Пользователей: {{count}}',
  total_other: 'Пользователей: {{count}}',
  access: 'Доступ',
  permissionSearch: 'Поиск категорий, групп или разрешений',
  enabledOnly: 'Только включённые',
  noPermissions: 'Нет разрешений для настройки',
  permissionCategories: 'Категории разрешений',
  selectAllPermissions: 'Все',
  dataRanges: 'Диапазоны данных ({{count}})',
  selectVisiblePermissions: 'Выбрать видимые разрешения в «{{name}}»',
  permissionSummary: 'Включено {{enabled}} из {{total}}',
  permissionAll: 'Все',
  permissionGranted: 'Предоставлено',
  permissionUngranted: 'Не предоставлено',
  permissionStatus: 'Статус доступа',
  permissionClearSearch: 'Очистить поиск',
  permissionCollapseAll: 'Свернуть все',
  permissionExpandAll: 'Развернуть все',
  preservedRecordScope: 'Сохранить текущую конфигурацию',
  noRecordScope: 'Использовать правила по умолчанию',
  permissionFilter: {
    limit: 'Не более 20 условий',
    configure: 'Условия',
    title: 'Настройка фильтра записей',
    description:
      'Примените условия к черновику роли, затем сохраните роль, чтобы они вступили в силу.',
    all: 'Все условия',
    any: 'Любое из условий',
    field: 'Поле',
    operator: 'Оператор',
    valueType: 'Тип значения',
    value: 'Значение',
    text: 'Текст',
    number: 'Число',
    boolean: 'Логическое',
    true: 'Да',
    false: 'Нет',
    add: 'Добавить условие',
    remove: 'Удалить',
    cancel: 'Отмена',
    apply: 'Применить',
    invalid:
      'Выберите допустимые поля и заполните все значения. Добавьте хотя бы одно условие.',
    advanced:
      'Этот фильтр использует расширенные условия. Он сохранится, если вы явно не перенастроите его.',
    reconfigure: 'Перенастроить',
    operators: {
      $eq: 'Равно',
      $ne: 'Не равно',
      $includes: 'Содержит',
      $gt: 'Больше',
      $gte: 'Не меньше',
      $lt: 'Меньше',
      $lte: 'Не больше',
      $empty: 'Пусто',
      $notEmpty: 'Не пусто',
    },
  },
  recordScope: 'Область записей',
  levelFor: 'Область: {{name}}',
  editUserFor: 'Изменить: {{name}}',
  invalidRequest:
    'Некоторые значения недопустимы. Проверьте введённые данные или фильтры и повторите попытку.',
  expandPermissionGroup: 'Развернуть «{{name}}»',
  collapsePermissionGroup: 'Свернуть «{{name}}»',
  pagesOutsideNavigation: 'Страницы вне навигации',
  configurationPermissions: 'Разрешения на конфигурацию',
  configurationPermissionsHint:
    'Управление доступом и действиями для системных настроек, управления пользователями и бизнес-конфигурации. Показываются только реальные функции приложения.',
  permissionEmptyHint:
    'Попросите разработчика приложения открыть разрешения, которые может настраивать эта роль.',
  permissionReadOnlyHint: 'Эти разрешения доступны только для чтения.',
  permissionManagedHint: 'Это разрешение управляется приложением.',
  permissionSaveHint: 'Изменения разрешений вступают в силу после сохранения.',
  // Template 2.0.0-beta.7: System and personal settings, Workflow
  // management and the permission editor.
  workflows: {
    title: 'Управление процессами',
    description: 'Просмотр определений процессов и истории выполнения.',
    definitions: 'Определения',
    executions: 'Выполнения',
    managementHint:
      'В репозитории проекта опишите Агенту процесс, который нужно создать, изменить или удалить.',
    documentation: 'Открыть документацию',
    emptyExecutions: 'Выполнений процессов пока нет.',
  },
  back: 'Назад',
  navigation: 'Навигация по настройкам',
  personal: {
    title: 'Личные настройки',
    navigation: 'Навигация по личным настройкам',
    empty: 'Личных настроек пока нет.',
    appearance: {
      title: 'Предпочтения',
      description:
        'Те же параметры, что «Язык» и «Тема» в меню учётной записи; они действуют для вас в этом браузере.',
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
    attention_few: '{{count}} pages need attention',
    attention_many: '{{count}} pages need attention',
    objects: 'Operations',
    search: 'Search objects or operations',
    clearSearch: 'Clear search',
    noResults: 'No matching objects or operations',
    empty:
      'This application declares no operations yet. Operations such as “View customers” are declared when a business feature is built, and then show here to be turned on with a data scope.',
    objectEnabled: '{{enabled}} of {{total}} on',
    objectOff: 'Off',
    enableAll: 'Включить все',
    viewOnly: 'Только просмотр',
    disableAll: 'Выключить все',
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
    confirmDisable_few:
      'Turning off {{actions}} also turns off {{dependents}}, which need it.',
    confirmDisable_many:
      'Turning off {{actions}} also turns off {{dependents}}, which need it.',
    confirm: 'Turn off',
    dismiss: 'Dismiss',
    noticeScopeReset_one:
      '{{actions}} now follows the view scope ({{view}}) again.',
    noticeScopeReset_other:
      '{{actions}} now follow the view scope ({{view}}) again.',
    noticeScopeReset_few:
      '{{actions}} now follow the view scope ({{view}}) again.',
    noticeScopeReset_many:
      '{{actions}} now follow the view scope ({{view}}) again.',
    noticeAutoEnabled: 'Also turned on {{actions}}, which this needs.',
    noticeStaysOff: '{{action}} stays off.',
    noticeTurnOnFirst_one:
      'It needs {{actions}}, which is never turned on automatically. Turn it on first.',
    noticeTurnOnFirst_other:
      'It needs {{actions}}, which are never turned on automatically. Turn them on first.',
    noticeTurnOnFirst_few:
      'It needs {{actions}}, which are never turned on automatically. Turn them on first.',
    noticeTurnOnFirst_many:
      'It needs {{actions}}, which are never turned on automatically. Turn them on first.',
    noticeManagedRequirement_one:
      'It needs {{actions}}, which is managed by the application and cannot be turned on here.',
    noticeManagedRequirement_other:
      'It needs {{actions}}, which are managed by the application and cannot be turned on here.',
    noticeManagedRequirement_few:
      'It needs {{actions}}, which are managed by the application and cannot be turned on here.',
    noticeManagedRequirement_many:
      'It needs {{actions}}, which are managed by the application and cannot be turned on here.',
    noticeManagedDependent_one:
      'Nothing was turned off: {{actions}} is managed by the application and needs it.',
    noticeManagedDependent_other:
      'Nothing was turned off: {{actions}} are managed by the application and need it.',
    noticeManagedDependent_few:
      'Nothing was turned off: {{actions}} are managed by the application and need it.',
    noticeManagedDependent_many:
      'Nothing was turned off: {{actions}} are managed by the application and need it.',
  },
};
export default settings;
