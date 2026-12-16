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
        platform: 'Funktionen',
        innovation: 'F&E-Innovation',
        data: 'Datenressourcen',
        stories: 'Highlights',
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
      evidence: { mark: 'II' },
      craft: { mark: 'III' },
      together: { mark: 'IV' },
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
      ctaPrimary: 'Plattform betreten',
      ctaSecondary: 'F&E-System entdecken',
      /* Bildunterschrift der Hero-Abbildung. Muss „keine Realdaten“ nennen:
         das SVG ist ein abstraktes Schema mit festen Koordinaten. */
      motifCaption: 'Astragalus-Strukturschema · durchgezogen = Zusammensetzung, gestrichelt = Assoziation; Arzneipflanze–Wirkstoff–Target (schematisch, keine Realdaten)',
    /* Spaltennamen und Knoten-IDs der Hero-Tafel (HTML-Text, kein Text im SVG —
       Text im SVG folgt dem Sprachwechsel nicht). */
    motifColumns: ['Arzneipflanze', 'Wirkstoff', 'Target'],
    motifNodes: [
      'Astragalus',
      'Astragalosid IV', 'Calycosin', 'Astragalus-Polysaccharid', 'Formononetin',
      'NF-κB', 'PI3K/AKT', 'AMPK/mTOR', 'TGF-β/Smad',
    ],
    motifLegend: ['Zusammensetzung', 'Assoziation'],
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
          desc: 'Integriert Heilkräuter, bioaktive Peptide, Wissensgraphen und regulatorische Standards zu einer soliden Forschungsbasis.',
        },
        {
          title: 'Präzise Inhaltsstoffberechnung',
          desc: 'Theoretische Berechnung von Nähr- und Wirkstoffen mit präzisen Stickstoffumrechnungsfaktoren für quantifizierbare Verhältnisse.',
        },
        {
          title: 'Mehrzieloptimierung',
          desc: '7 Algorithmus-Engines + 5 Synergiemechanismen balancieren Formulierungsziele, Sicherheit, Kosten und Schmackhaftigkeit.',
        },
        {
          title: 'Evidenzbasierte F&E-Berichte',
          desc: 'Jun-Chen-Zuo-Shi-Begründung + moderne Wirkmechanismen + Eignung und Kontraindikationen für interpretierbare Berichte.',
        },
      ],
    },
    innovation: {
      eyebrow: 'F&E-Innovation',
      title: 'Ein an der Arzneimittelentwicklung orientierter Weg für Rezeptur-Innovation',
      lead:
        'RMFOOD integriert 7 Optimierungsalgorithmen und 5 Synergiemechanismen. Ein vereinheitlichter Scheduler ' +
        'wählt die optimale Lösungsstrategie und kombiniert das traditionelle Jun-Chen-Zuo-Shi-Prinzip mit moderner ' +
        'Netzwerkpharmakologie, um interpretierbare, iterierbare Rezepturlösungen zu erzeugen.',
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
        'Erzeugt aus multiquelligen Daten und Optimierungsalgorithmen Inhaltsstoffzusammensetzung und Verhältnisse, ergänzt um Jun-Chen-Zuo-Shi-Begründung und moderne Wirkmechanismen.',
        'Prüft gegen 106 gesetzliche Kombinationskontraindikationen und 1.724 nationale Lebensmittelsicherheitsstandards und markiert Risikopositionen.',
        'Erstellt einen ausführbaren Validierungsplan mit Prüfkennzahlen, verknüpft mit der Labormessung; Ergebnisse fließen in die F&E-Akte zurück.',
        'Fasst Prüfdaten zu den quantifizierten Kennzahlen und Chargenaufzeichnungen zusammen, die ein Analysezertifikat (COA) erfordert.',
        'Fügt Argumentationskette und Quellenangaben zu einem strukturierten Bericht für wissenschaftliche Begutachtung und Patententwurf zusammen.',
      ],
      enginesTitle: 'Sieben Optimierungs-Engines, automatisch vom vereinheitlichten Scheduler gewählt',
      enginesEyebrow: 'Optimierungs-Engine',
      /* Verteilungsschema-Untertitel. Gleiches Muster wie hero.motifCaption:
         was es ist → was die Marken kodieren → "(schematisch, keine Realdaten)".
         1→6, nicht 1→7: Position 07 IST die Scheduler-Ebene. */
      enginesFigcaption:
        'Verteilungsschema · gefüllt = Scheduler-Ebene, hohl = nachgelagerte Engines (schematisch, keine Realdaten)',
      algorithmsHeading: '7 Optimierungsalgorithmen',
      algorithms: [
        'Genetischer Algorithmus (GA)',
        'NSGA-III hochdimensional',
        'Bayesianische Optimierung',
        'MOEA/D + CMA-ES',
        'Neurale Architektursuche',
        'Hybride MILP',
        'Vereinheitlichter Scheduler + Bandit',
      ],
      /* Bildtafel-Untertitel. Gleiche Regel wie hero.motifCaption. */
      plateCaption:
        'Produkt-Arbeitsbereich · Rezepturen, Versuche und F&E-Trend in drei Spalten ' +
        '(UI-Screenshot; Zahlen beispielhaft, keine realen Geschäftsdaten)',
      plateAlt:
        'Arbeitsbereich-Screenshot: links Rezepturgesamtzahl, mittig F&E-Trendkurve, rechts laufende Versuche',
    },
    dataAssets: {
      eyebrow: 'Datenressourcen',
      title: 'Ein quantifizierbares, autoritatives Datenfundament',
      lead: 'Einheitliche Verwaltung multiquelliger, heterogener Daten liefert nachverfolgbare Grundlagen für Rezepturkonstruktion, Wirkmechanismen und Konformitätsprüfung.',
      items: [
        {
          label: 'TCMSP Heilkräuter',
          value: '612',
          unit: 'Kräuter',
          desc: 'Aus TCMSP kuratiert; Eigenschaften und Bestandteil–Target-Verknüpfungen nachvollziehbar',
        },
        {
          label: 'DFBP-Biopeptid-Datensätze',
          value: '11.660',
          unit: 'Einträge',
          desc: 'Lebensmittelbasierte bioaktive Peptide, integriert mit PepINVENT',
        },
        {
          label: 'Neo4j-Wissensgraph',
          value: '1.215',
          unit: 'Knoten',
          desc: 'Kraut–Bestandteil–Target-Entitäten und Verknüpfungskanten; Kombinationsmechanismen erkundbar und nachvollziehbar',
        },
        {
          label: 'Arznei-Lebensmittel-Homologie-Einträge',
          value: '106',
          unit: 'Einträge',
          desc: 'Nationale Arznei-Lebensmittel-Homologie-Liste',
        },
        {
          label: 'Nationale Lebensmittelsicherheitsstandards',
          value: '1.724',
          unit: 'Standards',
          desc: 'GB 2760 / 14880 / 28050 u. a.',
        },
        {
          label: 'Internationale Vorschriften (Anbindung in Arbeit)',
          value: '3',
          unit: 'Quellen',
          desc: 'FDA GRAS · EFSA · JFSA',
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
          'Strukturdiagramm: sechs Datenbestände in vier Ebenen, davon einer in Anbindung ' +
          '(gestrichelte Marke). Marken zählen nur Bestände und kodieren keine Größe; alle Zahlen stehen in der Tabelle darunter.',
        lanes: [
          'Datenbankbestände',
          'Wissensgraph',
          'Gesetzliche Kataloge & Standards',
          'Internationale Vorschriften',
        ],
      },
    },
    /* System-Oberfleche · Bildtafel-Grupe (drei Oberflechen-Screenshots).
       Der Text beschreibt nur den Ufbau der Oberfleche – keine Wirksamkeitsaussage;
       alle Zahlen im Bild sind ausdrücklich als beispielhaft gekennzeichnet. */
    interface: {
      eyebrow: 'System-Oberfleche',
      title: 'Eine Oberfleche, auf der Daten und Entscheidungen gleichermassen nachprüfbar send',
      lead: 'Screenshots der System-Oberfleche. Jedes Bild zeigt nur die Gestalt und den Ufbau des Schirms; die Zahlen im Bild send beispielhaft, keine realen Geschäftsdaten.',
      items: [
        {
          name: 'Anmeldung · einheitlicher Identitätszugang',
          alt: 'Anmeldungs-Oberfleche-Screenshot',
          desc: 'Identität, Organisation und persöhnliche Einstellungen gelangen von einer Stelle.',
        },
        {
          name: 'Einstellungen · Oberfleche & Zuggenglichkeit',
          alt: 'Einstellungs-Screenshot: Oberflechen- und Zuggenglichkeitsoptionen',
          desc: 'Schriftgröße, Kontrast und Lesemodus send in einem Schirm verstelbar.',
        },
        {
          name: 'Einstellungen · Theme & Anzeige',
          alt: 'Einstellungs-Screenshot: Theme- und Anzeigoptionen',
          desc: 'Theme, Schriftgröße und Kontrast werden hier verstelt; der Wechsel greift sofort.',
        },
      ],
    },
    stories: {
      eyebrow: 'Highlights',
      title: 'Kernfunktionen der Plattform entdecken',
      items: [
        {
          tag: 'Inhaltsstoff-Forschung',
          title: 'Katalog lebensmittelbasierter bioaktiver Peptide',
          desc: 'Auf Basis von 11.660 DFBP-Datensätzen systematische Aufbereitung von Peptidsequenzen und Bioaktivität zur Unterstützung der Wirkstoffauswahl.',
        },
        {
          tag: 'Konformitätsprüfung',
          title: 'Prüfung von Kombinationskontraindikationen',
          desc: 'Automatisierte Prüfung gegen 106 gesetzliche Kombinationskontraindikationen, kombiniert mit Allergenkennzeichnung und Konformitätsvorbewertung, um Rezepturrisiken früh zu erkennen.',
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
      form: {
        note:
          'Diese Plattform ist ein unterstützendes Werkzeug für Rezeptur-F&E. Dieses Formular dient der Aufnahme von ' +
          'Forschungs- und Industriekooperationen; es ist kein Kanal für medizinische Beratung und bietet keine ' +
          'Diagnose- oder Behandlungsleistungen an.',
        nameLabel: 'Name',
        namePlaceholder: 'Ihr Name',
        emailLabel: 'E-Mail',
        emailPlaceholder: 'name@example.com',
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
        success: 'Wir haben Ihr Kooperationsanliegen erhalten und melden uns in Kürze bei Ihnen.',
        errorRateLimited: 'Die Übermittlungen erfolgen zu häufig. Bitte versuchen Sie es später erneut.',
        errorRateLimitedRetry: 'Sie können es in etwa {{seconds}} Sekunden erneut versuchen.',
        errorDuplicate: 'Sie haben kürzlich bereits übermittelt. Wir werden es in Kürze bearbeiten.',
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
      address: 'Siming, Xiamen',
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
        'Eine KI-Rezeptur-F&E-Plattform für Arznei-Lebensmittel-Homologie, die autoritative Datenquellen wie TCMSP, DFBP und Wissensgraphen integriert, mit 7 Optimierungsalgorithmen und 5 Synergiemechanismen unter einem vereinheitlichten Scheduler.',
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
