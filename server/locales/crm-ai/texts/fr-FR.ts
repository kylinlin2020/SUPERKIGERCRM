import type { AiTexts } from './en-US.js';

// The AI's words in French (see en-US.ts).
export const frFR: AiTexts = {
  opportunitySuffix: ' (opportunité)',
  planHeadings: {
    prep: 'À préparer',
    questions: 'À demander',
    email: "Brouillon d'e-mail",
  },
  stageNames: {
    contact: 'Premier contact',
    qualification: 'Qualification',
    validation: 'Validation',
    proposal: 'Proposition',
    negotiation: 'Négociation',
    contract: 'Contrat',
    won: 'Gagnée',
    lost: 'Perdue',
    paused: 'En pause',
  },
  topicNames: {
    discount: 'Remise',
    paymentTerms: 'Conditions de paiement',
    contractTerms: 'Conditions contractuelles',
    commitment: 'Engagement',
    other: 'Autre',
  },
  statusNames: {
    draft: 'Brouillon',
    pending: "En attente d'approbation",
    approved: 'Approuvée',
    rejected: 'Refusée',
    withdrawn: 'Retirée',
  },
  roleNames: {
    decisionMaker: 'Décideur',
    champion: 'Champion',
    evaluator: 'Évaluateur',
    influencer: 'Influenceur',
    user: 'Utilisateur final',
    blocker: 'Opposant',
    other: 'Autre',
  },
  dealWords: {
    noChange: 'Aucun changement',
    none: 'Aucun',
    termNeedsApproval:
      ". Au-delà des standards d'approbation : ne pas le promettre avant son approbation.",
    resume: 'reprise',
    revisit: 'nouvelle prise de contact',
  },
  leadWords: {
    nurtureReview: 'réexamen de maturation',
    taskNameQuote: '« {{name}} »',
    noChange: 'Aucun changement',
    none: 'Aucun',
    editionExample: 'Professionnel',
    originalMessage: "message d'origine",
    comment: 'commentaire',
  },
  feedbackHeadings: {
    feedback: 'Retour du client',
    facts: 'Faits confirmés',
    agreed: 'Convenu',
    next: 'Prochaines étapes',
  },
  mergeLabels: {
    callIt: 'Désigner comme',
    unsaved: 'le prospect tout juste structuré',
    thisLead: 'ce prospect',
    otherLead: "l'autre prospect",
    unsavedSummary:
      "Tout juste structuré par l'IA à partir d'un texte collé par un commercial ; pas encore enregistré comme prospect, sans tâches ni commentaires",
    createdOn: 'le prospect créé le {{date}}/{{month}}/{{year}}',
    leadSummary:
      'Créé le {{created}}, mis à jour le {{updated}} ; {{tasks}} tâches, {{comments}} commentaires',
  },
  guidance: {
    companyLabel: 'Entreprise',
    profile: `# Profil de l'entreprise
- Entreprise: (à compléter)
- Produits et services: (à compléter avec ce que vous vendez et ce que cela résout pour les clients)
- Versions et prix: (à compléter avec les versions et les prix qui peuvent être communiqués aux clients ; l'IA ne communique aucun prix qui n'est pas écrit ici)
- Clients cibles: (à compléter avec les secteurs, tailles et situations qui conviennent le mieux)
- Rôles de décision typiques: (par exemple le responsable informatique, le responsable métier, les achats et le juridique)`,
    followUp: `# Suivi et approbations
- Les conditions pour faire passer une opportunité à chaque étape figurent dans la compétence « Suivi des opportunités » ; sans éléments suffisants, l'étape ne change pas, et la prochaine étape est une tâche qui permet d'obtenir ces éléments.
- Un nouveau prospect non contacté depuis plus de {{uncontacted}} jours : suggérer de créer une tâche de premier contact.
- Un prospect ou une opportunité sans contact (aucune tâche terminée, aucun commentaire ni e-mail) depuis plus de {{stale}} jours : suggérer de planifier le prochain échange.
- Une date de clôture prévue dans les {{closing}} jours alors que l'opportunité est encore ouverte : suggérer de confirmer l'avancement ou de déplacer la date.
- Quand un client demande des conditions au-delà des standards d'approbation (voir les compétences « Suivi des opportunités » et « Revue des approbations »), suggérer de soumettre une approbation, et ne rien promettre au client avant qu'elle soit approuvée.
- Titres des tâches : ce qu'il faut faire, sans le nom de l'entreprise (la tâche est liée à sa fiche, affichée à côté), par ex. « Démo de la solution ».
- Ce qui a été discuté s'écrit en commentaire, ainsi que le résultat d'une tâche quand elle est terminée : les points clés dans les propres mots du client et les faits confirmés ; les déductions sont signalées à part ; on termine par la prochaine étape et la personne qui en est chargée.`,
    boundaries: `# Limites des fiches
- Ne pas deviner le budget, le décideur, les concurrents ni l'avancement du projet ; une déduction doit être marquée « Hypothèse », avec sa base indiquée.
- Ne pas annoncer de prix absents du profil de l'entreprise, ni promettre des fonctionnalités ou des dates de sortie qui n'existent pas encore.
- Noms des opportunités : le produit ou service que veut le client, avec sa version s'il y en a une ; les montants suivent les prix du profil de l'entreprise et restent vides s'il n'en indique aucun.
- Chaque création, modification, suppression, conversion de prospect et action d'approbation attend la confirmation de l'utilisateur.`,
  },
};
