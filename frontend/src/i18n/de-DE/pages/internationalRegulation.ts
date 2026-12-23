/**
 * Deutsches Modul für die Seite „Internationale Regulierungsunterlagen"
 * (pages.internationalRegulation).
 *
 * Einordnung: ein schreibgeschützter Referenzindex öffentlicher FDA-GRAS-,
 * EFSA- und JFSA-Unterlagen. Alle sichtbaren Texte müssen ehrlich bleiben:
 * nur Referenzmaterial, keine Compliance-Feststellung, keine Zertifizierung
 * oder Registrierung im Ausland.
 */
export default {
  internationalRegulation: {
    title: 'Internationale Regulierungsunterlagen',
    subtitle:
      'Schreibgeschützter Index internationaler Vorschriften und Bewertungen zu bioaktiven Peptiden aus Lebensmitteln und Lebensmittel-Arzneimittel-Homologie, mit Erfassungsangaben je Datensatz',
    disclaimer:
      'Unterlagen dienen ausschließlich als Referenz für die Entwicklung – keine Compliance-Feststellung und keine Zertifizierung oder Registrierung im Ausland.',
    refresh: 'Liste aktualisieren',

    // ── KPI ──
    kpiRecords: 'Erfasste Datensätze',
    kpiRecordsHint: 'In der Datenbank synchronisierte Referenzdatensätze',
    kpiSources: 'Datenquellen',
    kpiSourcesHint: 'EU / USA / Japan / Codex / EFSA / JFSA',
    kpiLastSync: 'Letzte Synchronisierung',
    kpiLastSyncHint: 'Basierend auf der serverseitigen Erfassungszeit',
    kpiStatus: 'Aktueller Status',
    statusHint: '{{ok}} / {{total}} Quellen verfügbar',
    neverSynced: 'Noch nicht synchronisiert',

    // ── Verfügbarkeitsübersicht (/sources) ──
    statusSummary: {
      ok: 'Verfügbar',
      degraded: 'Teilweise nicht verfügbar',
      down: 'Nicht verfügbar',
      unknown: 'Unbekannt',
    },

    // ── Filter & Suche ──
    topicFilterLabel: 'Nach Produktkategorie filtern',
    allTopics: 'Alle Kategorien',
    sourceFilterLabel: 'Nach Datenquelle filtern',
    allSources: 'Alle',
    searchPlaceholder: 'Stoff, Titel oder Quell-ID suchen…',
    searchLabel: 'Internationale Regulierungsunterlagen durchsuchen',

    // ── Synchronisierung (POST /sync, Anmeldung erforderlich) ──
    syncAction: 'Unterlagen synchronisieren',
    syncing: 'Synchronisierung läuft…',
    syncRequiresLogin:
      'Für die Synchronisierung ist eine Anmeldung erforderlich. Bitte melden Sie sich an und versuchen Sie es erneut.',
    syncSuccess: 'Synchronisierung abgeschlossen – {{count}} Datensatz/Datensätze geschrieben.',
    syncPartial: 'Einige Quellen konnten nicht synchronisiert werden: {{detail}}',
    syncError: 'Synchronisierung fehlgeschlagen. Bitte versuchen Sie es später erneut.',

    // ── Liste ──
    tableAria: 'Liste internationaler Regulierungsunterlagen',
    resultsCount: '{{count}} Datensatz/Datensätze',
    thType: 'Dokumenttyp',
    thSubstance: 'Stoff',
    thStatus: 'Regulatorischer Status',
    thDecisionDate: 'Entscheidungsdatum',
    thSource: 'Quelle',
    openDetail: 'Details zu „{{title}}" anzeigen',
    notProvided: '—',
    loading: 'Wird geladen…',
    noMatch:
      'Keine passenden internationalen Regulierungsunterlagen. Versuchen Sie einen anderen Suchbegriff, eine andere Kategorie oder eine andere Quelle.',

    // ── Ladefehler ──
    loadErrorTitle: 'Internationale Regulierungsunterlagen konnten nicht geladen werden',
    loadErrorDesc:
      'Die schreibgeschützte Referenz-API ist nicht erreichbar. Bitte versuchen Sie es später erneut.',
    retry: 'Erneut versuchen',

    // ── Leerzustand (noch nichts synchronisiert) ──
    emptyTitle: 'Noch keine internationalen Regulierungsunterlagen synchronisiert',
    emptyDesc:
      'Es wurden noch keine internationalen Regulierungsunterlagen synchronisiert. Nach einer Synchronisierung sind sie hier sichtbar; derzeit fließen sie nicht in die Compliance-Bewertung ein.',
    emptySyncCta: 'Synchronisieren',
    emptySyncHint: 'Für die Synchronisierung ist eine Anmeldung erforderlich',

    // ── Detaildialog (Provenienz) ──
    detail: {
      provenanceTitle: 'Quelle und Erfassungsangaben',
      summaryTitle: 'Zusammenfassung der Schlussfolgerung',
      referenceOnly:
        'Dieser Datensatz dient ausschließlich als Referenz – keine Compliance-Feststellung und keine Zertifizierung oder Registrierung im Ausland.',
      externalId: 'Quell-ID',
      recordType: 'Dokumenttyp',
      topic: 'Produktkategorie',
      substance: 'Stoff',
      synonyms: 'Synonyme',
      casNumber: 'CAS-Nummer',
      decisionDate: 'Entscheidungsdatum',
      sourceUrl: 'Quellenlink',
      openSource: 'Quelle öffnen',
      retrievalMethod: 'Erfassungsmethode',
      retrievedAt: 'Erfasst am',
      sourceVersion: 'Quellenversion',
      licenseNote: 'Lizenz- / Zitierhinweis',
      contentHash: 'Inhalts-Hash (SHA-256)',
    },

    // ── Seitennavigation ──
    paginationPrev: 'Vorherige Seite',
    paginationNext: 'Nächste Seite',
    paginationInfo: 'Seite {{page}} / {{pages}}',

    footerNote:
      'Alle Unterlagen stammen aus öffentlichen Quellen und dienen ausschließlich der Entwicklungsreferenz – sie sind keine Compliance-Aussagen.',

    // ── Enum-Beschriftungen (Quelle / Dokumenttyp / Erfassungsmethode) ──
    sources: {
      fda_gras: 'FDA GRAS',
      us_fda: 'US FDA',
      efsa: 'EFSA',
      jfsa: 'JFSA',
      eu: 'EU',
      codex: 'Codex',
      jp_mhlw: 'Japan MHLW',
    },
    topics: {
      peptide: 'Bioaktive Peptide aus Lebensmitteln',
      homology: 'Lebensmittel-Arzneimittel-Homologie',
      general: 'Allgemeiner Rahmen',
    },
    recordTypes: {
      gras_notice: 'GRAS-Mitteilung',
      efsa_opinion: 'EFSA-Stellungnahme',
      jfsa_risk_assessment: 'JFSA-Risikobewertung',
      regulation_instrument: 'Vorschrift',
    },
    retrievalMethods: {
      live: 'Live-Abruf',
      bundled_snapshot: 'Mitgelieferter Snapshot',
      curated_citation: 'Kuratierte Zitierung',
    },

    // ── Ansichtswechsel: Vorschriften / Peptidstoffe ──
    viewLabel: 'Referenzansicht',
    viewInstruments: 'Vorschriften',
    viewSubstances: 'Peptidstoffe',

    // ── Peptidstoffe ──
    substances: {
      categoryFilterLabel: 'Nach Stoffkategorie filtern',
      allCategories: 'Alle Kategorien',
      searchPlaceholder: 'Name / Synonym / Ausgangsprotein suchen',
      syncButton: 'Zitate synchronisieren',
      syncNeedLogin: 'Zum Synchronisieren anmelden',
      syncSuccess: '{{substances}} Stoffe und {{entries}} Regelungsstatus geschrieben.',
      syncError: 'Synchronisierung fehlgeschlagen. Bitte später erneut versuchen.',
      loadError: 'Peptid-Regulierungsdaten konnten nicht geladen werden',
      noMatch: 'Keine passenden Stoffe. Anderes Stichwort oder andere Kategorie versuchen.',
      noEntries: 'Für diesen Stoff ist noch kein geprüfter Regelungsstatus erfasst.',
      thSubstance: 'Stoff',
      thCategory: 'Kategorie',
      paginationInfo: 'Seite {{page}} / {{pages}}',
      paginationPrev: 'Zurück',
      paginationNext: 'Weiter',
      footerNote:
        'Alle Statusangaben sind kuratierte Zitate aus offiziellen Texten (zuletzt geprüft: {{date}}). Nur zur Entwicklungsreferenz, keine Compliance-Aussage.',
      categories: {
        collagen: 'Kollagen / Gelatine',
        plant: 'Pflanzliches Protein',
        dairy: 'Milchprotein',
        aquatic: 'Aquatisch',
        egg: 'Ei',
        medicinal_homology: 'Lebensmittel-Arzneimittel-Homologie',
        other: 'Sonstige',
      },
      jurisdictions: {
        eu: 'EU',
        us: 'USA',
        jp: 'Japan',
        codex: 'Codex',
      },
      routes: {
        novel_food: 'Neuartiges Lebensmittel',
        health_claim: 'Gesundheitsangabe',
        gras: 'GRAS',
        ndi: 'Neue Nahrungsergänzungszutat (NDI)',
        functional_claims: 'Foods with function claims',
        food_medicinal: 'Abgrenzung Lebensmittel/Arzneimittel',
      },
      statuses: {
        authorised: 'Zugelassen',
        not_authorised: 'Nicht zugelassen',
        listed: 'Gelistet',
        notified: 'Notifiziert',
        required: 'Zulassung erforderlich',
        framework_only: 'Nur Rahmen',
      },
      detail: {
        sourceProtein: 'Ausgangsprotein',
        typicalMw: 'Typische Molmasse',
        synonyms: 'Synonyme',
        notes: 'Hinweise',
        officialLink: 'Offizielle Quelle öffnen',
        retrievedAt: 'Geprüft am',
        sourceVersion: 'Quellversion',
      },
    },
  },
}
