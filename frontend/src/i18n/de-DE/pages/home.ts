/**
 * Deutsche "Unternehmens-Startseite"-Modulübersetzungen.
 *
 * Tonalität: wissenschaftlich, zurückhaltend, evidenzorientiert. Keine Werbung,
 * keine Heil- oder Therapieversprechen. Die Plattform wird als
 * Forschungsunterstützungswerkzeug dargestellt.
 */
export default {
  home: {
    nav: {
      ariaNav: 'Hauptnavigation',
      ariaBrand: 'RMFOOD — zurück zur Startseite',
      links: {
        about: 'Über uns',
        /* 2026-12 Navigation überarbeitet: die beiden Produkt-Links wurden durch zwei
           Datenbestand-Einträge ersetzt. /platform und /innovation bleiben bestehen
           und stehen weiterhin in der Footer-Spalte. */
        peptides: 'Aktive Peptide',
        herbs: 'Medizin & Lebensmittel',
        data: 'Datenressourcen',
        stories: 'Highlights',
        /* Newsroom: 6. Eintrag der Hauptnavigation + Footer nutzen denselben Key (02-frontend §2.2) */
        news: 'Aktuelles',
        /* Bleiben für constants/footerNav.ts (Footer-Spalte „Produkte" verweist
           weiterhin auf /platform und /innovation) und für die i18n-Tests.
           Die Hauptnavigation nutzt sie seit der Überarbeitung 2026-12 nicht mehr. */
        platform: 'Funktionen',
        innovation: 'F&E-Innovation',
      },
      promotion: 'Landingpage',
      enterPlatform: 'Plattform betreten',
      menuOpen: 'Menü öffnen',
      menuClose: 'Menü schließen',
      language: 'Sprache wechseln',
    },
    /* Barrierefreier Name des 5-Karten-Abschnitts auf der Startseite + Karten-CTA.
       Muss sich von nav.ariaNav ("Hauptnavigation") unterscheiden: beide hatten
       denselben Namen und erzeugten zwei gleichnamige Landmarks (gemessen).
       Die Kartentitel nutzen bereits nav.links.*, daher darf der CTA das Wort
       nicht wiederholen. */
    overview: {
      title: 'Plattformbereiche',
      more: 'Mehr erfahren',
    },
    /* Drei Akte. Wie auf /about-platform: römische Ziffern in lateinischen Sprachen
       (Hero = I, ohne Marke), da ein einzelnes CJK-Zeichen nicht übersetzbar ist. */
    acts: {
      evidence: { mark: 'II', label: 'Belege' },
      craft: { mark: 'III', label: 'Methode' },
      together: { mark: 'IV', label: 'Fachwelt' },
      railLabel: 'Kapitelnavigation',
      subs: {
        pillars: 'Fähigkeiten',
        pipeline: 'Pipeline',
        engines: 'Engines',
        workbench: 'Workbench',
      },
    },
    hero: {
      eyebrow: 'RMFOOD · Rezeptur-Designplattform',
      titleLine1: 'Molekulare Präzision,',
      titleLine2: 'angewandt auf traditionelles Wissen',
      subtitle:
        'RMFOOD verbindet traditionelles Wissen der Ernährungstherapie mit moderner Molekularwissenschaft ' +
        'und ist eine KI-gestützte Plattform für quantifizierbare, evidenzbasierte Forschung zu ' +
        'Rezepturen der Arznei- und Lebensmittel-Homologie – für F&E-Institutionen, Hersteller ' +
        'funktioneller Lebensmittel und Forschungsteams.',
      ctaPrimary: 'Zugang beantragen',
      ctaSecondary: 'F&E-System entdecken',
      ctaNote: 'Der Zugang ist auf eine Whitelist beschränkt; jede Anfrage wird von unserem Team geprüft.',
      /* Bildunterschrift der Hero-Abbildung. Muss „keine Realdaten“ nennen:
         das SVG ist ein abstraktes Schema mit festen Koordinaten. */
      motifCaption: 'Astragalus-Strukturschema · durchgezogen = Zusammensetzung, gestrichelt = Assoziation; Arzneipflanze–Wirkstoff–Target (schematisch, keine Realdaten)',
      evidence: {
        label: 'Datenbasis · aktueller Stand',
        link: 'Zur Datenbasis',
        items: [
          { name: 'TCMSP-Heilpflanzen', value: '612', unit: 'Einträge' },
          { name: 'DFBP-Peptid-Aufzeichnungen', value: '11.730', unit: 'Einträge' },
          { name: 'Neo4j-Wissensgraph', value: '1.215', unit: 'Knoten' },
        ],
        note: 'Angegeben ist die Anzahl der Datenbankeinträge, keine Echtzeitkennzahlen; KPI nutzt einen API-Stand/Cache. DFBP ist die Gesamtzal der Peptid-Aufzeichnungen (einschließlich synthetisch, unbestätigt); Umfang im Abschnitt „Datenbasis“.',
      },
    /* Spaltennamen und Knoten-IDs der Hero-Tafel (HTML-Text, kein Text im SVG —
       Text im SVG folgt dem Sprachwechsel nicht). */
    motifColumns: ['Arzneipflanze', 'Wirkstoff', 'Target'],
    motifNodes: [
      'Astragalus',
      'Astragalosid IV', 'Calycosin', 'Astragalus-Polysaccharid', 'Formononetin',
      'NF-κB', 'PI3K/AKT', 'AMPK/mTOR', 'TGF-β/Smad',
    ],
    motifLegend: ['Zusammensetzung', 'Assoziation'],
    /* Orbit 14 hero — nur verifizierter Fall: Astragalus -> 4 Wirkstoffe (Zusammensetzung).
       Wirkstoff–Peptid-Kanten warten auf echte Relazionsdaten; keine Kandidaten-Keys hier. */
    case: {
      caption: 'Astragalus-Fall · 4 Wirkstoffe + Astragalus-Polysaccharid × bovines Kollagen-Peptid; Kombinationssynergie (Literatur) · Forschungsnetz-Schema',
      herbName: 'Astragalus',
      herbSub: 'Heilpflanze · 4 Wirkstoffe',
      compound1: 'Astragaloside IV',
      compound2: 'Calycosin',
      compound3: 'Formononetin',
      compound4: 'Astragaloside I',
      apsLabel: 'Astragalus-Polysaccharid (APS)',
      peptideName: 'bovines Kollagen-Peptid',
      peptideSub: 'BBCP · Lebensmittel-Wirkpeptid',
      legendComposition: 'Zusammensetzung (Astragalus → Wirkstoffe / Polysaccharid)',
      legendSynergy: 'Kombinationssynergie (Literaturforschung)',
      synergyTag: 'Kombinationssynergie · Literatur',
      evidanceLabel: 'Literatur: ',
      evidenceToggleOpen: 'Belege ansehen',
      evidenceToggleClose: 'Belege ausblenden',
      evidenceTitle: 'Worauf diese Relation beruht',
      evidenceRelationLabel: 'Relationstyp',
      evidenceRelationValue: 'Kombinationssynergie (combination_synergy)',
      evidenceLevelLabel: 'Evidenzstufe',
      evidenceLevelValue: 'Peer-reviewter Forschungsartikel · Abstract-Ebene',
      evidenceSourceLabel: 'Quelle',
      evidenceCompoundsLabel: 'Fallbeispiel-Verbindungen (TCMSP-Cross-Search · OB / DL)',
      evidenceNote:
        'Die Relation ist eine in der Literatur berichtete Kombinationssynergie. Sie belegt weder direkte ' +
        'Bindung noch Wirksamkeit oder therapeutische Aussagen; auf der Startseite wird derzeit nur diese ' +
        'eine geprüfte Relation gezeigt.',
    },
    },
    about: {
      eyebrow: 'Über RMFOOD',
      title: 'Eine Forschungsplattform für Rezepturen funktioneller Lebensmittel der Arznei- und Lebensmittel-Homologie',
      /* Hero-Signaturmanifest (zwei Zeilen, harter Umbruch; Zeile 2 in Akzentfarbe) */
      manifestoLine1: 'Klassisches Kombinationswissen,',
      manifestoLine2: 'in überprüfbarer Wissenschaft.',
      lead:
        'RMFOOD unterstützt F&E-Institutionen, Hersteller funktioneller Lebensmittel und Forschungsteams, ' +
        'indem traditionelle Erfahrung der Rezeptur-Kombination in einen berechenbaren, überprüfbaren ' +
        'digitalen Forschungsprozess überführt wird. Die Plattform integriert multiquellige Datenressourcen – ' +
        'Heilkräuter, bioaktive Peptide, Wissensgraphen und nationale Lebensmittelsicherheitsstandards – und ' +
        'kombiniert Algorithmen zur Mehrzieloptimierung, um die gesamte F&E-Kette von der Rezepturkonstruktion ' +
        'bis zur Konformitätsdokumentation mit Daten und Algorithmik zu unterstützen.',
      badges: {
        evidence: 'Evidenzbasierte F&E',
        quantified: 'Quantifizierbare Verhältnisse',
        compliant: 'Konform & nachverfolgbar',
      },
    },
    pillars: {
      eyebrow: 'Funktionen',
      title: 'Vier Funktionspfeiler für die gesamte F&E-Kette',
      items: [
        {
          title: 'Multiquellige Wissensfusion',
          en: 'Multi-source Knowledge Fusion',
          sub: 'Mehrquellig, einheitlich verwaltet',
          desc: 'Integriert Heilkräuter, bioaktive Peptide, Wissensgraphen und regulatorische Standards zu einer soliden Forschungsbasis.',
        },
        {
          title: 'Präzise Inhaltsstoffberechnung',
          en: 'Precise Composition Accounting',
          sub: 'Stickstofffaktoren, exakte Verhältnisse',
          desc: 'Theoretische Berechnung von Nähr- und Wirkstoffen mit präzisen Stickstoffumrechnungsfaktoren für quantifizierbare Verhältnisse.',
        },
        {
          title: 'Mehrzieloptimierung',
          en: 'Multi-objective Optimization',
          sub: 'Abwägungen, erklärbar',
          desc: 'Sucht eine Mehrziel-Lösungsmenge über Formulierungsziele, Sicherheit, Kosten und Schmackhaftigkeit hinweg und liefert interpretierbare, iterierbare Pläne.',
        },
        {
          title: 'Evidenzbasierte F&E-Berichte',
          en: 'Evidence-based Reports',
          sub: 'Begründung, Mechanismen, Kontraindikationen',
          desc: 'Jun-Chen-Zuo-Shi-Begründung + moderne Wirkmechanismen + Eignung und Kontraindikationen für interpretierbare Berichte.',
        },
      ],
    },
    innovation: {
      eyebrow: 'F&E-Innovation',
      title: 'Ein an der Arzneimittelentwicklung orientierter Weg für Rezeptur-Innovation',
      lead:
        'Von der Rezepturkonstruktion bis zum wissenschaftlichen Bericht teilen alle fünf Schritte ' +
        'einen Datensatz und eine nachvollziehbare Kette – jeder Output ist der Input des nächsten Schritts.',
      pipeline: {
        design: 'Rezepturkonstruktion',
        safety: 'Sicherheit & Konformität',
        validation: 'Experimentelle Validierung',
        coa: 'COA-Ausstellung',
        report: 'Wissenschaftlicher Bericht',
      },
      /* Einzeilige Beschreibung je Prozessschritt (`pipeline` enthält nur die Namen).
         Compliance: beschreibt ausschließlich Ablauf und Ergebnisse — keine Wirkversprechen. */
      pipelineDesc: [
        'Erzeugt aus multiquelligen Daten und Optimierungsalgorithmen Inhaltsstoffzusammensetzung und Verhältnisse, ergänzt um Rezepturbegründung und moderne Wirkmechanismen.',
        'Prüft gegen gesetzliche Kombinationskontraindikationen und 1.724 nationale Lebensmittelsicherheitsstandards und markiert Risikopositionen.',
        'Erstellt einen ausführbaren Validierungsplan mit Prüfkennzahlen, verknüpft mit der Labormessung; Ergebnisse fließen in die F&E-Akte zurück.',
        'Fasst Prüfdaten zu den quantifizierten Kennzahlen und Chargenaufzeichnungen zusammen, die ein Analysezertifikat (COA) erfordert.',
        'Fügt Argumentationskette und Quellenangaben zu einem strukturierten Bericht für wissenschaftliche Begutachtung und Patententwurf zusammen.',
      ],
      pipelineStepperAria: 'Fünf Schritte der F&E-Kette',
      artifactsEyebrow: 'Schritt-Ergebnis',
      artifactsInput: 'Input',
      artifactsOutput: 'Output',
      artifactsForm: 'Ergebnisform',
      artifacts: [
        { input: 'Multiquellige Datenressourcen und Optimierungsziele', output: 'Inhaltsstoffzusammensetzung und Verhältnis-Kandidaten, mit Rezepturbegründung und modernen Wirkmechanismen', form: 'Rezeptur-Kandidat' },
        { input: 'Rezeptur-Kandidat', output: 'Risiko-Liste und Anpassungsvorschläge aus gesetzlichen Kombinationskontraindikationen und 1.724 nationalen Lebensmittelsicherheitsstandards', form: 'Konformitäts-Prüfprotokoll' },
        { input: 'Angepasste Rezeptur und Prüfkennzahlen', output: 'Ausführbarer Validierungsplan; Laborergebnisse fließen in die F&E-Akte zurück', form: 'Experimentelle Validierungsakte' },
        { input: 'Prüfdaten und Chargenaufzeichnungen', output: 'Quantifizierte Kennzahlen für ein Analysezertifikat (COA)', form: 'COA-Kennzahlenblatt' },
        { input: 'Daten der gesamten Kette, Evidenzkette und Quellenangaben', output: 'Strukturierter Bericht für wissenschaftliche Begutachtung und Patententwurf', form: 'Strukturierter F&E-Bericht' },
      ],
      enginesTitle: 'Sechs Optimierungs-Engines, automatisch vom vereinheitlichten Scheduler gewählt',
      enginesLead:
        'Sechs Engines konkurrieren um die Zielfunktion; Position 07 ist die Scheduler-Ebene, keine siebte Engine. ' +
        'Jedes Ergebnis kommt mit mechanistischer Begründung und Quellenangabe.',
      enginesEyebrow: 'Optimierungs-Engine',
      /* Verteilungsschema-Untertitel. Gleiches Muster wie hero.motifCaption:
         was es ist → was die Marken kodieren → "(schematisch, keine Realdaten)".
         1→6, nicht 1→7: Position 07 IST die Scheduler-Ebene. */
      enginesFigcaption:
        'Verteilungsschema · gefüllt = Scheduler-Ebene, hohl = nachgelagerte Engines (schematisch, keine Realdaten)',
      algorithmsHeading: '6 Optimierungs-Engines + Scheduler',
      algorithms: [
        'Genetischer Algorithmus (GA)',
        'NSGA-III hochdimensional',
        'Bayesianische Optimierung',
        'MOEA/D + CMA-ES',
        'Neurale Architektursuche',
        'Hybride MILP',
        'Vereinheitlichter Scheduler + Bandit',
      ],
      tradeoffLabel: 'Abwägung: ',
      tradeoffs: [
        'Starke globale Exploration, wenn der Raum unstetig ist und viele lokale Optima hat; der Preis sind langsame Konvergenz und Parameterempfindlichkeit.',
        'Bei drei oder mehr Zielen liefert es eine Front von Lösungen statt eines Optimums; der Preis ist, dass ein Mensch in dieser Front auswählen muss.',
        'Höchste Stichprobeneffizienz, wenn jede Bewertung teuer ist (ein Modelllauf); der Preis ist deutlicher Verlust bei steigender Dimensionalität.',
        'Stetige Konvergenz und gleichmäßige Verteilung auf kontinuierlichen Variablen; der Preis ist, dass diskrete Entscheidungen zuerst kontinuierlich kodiert werden müssen.',
        'Ein Surrogatmodell ersetzt viele Probeläufe und filtert den Architekturraum schnell; der Preis ist die Abhängigkeit von Trainingsbudget und Datenmenge.',
        'Harte Nebenbedingungen wie Verhältnisgrenzen und ganzzahlige Anteile gehen direkt ins Modell, mit beweisbar optimalem Ergebnis; der Preis ist langsameres Lösen bei großen Instanzen.',
      ],
      /* Bildtafel-Untertitel. Gleiche Regel wie hero.motifCaption. */
      plateCaption:
        'Produkt-Arbeitsbereich · Rezepturen, Versuche und F&E-Trend im Überblick ' +
        '(UI-Screenshot; Zahlen beispielhaft, keine realen Geschäftsdaten)',
      plateAlt: 'Arbeitsbereich-Screenshot: Produkt-Arbeitsbereich im Überblick',
    },
    dataAssets: {
      eyebrow: 'Datenressourcen',
      title: 'Ein quantifizierbares, autoritatives Datenfundament',
      lead: 'Einheitliche Verwaltung multiquelliger, heterogener Daten liefert nachverfolgbare Grundlagen für Rezepturkonstruktion, Wirkmechanismen und Konformitätsprüfung.',
      groupLabel: 'Nach Quelle filtern',
      groupAll: 'Alle',
      groupStatutory: 'Amtliche Kataloge & Normen',
      groupOwn: 'Plattformeigene Daten',
      gradingNote:
        'Jeder Eintrag ist nach Bestätigungsgrad klassifiziert: literaturgestützt / PubMed-geprüft / synthetisch, unbestätigt (synthetische Einträge werden nicht zum Training verwendet).',
      gradingLink: 'Evidenzstufen und Umfang ansehen',
      detailOpen: 'Umfang & Stand',
      detailClose: 'Einklappen',
      scopeLabel: 'Umfang',
      snapLabel: 'Stand / Cache',
      limitLabel: 'Grenze',
      staticRowSnap: 'Stater Stand: keiner Echtzeitquelle für diese Zeile',
      officialPlatformCount: '{{count}} auf der Plattform markiert',
      tableToggleOn: 'Tabellenansicht',
      tableToggleOff: 'Kartenansicht',
      tableCaption: 'Datenbasis-Ledger (Tabelle)',
      tableColItem: 'Eintrag',
      tableColValue: 'Wert',
      tableColScope: 'Definition',
      scopes: [
        'TCMSP-Arzneipflanzen-Aufzeichnungen (tcm_herbs), nach Datenbankeinträgen gezählt.',
        'DFBP-Peptid-Aufzeichnungen gesamt (bioactive_peptides); einschließlich literaturgestützt, PubMed-geprüft und synthetisch, unbestätigt.',
        'Neo4j-Diagramm-Umfang: {{nodes}} Knoten und {{edges}} Kanten (depth=2); Knoten umfassen Arzneipflanzen, Bestandteile, Targets u. a.',
        'Offizieller Katalogsumfang: 106 Positionen (NHC-Arznei-Lebensmittel-Homologie-Liste); auf der Plattform markiert: {{count}} (TCMHerb.is_food_homology).',
        'Nationale Lebensmittelsicherheitsstandards (stater Umfang): GB 2760 / 14880 / 28050 u. a.',
        'Schreibgeschützter Referenzindex: bioaktive Peptide aus Lebensmitteln, Arznei-Lebensmittel-Homologie, FDA-GRAS, EFSA und JFSA-Japan-öffentliche Untelagen.',
      ],
      boundaries: [
        'Eine Aufzeichnungszal bedeutet nicht geprüfte Sorten oder verkaufbare Rohstoffe; Werte folgen dem KPI-Stand, keiner Echtzeitüberwachung.',
        'Die Gesamtzal ist nicht „geprüfte bioaktive Peptide“; die Zusammensetzung folgt der Evidenzstufen; synthetisch, unbestätigt wird nicht zum Training genutzt.',
        'Nicht die Gesamtzal aller Datenpositionen (total_nodes wird eigen gezählt); ein Beziehungsschema ist keiner Wirk- oder Therapieschluss.',
        'Offizieller Katalogs-Umfang und Plattform-Markierung sind verschiedene Umfänge; eine Plattform-Marke ist keiner gesetzliche Status-Feststellung.',
        'Die Standards-Liste dient nur zur Konformitäts-Querkontrolle, keiner Ersatz für Rechts- oder Regulierungs-Beratung; Versionen aus den Originalstandards.',
        'Nicht für die Rezeptur-Konformitäts-Bewertung genutzt; Namen und Natur folgen den ursprünglichen Herausgebern; keiner Andeutung von Integration oder Zertifizierung.',
      ],
      items: [
        {
          label: 'TCMSP Heilkräuter',
          value: '612',
          unit: 'Kräuter',
          desc: 'Aus TCMSP kuratiert; Eigenschaften und Bestandteil–Target-Verknüpfungen nachvollziehbar',
        },
        {
          label: 'DFBP-Peptid-Aufzeichnungen',
          value: '11.730',
          unit: 'Einträge',
          desc: 'Lebensmittelbasierte Peptid-Aufzeichnungen, integriert mit PepINVENT; einschließlich literaturgestützt / PubMed-geprüft / synthetisch, unbestätigt (siehe Evidenzstufen)',
        },
        {
          label: 'Neo4j-Wissensgraph',
          value: '1.215',
          unit: 'Knoten',
          desc: 'Kraut–Bestandteil–Target-Entitäten und Verknüpfungskanten; Kombinationsmechanismen erkundbar und nachvollziehbar',
        },
        {
          label: 'Arznei-Lebensmittel-Homologie-Einträge (offizieller Katalog)',
          value: '106',
          unit: 'Positionen',
          desc: 'Nationale Arznei-Lebensmittel-Homologie-Liste (offizieller Umfang, 106 Positionen)',
        },
        {
          label: 'Nationale Lebensmittelsicherheitsstandards',
          value: '1.724',
          unit: 'Standards',
          desc: 'GB 2760 / 14880 / 28050 u. a.',
        },
        {
          label: 'Internationale Regulierungsunterlagen (nur Referenz)',
          value: '—',
          unit: '',
          desc: 'Schreibgeschützter Referenzindex: bioaktive Peptide aus Lebensmitteln · Lebensmittel-Arzneimittel-Homologie · FDA-GRAS-Liste · EFSA-Stellungnahmen · JFSA Japan, einsehbar unter „Vorschriften → Intl. Referenzen“; nicht für die Compliance-Bewertung genutzt',
        },
      ],
      /* Bildtafel des Datenfundaments (strukturell, kodiert nie eine Größe).
         Die sechs Zahlen haben verschiedene Einheiten (Arzneipflanzen/Datensätze/Knoten/
         Einträge/Positionen/Quellen); ihre Summe 15.320 beschreibt nichts. Die einzige
         kodierte Dimension ist die Anzahl der Bestände: eine Marke = ein Bestand. */
      figure: {
        caption:
          'Sechs Bestände in vier Ebenen. Eine Marke ist ein Bestand — Marken kodieren keine Größe.',
        aria:
          'Strukturdiagramm: sechs Datenbestände in vier Ebenen, davon einer eine schreibgeschützte Referenz ' +
          '(gestrichelte Marke). Marken zählen nur Bestände und kodieren keine Größe; alle Zahlen stehen in der Tabelle darunter.',
        lanes: [
          'Datenbankbestände',
          'Wissensgraph',
          'Gesetzliche Kataloge & Standards',
          'Internationale Regulierungsunterlagen',
        ],
      },
    },
    /* System-Oberfläche · Bildtafel-Gruppe (drei Oberflächen-Screenshots).
       Der Text beschreibt nur den Aufbau der Oberfläche – keine Wirksamkeitsaussage;
       alle Zahlen im Bild sind ausdrücklich als beispielhaft gekennzeichnet. */
    interface: {
      eyebrow: 'System-Oberfläche',
      title: 'Eine Oberfläche, auf der Daten und Entscheidungen gleichermaßen nachprüfbar sind',
      lead: 'Screenshots der System-Oberfläche. Jedes Bild zeigt nur die Gestalt und den Aufbau des Schirms; die Zahlen im Bild sind beispielhaft, keine realen Geschäftsdaten.',
      zoom: 'Vergrößern',
      dialogClose: 'Schließen',
      notesLabel: 'Aufbau des Screens',
      notesNav: 'Linke Navigation: dieselben Funktionsbereiche in allen drei Screens (Übersicht / Rezepturen / Fallbibliothek / Entwicklerwerkzeuge).',
      notesBar: 'Obere Leiste: globale Suche, Benachrichtigungen, Theme- und Sprachwechsel, Kontomenü.',
      items: [
        {
          name: 'KI-Assistent · Formulierungsdialog',
          alt: 'Screenshot des KI-Assistenten: links die Systemnavigation, rechts der Formulierungsdialog mit Eingabefeld; die Zahlen sind Beispieldaten.',
          desc: 'Zutaten, Verhältnisse und Verfahren im Dialog nachfragen; Antworten bleiben im selben Verlauf.',
          body: 'Hauptbereich: Dialogverlauf zur Rezeptur und Eingabefeld; rechts Zähler zur Rezepturgenerierung und Aktivität.',
        },
        {
          name: 'Formeln · Rezeptur & Versionen',
          alt: 'Screenshot der Formelübersicht: links die Systemnavigation, rechts die Formelliste mit Zutatenzahl, Version und Status; die Zahlen sind Beispieldaten.',
          desc: 'Formeln nach Name und Status suchen und Rezeptur, Version sowie Freigabestand prüfen.',
          body: 'Hauptbereich: Rezepturliste mit Filtern; jede Zeile trägt Inhaltsstoffanzahl, Version und Freigabestatus.',
        },
        {
          name: 'Fallbibliothek · Referenzformeln',
          alt: 'Screenshot der Fallbibliothek: links die Systemnavigation, rechts Kategoriefilter, Kennzahlenkarten und ein Raster von Fallkarten; die Zahlen sind Beispieldaten.',
          desc: 'Frühere Formulierungsfälle durchsehen, nach Kategorie filtern und zum Lesen öffnen.',
          body: 'Hauptbereich: Kategoriefilter, Statistik-Karten und ein Raster mit Fallkarten.',
        },
      ],
    },
    news: {
      eyebrow: 'Aktuelles',
      title: 'Neues aus dem Unternehmen',
      lead: 'Meilensteine, Produktveröffentlichungen, regulatorische Hinweise und Forschungskooperationen – jeder Beitrag ist ein veröffentlichter Artikel der Redaktion.',
      viewAll: 'Alle News',
      empty: 'Die Redaktion bereitet die ersten Beiträge vor – schauen Sie bald wieder vorbei.',
      loadError: 'Meldungen konnten nicht geladen werden (die API antwortet nicht). Das heißt nicht, dass keine Beiträge vorliegen.',
      retry: 'Erneut versuchen',
      readingMinutes: '{{count}} Min. Lesezeit',
    },
    stories: {
      eyebrow: 'Highlights',
      title: 'Kernfunktionen der Plattform entdecken',
      items: [
        {
          tag: 'Inhaltsstoff-Forschung',
          title: 'Katalog lebensmittelbasierter bioaktiver Peptide',
          desc: 'Auf Basis von 11.730 DFBP-Datensätzen systematische Aufbereitung von Peptidsequenzen und Bioaktivität zur Unterstützung der Wirkstoffauswahl.',
        },
        {
          tag: 'Konformitätsprüfung',
          title: 'Prüfung von Kombinationskontraindikationen',
          desc: 'Automatisierte Prüfung gegen gesetzliche Kombinationskontraindikationen, kombiniert mit Allergenkennzeichnung und Konformitätsvorbewertung, um Rezepturrisiken früh zu erkennen.',
        },
        {
          tag: 'Wissensgraph',
          title: 'Wissensgraph Kraut–Bestandteil–Target',
          desc: 'Ein Neo4j-Graph visualisiert Kraut–Bestandteil–Target-Entitäten und Verknüpfungskanten und macht Kombinationsmechanismen erkundbar und nachverfolgbar.',
        },
      ],
      empty: 'Ausgewählte Fallstudien in Vorbereitung',
    },
    collaborate: {
      // CTA-eigenes Eyebrow: kooperationsorientiert; nicht aus dem Eyebrow des About-Bereichs („Über RMFOOD“) wiederverwendet.
      ctaEyebrow: 'Gemeinsam forschen · Kooperative F&E',
      title: 'Gemeinsam F&E zu Arznei-Lebensmittel-Homologie-Rezepturen voranbringen',
      paragraph:
        'Wir laden F&E-Institutionen, Hersteller funktioneller Lebensmittel und Forschungsteams ein, auf Basis der ' +
        'Datenressourcen und algorithmischen Fähigkeiten der RMFOOD-Plattform gemeinsame Forschung und wissenschaftliche ' +
        'Kooperation zu betreiben und so die wissenschaftliche Fundierung und Standardisierung funktioneller Lebensmittel voranzutreiben.',
      enterPlatform: 'Plattform betreten',
      enterPlatformHint: 'Bereits freigeschaltet? Direkt zur Plattform',
      form: {
        note:
          'Diese Plattform ist ein unterstützendes Werkzeug für Rezeptur-F&E. Dieses Formular dient der Aufnahme von ' +
          'Forschungs- und Industriekooperationen; es ist kein Kanal für medizinische Beratung und bietet keine ' +
          'Diagnose- oder Behandlungsleistungen an.',
        nameLabel: 'Name',
        namePlaceholder: 'Ihr Name',
        emailLabel: 'E-Mail',
        emailPlaceholder: 'name@example.com',
        optionalSummary: 'Zusätzliche Angaben (optional)',
        orgLabel: 'Organisation / Unternehmen (optional)',
        orgPlaceholder: 'Ihre Institution oder Ihr Unternehmen',
        phoneLabel: 'Telefon (optional)',
        phonePlaceholder: '+49 …',
        inquiryTypeLabel: 'Kooperationstyp',
        inquiryTypeOptions: {
          research: 'Forschungskooperation',
          partnership: 'Industriepartnerschaft',
          data: 'Datenkooperation',
          other: 'Sonstige',
        },
        messageLabel: 'Kooperationsanliegen',
        messagePlaceholder: 'Beschreiben Sie kurz Ihr Kooperationsanliegen, Ihren Forschungsschwerpunkt oder Ihre Anforderungen…',
        consent: 'Ich stimme zu, dass Sie mich bezüglich dieses Kooperationsanliegens kontaktieren.',
        submit: 'Anliegen senden',
        submitting: 'Wird gesendet…',
        success: 'Wir haben Ihr Kooperationsanliegen erhalten. Wir melden uns über die von Ihnen angegebene E-Mail-Adresse.',
        errorRateLimited: 'Die Übermittlungen erfolgen zu häufig. Bitte versuchen Sie es später erneut.',
        errorRateLimitedRetry: 'Sie können es in etwa {{seconds}} Sekunden erneut versuchen.',
        errorDuplicate: 'Sie haben kürzlich bereits übermittelt. Eine erneute Übermittlung ist nicht nötig.',
        errorGeneric: 'Übermittlung fehlgeschlagen. Bitte versuchen Sie es später erneut oder kontaktieren Sie uns unten per E-Mail.',
        secondaryEmail: 'Oder erreichen Sie uns direkt per E-Mail:',
        validation: {
          nameRequired: 'Bitte geben Sie Ihren Namen ein.',
          emailRequired: 'Bitte geben Sie Ihre E-Mail-Adresse ein.',
          emailInvalid: 'Bitte geben Sie eine gültige E-Mail-Adresse ein.',
          messageRequired: 'Bitte beschreiben Sie Ihr Kooperationsanliegen.',
          consentRequired: 'Bitte bestätigen Sie das Einverständnis, um fortzufahren.',
        },
      },
    },
    footer: {
      ariaFooter: 'Fußzeile',
      contactTitle: 'Kontakt',
      address: 'Huli, Xiamen',
      disclaimer:
        'Diese Plattform ist ein unterstützendes Werkzeug für Rezeptur-F&E. Die Inhalte dienen ausschließlich der Forschungs- und Entwicklungsreferenz und ersetzen keine professionelle medizinische Beratung.',
      columns: {
        platform: {
          title: 'Plattform',
          links: {
            platform: 'Funktionen',
            innovation: 'F&E-Innovation',
            data: 'Datenressourcen',
            landing: 'Landingpage',
          },
        },
        resources: {
          title: 'Ressourcen',
          links: {
            docs: 'Dokumentation',
            api: 'API-Referenz',
            faqs: 'FAQ',
          },
        },
        company: {
          title: 'Unternehmen',
          links: {
            about: 'Über RMFOOD',
            careers: 'Karriere',
            privacy: 'Datenschutz',
            terms: 'Nutzungsbedingungen',
          },
        },
      },
    },
    brand: {
      name: 'RMFOOD',
      slogan: 'Funktionelle Lebensmittel der Arznei-Lebensmittel-Homologie – eine professionelle Rezeptur-F&E-Plattform',
      copyrightYear: '{{year}} Rhine (Xiamen) Molecular Biotechnology Co., Ltd. Alle Rechte vorbehalten.',
    },
    kpiSnapshot: {
      server: 'KPI-Stand: erzeugt {{time}} · API-Cache etwa {{minutes}} Min.',
      fetched: 'KPI-Stand: abgefragt {{time}} · API-Cache etwa {{minutes}} Min.',
      static: 'API nicht verfügbar: statischer Stand wird angezeigt (nicht echtzeitig)',
    },
    skipLink: 'Zum Hauptinhalt springen',
    seo: {
      title: 'RMFOOD — KI-Rezeptur-F&E-Plattform für Arznei-Lebensmittel-Homologie',
      description:
        'RMFOOD ist eine KI-gestützte Plattform für F&E zu Rezepturen der Arznei-Lebensmittel-Homologie – datenbasiert, präzise und quantifizierbar.',
      keywords:
        'RMFOOD,Arznei-Lebensmittel-Homologie,KI-Rezeptur-F&E,funktionelle Lebensmittel,TCMSP,bioaktive Peptide,Wissensgraph,Rezepturoptimierung,Konformitätsprüfung,Forschungskooperation',
      author: 'RMFOOD F&E-Team',
      siteName: 'RMFOOD',
      ogImageAlt: 'RMFOOD — KI-Rezeptur-F&E-Plattform für Arznei-Lebensmittel-Homologie',
      orgDescription:
        'RMFOOD ist ein Technologieunternehmen mit Fokus auf eine KI-Rezeptur-F&E-Plattform für Arznei-Lebensmittel-Homologie und integriert traditionelle Erkenntnisse der chinesischen Medizin mit modernen molekularbiologischen Datenbanken.',
      websiteDescription: 'KI-Rezeptur-F&E-Plattform für Arznei-Lebensmittel-Homologie',
      appName: 'RMFOOD KI-Rezeptur-F&E-Plattform',
      appDescription:
        'Eine KI-Rezeptur-F&E-Plattform für Arznei-Lebensmittel-Homologie, die autoritative Datenquellen wie TCMSP, DFBP und Wissensgraphen integriert, mit 6 Optimierungs-Engines plus einem vereinheitlichten Scheduler und 5 Synergiemechanismen.',
      featureList: [
        'Multiquellige Wissensfusion',
        'KI-gestützte Rezepturkonstruktion',
        'Sicherheits- und Konformitätsprüfung',
        'Durchgängige F&E-Unterstützung',
        'Autoritative Datenressourcen',
      ],
    },
  },
}
