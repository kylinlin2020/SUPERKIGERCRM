import type { AiTexts } from './en-US.js';

// The AI's words in Brazilian Portuguese (see en-US.ts).
export const ptBR: AiTexts = {
  opportunitySuffix: ' – oportunidade',
  planHeadings: {
    prep: 'A preparar',
    questions: 'A perguntar',
    email: 'Rascunho de e-mail',
  },
  stageNames: {
    contact: 'Contato inicial',
    qualification: 'Qualificação',
    validation: 'Validação',
    proposal: 'Proposta',
    negotiation: 'Negociação',
    contract: 'Contrato',
    won: 'Ganha',
    lost: 'Perdida',
    paused: 'Pausada',
  },
  topicNames: {
    discount: 'Desconto',
    paymentTerms: 'Condições de pagamento',
    contractTerms: 'Termos do contrato',
    commitment: 'Compromisso',
    other: 'Outro',
  },
  statusNames: {
    draft: 'Rascunho',
    pending: 'Aguardando aprovação',
    approved: 'Aprovada',
    rejected: 'Rejeitada',
    withdrawn: 'Retirada',
  },
  roleNames: {
    decisionMaker: 'Decisor',
    champion: 'Defensor',
    evaluator: 'Avaliador',
    influencer: 'Influenciador',
    user: 'Usuário final',
    blocker: 'Bloqueador',
    other: 'Outro',
  },
  dealWords: {
    noChange: 'Sem alteração',
    none: 'Nenhum',
    termNeedsApproval:
      '. Além dos padrões de aprovação: não prometa antes de ser aprovado.',
    resume: 'retomada',
    revisit: 'revisita',
  },
  leadWords: {
    nurtureReview: 'revisão da nutrição',
    taskNameQuote: '“{{name}}”',
    noChange: 'Sem alteração',
    none: 'Nenhum',
    editionExample: 'Profissional',
    originalMessage: 'mensagem original',
    comment: 'comentário',
  },
  feedbackHeadings: {
    feedback: 'Retorno do cliente',
    facts: 'Fatos confirmados',
    agreed: 'Combinado',
    next: 'Próximos passos',
  },
  mergeLabels: {
    callIt: 'Chamar de',
    unsaved: 'o lead recém-organizado',
    thisLead: 'este lead',
    otherLead: 'o outro lead',
    unsavedSummary:
      'Acabou de ser organizado pela IA a partir de um texto colado por um vendedor; ainda não salvo como lead, sem tarefas nem comentários',
    createdOn: 'o lead criado em {{date}}/{{month}}/{{year}}',
    leadSummary:
      'Criado em {{created}}, atualizado em {{updated}}; {{tasks}} tarefas, {{comments}} comentários',
  },
  guidance: {
    companyLabel: 'Empresa',
    profile: `# Perfil da empresa
- Empresa: (preencher)
- Produtos e serviços: (preencher com o que você vende e o que isso resolve para os clientes)
- Versões e preços: (preencher com as versões e os preços que podem ser informados aos clientes; a IA não informa nenhum preço que não esteja escrito aqui)
- Clientes-alvo: (preencher com os setores, portes e situações que mais se encaixam)
- Papéis de decisão típicos: (por exemplo, o responsável de TI, o responsável pela área de negócio, compras e jurídico)`,
    followUp: `# Acompanhamento e aprovações
- As condições para levar uma oportunidade a cada etapa estão na habilidade “Acompanhamento de oportunidades”; sem evidências suficientes a etapa não muda, e o próximo passo é uma tarefa que obtenha as evidências.
- Um lead novo sem contato há mais de {{uncontacted}} dias: sugerir criar uma tarefa de primeiro contato.
- Um lead ou uma oportunidade sem contato (nenhuma tarefa concluída, comentário ou e-mail) há mais de {{stale}} dias: sugerir agendar a próxima conversa.
- Uma data prevista de fechamento dentro de {{closing}} dias com a oportunidade ainda aberta: sugerir confirmar o andamento ou mudar a data.
- Quando um cliente pede condições além dos padrões de aprovação (veja as habilidades “Acompanhamento de oportunidades” e “Revisão de aprovações”), sugerir enviar uma aprovação e não prometer nada ao cliente até que seja aprovada.
- Títulos de tarefas: o que fazer, sem o nome da empresa (a tarefa está vinculada ao seu registro, que aparece ao lado), por exemplo “Demonstração da solução”.
- O que foi conversado é registrado como comentário, e o resultado de uma tarefa quando ela é concluída: os pontos principais nas palavras do próprio cliente e os fatos confirmados; inferências são marcadas à parte; termina com o próximo passo e quem é o responsável por ele.`,
    boundaries: `# Limites dos registros
- Não adivinhe o orçamento, o decisor, os concorrentes nem o andamento do projeto; uma inferência deve ser marcada como “Suposição”, com sua base indicada.
- Não informe preços que o perfil da empresa não lista e não prometa funcionalidades ou datas de lançamento que ainda não existem.
- Nomes de oportunidades: o produto ou serviço que o cliente quer, com a versão quando houver; os valores seguem os preços do perfil da empresa e ficam vazios quando ele não lista nenhum.
- Toda criação, atualização, exclusão, conversão de lead e ação de aprovação aguarda a confirmação do usuário.`,
  },
};
