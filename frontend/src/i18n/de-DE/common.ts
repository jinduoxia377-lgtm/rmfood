/**
 * Deutsche allgemeine UI-Texte
 */
export default {
  common: {
    loading: 'Wird geladen...',
    graphLoading: 'Wissensgraph wird geladen…',
    forceLayoutComputing: 'Kraftgerichtete Anordnung wird berechnet',
    loadingTcmData: 'TCM-Daten werden geladen…',
    loadingTemplate: 'Vorlage wird geladen: {{name}}...',
    remainingTime: 'Voraussichtlich noch {{time}}',
    generatingFormula: 'Rezept wird generiert...',
    generatingHint: 'Bitte warten, dies kann einige Sekunden dauern',
    exportingFile: '{{format}}-Datei wird exportiert...',
    pleaseWait: 'Bitte warten',
    error: 'Ein Fehler ist aufgetreten',
    retry: 'Erneut versuchen',
    cancel: 'Abbrechen',
    confirm: 'Bestätigen',
    save: 'Speichern',
    delete: 'Löschen',
    edit: 'Bearbeiten',
    close: 'Schließen',
    search: 'Suchen',
    searching: 'Suche läuft...',
    loadingMore: 'Weitere Daten werden geladen...',
    noData: 'Keine Daten vorhanden',
    refresh: 'Aktualisieren',
    more: 'Mehr',
    back: 'Zurück',
    next: 'Weiter',
    previous: 'Zurück',
    submit: 'Absenden',
    success: 'Erfolgreich',
    failed: 'Fehlgeschlagen',
    warning: 'Warnung',
    info: 'Information',

    // Erweiterte allgemeine Aktionen
    create: 'Erstellen',
    export: 'Exportieren',
    import: 'Importieren',
    download: 'Herunterladen',
    upload: 'Hochladen',
    reset: 'Zurücksetzen',
    actions: 'Aktionen',
    view: 'Anzeigen',
    detail: 'Details',
    name: 'Name',
    type: 'Typ',
    status: 'Status',
    createdAt: 'Erstellt am',
    updatedAt: 'Aktualisiert am',
    description: 'Beschreibung',
    confirmAction: 'Bestätigen',
    cancelAction: 'Abbrechen',

    // Status
    statusSuccess: 'Erfolgreich',
    statusError: 'Fehler',
    statusWarning: 'Warnung',
    statusInfo: 'Information',
    statusPending: 'Ausstehend',
    statusProcessing: 'Wird verarbeitet',
    statusCompleted: 'Abgeschlossen',
    statusFailed: 'Fehlgeschlagen',
    statusEnabled: 'Aktiviert',
    statusDisabled: 'Deaktiviert',
    statusActive: 'Aktiv',
    statusInactive: 'Inaktiv',

    // Meldungen
    msgSaved: 'Gespeichert',
    msgDeleted: 'Gelöscht',
    msgCreated: 'Erstellt',
    msgUpdated: 'Aktualisiert',
    msgConfirmDelete: 'Möchten Sie wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.',
    msgNoResults: 'Keine Ergebnisse gefunden',
    msgRequiredField: 'Dieses Feld ist erforderlich',
    msgOperationSuccess: 'Vorgang erfolgreich abgeschlossen',
    msgOperationFailed: 'Vorgang fehlgeschlagen. Bitte erneut versuchen.',

    // Pagination
    paginationShowing: 'Zeige {{from}}-{{to}} von {{total}}',
    paginationPage: 'Seite {{current}}',
    paginationPerPage: '{{size}} pro Seite',
    paginationFirst: 'Erste',
    paginationLast: 'Letzte',
    paginationPrev: 'Vorherige',
    paginationNext: 'Nächste',
    paginationLabel: 'Seitennavigation',
    paginationTotal: '{{count}} gesamt',

    // Geschäftsstatus-Labels (entspricht STATUS_CONFIG.labels)
    statusLabels: {
      draft: 'Entwurf',
      pending_review: 'In Prüfung',
      approved: 'Genehmigt',
      rejected: 'Abgelehnt',
      archived: 'Archiviert',
      planned: 'Geplant',
      in_progress: 'In Bearbeitung',
      completed: 'Abgeschlossen',
      failed: 'Fehlgeschlagen',
      cancelled: 'Storniert',
      closed: 'Geschlossen',
    },

    // Globale Befehlspalette (Ctrl+K / ⌘K)
    commandPalette: {
      searchPlaceholder: 'Formeln, Experimente, Kräuter, bioaktive Peptide suchen...',
      clear: 'Löschen',
      emptyTitle: 'Schlüsselwörter eingeben, um die Suche zu starten',
      emptySubtitle: 'Durchsucht Formeln, Experimente, TCM-Kräuter und bioaktive Peptide',
      quickNewFormula: 'Neue Formel',
      quickNewExperiment: 'Neues Experiment',
      quickAiAssistant: 'KI-Assistent',
      quickDatabase: 'Datenbank',
      typeHerb: 'Kräuter',
      typeFormula: 'Formeln',
      typeExperiment: 'Experimente',
      typePeptide: 'Peptide',
      searching: 'Suche...',
      noResults: 'Keine relevanten Ergebnisse gefunden',
      noResultsHint: 'Versuchen Sie andere Schlüsselwörter',
      resultCount: '{{count}} Ergebnisse',
      footerSearchHint: 'Schlüsselwörter eingeben, um zu suchen',
      navigate: 'Öffnen',
      footerNavigate: 'Navigieren',
      footerSelect: 'Auswählen',
      footerClose: 'Schließen',
      statusFoodHomology: 'Lebensmittelhomologie',
      statusTcm: 'TCM-Kräuter',
    },

    // Vereinheitlichter Website-Footer (SiteFooter) — Markenname/Vollname/E-Mail/Website stammen aus app.config, nicht i18n
    footer: {
      ariaLabel: 'Fußzeile — Markeninformationen und Navigation',
      // 2026-12 a11y-Audit: Die bare-Variante (App-Shell wie /dashboard) enthält nur
      // Marken-/Versions-/Registrierungs-/Copyright-Text — keine Navigationsspalten,
      // keine Links. Das "Navigation"-Versprechen von ariaLabel ist dort also falsch,
      // und das Präfix "Fußzeile —" verdoppelt die Ansage des contentinfo-Landmarks.
      // Aufteilung nach Variante: bare nutzt diesen Schlüssel (ohne Präfix,
      // ohne "Navigation"); marketing/info behalten ariaLabel.
      ariaLabelBare: 'Marken- und Rechthinweise',
      nav: {
        // Spaltentitel "Plattform" → "Produkt": wiederholte das erste Item
        // ("Funktionen"). platform/innovation/data entfallen — die Produkt-
        // Spalte nutzt jetzt die Header-Keys (pages.home.nav.links.*).
        productTitle: 'Produkt',
        resourcesTitle: 'Ressourcen',
        companyTitle: 'Unternehmen',
        docs: 'Dokumentation',
        api: 'API-Referenz',
        faqs: 'FAQ',
        // /about = Firmenprofil (Meilensteine), nicht /about-platform.
        // Vorher hiessen beide "Über uns" — zwei gleiche Labels, zwei Ziele,
        // direkt untereinander (WCAG 2.4.4). "Firmenprofil" (11 Zeichen)
        // bleibt einzeilig in der 248-276px breiten Spalte.
        about: 'Firmenprofil',
        careers: 'Karriere',
        privacy: 'Datenschutz',
        terms: 'Nutzungsbedingungen',
      },
      contact: {
        // 2026-12: tote Schlüssel contact.title / emailLabel / siteLabel entfernt —
        // die Kontaktspalte nutzt jetzt die Komponenten-Konstante CONTACT_ITEMS
        // (E-Mail/Website als Anker, Adresse über den address-Schlüssel); null Referenzen.
        address: 'Siming-Bezirk, Xiamen, Fujian, China',
      },
      social: {
        // 2026-12: toter Schlüssel wechat entfernt (SOCIAL_LINKS enthält nur noch GitHub).
        github: 'GitHub',
      },
      certifications: {
        // 2026-12: toter Schlüssel title entfernt (das Band rendert nur name/desc + disclaimer).
        class3: { name: 'MLPS Stufe 3 Design', desc: 'Architektur und Datengovernance nach den Anforderungen der chinesischen MLPS Stufe 3 gestaltet; keine Drittanbieter-Zertifizierung erlangt' },
        iso27001: { name: 'ISO 27001 Design', desc: 'Managementsystem für Informationssicherheit nach ISO 27001 gestaltet; keine Drittanbieter-Zertifizierung erlangt' },
        soc2: { name: 'SOC 2 Design', desc: 'Sicherheits- und Compliance-Governance nach SOC 2 Type II gestaltet; keine Drittanbieter-Zertifizierung erlangt' },
        pipl: { name: 'PIPL-Konformität', desc: 'Datengovernance und Compliance nach dem chinesischen Gesetz zum Schutz personenbezogener Daten gestaltet; keine behördliche Zertifizierung erlangt' },
        disclaimer: 'Die folgenden Angaben beschreiben Architektur- und Datengovernance-Arbeiten, die mit Bezug auf die einschlägigen Standards und Vorschriften gestaltet wurden; sie bedeuten nicht, dass die entsprechende Drittanbieter-Zertifizierung bereits erlangt wurde. Etwaige Zertifizierungen werden gesondert bekannt gegeben.',
      },
      disclaimer: 'Haftungsausschluss: Diese Website soll die Ziele und die Vision des Unternehmens darstellen und Besuchern grundlegende Unternehmensinformationen sowie Updates zum Forschungsfortschritt bereitstellen. Diese Informationen dienen ausschließlich zur Referenz, es besteht keine Absicht zur Produktbewerbung, und sie stellen weder eine Werbung für noch eine Empfehlung eines Arzneimittels oder eines diagnostischen bzw. therapeutischen Verfahrens dar. Das Unternehmen kann diese Website im Einklang mit seiner tatsächlichen Geschäftsentwicklung von Zeit zu Zeit aktualisieren; bitte beachten Sie die jeweils aktuellste Version.',
      audienceNotice: 'Die Inhalte dieser Website sind ausschließlich zur Referenz für Gesundheitsfachkräfte weltweit bestimmt.',
      copyright: {
        /* 2026-12 i18n-Fix: Der juristische Firmenname war ein chinesisches Literal in
           app.config.ts (RHINE_BRAND_CONFIG.fullName) und wurde im Footer direkt
           gerendert — EN/DE-Seiten zeigten daher eine chinesische Copyright-Zeile.
           Jetzt über t() aufgelöst. Die eingetragene Firmenbezeichnung bleibt
           offiziell englisch (wie in pages.home.brand.copyrightYear). */
        companyFullName: 'Rhine (Xiamen) Molecular Biotechnology Co., Ltd.',
        /* Zeilenvorlage; die Platzhalter entsprechen exakt der bisherigen Ausgabe. */
        line: '© {{year}} {{company}}',
        /* Zeile mit „Alle Rechte vorbehalten" — für das Markenpanel der Seiten
           Login / Passwort vergessen / Passwort zurücksetzen. Getrennt von `line`,
           damit der Footer seine bisherige Formulierung behält und der zuvor
           unreferenzierte Schlüssel allRightsReserved endlich genutzt wird. */
        lineWithRights: '© {{year}} {{company}} {{reserved}}',
        allRightsReserved: 'Alle Rechte vorbehalten',
        businessLicense: 'Angaben zur Netzwerkregistrierung gemäß Veröffentlichung auf der offiziellen Website',
        // 2026-12: "Netzregistrierung" ist kein Standardwort (korrekt: Netzwerkregistrierung)
        // und "Sicherheitsregistrierung" wurde als „Sicherheits-Registrierung" gelesen,
        // nicht als 公安联网备案. Jetzt konsistent mit businessLicense und der
        // englischen Fassung (Public security network filing).
        icpLabel: 'Netzwerkregistrierung der öffentlichen Sicherheit',
      },
    },
  },
}