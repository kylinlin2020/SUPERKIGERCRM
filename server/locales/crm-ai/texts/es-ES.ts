import type { AiTexts } from './en-US.js';

// The AI's words in Spanish (see en-US.ts).
export const esES: AiTexts = {
  opportunitySuffix: ' (oportunidad)',
  planHeadings: {
    prep: 'Qué preparar',
    questions: 'Qué preguntar',
    email: 'Borrador de correo',
  },
  stageNames: {
    contact: 'Contacto inicial',
    qualification: 'Cualificación',
    validation: 'Validación',
    proposal: 'Propuesta',
    negotiation: 'Negociación',
    contract: 'Contrato',
    won: 'Ganada',
    lost: 'Perdida',
    paused: 'En pausa',
  },
  topicNames: {
    discount: 'Descuento',
    paymentTerms: 'Condiciones de pago',
    contractTerms: 'Condiciones del contrato',
    commitment: 'Compromiso comercial',
    other: 'Otro',
  },
  statusNames: {
    draft: 'Borrador',
    pending: 'Pendiente de aprobación',
    approved: 'Aprobada',
    rejected: 'Rechazada',
    withdrawn: 'Retirada',
  },
  roleNames: {
    decisionMaker: 'Decisor',
    champion: 'Promotor interno',
    evaluator: 'Evaluador',
    influencer: 'Influenciador',
    user: 'Usuario final',
    blocker: 'Bloqueador',
    other: 'Otro',
  },
  dealWords: {
    noChange: 'Sin cambios',
    none: 'Ninguno',
    termNeedsApproval:
      '. Supera los estándares de aprobación: no lo prometas antes de que se apruebe.',
    resume: 'reanudación',
    revisit: 'nueva revisión',
  },
  leadWords: {
    nurtureReview: 'revisión de maduración',
    taskNameQuote: '“{{name}}”',
    noChange: 'Sin cambios',
    none: 'Ninguno',
    editionExample: 'Profesional',
    originalMessage: 'mensaje original',
    comment: 'comentario',
  },
  feedbackHeadings: {
    feedback: 'Respuesta del cliente',
    facts: 'Hechos confirmados',
    agreed: 'Acordado',
    next: 'Próximos pasos',
  },
  mergeLabels: {
    callIt: 'Referirse como',
    unsaved: 'el lead recién organizado',
    thisLead: 'este lead',
    otherLead: 'el otro lead',
    unsavedSummary:
      'Recién organizado por la IA a partir de un texto que pegó un comercial; aún no guardado como lead, sin tareas ni comentarios',
    createdOn: 'el lead creado el {{date}}/{{month}}/{{year}}',
    leadSummary:
      'Creado el {{created}}, actualizado el {{updated}}; {{tasks}} tareas, {{comments}} comentarios',
  },
  guidance: {
    companyLabel: 'Empresa',
    profile: `# Perfil de la empresa
- Empresa: (completar)
- Productos y servicios: (completar con lo que vendes y lo que resuelve a los clientes)
- Versiones y precios: (completar con las versiones y los precios que se pueden ofrecer a los clientes; la IA no ofrece ningún precio que no esté escrito aquí)
- Clientes objetivo: (completar con los sectores, tamaños y situaciones que mejor encajan)
- Roles de decisión habituales: (por ejemplo, el responsable de TI, el responsable de negocio, compras y el departamento jurídico)`,
    followUp: `# Seguimiento y aprobaciones
- Las condiciones para pasar una oportunidad a cada etapa están en la habilidad “Seguimiento de oportunidades”; sin pruebas suficientes, la etapa no cambia y el siguiente paso es una tarea para obtenerlas.
- Un lead nuevo sin contactar durante más de {{uncontacted}} días: sugerir crear una tarea de primer contacto.
- Un lead o una oportunidad sin contacto (ninguna tarea completada, comentario ni correo) durante más de {{stale}} días: sugerir programar la siguiente conversación.
- Una fecha de cierre prevista dentro de {{closing}} días con la oportunidad aún abierta: sugerir confirmar el avance o mover la fecha.
- Cuando un cliente pide condiciones que superan los estándares de aprobación (consulta las habilidades “Seguimiento de oportunidades” y “Revisión de aprobaciones”), sugerir enviar una aprobación y no prometer nada al cliente hasta que se apruebe.
- Títulos de tareas: qué hacer, sin el nombre de la empresa (la tarea está vinculada a su registro, que se muestra al lado), p. ej., “Demo de la solución”.
- Lo hablado se escribe como comentario, y el resultado de una tarea cuando se completa: los puntos clave con las propias palabras del cliente y los hechos confirmados; las inferencias se marcan aparte; termina con el siguiente paso y quién se encarga de él.`,
    boundaries: `# Límites de los registros
- No adivines el presupuesto, el decisor, los competidores ni el avance del proyecto; una inferencia debe marcarse como “Suposición”, indicando en qué se basa.
- No ofrezcas precios que no figuren en el perfil de la empresa ni prometas funciones o fechas de lanzamiento que aún no existen.
- Nombres de oportunidades: el producto o servicio que quiere el cliente, con su versión si la hay; los importes siguen los precios del perfil de la empresa y quedan vacíos si no figura ninguno.
- Toda creación, actualización, eliminación, conversión de lead y acción de aprobación espera la confirmación del usuario.`,
  },
};
