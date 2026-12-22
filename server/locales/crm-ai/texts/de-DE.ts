import type { AiTexts } from './en-US.js';

// The AI's words in German (see en-US.ts).
export const deDE: AiTexts = {
  opportunitySuffix: ' – Verkaufschance',
  planHeadings: {
    prep: 'Vorzubereiten',
    questions: 'Zu fragen',
    email: 'E-Mail-Entwurf',
  },
  stageNames: {
    contact: 'Erstkontakt',
    qualification: 'Qualifizierung',
    validation: 'Validierung',
    proposal: 'Angebot',
    negotiation: 'Verhandlung',
    contract: 'Vertrag',
    won: 'Gewonnen',
    lost: 'Verloren',
    paused: 'Pausiert',
  },
  topicNames: {
    discount: 'Rabatt',
    paymentTerms: 'Zahlungsbedingungen',
    contractTerms: 'Vertragsbedingungen',
    commitment: 'Zusage',
    other: 'Sonstiges',
  },
  statusNames: {
    draft: 'Entwurf',
    pending: 'Genehmigung ausstehend',
    approved: 'Genehmigt',
    rejected: 'Abgelehnt',
    withdrawn: 'Zurückgezogen',
  },
  roleNames: {
    decisionMaker: 'Entscheider',
    champion: 'Fürsprecher',
    evaluator: 'Bewerter',
    influencer: 'Beeinflusser',
    user: 'Endanwender',
    blocker: 'Blockierer',
    other: 'Sonstiges',
  },
  dealWords: {
    noChange: 'Keine Änderung',
    none: 'Keine',
    termNeedsApproval:
      '. Geht über die Genehmigungsstandards hinaus: vor der Genehmigung nicht zusagen.',
    resume: 'Fortsetzung',
    revisit: 'Wiedervorlage',
  },
  leadWords: {
    nurtureReview: 'Pflege-Überprüfung',
    taskNameQuote: '„{{name}}“',
    noChange: 'Keine Änderung',
    none: 'Keine',
    editionExample: 'Professional',
    originalMessage: 'ursprüngliche Nachricht',
    comment: 'Kommentar',
  },
  feedbackHeadings: {
    feedback: 'Rückmeldung des Kunden',
    facts: 'Bestätigte Fakten',
    agreed: 'Vereinbart',
    next: 'Nächste Schritte',
  },
  mergeLabels: {
    callIt: 'Bezeichnung',
    unsaved: 'der neu aufbereitete Lead',
    thisLead: 'dieser Lead',
    otherLead: 'der andere Lead',
    unsavedSummary:
      'Gerade von der KI aus Text aufbereitet, den ein Vertriebsmitarbeiter eingefügt hat; noch nicht als Lead gespeichert, ohne Aufgaben oder Kommentare',
    createdOn: 'der am {{date}}.{{month}}.{{year}} erstellte Lead',
    leadSummary:
      'Erstellt am {{created}}, aktualisiert am {{updated}}; {{tasks}} Aufgaben, {{comments}} Kommentare',
  },
  guidance: {
    companyLabel: 'Unternehmen',
    profile: `# Unternehmensprofil
- Unternehmen: (ausfüllen)
- Produkte und Leistungen: (ausfüllen, was Sie verkaufen und welches Problem es für Kunden löst)
- Versionen und Preise: (die Versionen und Preise ausfüllen, die Kunden genannt werden dürfen; die KI nennt keinen Preis, der hier nicht steht)
- Zielkunden: (die Branchen, Größen und Situationen ausfüllen, die am besten passen)
- Typische Entscheidungsrollen: (zum Beispiel IT-Leitung, Fachbereichsleitung, Einkauf und Rechtsabteilung)`,
    followUp: `# Nachfassen und Genehmigungen
- Die Bedingungen, um eine Verkaufschance in die jeweilige Phase zu bringen, stehen im Skill „Nachfassen bei Verkaufschancen“; ohne ausreichende Belege wird die Phase nicht geändert, und der nächste Schritt ist eine Aufgabe, die die Belege beschafft.
- Ein neuer Lead, der seit mehr als {{uncontacted}} Tagen nicht kontaktiert wurde: vorschlagen, eine Aufgabe für den Erstkontakt anzulegen.
- Ein Lead oder eine Verkaufschance ohne Kontakt (keine erledigte Aufgabe, kein Kommentar, keine E-Mail) seit mehr als {{stale}} Tagen: vorschlagen, das nächste Gespräch einzuplanen.
- Ein erwartetes Abschlussdatum innerhalb von {{closing}} Tagen, während die Verkaufschance noch offen ist: vorschlagen, den Fortschritt zu bestätigen oder das Datum zu verschieben.
- Wenn ein Kunde Bedingungen über die Genehmigungsstandards hinaus verlangt (siehe die Skills „Nachfassen bei Verkaufschancen“ und „Genehmigungsprüfung“), vorschlagen, eine Genehmigung einzureichen, und dem Kunden vor der Genehmigung nichts zusagen.
- Aufgabentitel: was zu tun ist, ohne den Namen des Unternehmens (die Aufgabe ist mit ihrem Datensatz verknüpft, der daneben angezeigt wird), z. B. „Lösungsdemo“.
- Was besprochen wurde, wird als Kommentar festgehalten, das Ergebnis einer Aufgabe, wenn sie erledigt ist: die Kernpunkte in den eigenen Worten des Kunden und die bestätigten Fakten; Schlussfolgerungen werden gesondert gekennzeichnet; am Ende stehen der nächste Schritt und wer dafür zuständig ist.`,
    boundaries: `# Grenzen bei Datensätzen
- Budget, Entscheider, Wettbewerber oder Projektfortschritt nicht raten; eine Schlussfolgerung muss als „Annahme“ gekennzeichnet werden, mit Angabe ihrer Grundlage.
- Keine Preise nennen, die nicht im Unternehmensprofil stehen, und keine Funktionen oder Veröffentlichungstermine zusagen, die es noch nicht gibt.
- Namen von Verkaufschancen: das Produkt oder die Leistung, die der Kunde möchte, mit der Version, sofern es eine gibt; Beträge richten sich nach den Preisen im Unternehmensprofil und bleiben leer, wenn dort keine stehen.
- Jedes Anlegen, Ändern, Löschen, jede Lead-Konvertierung und jede Genehmigungsaktion wartet auf die Bestätigung des Benutzers.`,
  },
};
