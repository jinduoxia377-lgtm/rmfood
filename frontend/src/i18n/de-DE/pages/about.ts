/**
 * Deutsche Übersetzungen für die Seite „Über die Plattform" (/about-platform).
 *
 * Nur seitenbezogene Schlüssel: useCases (Zielgruppen), platform (interaktive
 * Funktionen: Inhaltsstoffsuche / Kettenexploration / Aktivitätsrangliste)
 * und seo (eigenständiges SEO).
 * Übrige Abschnitte wiederverwenden pages.home.* (about / pillars / innovation /
 * dataAssets / stories / collaborate) und werden hier nicht dupliziert.
 *
 * Tonalität: wissenschaftlich, zurückhaltend, evidenzorientiert. Positionierung als
 * Forschungsunterstützung; keine Heil- oder Therapieversprechen an Verbraucher;
 * keine erfundenen Kunden- oder Fallzahlen.
 */
export default {
  about: {
    // Akteneinleitungen der Fünf-Akt-Erzählung (II–V; Akt I = das Hero selbst, ohne separate Einleitung).
    // Spiegelt die Act-Gruppierung in AboutPlatformPage.tsx; Texte in i18n, alle drei Sprachen.
    acts: {
      // Akt I = das Hero selbst; die Akteneinleitung rendert nur II–V.
      // Die Kapitelspur braucht ihn dennoch: 5 statt 4 Punkte zeigen „Akt 1 von 5".
      origin: {
        marker: 'I',
        label: 'Woher wir kommen',
      },
      railLabel: 'Kapitelnavigation',
      trust: {
        marker: 'II',
        label: 'Warum es vertrauenswürdig ist',
        intro: 'Zuerst: wie wir ehrlich mit Evidenz umgehen – gestuft, herkunftsverfolgt und Eintrag für Eintrag nachprüfbar.',
      },
      method: {
        marker: 'III',
        label: 'Wie wir es tun',
        intro: 'Wir übersetzen mit Methoden der Netzwerkpharmakologie die Wirkstoffe einer einzelnen Heilpflanze in eine berechenbare molekulare Kette von Heilpflanze über Verbindung bis Peptid.',
      },
      capability: {
        marker: 'IV',
        label: 'Sichtbare Fähigkeiten',
        intro: 'Diese Fähigkeiten sind in der öffentlichen Vorschau bedienbar – Suche, Rangliste und Drilldown sind repräsentative Ausschnitte echter Daten.',
      },
      audience: {
        marker: 'V',
        label: 'Mit wem wir zusammenarbeiten',
        intro: 'Diese Methode dient drei Arten von F&E-Teams – von der Inhaltsstoff-Auswahl bis zur Konformitätsdokumentation; unterschiedliche Partner, unterschiedliche Ausgangspunkte.',
      },
    },
    // Hero (Akt I) Handlungsanleitung im ersten Bildschirm: Wert-Untertitel + primärer CTA (springt zur Suche)
    // + Sekundärlink (springt zum Methoden-Akt) + Scrollhinweis + Bildunterschrift, die die Metapher der
    // „Übersetzungslinie" explizit macht. Evidenzorientiert, zurückhaltend; keine Heilversprechen an Verbraucher.
    hero: {
      // Hero-Evidenzleiste (AboutEvidenceStrip): jede Position entspricht einer Stelle in Akt II.
      // Zahlen kommen aus der API; hier stehen nur Beschriftungen und Einheiten.
      evidence: {
        litLabel: 'Literaturbestätigt',
        tcmspLabel: 'Heilpflanzen',
        dfbpLabel: 'Peptid-Einträge',
        unitEntries: 'Einträge',
        unitHerbs: 'Heilpflanzen',
      },
      valueSubtitle: 'Eine Arznei-Lebensmittel-Homologie-Zutat eingeben und deren Wirkstoffe, verwandte Peptide und Evidenzstufen in Echtzeit abrufen',
      ctaPrimary: 'Zutaten suchen',
      ctaSecondary: 'Methode verstehen',
      scrollHint: 'Nach unten zur Methode',
      figureCaption: 'Poria · von der Schriftform im Zhonghua Bencao zur berechenbaren molekularen Karte',
    },
    // Akt „Sichtbare Fähigkeiten": Werkzeug-Einklappschale. Suche bleibt sichtbar; Rangliste/Explorer standardmäßig eingeklappt.
    // Enthält nur Label und Kurzusammenfassung der Schale; der eigene Interaktionstext der Werkzeuge behält seine bestehenden Schlüssel.
    // expand ist differenzierte Wertkopie (Rangliste → Rangfolge hochaktiver Peptide & Homologie-Beliebtheit;
    // Explorer → Peptidtyp-Facetten-Drilldown); Einklappen ist gemeinsam; das vage „Vollständige Daten anzeigen" entfällt.
    capability: {
      disclosure: {
        expand: 'Vollständige Daten anzeigen',
        collapse: 'Einklappen',
        ranking: {
          label: 'Aktivitätsrangliste',
          summary: 'Hochaktive Peptide und die Beliebtheit von Homologie-Inhaltsstoffen in eine vergleichbare Karte ordnen; öffentliche Vorschau Top 25.',
          expand: 'Aufklappen · Rangfolge hochaktiver Peptide & Homologie-Beliebtheit',
        },
        explorer: {
          label: 'Karte bioaktiver Peptide',
          summary: 'Die vollständige Peptidbibliothek nach Typ, Kettenlänge, Herkunft und Aktivität aufschlüsseln; standardmäßig literaturbestätigte Einträge.',
          expand: 'Aufklappen · Peptidtyp-Facetten-Drilldown',
        },
      },
    },
    useCases: {
      eyebrow: 'Für wen',
      title: 'F&E-Unterstützung für drei Arten von Forschungsteams',
      items: [
        {
          title: 'Rezeptur-F&E-Institutionen',
          desc: 'Durchgängige Unterstützung von der Inhaltsstoff-Auswahl bis zur Rezepturoptimierung – quantifizierbar und iterierbar.',
        },
        {
          title: 'Hersteller funktioneller Lebensmittel',
          desc: 'Entwicklung funktioneller Lebensmittel, inklusive Unterstützung bei der Erstellung der für die Konformität benötigten technischen Unterlagen.',
        },
        {
          title: 'Forschungsteams',
          desc: 'Wirkmechanismenforschung zur Arznei-Lebensmittel-Homologie, gestützt auf ein Datenfundament und interpretierbare Kombinationsanalysen.',
        },
      ],
    },
    dataProvenance: {
      eyebrow: 'Datenherkunft',
      title: 'An autoritative Datenbanken angebunden, mit nachvollziehbaren Sync-Zeitpunkten',
      lead: 'Kerndaten werden laufend aus öffentlichen, autoritativen Quellen synchronisiert; nachvollziehbare Schnappschüsse bleiben erhalten.',
      sources: {
        tcmsp: {
          name: 'TCMSP-Datenbank für Heilkräuter',
          desc: 'Datenquelle für Heilkräuter mit deren Inhaltsstoffen und Targets.',
          countLabel: 'Einträge',
        },
        dfbp: {
          name: 'DFBP-Datenbank für bioaktive Peptide',
          desc: 'Datenquelle für bioaktive Peptidsequenzen und Aktivitätsannotationen.',
          countLabel: 'Einträge',
        },
      },
      labels: {
        lastSync: 'Letzte Synchronisierung',
        ongoing: 'Laufend aktualisiert',
        snapshot: 'Nachvollziehbarer Schnappschuss',
      },
      scopeNote: 'Daten werden laufend aus autoritativen Quellen synchronisiert; die angegebenen Zeitpunkte entsprechen der letzten Aktualisierung und dienen ausschließlich der Forschungsreferenz.',
    },
    graphDepth: {
      eyebrow: 'Beziehungstiefe',
      title: 'Über die Knotenanzahl hinaus – die Zusammensetzung der Beziehungstypen',
      lead: 'Jenseits der Graphengröße wird aufgeschlüsselt, wie Synergie-, Antagonismus- und Pathway-Beziehungen verteilt sind.',
      relations: {
        synergy: 'Synergetische Kombinationen',
        antagonism: 'Antagonistische Kombinationen',
        compoundTargetPaths: 'Verbindung–Target–Krankheit-Pfade',
        herbInteractions: 'Heilkräuter-Interaktionen',
        diseases: 'Abgedeckte Krankheiten',
        foods: 'Abgedeckte Zutaten',
      },
      noData: 'Daten zur Beziehungszusammensetzung derzeit nicht verfügbar',
      scopeNote: 'Diese Zahlen beschreiben die Zusammensetzung der Beziehungstypen und unterscheiden sich von der Gesamtzahl der Knoten/Kanten; abgedeckte Krankheiten und Pfade sind neutrale Angaben zum Datenumfang ohne therapeutische Aussage.',
    },
    evidence: {
      eyebrow: 'Evidenzstufe',
      title: 'Jeder Eintrag nach seiner Evidenzstufe gekennzeichnet',
      lead: 'Einträge werden nach Bestätigungsgrad dargestellt; unzureichende Evidenz wird ausdrücklich so ausgewiesen.',
      levels: {
        litConfirmed: {
          label: 'Literaturbestätigt',
          desc: 'Einträge, die anhand einzelner Literatur-DOIs verifiziert wurden.',
        },
        pubmedAudited: {
          label: 'PubMed-auditiert',
          desc: 'Einträge, die gegen das PubMed-Korpus quergeprüft wurden.',
        },
        syntheticUnverified: {
          label: 'Synthetisch, unverifiziert',
          desc: 'Rechnerisch vorhergesagt oder synthetischen Ursprungs, noch nicht experimentell bestätigt.',
        },
      },
      food: {
        foodDerived: 'Lebensmittelbürtige Peptide',
        nonFood: 'Nicht lebensmittelbürtig',
        unresolved: 'Nicht klassifiziert',
        scopeNote: 'Lebensmittelbürtige und nicht lebensmittelbürtige Einträge werden nach Herkunft unterschieden; nicht klassifizierte werden ausdrücklich ausgewiesen.',
      },
      noData: 'Keine Daten',
      unitEntries: 'Einträge',
      scopeNote: 'Wo die Evidenz unzureichend ist, werden Befunde als Potenzial gekennzeichnet; gegenüber Verbrauchern werden keine medizinischen Aussagen getroffen.',
    },
    seo: {
      title: 'Über die Plattform · RMFOOD',
      description:
        'RMFOOD ist eine KI-gestützte F&E-Plattform für Rezepturen der Arznei-Lebensmittel-Homologie – für F&E-Institutionen, Hersteller funktioneller Lebensmittel und Forschungsteams. Sie integriert Heilkräuter, bioaktive Peptide, Wissensgraphen und Lebensmittelsicherheitsstandards mit Mehrzieloptimierung und überführt traditionelle Kombinationserfahrung in einen berechenbaren, überprüfbaren Forschungsprozess.',
      keywords:
        'Arznei-Lebensmittel-Homologie,Rezeptur-F&E-Plattform,Arznei-Lebensmittel-Homologie-Rezepturen,funktionelle Lebensmittel,Rezepturoptimierung,Mehrzieloptimierung,TCMSP,bioaktive Peptide,Wissensgraph,Konformitätsdokumentation,Forschungskooperation,RMFOOD',
    },
    platform: {
      search: {
        eyebrow: 'Klassiker & Normen',
        title: 'Arznei-Lebensmittel-Homologie-Inhaltsstoffe suchen – aus Klassikern und nationalen Normen',
        subtitle: 'Inhaltsstoff per Name suchen und sofort Kategorie, Sicherheitsstufe sowie verwandte Wirkstoffe abrufen.',
        placeholder: 'Arznei-Lebensmittel-Homologie-Inhaltsstoffe suchen, z. B. Goji, chinesische Yamswurzel…',
        searchHint: 'Ergebnisse erscheinen beim Tippen; mit Enter gezielt aufrufen',
        resultsEmpty: 'Kein passender Inhaltsstoff gefunden',
        viewDetail: 'Details ansehen',
        categoryLabel: 'Kategorie',
        foodHomologyBadge: 'Arznei-Lebensmittel-Homologie',
        safetyLabel: 'Sicherheitsstufe',
        relatedPeptides: 'Verwandte bioaktive Peptide',
        peptideTraceability: 'Literaturnachweis (DOI)',
        effectsNote: 'Traditionelle Wirkbeschreibung, nur zur F&E-Referenz – keine medizinische Zusage.',
        loginForFull: 'Anmelden für erweiterte Filter, Export und Rezepturintegration',
        latinName: 'Lateinischer Name',
        englishName: 'Englischer Name',
        aliasesLabel: 'Synonyme',
        activeIngredientsLabel: 'Aktive Inhaltsstoffe',
        indicationsLabel: 'Anwendungsgebiete',
        gbCodeLabel: 'GB-Norm',
        effectsLabel: 'Wirkung',
      },
      explore: {
        eyebrow: 'Netzwerkpharmakologie × molekulare Kette',
        title: 'Kombinationserfahrung in berechenbare Kräuter–Verbindung-Ketten übersetzen',
        subtitle: 'Heilkraut eingeben, dessen chemische Inhaltsstoffe zu sehen und Kandidaten für aktive Stoffe nach gängigen Schwellenwerten zu markieren – als Hilfe zur Priorisierung der Forschung.',
        placeholder: 'Heilkrautnamen eingeben, z. B. Chrysantheme, Ingwer',
        popularLabel: 'Beliebte Heilkräuter',
        herbNode: 'Heilkraut',
        compoundNode: 'Verbindung',
        obLabel: 'Orale Bioverfügbarkeit (OB)',
        dlLabel: 'Drug-Likeness (DL)',
        mwLabel: 'Molekulargewicht',
        potentialActive: 'Kandidaten für aktive Verbindungen',
        potentialHint: 'Auf gängigen Schwellenwerten der Netzwerkpharmakologie basierend (OB≥30 %, DL≥0,18); weist nur auf Forschungspriorität hin, nicht auf Wirkung.',
        emptyHint: 'Heilkraut nicht gefunden – beliebtes Heilkraut versuchen',
        defaultHerbHint: 'Beispielanzeige · Poria · andere Zutat eingeben und sofort suchen',
        compoundsCount: '{{count}} Verbindungen',
        loginForGraph: 'Anmelden für den vollständigen Graphen mit Zentralitäts- und Community-Analyse',
        compoundTotal: '{{count}} Verbindungen',
        relatedPeptidesTitle: 'Relevante Peptide',
        matchedPeptides: '{{count}} relevante Peptide',
        peptideActivityLabel: 'Aktivität',
        peptideSource: 'Quelle',
        peptideRelevance: 'Relevanz',
        filterLabel: 'Filter',
        filterAll: 'Alle',
        filterPotential: 'Nur potenziell aktiv',
        sortLabel: 'Sortierung',
        sortObDesc: 'OB absteigend',
        sortMwDesc: 'MW absteigend',
        expandAll: 'Alle anzeigen',
        collapse: 'Einklappen',
        molIdLabel: 'Molekül-ID',
        caco2Label: 'Caco-2-Permeabilität',
        alogpLabel: 'ALogP',
        bbbLabel: 'Blut-Hirn-Schranke (BBB)',
        haccLabel: 'H-Brückenakzeptoren',
        hdonLabel: 'H-Brückendonatoren',
      },
      ranking: {
        eyebrow: 'Berechenbare Aktivitätsstärke',
        title: 'Aktivitätsstärke in eine vergleichbare Karte ordnen',
        subtitle: 'Hochaktive Peptide und die Beliebtheit von Homologie-Inhaltsstoffen in einer öffentlichen Schlankansicht ansehen; die vollständige Rangliste ist nach Anmeldung verfügbar.',
        tabPeptides: 'Hochaktive Peptide',
        tabHerbs: 'Beliebtheit der Homologie',
        sequence: 'Peptidsequenz',
        activityLabel: 'Aktivität',
        sourceProtein: 'Quellprotein',
        molWeight: 'Molekulargewicht',
        heatScore: 'Beliebtheit',
        rankLabel: 'Rang',
        inVitroNote: 'In-vitro-/vorhergesagte Aktivität – keine Wirksamkeit am Menschen.',
        loginForRanking: 'Anmelden für die vollständige Rangliste mit Drilldown',
        previewTop: 'Öffentliche Vorschau Top {{count}}',
        sortLabel: 'Sortierung',
        sortRank: 'Rang',
        sortActivity: 'Aktivitätswert',
        sortMw: 'Molmasse',
        sortHeat: 'Beliebtheit',
        sortOb: 'OB',
        detailHydrolysis: 'Hydrolease',
        detailSeqLength: 'Sequenzlänge',
        detailMeasureType: 'Messart',
        detailCompoundCount: 'Verbindungen',
        detailTargetCount: 'Targets',
        detailCategory: 'Kategorie',
        bringToExplore: 'Pfad erkunden',
        bringToSearch: 'Stoffsuche',
        activityTieNote: 'Nach Aktivitätswert sortiert; gleiche Werte sind gleichrangig.',
        obRawNote: 'OB ist der rohe prognostizierte Datenbankwert und kann das theoretische Maximum überschreiten; nur zu Forschungszwecken.',
      },
    },
    peptideExplorer: {
      eyebrow: 'Facette für Facette',
      title: 'Die Karte bioaktiver Peptide nach Typ, Kettenlänge und Herkunft aufschlüsseln',
      subtitle: 'Die vollständige Bibliothek bioaktiver Peptide nach 27 Peptidtypen, Kettenlänge, Herkunft und Aktivität explorieren – öffentliche Miniaturansicht.',
      typeTree: 'Peptidtypen (nach Familie)',
      typeTreeDegraded: 'Typstatistik nicht verfügbar; Aktivitätsfilter bleibt nutzbar.',
      activityDegraded: 'Aktivitätsliste nicht verfügbar; andere Facetten bleiben aktiv.',
      filter: {
        allTypes: 'Alle Typen',
        all: 'Alle',
        chainLength: 'Kettenlänge',
        provenance: 'Herkunft',
        kingdom: 'Reich',
        activityType: 'Aktivitätstyp',
        activityPlaceholder: 'Aktivitätstyp suchen…',
        clearActivity: 'Aktivitätstyp löschen',
        noActivityMatch: 'Kein passender Aktivitätstyp',
      },
      provenance: {
        literatureConfirmed: 'Literatur-bestätigt',
        syntheticUnverified: 'Synthetisch-unverifiziert',
        all: 'Alle Herkünfte',
      },
      chain: {
        DI_TRI_PEPTIDE: 'Di-/Tripeptid',
        SHORT_PEPTIDE: 'Kurzes Peptid',
        MEDIUM_PEPTIDE: 'Mittleres Peptid',
        LONG_PEPTIDE: 'Langes Peptid',
      },
      sort: {
        label: 'Sortieren',
        sequence: 'Sequenz',
        molecular_weight: 'Molekulargewicht',
        activity_value: 'Aktivitätswert',
        net_charge: 'Nettoladung',
        hydrophobicity: 'Hydrophobizität',
        toggleOrder: 'Auf/absteigend',
      },
      col: {
        sequence: 'Sequenz',
        source: 'Quellprotein',
        activity: 'Aktivität',
        mw: 'MW',
        chainLength: 'Kettenlänge',
        traceability: 'Rückverfolgbarkeit',
      },
      badge: {
        doi: 'DOI',
        database: 'Datenbank',
        none: 'Ohne Rückverfolgung',
      },
      synthetic: {
        suppressed: 'Synthetisch-unverifiziert · kein messbarer Wert',
      },
      detail: {
        activity: 'Aktivität',
        activityTypes: 'Aktivitätstypen',
        mechanism: 'Wirkmechanismus (laut Literatur)',
        assay: 'Testdosis',
        evidence: 'Evidenzhinweis',
        unavailable: 'Details nicht verfügbar',
      },
      resultCount: '{{count}} Einträge',
      loading: 'Wird geladen',
      empty: 'Keine Peptide für aktuelle Filter',
      unavailable: 'Daten nicht verfügbar, bitte später erneut',
      pagination: 'Paginierung',
      prevPage: 'Zurück',
      nextPage: 'Weiter',
      pageOf: 'Seite {{page}} von {{total}}',
      inVitroNote: 'In-vitro-/vorhergesagte Aktivität, keine klinische Wirkung; Mechanismus & Evidenz wie berichtet – nur für F&E.',
      export: {
        loginHint: 'Nach Anmeldung als CSV exportieren',
      },
    },
  },
}
