/**
 * Produktseite (de-DE) — die Produktmatrix der bioaktiven Peptide unter
 * /products und /products/:slug.
 *
 * Der Schlüsselsatz muss exakt mit zh-CN und en-US übereinstimmen (geprüft in
 * src/i18n/__tests__/productsI18nParity.test.ts).
 * Textregel: nur Rohstoffe und Verfahren beschreiben. Keine Wirkungs- oder
 * Krankheitsaussagen, keine Dosierungsempfehlungen, keine absoluten Aussagen.
 */
export default {
  products: {
    title: 'Matrix bioaktiver Peptide',
    eyebrow: 'PRODUKTE',
    lead: 'Bioaktive Peptide aus vier Rohstofffamilien: Kollagen, Marine, Pflanzlich und Tierisch. Jede Richtung nennt Rohstoffquelle und Verfahren; Spezifikationsblätter (TDS) und Prüfberichte stellen wir projektbezogen auf Anfrage bereit.',
    statTotal: 'Produktrichtungen',
    statDetail: 'Mit Rohstoffherkunft oder Verfahren',
    statCategories: 'Rohstofffamilien',
    statNote: 'Hinweise zu den Daten',
    searchPlaceholder: 'Produktnamen durchsuchen',
    filterAll: 'Alle',
    filterCollagen: 'Kollagen',
    filterMarine: 'Marine',
    filterPlant: 'Pflanzlich',
    filterAnimal: 'Tierisch',
    countLabel: '{{count}} Einträge',
    empty: 'Keine passenden Produkte',
    emptyHint: 'Versuchen Sie ein anderes Stichwort oder kehren Sie zur vollständigen Liste zurück.',
    clearFilters: 'Filter zurücksetzen',
    cardPending: 'Daten ausstehend',
    cardReady: 'Verfahrensbeschreibung vorhanden',
    cardView: 'Details ansehen',
    seoDescription:
      'Produktmatrix bioaktiver Peptide: 24 Produktrichtungen aus den Rohstofffamilien Kollagen, Marine, Pflanzlich und Tierisch. Spezifikationsblatt (TDS) auf Anfrage.',
    detailBack: 'Zurück zur Produktmatrix',
    detailOverview: 'Überblick',
    detailSource: 'Rohstoffquelle',
    detailProcess: 'Verfahren',
    detailComponents: 'Wesentliche Bestandteile',
    detailApplications: 'Anwendungsbereiche',
    detailDosage: 'Dosierung',
    detailMoq: 'Mindestbestellmenge',
    detailSpecs: 'Spezifikationen',
    detailClaims: 'Aussagen der Altseite',
    detailClaimsNote:
      'Die folgenden Texte stammen aus der Altseite und wurden nicht compliance-geprüft. Sie sind keine Grundlage für Aussagen nach außen.',
    detailGaps: 'Daten ausstehend',
    detailGapsNote:
      'Die folgenden Angaben wurden auf der Altseite nicht veröffentlicht und müssen vor der Veröffentlichung durch den Fachbereich ergänzt werden.',
    detailLegacyName: 'Name auf der Altseite',
    detailNotPublished: 'Auf der Altseite nicht veröffentlicht',
    detailCategory: 'Rohstofffamilie',
    detailType: 'Produkt',
    ctaTitle: 'Muster und Spezifikationsblätter anfordern',
    ctaDesc:
      'Nennen Sie Produktrichtung, Zielanwendung und benötigte Menge; wir antworten mit den verfügbaren Spezifikationsblättern (TDS), Prüfberichten und Mustern.',
    ctaEmail: 'Per E-Mail anfordern',
    ctaNote:
      'Diese Seite beschreibt ausschließlich Rohstoffe und Verfahren. Sie stellt keine gesundheitsbezogene oder medizinische Wirkungsaussage dar.',
    catCollagen: 'Kollagen',
    catMarine: 'Marine',
    catPlant: 'Pflanzlich',
    catAnimal: 'Tierisch',
  },
};
