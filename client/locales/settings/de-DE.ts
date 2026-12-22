import type { LocaleResource } from '@nocobase/i18n';
import type settingsEnUS from '../system/settings-en-US.js';

// The template's Settings copy (client/locales/system/settings-en-US.ts): the
// prepared Users and Roles pages and the permission editor, in de-DE.
const settings: LocaleResource<typeof settingsEnUS> = {
  listChanged: 'Die Liste hat sich geändert. Versuchen Sie es erneut.',
  setup: {
    title: 'Voraussetzungen der Funktion',
    checking: 'Aktuelle Konfiguration wird geprüft…',
    checkAgain: 'Erneut prüfen',
    ready: 'Die geprüften Voraussetzungen sind erfüllt.',
    missing: 'Prüfen Sie die folgenden Konfigurationspunkte.',
    manageMembers: 'Mitglieder verwalten',
    manageMembersFor: 'Mitglieder von {{role}} verwalten',
    unavailable:
      'Die Prüfung ist gerade nicht möglich. Versuchen Sie es erneut.',
    signIn:
      'Ihre Sitzung ist abgelaufen. Melden Sie sich erneut an, um die Konfiguration zu prüfen.',
    forbidden:
      'Sie haben keinen Zugriff, um diese Konfiguration zu prüfen. Wenden Sie sich an einen Administrator.',
    invalid:
      'Diese Voraussetzung konnte nicht überprüft werden. Bitten Sie die Betreuer der Anwendung, ihre Konfiguration zu prüfen.',
  },
  permissionManagement: 'Berechtigungsverwaltung',
  defaultAccess: {
    noResourcesShort: 'Keine konfigurierbaren Objekte verfügbar',
    scopeInvalid:
      'Wählen Sie einen gültigen Datenbereich oder vervollständigen Sie seine Filterbedingungen.',

    deleteChanged:
      'Diese Regel wurde geändert oder entfernt. Die Liste wurde aktualisiert; prüfen Sie sie vor dem Löschen.',
    filterDescription:
      'Übernehmen Sie die Bedingungen in den Regelentwurf und speichern Sie dann die Regel, damit sie wirksam werden.',
    fieldLabels: { name: 'Name', id: 'ID' },
    delete: 'Löschen',
    title: 'Standard-Datenbereiche',
    description:
      'Gewährt Benutzern mit Vorgangsberechtigung zusätzlichen Datenzugriff, kombiniert mit den durch Rollen gewährten Bereichen und vorbehaltlich der Einschränkungsregeln.',
    manage: 'Standard-Datenbereiche verwalten',
    new: 'Neuer Standardbereich',
    edit: 'Details zum Standardbereich',
    resource: 'Geschäftsobjekt',
    chooseResource: 'Geschäftsobjekt wählen',
    action: 'Vorgang',
    scope: 'Datenbereich',
    scopes: 'Vorgänge und Datenbereiche',
    none: 'Kein Standardbereich',
    all: 'Alle Datensätze',
    custom: 'Benutzerdefinierter Filter',
    records: 'Ausgewählte Datensätze ({{count}})',
    retained: 'Bestehende Konfiguration beibehalten',
    search: 'Geschäftsobjekte oder Schlüssel suchen',
    noResources:
      'Jedes verfügbare Geschäftsobjekt hat bereits eine Standardregel, oder es sind keine konfigurierbaren Objekte registriert.',
    unsupported:
      'Diese Regel enthält Konfigurationen, die im aktuellen Plugin-Katalog fehlen. Sie bleibt erhalten und wird schreibgeschützt angezeigt.',
    changed:
      'Diese Regel wurde während Ihrer Bearbeitung geändert oder entfernt. Laden Sie sie vor dem Speichern neu. Ihr Entwurf wurde nicht gespeichert.',
    duplicate:
      'Für diesen Schlüssel oder dieses Geschäftsobjekt gibt es bereits eine Standardregel. Verwenden Sie einen anderen Schlüssel oder bearbeiten Sie die bestehende Regel.',
    invalid:
      'Die Konfiguration wird nicht akzeptiert. Prüfen Sie Geschäftsobjekt, Vorgang und Datenbereich.',
    keyRequired:
      'Geben Sie einen anderen Schlüssel als options, subjects oder records ein.',
    resourceRequired: 'Wählen Sie ein Geschäftsobjekt.',
    reload: 'Regel neu laden',
    saved: 'Standardbereich „{{name}}“ gespeichert',
    deleted: 'Standardbereich „{{name}}“ gelöscht',
    deleteTitle: 'Standardbereich „{{name}}“ löschen?',
    deleteHint:
      'Dadurch wird der Grundzugriff dieser Regel entfernt. Bestehende Rollenberechtigungen und andere Regeln bleiben erhalten. Dies kann nicht rückgängig gemacht werden.',
    back: 'Zurück zu den Standardbereichen',
    open: 'Ansehen / bearbeiten',
    kindBusiness: 'business operations',
    kindTable: 'data table',
    kindLabel: '{{title}} ({{kind}})',
  },
  scopeHintFor: 'Zum Datenbereich von {{name}}',
  scopeExplanation:
    'Jeder Bereich gilt für die zugehörigen Daten. Der Vorgang muss außerdem seine Berechtigungsprüfungen bestehen.',
  noAdditionalScopeHint:
    'Diese Rolle fügt keine Datensätze hinzu. Der tatsächliche Zugriff hängt auch von anderen Rollen sowie von Standard-, Freigabe- und Einschränkungsregeln ab.',
  systemToolsHint:
    'Systemkonfiguration und Werkzeuge verwalten. Prüfen Sie vor dem Gewähren, welche Funktionen jede Aktion umfasst.',
  userAccountsHint:
    'Benutzerdaten, Kontosicherheit und Rollenzuweisungen verwalten. Prüfen Sie jede Berechtigung einzeln.',
  businessOperationsHint:
    'Wählen Sie die Vorgänge, die diese Rolle ausführen darf, und die Daten, die jeder Vorgang verwenden darf.',
  roleAssignment: 'Rollenzuweisung',
  accountSecurity: 'Kontosicherheit',
  userInformation: 'Benutzerdaten',
  unnamedPage: 'Unbenannte Seite ({{path}})',
  revokeRoles: 'Rollen entziehen',
  keyConflict: 'Dieser Rollenschlüssel wird bereits verwendet.',
  userPermissions: 'Benutzer und Konten',
  readUsers: 'Benutzer ansehen',
  createUsers: 'Benutzer erstellen',
  updateUsers: 'Benutzer bearbeiten',
  inviteUsers: 'Benutzer einladen',
  deleteUsers: 'Benutzer löschen',
  resetUserPassword: 'Passwort zurücksetzen',
  assignRole: 'Rollen zuweisen',

  actionSaved: 'Zugriff für „{{name}}“ aktualisiert',

  identityConflict:
    'Diese E-Mail-Adresse oder dieser Benutzername wird bereits verwendet.',
  signInAgain: 'Erneut anmelden',

  reload: 'Rolle neu laden',
  title: 'Systemeinstellungen',
  home: {
    empty: 'Für Sie sind noch keine Einstellungen verfügbar.',
  },
  permissionManagementDescription:
    'Legen Sie fest, was jede Rolle öffnen und tun darf und welche Daten sie sieht.',
  users: 'Benutzer',
  roles: 'Rollen und Berechtigungen',
  rolesDescription:
    'Festlegen, worauf jede Rolle zugreifen und was sie tun darf.',
  roleSearch: 'Nach Rollennamen suchen',
  newUser: 'Neuer Benutzer',
  newRole: 'Neue Rolle',
  editRole: 'Rolle bearbeiten',
  name: 'Name',
  username: 'Benutzername',
  email: 'E-Mail',
  password: 'Anfangspasswort',
  roleType: 'Rollentyp',
  roleName: 'Rollenname',
  key: 'Schlüssel',
  status: 'Status',
  actions: 'Aktionen',
  actionsFor: 'Aktionen für {{name}}',
  all: 'Alle Status',
  enabled: 'Aktiviert',
  disabled: 'Deaktiviert',
  clear: 'Filter zurücksetzen',
  noResults: 'Keine passenden Ergebnisse',
  clearHint:
    'Versuchen Sie eine andere Suche oder setzen Sie die Filter zurück.',
  noUsers: 'Noch keine Benutzer',
  noRoles: 'Noch keine Rollen',
  create: 'Erstellen',
  edit: 'Bearbeiten',
  save: 'Speichern',
  cancel: 'Abbrechen',
  saving: 'Wird gespeichert…',
  confirm: 'Bestätigen',
  enable: 'Aktivieren',
  disable: 'Deaktivieren',
  revokeSessions: 'Sitzungen beenden',
  created: 'Benutzer „{{name}}“ erstellt',
  saved: '„{{name}}“ gespeichert',
  rolesSaved: 'Rollen von „{{name}}“ aktualisiert',
  required: 'Geben Sie einen Wert für dieses Feld ein',
  protected: 'Geschützt',
  custom: 'Benutzerdefiniert',
  protectedHint:
    'Diese Rolle ist geschützt. Nur ausdrücklich erlaubte Änderungen sind möglich.',
  unsaved: 'Ungespeicherte Änderungen',
  discardTitle: 'Änderungen verwerfen?',
  discardHint: 'Ihre ungespeicherten Änderungen gehen verloren.',
  failed:
    'Die Anfrage konnte nicht abgeschlossen werden. Versuchen Sie es erneut.',
  retry: 'Erneut versuchen',
  loading: 'Wird geladen',
  denied: 'Sie haben keinen Zugriff. Wenden Sie sich an einen Administrator.',
  missing: 'Dieser Datensatz existiert nicht oder wurde gelöscht.',
  conflict:
    'Die Anfrage steht im Konflikt mit den aktuellen Daten. Prüfen Sie den neuesten Stand, bevor Sie es erneut versuchen.',
  sessionEnded: 'Ihre Sitzung ist abgelaufen. Melden Sie sich erneut an.',
  previous: 'Zurück',
  next: 'Weiter',
  total_one: '{{count}} Benutzer',
  total_other: '{{count}} Benutzer',
  access: 'Zugriff',
  permissionSearch: 'Kategorien, Gruppen oder Berechtigungen suchen',
  enabledOnly: 'Nur aktivierte',
  noPermissions: 'Keine Berechtigungen zu konfigurieren',
  permissionCategories: 'Berechtigungskategorien',
  selectAllPermissions: 'Alle',
  dataRanges: 'Datenbereiche ({{count}})',
  selectVisiblePermissions: 'Sichtbare Berechtigungen in {{name}} auswählen',
  permissionSummary: '{{enabled}} von {{total}} aktiviert',
  permissionAll: 'Alle',
  permissionGranted: 'Erteilt',
  permissionUngranted: 'Nicht erteilt',
  permissionStatus: 'Berechtigungsstatus',
  permissionClearSearch: 'Suche löschen',
  permissionCollapseAll: 'Alle einklappen',
  permissionExpandAll: 'Alle ausklappen',
  preservedRecordScope: 'Bestehende Konfiguration beibehalten',
  noRecordScope: 'Standardregeln verwenden',
  permissionFilter: {
    limit: 'Bis zu 20 Bedingungen',
    configure: 'Bedingungen',
    title: 'Datensatzfilter konfigurieren',
    description:
      'Übernehmen Sie die Bedingungen in den Rollenentwurf und speichern Sie dann die Rolle, damit sie wirksam werden.',
    all: 'Alle Bedingungen erfüllen',
    any: 'Eine beliebige Bedingung erfüllen',
    field: 'Feld',
    operator: 'Operator',
    valueType: 'Werttyp',
    value: 'Wert',
    text: 'Text',
    number: 'Zahl',
    boolean: 'Boolescher Wert',
    true: 'Ja',
    false: 'Nein',
    add: 'Bedingung hinzufügen',
    remove: 'Entfernen',
    cancel: 'Abbrechen',
    apply: 'Übernehmen',
    invalid:
      'Wählen Sie gültige Felder und füllen Sie alle Werte aus. Fügen Sie mindestens eine Bedingung hinzu.',
    advanced:
      'Dieser bestehende Filter verwendet erweiterte Bedingungen. Er bleibt erhalten, sofern Sie ihn nicht ausdrücklich neu konfigurieren.',
    reconfigure: 'Neu konfigurieren',
    operators: {
      $eq: 'Ist gleich',
      $ne: 'Ist ungleich',
      $includes: 'Enthält',
      $gt: 'Größer als',
      $gte: 'Mindestens',
      $lt: 'Kleiner als',
      $lte: 'Höchstens',
      $empty: 'Ist leer',
      $notEmpty: 'Ist nicht leer',
    },
  },
  recordScope: 'Datensatzbereich',
  levelFor: 'Bereich für {{name}}',
  editUserFor: '{{name}} bearbeiten',
  invalidRequest:
    'Einige Werte sind ungültig. Prüfen Sie Ihre Eingaben oder Filter und versuchen Sie es erneut.',
  expandPermissionGroup: '{{name}} aufklappen',
  collapsePermissionGroup: '{{name}} zuklappen',
  pagesOutsideNavigation: 'Seiten außerhalb der Navigation',
  configurationPermissions: 'Konfigurationsberechtigungen',
  configurationPermissionsHint:
    'Steuert Zugriff und Aktionen für Systemeinstellungen, Benutzerverwaltung und Geschäftskonfiguration. Es werden nur tatsächlich vorhandene Funktionen der Anwendung angezeigt.',
  permissionEmptyHint:
    'Bitten Sie die Entwickler der Anwendung, die Berechtigungen freizugeben, die diese Rolle konfigurieren kann.',
  permissionReadOnlyHint: 'Diese Berechtigungen sind schreibgeschützt.',
  permissionManagedHint: 'Diese Berechtigung wird von der Anwendung verwaltet.',
  permissionSaveHint: 'Änderungen an Berechtigungen gelten nach dem Speichern.',
  // Template 2.0.0-beta.7: System and personal settings, Workflow
  // management and the permission editor.
  workflows: {
    title: 'Workflow-Verwaltung',
    description: 'Workflow-Definitionen und Ausführungsverlauf ansehen.',
    definitions: 'Definitionen',
    executions: 'Ausführungen',
    managementHint:
      'Beschreiben Sie dem Agenten in Ihrem Projekt-Repository, welchen Workflow Sie erstellen, ändern oder löschen möchten.',
    documentation: 'Dokumentation ansehen',
    emptyExecutions:
      'Es wurden noch keine Workflow-Ausführungen aufgezeichnet.',
  },
  back: 'Zurück',
  navigation: 'Einstellungsnavigation',
  personal: {
    title: 'Persönliche Einstellungen',
    navigation: 'Navigation der persönlichen Einstellungen',
    empty: 'Es gibt noch keine persönlichen Einstellungen.',
    appearance: {
      title: 'Präferenzen',
      description:
        'Dieselben Optionen wie Sprache und Design im Kontomenü; sie gelten für Sie in diesem Browser.',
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
    enableAll: 'Alle aktivieren',
    viewOnly: 'Nur ansehen',
    disableAll: 'Alle deaktivieren',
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
