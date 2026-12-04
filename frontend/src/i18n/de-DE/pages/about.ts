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
      title: 'F&E-Plattform für Rezepturen der Arznei-Lebensmittel-Homologie — Über uns | RMFOOD',
      description:
        'RMFOOD ist eine KI-gestützte F&E-Plattform für Rezepturen der Arznei-Lebensmittel-Homologie – für F&E-Institutionen, Hersteller funktioneller Lebensmittel und Forschungsteams. Sie integriert Heilkräuter, bioaktive Peptide, Wissensgraphen und Lebensmittelsicherheitsstandards mit Mehrzieloptimierung und überführt traditionelle Kombinationserfahrung in einen berechenbaren, überprüfbaren Forschungsprozess.',
      keywords:
        'Arznei-Lebensmittel-Homologie,Rezeptur-F&E-Plattform,Arznei-Lebensmittel-Homologie-Rezepturen,funktionelle Lebensmittel,Rezepturoptimierung,Mehrzieloptimierung,TCMSP,bioaktive Peptide,Wissensgraph,Konformitätsdokumentation,Forschungskooperation,RMFOOD',
    },
    platform: {
      search: {
        eyebrow: 'Suche',
        title: 'Echtzeitsuche für Arznei-Lebensmittel-Homologie-Inhaltsstoffe',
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
      },
      explore: {
        eyebrow: 'Erkunden',
        title: 'Kräuter–Verbindung-Ketten der Netzwerkpharmakologie',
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
        compoundsCount: '{{count}} Verbindungen',
        loginForGraph: 'Anmelden für den vollständigen Graphen mit Zentralitäts- und Community-Analyse',
      },
      ranking: {
        eyebrow: 'Rangliste',
        title: 'Rangliste bioaktiver Peptide / Beliebtheit der Arznei-Lebensmittel-Homologie',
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
      },
    },
  },
}
