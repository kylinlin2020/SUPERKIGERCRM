import type { LocaleResource } from '@nocobase/i18n';
import type settingsEnUS from '../system/settings-en-US.js';

// The template's Settings copy (client/locales/system/settings-en-US.ts): the
// prepared Users and Roles pages and the permission editor, in es-ES.
const settings: LocaleResource<typeof settingsEnUS> = {
  listChanged: 'La lista ha cambiado. Inténtalo de nuevo.',
  setup: {
    title: 'Requisitos previos de la función',
    checking: 'Comprobando la configuración actual…',
    checkAgain: 'Volver a comprobar',
    ready: 'Los requisitos comprobados están listos.',
    missing: 'Revisa los elementos de configuración siguientes.',
    manageMembers: 'Gestionar miembros',
    manageMembersFor: 'Gestionar los miembros de {{role}}',
    unavailable: 'No se puede comprobar ahora. Inténtalo de nuevo.',
    signIn:
      'Tu sesión ha caducado. Vuelve a iniciar sesión para comprobar la configuración.',
    forbidden:
      'No tienes acceso para comprobar esta configuración. Contacta con un administrador.',
    invalid:
      'No se ha podido verificar este requisito. Pide a quien mantiene la aplicación que revise su configuración.',
  },
  permissionManagement: 'Gestión de permisos',
  defaultAccess: {
    noResourcesShort: 'No hay objetos configurables disponibles',
    scopeInvalid:
      'Elige un ámbito de datos válido o completa sus condiciones de filtro.',

    deleteChanged:
      'Esta regla ha cambiado o se ha eliminado. La lista se ha actualizado; revísala antes de eliminar.',
    filterDescription:
      'Aplica las condiciones a este borrador de regla y, después, guarda la regla para que surtan efecto.',
    fieldLabels: { name: 'Nombre', id: 'ID' },
    delete: 'Eliminar',
    title: 'Ámbitos de datos predeterminados',
    description:
      'Añade acceso a datos para los usuarios con permiso de operación, combinado con los ámbitos concedidos por los roles y sujeto a las reglas de restricción.',
    manage: 'Gestionar ámbitos de datos predeterminados',
    new: 'Nuevo ámbito predeterminado',
    edit: 'Detalles del ámbito predeterminado',
    resource: 'Objeto de negocio',
    chooseResource: 'Elige un objeto de negocio',
    action: 'Operación',
    scope: 'Ámbito de datos',
    scopes: 'Operaciones y ámbitos de datos',
    none: 'Sin ámbito predeterminado',
    all: 'Todos los registros',
    custom: 'Filtro personalizado',
    records: 'Registros seleccionados ({{count}})',
    retained: 'Conservar la configuración existente',
    search: 'Buscar objetos de negocio o claves',
    noResources:
      'Todos los objetos de negocio disponibles ya tienen una regla predeterminada, o no hay objetos configurables registrados.',
    unsupported:
      'Esta regla incluye configuración que no figura en el catálogo actual de plugins. Se conserva y se muestra en modo de solo lectura.',
    changed:
      'Esta regla ha cambiado o se ha eliminado mientras la editabas. Vuelve a cargarla antes de guardar. Tu borrador no se ha guardado.',
    duplicate:
      'Esta clave u objeto de negocio ya tiene una regla predeterminada. Usa otra clave o edita la regla existente.',
    invalid:
      'La configuración no es válida. Revisa el objeto de negocio, la operación y el ámbito de datos.',
    keyRequired: 'Introduce una clave distinta de options, subjects o records.',
    resourceRequired: 'Elige un objeto de negocio.',
    reload: 'Volver a cargar la regla',
    saved: 'Ámbito predeterminado “{{name}}” guardado',
    deleted: 'Ámbito predeterminado “{{name}}” eliminado',
    deleteTitle: '¿Eliminar el ámbito predeterminado “{{name}}”?',
    deleteHint:
      'Se quitará el acceso básico que concede esta regla. Los permisos concedidos por roles y las demás reglas se mantienen. Esta acción no se puede deshacer.',
    back: 'Volver a los ámbitos predeterminados',
    open: 'Ver / editar',
    kindBusiness: 'business operations',
    kindTable: 'data table',
    kindLabel: '{{title}} ({{kind}})',
  },
  scopeHintFor: 'Acerca del alcance de datos de {{name}}',
  scopeExplanation:
    'Cada alcance se aplica a sus datos correspondientes. La operación también debe superar sus comprobaciones de autorización.',
  noAdditionalScopeHint:
    'Este rol no añade registros. El acceso efectivo también depende de otros roles y de las reglas predeterminadas, de uso compartido y de restricción.',
  systemToolsHint:
    'Gestiona la configuración y las herramientas del sistema. Revisa las capacidades que incluye cada acción antes de conceder el acceso.',
  userAccountsHint:
    'Gestiona la información de los usuarios, la seguridad de las cuentas y la asignación de roles. Revisa cada permiso por separado.',
  businessOperationsHint:
    'Elige las operaciones que puede realizar este rol y los datos que puede usar cada operación.',
  roleAssignment: 'Asignación de roles',
  accountSecurity: 'Seguridad de la cuenta',
  userInformation: 'Información del usuario',
  unnamedPage: 'Página sin nombre ({{path}})',
  revokeRoles: 'Revocar roles',
  keyConflict: 'Esta clave de rol ya está en uso.',
  userPermissions: 'Usuarios y cuentas',
  readUsers: 'Ver usuarios',
  createUsers: 'Crear usuarios',
  updateUsers: 'Editar usuarios',
  inviteUsers: 'Invitar usuarios',
  deleteUsers: 'Eliminar usuarios',
  resetUserPassword: 'Restablecer contraseña',
  assignRole: 'Asignar roles',

  actionSaved: 'Acceso de "{{name}}" actualizado',

  identityConflict: 'Este correo o nombre de usuario ya está en uso.',
  signInAgain: 'Volver a iniciar sesión',

  reload: 'Volver a cargar el rol',
  title: 'Configuración del sistema',
  home: {
    empty: 'Aún no hay ajustes disponibles para ti.',
  },
  permissionManagementDescription:
    'Define qué puede abrir y hacer cada rol, y qué datos puede ver.',
  users: 'Usuarios',
  roles: 'Roles y permisos',
  rolesDescription: 'Define a qué puede acceder y qué puede hacer cada rol.',
  roleSearch: 'Buscar por nombre de rol',
  newUser: 'Nuevo usuario',
  newRole: 'Nuevo rol',
  editRole: 'Editar rol',
  name: 'Nombre',
  username: 'Nombre de usuario',
  email: 'Correo',
  password: 'Contraseña inicial',
  roleType: 'Tipo de rol',
  roleName: 'Nombre del rol',
  key: 'Clave',
  status: 'Estado',
  actions: 'Acciones',
  actionsFor: 'Acciones de {{name}}',
  all: 'Todos los estados',
  enabled: 'Habilitado',
  disabled: 'Deshabilitado',
  clear: 'Borrar filtros',
  noResults: 'No hay resultados coincidentes',
  clearHint: 'Prueba con otra búsqueda o borra los filtros.',
  noUsers: 'Aún no hay usuarios',
  noRoles: 'Aún no hay roles',
  create: 'Crear',
  edit: 'Editar',
  save: 'Guardar',
  cancel: 'Cancelar',
  saving: 'Guardando…',
  confirm: 'Confirmar',
  enable: 'Habilitar',
  disable: 'Deshabilitar',
  revokeSessions: 'Revocar sesiones',
  created: 'Usuario "{{name}}" creado',
  saved: '"{{name}}" guardado',
  rolesSaved: 'Roles de "{{name}}" actualizados',
  required: 'Introduce un valor para este campo',
  protected: 'Protegido',
  custom: 'Personalizado',
  protectedHint:
    'Este rol está protegido. Solo están disponibles los cambios permitidos expresamente.',
  unsaved: 'Cambios sin guardar',
  discardTitle: '¿Descartar los cambios?',
  discardHint: 'Se perderán los cambios sin guardar.',
  failed: 'No se ha podido completar la solicitud. Inténtalo de nuevo.',
  retry: 'Reintentar',
  loading: 'Cargando',
  denied: 'No tienes acceso. Ponte en contacto con un administrador.',
  missing: 'Este registro no existe o se ha eliminado.',
  conflict:
    'La solicitud entra en conflicto con los datos actuales. Revisa la versión más reciente antes de volver a intentarlo.',
  sessionEnded: 'Tu sesión ha finalizado. Vuelve a iniciar sesión.',
  previous: 'Anterior',
  next: 'Siguiente',
  total_one: '{{count}} usuario',
  total_other: '{{count}} usuarios',
  access: 'Acceso',
  permissionSearch: 'Buscar categorías, grupos o permisos',
  enabledOnly: 'Solo habilitados',
  noPermissions: 'No hay permisos que configurar',
  permissionCategories: 'Categorías de permisos',
  selectAllPermissions: 'Todos',
  dataRanges: 'Alcances de datos ({{count}})',
  selectVisiblePermissions: 'Seleccionar los permisos visibles de {{name}}',
  permissionSummary: '{{enabled}} de {{total}} habilitados',
  permissionAll: 'Todos',
  permissionGranted: 'Concedido',
  permissionUngranted: 'No concedido',
  permissionStatus: 'Estado de autorización',
  permissionClearSearch: 'Borrar búsqueda',
  permissionCollapseAll: 'Contraer todo',
  permissionExpandAll: 'Expandir todo',
  preservedRecordScope: 'Conservar la configuración existente',
  noRecordScope: 'Usar las reglas predeterminadas',
  permissionFilter: {
    limit: 'Hasta 20 condiciones',
    configure: 'Condiciones',
    title: 'Configurar el filtro de registros',
    description:
      'Aplica las condiciones al borrador del rol y, después, guarda el rol para que surtan efecto.',
    all: 'Cumplir todas las condiciones',
    any: 'Cumplir cualquier condición',
    field: 'Campo',
    operator: 'Operador',
    valueType: 'Tipo de valor',
    value: 'Valor',
    text: 'Texto',
    number: 'Número',
    boolean: 'Booleano',
    true: 'Sí',
    false: 'No',
    add: 'Añadir condición',
    remove: 'Quitar',
    cancel: 'Cancelar',
    apply: 'Aplicar',
    invalid:
      'Elige campos válidos y completa todos los valores. Incluye al menos una condición.',
    advanced:
      'Este filtro existente usa condiciones avanzadas. Se conservará salvo que lo vuelvas a configurar expresamente.',
    reconfigure: 'Volver a configurar',
    operators: {
      $eq: 'Es igual a',
      $ne: 'No es igual a',
      $includes: 'Contiene',
      $gt: 'Mayor que',
      $gte: 'Como mínimo',
      $lt: 'Menor que',
      $lte: 'Como máximo',
      $empty: 'Está vacío',
      $notEmpty: 'No está vacío',
    },
  },
  recordScope: 'Alcance de registros',
  levelFor: 'Alcance de {{name}}',
  editUserFor: 'Editar {{name}}',
  invalidRequest:
    'Algunos valores no son válidos. Revisa lo introducido o los filtros e inténtalo de nuevo.',
  expandPermissionGroup: 'Expandir {{name}}',
  collapsePermissionGroup: 'Contraer {{name}}',
  pagesOutsideNavigation: 'Páginas fuera de la navegación',
  configurationPermissions: 'Permisos de configuración',
  configurationPermissionsHint:
    'Controla el acceso y las acciones de los ajustes del sistema, la gestión de usuarios y la configuración del negocio. Solo se muestran funciones reales de la aplicación.',
  permissionEmptyHint:
    'Pide al desarrollador de la aplicación que exponga los permisos que este rol puede configurar.',
  permissionReadOnlyHint: 'Estos permisos son de solo lectura.',
  permissionManagedHint: 'La aplicación gestiona este permiso.',
  permissionSaveHint: 'Los cambios de permisos se aplican al guardar.',
  // Template 2.0.0-beta.7: System and personal settings, Workflow
  // management and the permission editor.
  workflows: {
    title: 'Gestión de flujos de trabajo',
    description:
      'Consulte las definiciones de flujos de trabajo y el historial de ejecuciones.',
    definitions: 'Definiciones',
    executions: 'Ejecuciones',
    managementHint:
      'En el repositorio de su proyecto, indique al agente qué flujo de trabajo desea crear, cambiar o eliminar.',
    documentation: 'Ver la documentación',
    emptyExecutions:
      'Aún no se ha registrado ninguna ejecución de flujos de trabajo.',
  },
  back: 'Volver',
  navigation: 'Navegación de la configuración',
  personal: {
    title: 'Configuración personal',
    navigation: 'Navegación de la configuración personal',
    empty: 'Aún no hay configuración personal.',
    appearance: {
      title: 'Preferencias',
      description:
        'Las mismas opciones que Idioma y Tema en el menú de la cuenta; se aplican a usted en este navegador.',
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
    enableAll: 'Activar todo',
    viewOnly: 'Solo ver',
    disableAll: 'Desactivar todo',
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
