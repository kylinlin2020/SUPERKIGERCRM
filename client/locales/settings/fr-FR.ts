import type { LocaleResource } from '@nocobase/i18n';
import type settingsEnUS from '../system/settings-en-US.js';

// The template's Settings copy (client/locales/system/settings-en-US.ts): the
// prepared Users and Roles pages and the permission editor, in fr-FR.
const settings: LocaleResource<typeof settingsEnUS> = {
  listChanged: 'La liste a changé. Réessayez.',
  setup: {
    title: 'Prérequis de la fonctionnalité',
    checking: 'Vérification de la configuration actuelle…',
    checkAgain: 'Vérifier à nouveau',
    ready: 'Les prérequis vérifiés sont prêts.',
    missing: 'Vérifiez les éléments de configuration ci-dessous.',
    manageMembers: 'Gérer les membres',
    manageMembersFor: 'Gérer les membres de {{role}}',
    unavailable: 'Vérification impossible pour le moment. Réessayez.',
    signIn:
      'Votre session a expiré. Reconnectez-vous pour vérifier la configuration.',
    forbidden:
      "Vous n'avez pas accès à la vérification de cette configuration. Contactez un administrateur.",
    invalid:
      "Ce prérequis n'a pas pu être vérifié. Demandez au mainteneur de l'application de vérifier sa configuration.",
  },
  permissionManagement: 'Gestion des autorisations',
  defaultAccess: {
    noResourcesShort: 'Aucun objet configurable disponible',
    scopeInvalid:
      'Choisissez un périmètre de données valide ou complétez ses conditions de filtre.',
    deleteChanged:
      'Cette règle a été modifiée ou supprimée. La liste a été actualisée ; vérifiez-la avant de supprimer.',
    filterDescription:
      'Appliquez des conditions à ce brouillon de règle, puis enregistrez la règle pour les rendre effectives.',
    fieldLabels: { name: 'Nom', id: 'ID' },
    delete: 'Supprimer',
    title: 'Périmètres de données par défaut',
    description:
      "Ajoute un accès aux données pour les utilisateurs autorisés à effectuer l'opération, combiné aux périmètres accordés par les rôles et soumis aux règles de restriction.",
    manage: 'Gérer les périmètres de données par défaut',
    new: 'Nouveau périmètre par défaut',
    edit: 'Détails du périmètre par défaut',
    resource: 'Objet métier',
    chooseResource: 'Choisissez un objet métier',
    action: 'Opération',
    scope: 'Périmètre de données',
    scopes: 'Opérations et périmètres de données',
    none: 'Aucun périmètre par défaut',
    all: 'Toutes les fiches',
    custom: 'Filtre personnalisé',
    records: 'Fiches sélectionnées ({{count}})',
    retained: 'Conserver la configuration existante',
    search: 'Rechercher des objets métier ou des clés',
    noResources:
      "Chaque objet métier disponible a déjà une règle par défaut, ou aucun objet configurable n'est enregistré.",
    unsupported:
      'Cette règle contient une configuration absente du catalogue actuel des plugins. Elle est conservée et affichée en lecture seule.',
    changed:
      "Cette règle a été modifiée ou supprimée pendant votre édition. Rechargez-la avant d'enregistrer. Votre brouillon n'a pas été enregistré.",
    duplicate:
      'Cette clé ou cet objet métier a déjà une règle par défaut. Utilisez une autre clé ou modifiez la règle existante.',
    invalid:
      "La configuration n'est pas acceptée. Vérifiez l'objet métier, l'opération et le périmètre de données.",
    keyRequired: 'Saisissez une clé autre que options, subjects ou records.',
    resourceRequired: 'Choisissez un objet métier.',
    reload: 'Recharger la règle',
    saved: 'Périmètre par défaut « {{name}} » enregistré',
    deleted: 'Périmètre par défaut « {{name}} » supprimé',
    deleteTitle: 'Supprimer le périmètre par défaut « {{name}} » ?',
    deleteHint:
      "Cela retire l'accès de base fourni par cette règle. Les autorisations des rôles et les autres règles sont conservées. Cette action est irréversible.",
    back: 'Retour aux périmètres par défaut',
    open: 'Voir / modifier',
    kindBusiness: 'business operations',
    kindTable: 'data table',
    kindLabel: '{{title}} ({{kind}})',
  },
  scopeHintFor: 'À propos de la portée des données pour {{name}}',
  scopeExplanation:
    "Chaque portée s'applique aux données correspondantes. L'opération doit aussi passer ses propres contrôles d'autorisation.",
  noAdditionalScopeHint:
    "Ce rôle n'ajoute aucune fiche. L'accès effectif dépend aussi des autres rôles et des règles par défaut, de partage et de restriction.",
  systemToolsHint:
    "Gérer la configuration et les outils du système. Vérifiez les fonctions incluses dans chaque action avant d'accorder l'accès.",
  userAccountsHint:
    'Gérer les informations des utilisateurs, la sécurité des comptes et les attributions de rôles. Examinez chaque autorisation séparément.',
  businessOperationsHint:
    'Choisissez les opérations que ce rôle peut effectuer et les données que chaque opération peut utiliser.',
  roleAssignment: 'Attribution des rôles',
  accountSecurity: 'Sécurité du compte',
  userInformation: "Informations de l'utilisateur",
  unnamedPage: 'Page sans nom ({{path}})',
  revokeRoles: 'Retirer les rôles',
  keyConflict: 'Cette clé de rôle est déjà utilisée.',
  userPermissions: 'Utilisateurs et comptes',
  readUsers: 'Voir les utilisateurs',
  createUsers: 'Créer des utilisateurs',
  updateUsers: 'Modifier les utilisateurs',
  inviteUsers: 'Inviter des utilisateurs',
  deleteUsers: 'Supprimer des utilisateurs',
  resetUserPassword: 'Réinitialiser le mot de passe',
  assignRole: 'Attribuer des rôles',

  actionSaved: 'Accès de « {{name}} » mis à jour',

  identityConflict: "Cet e-mail ou ce nom d'utilisateur est déjà utilisé.",
  signInAgain: 'Se reconnecter',

  reload: 'Recharger le rôle',
  title: 'Paramètres système',
  home: {
    empty: 'Aucun paramètre ne vous est encore accessible.',
  },
  permissionManagementDescription:
    'Définissez ce que chaque rôle peut ouvrir et faire, et les données qu’il peut voir.',
  users: 'Utilisateurs',
  roles: 'Rôles et autorisations',
  rolesDescription: 'Définir ce que chaque rôle peut consulter et faire.',
  roleSearch: 'Rechercher par nom de rôle',
  newUser: 'Nouvel utilisateur',
  newRole: 'Nouveau rôle',
  editRole: 'Modifier le rôle',
  name: 'Nom',
  username: "Nom d'utilisateur",
  email: 'E-mail',
  password: 'Mot de passe initial',
  roleType: 'Type de rôle',
  roleName: 'Nom du rôle',
  key: 'Clé',
  status: 'Statut',
  actions: 'Actions',
  actionsFor: 'Actions pour {{name}}',
  all: 'Tous les statuts',
  enabled: 'Activé',
  disabled: 'Désactivé',
  clear: 'Effacer les filtres',
  noResults: 'Aucun résultat',
  clearHint: 'Essayez une autre recherche ou effacez les filtres.',
  noUsers: "Aucun utilisateur pour l'instant",
  noRoles: "Aucun rôle pour l'instant",
  create: 'Créer',
  edit: 'Modifier',
  save: 'Enregistrer',
  cancel: 'Annuler',
  saving: 'Enregistrement…',
  confirm: 'Confirmer',
  enable: 'Activer',
  disable: 'Désactiver',
  revokeSessions: 'Fermer les sessions',
  created: 'Utilisateur « {{name}} » créé',
  saved: '« {{name}} » enregistré',
  rolesSaved: 'Rôles de « {{name}} » mis à jour',
  required: 'Renseignez ce champ',
  protected: 'Protégé',
  custom: 'Personnalisé',
  protectedHint:
    'Ce rôle est protégé. Seules les modifications explicitement autorisées sont disponibles.',
  unsaved: 'Modifications non enregistrées',
  discardTitle: 'Abandonner les modifications ?',
  discardHint: 'Vos modifications non enregistrées seront perdues.',
  failed: "La requête n'a pas pu aboutir. Réessayez.",
  retry: 'Réessayer',
  loading: 'Chargement',
  denied: "Vous n'avez pas accès. Contactez un administrateur.",
  missing: "Cette fiche n'existe pas ou a été supprimée.",
  conflict:
    'La requête est en conflit avec les données actuelles. Consultez la dernière version avant de réessayer.',
  sessionEnded: 'Votre session a expiré. Reconnectez-vous.',
  previous: 'Précédent',
  next: 'Suivant',
  total_one: '{{count}} utilisateur',
  total_other: '{{count}} utilisateurs',
  access: 'Accès',
  permissionSearch: 'Rechercher des catégories, groupes ou autorisations',
  enabledOnly: 'Activées uniquement',
  noPermissions: 'Aucune autorisation à configurer',
  permissionCategories: "Catégories d'autorisations",
  selectAllPermissions: 'Toutes',
  dataRanges: 'Portées des données ({{count}})',
  selectVisiblePermissions:
    'Sélectionner les autorisations visibles dans {{name}}',
  permissionSummary: '{{enabled}} sur {{total}} activées',
  permissionAll: 'Tout',
  permissionGranted: 'Accordé',
  permissionUngranted: 'Non accordé',
  permissionStatus: 'État de l’autorisation',
  permissionClearSearch: 'Effacer la recherche',
  permissionCollapseAll: 'Tout replier',
  permissionExpandAll: 'Tout déplier',
  preservedRecordScope: 'Conserver la configuration existante',
  noRecordScope: 'Utiliser les règles par défaut',
  permissionFilter: {
    limit: "Jusqu'à 20 conditions",
    configure: 'Conditions',
    title: 'Configurer le filtre des fiches',
    description:
      'Appliquez des conditions au brouillon du rôle, puis enregistrez le rôle pour les rendre effectives.',
    all: 'Toutes les conditions',
    any: "L'une des conditions",
    field: 'Champ',
    operator: 'Opérateur',
    valueType: 'Type de valeur',
    value: 'Valeur',
    text: 'Texte',
    number: 'Nombre',
    boolean: 'Booléen',
    true: 'Oui',
    false: 'Non',
    add: 'Ajouter une condition',
    remove: 'Retirer',
    cancel: 'Annuler',
    apply: 'Appliquer',
    invalid:
      'Choisissez des champs valides et renseignez toutes les valeurs. Ajoutez au moins une condition.',
    advanced:
      'Ce filtre existant utilise des conditions avancées. Il sera conservé, sauf si vous le reconfigurez explicitement.',
    reconfigure: 'Reconfigurer',
    operators: {
      $eq: 'Égal à',
      $ne: 'Différent de',
      $includes: 'Contient',
      $gt: 'Supérieur à',
      $gte: 'Au moins',
      $lt: 'Inférieur à',
      $lte: 'Au plus',
      $empty: 'Est vide',
      $notEmpty: "N'est pas vide",
    },
  },
  recordScope: 'Portée des fiches',
  levelFor: 'Portée de « {{name}} »',
  editUserFor: 'Modifier {{name}}',
  invalidRequest:
    'Certaines valeurs ne sont pas valides. Vérifiez votre saisie ou vos filtres, puis réessayez.',
  expandPermissionGroup: 'Développer {{name}}',
  collapsePermissionGroup: 'Réduire {{name}}',
  pagesOutsideNavigation: 'Pages hors navigation',
  configurationPermissions: 'Autorisations de configuration',
  configurationPermissionsHint:
    "Contrôle l'accès et les actions pour les paramètres système, la gestion des utilisateurs et la configuration métier. Seules les fonctionnalités réelles de l'application sont affichées.",
  permissionEmptyHint:
    "Demandez au développeur de l'application d'exposer les autorisations que ce rôle peut configurer.",
  permissionReadOnlyHint: 'Ces autorisations sont en lecture seule.',
  permissionManagedHint: "Cette autorisation est gérée par l'application.",
  permissionSaveHint:
    "Les modifications des autorisations prennent effet après l'enregistrement.",
  // Template 2.0.0-beta.7: System and personal settings, Workflow
  // management and the permission editor.
  workflows: {
    title: 'Gestion des workflows',
    description:
      'Consultez les définitions de workflows et l’historique des exécutions.',
    definitions: 'Définitions',
    executions: 'Exécutions',
    managementHint:
      'Dans le dépôt de votre projet, décrivez à l’agent le workflow que vous voulez créer, modifier ou supprimer.',
    documentation: 'Voir la documentation',
    emptyExecutions: 'Aucune exécution de workflow n’a encore été enregistrée.',
  },
  back: 'Retour',
  navigation: 'Navigation des paramètres',
  personal: {
    title: 'Paramètres personnels',
    navigation: 'Navigation des paramètres personnels',
    empty: 'Il n’y a pas encore de paramètres personnels.',
    appearance: {
      title: 'Préférences',
      description:
        'Les mêmes choix que Langue et Thème dans le menu du compte. Ils s’appliquent à vous dans ce navigateur.',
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
    attention_many: '{{count}} pages need attention',
    objects: 'Operations',
    search: 'Search objects or operations',
    clearSearch: 'Clear search',
    noResults: 'No matching objects or operations',
    empty:
      'This application declares no operations yet. Operations such as “View customers” are declared when a business feature is built, and then show here to be turned on with a data scope.',
    objectEnabled: '{{enabled}} of {{total}} on',
    objectOff: 'Off',
    enableAll: 'Tout activer',
    viewOnly: 'Consultation seule',
    disableAll: 'Tout désactiver',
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
    confirmDisable_many:
      'Turning off {{actions}} also turns off {{dependents}}, which need it.',
    confirm: 'Turn off',
    dismiss: 'Dismiss',
    noticeScopeReset_one:
      '{{actions}} now follows the view scope ({{view}}) again.',
    noticeScopeReset_other:
      '{{actions}} now follow the view scope ({{view}}) again.',
    noticeScopeReset_many:
      '{{actions}} now follow the view scope ({{view}}) again.',
    noticeAutoEnabled: 'Also turned on {{actions}}, which this needs.',
    noticeStaysOff: '{{action}} stays off.',
    noticeTurnOnFirst_one:
      'It needs {{actions}}, which is never turned on automatically. Turn it on first.',
    noticeTurnOnFirst_other:
      'It needs {{actions}}, which are never turned on automatically. Turn them on first.',
    noticeTurnOnFirst_many:
      'It needs {{actions}}, which are never turned on automatically. Turn them on first.',
    noticeManagedRequirement_one:
      'It needs {{actions}}, which is managed by the application and cannot be turned on here.',
    noticeManagedRequirement_other:
      'It needs {{actions}}, which are managed by the application and cannot be turned on here.',
    noticeManagedRequirement_many:
      'It needs {{actions}}, which are managed by the application and cannot be turned on here.',
    noticeManagedDependent_one:
      'Nothing was turned off: {{actions}} is managed by the application and needs it.',
    noticeManagedDependent_other:
      'Nothing was turned off: {{actions}} are managed by the application and need it.',
    noticeManagedDependent_many:
      'Nothing was turned off: {{actions}} are managed by the application and need it.',
  },
};
export default settings;
