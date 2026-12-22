/**
 * Deutsche Übersetzungen für das Rhein-News-Modul (pages.news.*).
 *
 * Nur die öffentliche Seite: Liste / Detail / Kategorie / Tag / Zustände / Teilen / SEO.
 * Admin-Keys (pages.news.admin.*) folgen mit dem Redaktionswerkzeug im nächsten Schritt.
 *
 * Schlüsselstruktur gemäß docs/news/02-frontend.md §7.4.
 */
export default {
  news: {
    meta: {
      siteName: 'Rhein News',
      defaultDescription:
        'Die offizielle Informationsquelle von Rhein Molekül: Unternehmensentwicklung, Produkt- und Technologieveröffentlichungen, regulatorische Einordnungen, Forschungskooperationen und Veranstaltungen.',
      defaultKeywords: 'Rhein Molekül,News,Peptide,Lebensmittelproteine,Regulierung,Forschungskooperation',
    },

    /* Kategorie-Fallbacks (falls die Kategorietabelle noch keine Namen liefert; Schlüssel = Backend-Code) */
    categories: {
      all: 'Alle',
      company: 'Unternehmen',
      product: 'Produkt & Technik',
      regulation: 'Branche & Regulierung',
      research: 'Forschung & Kooperation',
      events: 'Veranstaltungen & Hinweise',
    },

    nav: {
      ariaNav: 'News-Kategorien',
      rss: 'RSS',
    },

    /* Barrierefreier Name des Brotkrumen-Landmarks (muss sich von news.nav.ariaNav unterscheiden) */
    breadcrumb: 'Brotkrümelnavigation',

    /* ≥1024 Desktop-Seitenleiste: Kategorien + beliebte Tags (mobil bleiben die Tabs) */
    sidebar: {
      ariaLabel: 'News-Navigation',
      categories: 'Kategorien',
      tags: 'Beliebte Tags',
      count: '{{count}} Beiträge',
    },

    list: {
      eyebrow: 'RHEIN NEWS · NEWSROOM',
      title: 'Aktuelles',
      lead: 'Öffentliche Fortschritte von Rhein Molekül zu Lebensmittelpeptiden, Rezeptur und Compliance.',
      latestTitle: 'Neueste Meldungen',
      searchPlaceholder: 'News durchsuchen…',
      searchLabel: 'News durchsuchen',
      clearSearch: 'Suche löschen',
      sortLabel: 'Sortierung',
      sortLatest: 'Neueste',
      sortViews: 'Meistgelesen',
      pinned: 'Angeheftet',
      pinnedTitle: 'Angeheftet',
      resultCount: '{{total}} Beiträge',
      emptyTitle: 'Noch keine News',
      emptyDesc: 'Die Redaktion bereitet Inhalte vor – schauen Sie später wieder vorbei.',
      emptyFilteredTitle: 'Keine passenden Ergebnisse',
      emptyFilteredDesc: 'Versuchen Sie einen anderen Suchbegriff oder löschen Sie die Filter.',
      clearFilter: 'Filter löschen',
      errorTitle: 'News konnten nicht geladen werden',
      errorDesc: 'Der Dienst ist vorübergehend nicht verfügbar. Bitte später erneut versuchen.',
      retry: 'Erneut versuchen',
      prev: 'Zurück',
      next: 'Weiter',
      pageOf: 'Seite {{page}} / {{totalPages}}',
      paginationLabel: 'News-Seitennavigation',
      readMore: 'Weiterlesen',
      readingTime: '{{minutes}} Min. Lesezeit',
      views: '{{views}} Aufrufe',
      loading: 'News werden geladen…',
      tagFilter: 'Tag: {{tag}}',
      categoryTitle: '{{category}}',
      categoryLead: 'Rhein News · {{category}}',
      tagTitle: 'Tag: {{tag}}',
      tagLead: 'Rhein News · Beiträge mit dem Tag „{{tag}}“',
    },

    detail: {
      breadcrumbHome: 'Startseite',
      breadcrumbNews: 'Aktuelles',
      tocTitle: 'Auf dieser Seite',
      relatedTitle: 'Weiterlesen',
      tagsTitle: 'Tags',
      shareLabel: 'Teilen',
      copyLink: 'Link kopieren',
      copied: 'Link kopiert',
      copyFailed: 'Kopieren fehlgeschlagen – bitte manuell kopieren',
      shareEmail: 'Per E-Mail teilen',
      backToList: 'Zurück zu den News',
      readingTime: '{{minutes}} Min. Lesezeit',
      views: '{{views}} Aufrufe',
      author: 'Autor',
      publishedAt: 'Veröffentlicht am {{date}}',
      updatedAt: 'Aktualisiert am {{date}}',
      noTranslation: 'Für diesen Beitrag gibt es noch keine deutschsprachige Fassung; unten steht der chinesische Originaltext.',
      machineTranslated: 'Dieser Artikel wurde maschinell übersetzt und redaktionell geprüft.',
      archivedNotice: 'Dieser Beitrag ist archiviert und wird nicht mehr aktualisiert.',
      coverAlt: 'Titelbild des Beitrags',
      notFoundTitle: 'Beitrag nicht gefunden',
      notFoundDesc: 'Dieser Beitrag ist möglicherweise noch nicht veröffentlicht oder wurde entfernt.',
      goneTitle: 'Dieser Inhalt ist nicht mehr verfügbar',
      goneDesc: 'Dieser Beitrag wurde offline genommen. Bei Bedarf wenden Sie sich bitte an die Redaktion.',
      errorTitle: 'Beitrag konnte nicht geladen werden',
      errorDesc: 'Der Dienst ist vorübergehend nicht verfügbar. Bitte später erneut versuchen.',
      retry: 'Erneut versuchen',
      prevArticle: 'Vorheriger Beitrag',
      nextArticle: 'Nächster Beitrag',
      notFoundSeoTitle: 'Seite nicht gefunden',
      loading: 'Beitrag wird geladen…',
      tocLabel: 'Auf dieser Seite',
      aiSummary: 'KI-Zusammenfassung',
      keyTakeaways: 'Kernaussagen',
      faqTitle: 'Häufige Fragen',
      faqAria: 'Häufige Fragen',
      sourcesTitle: 'Quellen & Zitate',
      sourcesAria: 'Quellen & Zitate',
      machineSummary: 'Strukturierte Zusammenfassung',
    },

    category: {
      breadcrumb: 'Kategorie',
      notFoundTitle: 'Kategorie nicht gefunden',
      notFoundDesc: 'Diese Kategorie wurde möglicherweise eingestellt. Bitte zurück zur News-Liste.',
      errorTitle: 'Kategorie konnte nicht geladen werden',
      errorDesc: 'Der Dienst ist vorübergehend nicht verfügbar. Bitte später erneut versuchen.',
      retry: 'Erneut versuchen',
    },

    tag: {
      breadcrumb: 'Tag',
      notFoundTitle: 'Tag nicht gefunden',
      notFoundDesc: 'Unter diesem Tag gibt es keine Beiträge. Bitte zurück zur News-Liste.',
      errorTitle: 'Tag konnte nicht geladen werden',
      errorDesc: 'Der Dienst ist vorübergehend nicht verfügbar. Bitte später erneut versuchen.',
      retry: 'Erneut versuchen',
    },

    errors: {
      network: 'Netzwerkverbindung fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.',
      forbidden: 'Keine Berechtigung für diesen Inhalt.',
      notFound: 'Inhalt nicht gefunden.',
      gone: 'Inhalt ist nicht mehr verfügbar.',
      unknown: 'Ein unbekannter Fehler ist aufgetreten. Bitte später erneut versuchen.',
    },
  },
};
