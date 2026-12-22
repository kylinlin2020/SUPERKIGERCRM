import type { LocaleResource } from '@nocobase/i18n';
import type settingsEnUS from '../system/settings-en-US.js';

// The template's Settings copy (client/locales/system/settings-en-US.ts): the
// prepared Users and Roles pages and the permission editor, in pt-BR.
const settings: LocaleResource<typeof settingsEnUS> = {
  listChanged: 'A lista mudou. Tente novamente.',
  setup: {
    title: 'Pré-requisitos do recurso',
    checking: 'Verificando a configuração atual…',
    checkAgain: 'Verificar novamente',
    ready: 'Os pré-requisitos verificados estão prontos.',
    missing: 'Revise os itens de configuração abaixo.',
    manageMembers: 'Gerenciar membros',
    manageMembersFor: 'Gerenciar membros de {{role}}',
    unavailable: 'Não foi possível verificar agora. Tente novamente.',
    signIn:
      'Sua sessão expirou. Entre novamente para verificar a configuração.',
    forbidden:
      'Você não tem acesso para verificar esta configuração. Fale com um administrador.',
    invalid:
      'Não foi possível verificar este pré-requisito. Peça a quem mantém o aplicativo para verificar a configuração.',
  },
  permissionManagement: 'Gerenciamento de permissões',
  defaultAccess: {
    noResourcesShort: 'Nenhum objeto configurável disponível',
    scopeInvalid:
      'Escolha um escopo de dados válido ou complete as condições do filtro.',

    deleteChanged:
      'Esta regra foi alterada ou removida. A lista foi atualizada; revise-a antes de excluir.',
    filterDescription:
      'Aplique as condições a este rascunho de regra e depois salve a regra para que entrem em vigor.',
    fieldLabels: { name: 'Nome', id: 'ID' },
    delete: 'Excluir',
    title: 'Escopos de dados padrão',
    description:
      'Concede acesso a dados a usuários com permissão de operação, somado aos escopos concedidos pelas funções e sujeito às regras de restrição.',
    manage: 'Gerenciar escopos de dados padrão',
    new: 'Novo escopo padrão',
    edit: 'Detalhes do escopo padrão',
    resource: 'Objeto de negócio',
    chooseResource: 'Escolha um objeto de negócio',
    action: 'Operação',
    scope: 'Escopo de dados',
    scopes: 'Operações e escopos de dados',
    none: 'Sem escopo padrão',
    all: 'Todos os registros',
    custom: 'Filtro personalizado',
    records: 'Registros selecionados ({{count}})',
    retained: 'Manter a configuração existente',
    search: 'Pesquisar objetos de negócio ou chaves',
    noResources:
      'Todos os objetos de negócio disponíveis já têm uma regra padrão, ou nenhum objeto configurável está registrado.',
    unsupported:
      'Esta regra inclui configurações ausentes do catálogo atual de plugins. Ela é mantida e exibida somente para leitura.',
    changed:
      'Esta regra foi alterada ou removida enquanto você a editava. Recarregue-a antes de salvar. Seu rascunho não foi salvo.',
    duplicate:
      'Esta chave ou objeto de negócio já tem uma regra padrão. Use outra chave ou edite a regra existente.',
    invalid:
      'A configuração não foi aceita. Verifique o objeto de negócio, a operação e o escopo de dados.',
    keyRequired: 'Informe uma chave diferente de options, subjects ou records.',
    resourceRequired: 'Escolha um objeto de negócio.',
    reload: 'Recarregar regra',
    saved: 'Escopo padrão “{{name}}” salvo',
    deleted: 'Escopo padrão “{{name}}” excluído',
    deleteTitle: 'Excluir o escopo padrão “{{name}}”?',
    deleteHint:
      'Isto remove o acesso básico concedido por esta regra. As concessões das funções e as outras regras continuam valendo. Esta ação não pode ser desfeita.',
    back: 'Voltar aos escopos padrão',
    open: 'Ver / editar',
    kindBusiness: 'business operations',
    kindTable: 'data table',
    kindLabel: '{{title}} ({{kind}})',
  },
  scopeHintFor: 'Sobre o alcance dos dados de {{name}}',
  scopeExplanation:
    'Cada alcance se aplica aos dados correspondentes. A operação também precisa passar pelas próprias verificações de autorização.',
  noAdditionalScopeHint:
    'Esta função não adiciona registros. O acesso efetivo também depende de outras funções e das regras padrão, de compartilhamento e de restrição.',
  systemToolsHint:
    'Gerencie a configuração e as ferramentas do sistema. Revise os recursos que cada ação inclui antes de conceder acesso.',
  userAccountsHint:
    'Gerencie as informações dos usuários, a segurança das contas e a atribuição de funções. Revise cada permissão separadamente.',
  businessOperationsHint:
    'Escolha as operações que esta função pode realizar e os dados que cada operação pode usar.',
  roleAssignment: 'Atribuição de funções',
  accountSecurity: 'Segurança da conta',
  userInformation: 'Informações do usuário',
  unnamedPage: 'Página sem nome ({{path}})',
  revokeRoles: 'Revogar funções',
  keyConflict: 'Esta chave de função já está em uso.',
  userPermissions: 'Usuários e contas',
  readUsers: 'Ver usuários',
  createUsers: 'Criar usuários',
  updateUsers: 'Editar usuários',
  inviteUsers: 'Convidar usuários',
  deleteUsers: 'Excluir usuários',
  resetUserPassword: 'Redefinir senha',
  assignRole: 'Atribuir funções',

  actionSaved: 'Acesso de "{{name}}" atualizado',

  identityConflict: 'Este e-mail ou nome de usuário já está em uso.',
  signInAgain: 'Entrar novamente',

  reload: 'Recarregar função',
  title: 'Configurações do sistema',
  home: {
    empty: 'Ainda não há configurações disponíveis para você.',
  },
  permissionManagementDescription:
    'Defina o que cada função pode abrir e fazer, e os dados que pode ver.',
  users: 'Usuários',
  roles: 'Funções e permissões',
  rolesDescription: 'Defina o que cada função pode acessar e fazer.',
  roleSearch: 'Pesquisar nomes de funções',
  newUser: 'Novo usuário',
  newRole: 'Nova função',
  editRole: 'Editar função',
  name: 'Nome',
  username: 'Nome de usuário',
  email: 'E-mail',
  password: 'Senha inicial',
  roleType: 'Tipo de função',
  roleName: 'Nome da função',
  key: 'Chave',
  status: 'Status',
  actions: 'Ações',
  actionsFor: 'Ações de {{name}}',
  all: 'Todos os status',
  enabled: 'Ativado',
  disabled: 'Desativado',
  clear: 'Limpar filtros',
  noResults: 'Nenhum resultado correspondente',
  clearHint: 'Tente outra pesquisa ou limpe os filtros.',
  noUsers: 'Nenhum usuário ainda',
  noRoles: 'Nenhuma função ainda',
  create: 'Criar',
  edit: 'Editar',
  save: 'Salvar',
  cancel: 'Cancelar',
  saving: 'Salvando…',
  confirm: 'Confirmar',
  enable: 'Ativar',
  disable: 'Desativar',
  revokeSessions: 'Revogar sessões',
  created: 'Usuário "{{name}}" criado',
  saved: '"{{name}}" salvo',
  rolesSaved: 'Funções de "{{name}}" atualizadas',
  required: 'Informe um valor para este campo',
  protected: 'Protegida',
  custom: 'Personalizada',
  protectedHint:
    'Esta função é protegida. Apenas as alterações explicitamente permitidas estão disponíveis.',
  unsaved: 'Alterações não salvas',
  discardTitle: 'Descartar as alterações?',
  discardHint: 'Suas alterações não salvas serão perdidas.',
  failed: 'Não foi possível concluir a solicitação. Tente novamente.',
  retry: 'Tentar novamente',
  loading: 'Carregando',
  denied: 'Você não tem acesso. Fale com um administrador.',
  missing: 'Este registro não existe ou foi excluído.',
  conflict:
    'A solicitação conflita com os dados atuais. Revise o registro mais recente antes de tentar novamente.',
  sessionEnded: 'Sua sessão foi encerrada. Entre novamente.',
  previous: 'Anterior',
  next: 'Próxima',
  total_one: '{{count}} usuário',
  total_other: '{{count}} usuários',
  access: 'Acesso',
  permissionSearch: 'Pesquisar categorias, grupos ou permissões',
  enabledOnly: 'Somente ativadas',
  noPermissions: 'Nenhuma permissão para configurar',
  permissionCategories: 'Categorias de permissões',
  selectAllPermissions: 'Todas',
  dataRanges: 'Alcances de dados ({{count}})',
  selectVisiblePermissions: 'Selecionar as permissões visíveis em {{name}}',
  permissionSummary: '{{enabled}} de {{total}} ativadas',
  permissionAll: 'Todos',
  permissionGranted: 'Concedido',
  permissionUngranted: 'Não concedido',
  permissionStatus: 'Status da autorização',
  permissionClearSearch: 'Limpar pesquisa',
  permissionCollapseAll: 'Recolher tudo',
  permissionExpandAll: 'Expandir tudo',
  preservedRecordScope: 'Manter a configuração existente',
  noRecordScope: 'Usar as regras padrão',
  permissionFilter: {
    limit: 'Até 20 condições',
    configure: 'Condições',
    title: 'Configurar o filtro de registros',
    description:
      'Aplique as condições ao rascunho da função e depois salve a função para que entrem em vigor.',
    all: 'Atender a todas as condições',
    any: 'Atender a qualquer condição',
    field: 'Campo',
    operator: 'Operador',
    valueType: 'Tipo de valor',
    value: 'Valor',
    text: 'Texto',
    number: 'Número',
    boolean: 'Booleano',
    true: 'Sim',
    false: 'Não',
    add: 'Adicionar condição',
    remove: 'Remover',
    cancel: 'Cancelar',
    apply: 'Aplicar',
    invalid:
      'Escolha campos válidos e preencha todos os valores. Inclua pelo menos uma condição.',
    advanced:
      'Este filtro existente usa condições avançadas. Ele será mantido, a menos que você o reconfigure explicitamente.',
    reconfigure: 'Reconfigurar',
    operators: {
      $eq: 'É igual a',
      $ne: 'É diferente de',
      $includes: 'Contém',
      $gt: 'Maior que',
      $gte: 'No mínimo',
      $lt: 'Menor que',
      $lte: 'No máximo',
      $empty: 'Está vazio',
      $notEmpty: 'Não está vazio',
    },
  },
  recordScope: 'Escopo de registros',
  levelFor: 'Alcance de {{name}}',
  editUserFor: 'Editar {{name}}',
  invalidRequest:
    'Alguns valores são inválidos. Verifique o que foi digitado ou os filtros e tente novamente.',
  expandPermissionGroup: 'Expandir {{name}}',
  collapsePermissionGroup: 'Recolher {{name}}',
  pagesOutsideNavigation: 'Páginas fora da navegação',
  configurationPermissions: 'Permissões de configuração',
  configurationPermissionsHint:
    'Controla o acesso e as ações das configurações do sistema, do gerenciamento de usuários e da configuração do negócio. Só aparecem recursos reais do aplicativo.',
  permissionEmptyHint:
    'Peça ao desenvolvedor do aplicativo para expor as permissões que esta função pode configurar.',
  permissionReadOnlyHint: 'Estas permissões são somente leitura.',
  permissionManagedHint: 'Esta permissão é gerenciada pelo aplicativo.',
  permissionSaveHint: 'As alterações de permissões valem depois de salvar.',
  // Template 2.0.0-beta.7: System and personal settings, Workflow
  // management and the permission editor.
  workflows: {
    title: 'Gestão de fluxos de trabalho',
    description:
      'Veja as definições de fluxos de trabalho e o histórico de execuções.',
    definitions: 'Definições',
    executions: 'Execuções',
    managementHint:
      'No repositório do seu projeto, diga ao Agente qual fluxo de trabalho você quer criar, alterar ou excluir.',
    documentation: 'Ver documentação',
    emptyExecutions:
      'Nenhuma execução de fluxo de trabalho foi registrada ainda.',
  },
  back: 'Voltar',
  navigation: 'Navegação das configurações',
  personal: {
    title: 'Configurações pessoais',
    navigation: 'Navegação das configurações pessoais',
    empty: 'Ainda não há configurações pessoais.',
    appearance: {
      title: 'Preferências',
      description:
        'As mesmas opções de Idioma e Tema no menu da conta; valem para você neste navegador.',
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
    enableAll: 'Ativar tudo',
    viewOnly: 'Somente visualizar',
    disableAll: 'Desativar tudo',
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
