/**
 * Kontaktseite (de-DE) — Kontakt unter /contact.
 *
 * Der Schlüsselsatz muss exakt mit zh-CN und en-US übereinstimmen (geprüft in
 * src/i18n/__tests__/contactI18nParity.test.ts).
 * Textregel: keine Antwortfrist und kein Antwortversprechen; der vollständige
 * Firmenname bleibt außen vor, bis er bestätigt ist (die Altseite führte sowohl
 * INC als auch CO., LTD.). Das Formular versendet nichts: es erzeugt nur lokal
 * einen Mailto-Link.
 */
export default {
  contact: {
    title: 'Kontakt',
    eyebrow: 'KONTAKT',
    lead: 'Rohstoffauswahl, Musteranforderung, Spezifikationen und Prüfberichte sowie Terminabsprachen für Werksaudits: Schreiben Sie uns direkt. Nennen Sie uns die Produktrichtung und den Zielmarkt, dann können wir ausführlicher antworten.',
    seoDescription:
      'Kontakt Rheinmolekül: Muster aktiver Peptide anfordern, TDS-Spezifikationen und COA-Prüfberichte erhalten, Rohstofflieferung und Vertrieb besprechen. Xiamen Torch Park.',
    infoTitle: 'Kontaktdaten',
    emailLabel: 'E-Mail',
    addressLabel: 'Anschrift',
    address: 'Xiamen Torch Hi-tech Innovation Park, Stadtbezirk Huli, Xiamen',
    siteLabel: 'Website',
    siteValue: 'www.amogr.com',
    nameLabel: 'Name',
    companyLabel: 'Unternehmen / Einrichtung',
    emailFieldLabel: 'E-Mail',
    topicLabel: 'Art der Anfrage',
    topicPlaceholder: 'Bitte auswählen',
    topicSample: 'Muster anfordern',
    topicSpec: 'Spezifikationen und Prüfberichte',
    topicSupply: 'Rohstofflieferung und Vertrieb',
    topicAudit: 'Werksaudit und technische Abstimmung',
    qtyLabel: 'Voraussichtlicher Bedarf',
    qtyPlaceholder: 'Zum Beispiel 25 kg / 1 Charge',
    messageLabel: 'Erläuterung',
    messagePlaceholder:
      'Produktrichtung, Zielanwendung, Zielmarkt und alles Weitere, was wir wissen sollten',
    submit: 'E-Mail erzeugen und Programm öffnen',
    submitNote:
      'Diese Seite erhebt keine Formulardaten: Mit dem Klick werden die E-Mail-Inhalte lokal erzeugt und Ihr E-Mail-Programm geöffnet; Sie können alles vor dem Versand prüfen.',
    requiredHint: 'Mit * gekennzeichnete Felder sind Pflichtfelder.',
    scenariosTitle: 'Häufige Anfragen',
    formTitle: 'Schreiben Sie uns',
    scenario1Title: 'Muster und Spezifikationen',
    scenario1Desc:
      'Nennen Sie die Produktrichtung und den Bedarf; wir antworten mit den verfügbaren Spezifikationen, Prüfberichten und der Musterabwicklung.',
    scenario2Title: 'Werksaudit und technische Abstimmung',
    scenario2Desc:
      'Für Vor-Ort-Audits, die technische Abstimmung oder Unterstützung bei der Rezepturanwendung schreiben Sie uns mit Zeitplan und den beteiligten Personen.',
    scenario3Title: 'Lieferung und Vertrieb',
    scenario3Desc:
      'Für langfristige Lieferungen, regionalen Vertrieb und Private-Label-Zusammenarbeit nennen Sie bitte den Zielmarkt und die Jahresmenge.',
    legalNote:
      'Maßgeblich für den Firmennamen und die eingetragene Anschrift ist die Gewerbeerlaubnis; die auf dieser Seite genannten Angaben dienen ausschließlich der Kontaktaufnahme, für förmliche Unterlagen gelten die von uns bereitgestellten Nachweisangaben.',
  },
};
