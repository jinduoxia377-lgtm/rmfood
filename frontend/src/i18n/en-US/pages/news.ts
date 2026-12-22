/**
 * English translations for the Rhein News module (pages.news.*).
 *
 * Covers the public side only: list / detail / category / tag / states / sharing / SEO.
 * Admin keys (pages.news.admin.*) arrive with the editor in the next milestone.
 *
 * Key structure follows docs/news/02-frontend.md §7.4.
 */
export default {
  news: {
    meta: {
      siteName: 'Rhein News',
      defaultDescription:
        'The official information source of Rhein Molekül: company progress, product and technology releases, regulatory explainers, research collaborations and events.',
      defaultKeywords: 'Rhein Molekül,news,peptides,food-derived,regulation,research collaboration',
    },

    /* Category fallbacks (used when the backend category table has no name yet; key = backend code) */
    categories: {
      all: 'All',
      company: 'Company',
      product: 'Product & Tech',
      regulation: 'Industry & Regulation',
      research: 'Research & Collaboration',
      events: 'Events & Notices',
    },

    nav: {
      ariaNav: 'News categories',
      rss: 'RSS',
    },

    /* Accessible name of the breadcrumb landmark (must differ from news.nav.ariaNav) */
    breadcrumb: 'Breadcrumb',

    /* ≥1024 desktop sidebar: categories + popular tags (mobile keeps the horizontal tabs) */
    sidebar: {
      ariaLabel: 'News navigation',
      categories: 'Categories',
      tags: 'Popular tags',
      count: '{{count}} articles',
    },

    list: {
      eyebrow: 'RHEIN NEWS · NEWSROOM',
      title: 'News',
      lead: 'Public progress from Rhein Molekül on food-derived peptides, formulation and compliance.',
      latestTitle: 'Latest updates',
      searchPlaceholder: 'Search news…',
      searchLabel: 'Search news',
      clearSearch: 'Clear search',
      sortLabel: 'Sort',
      sortLatest: 'Latest',
      sortViews: 'Most read',
      pinned: 'Pinned',
      pinnedTitle: 'Pinned',
      resultCount: '{{total}} articles',
      emptyTitle: 'No news yet',
      emptyDesc: 'The editorial team is preparing content — please check back soon.',
      emptyFilteredTitle: 'No matching results',
      emptyFilteredDesc: 'Try another keyword or clear the filters.',
      clearFilter: 'Clear filters',
      errorTitle: 'News failed to load',
      errorDesc: 'The service is temporarily unavailable. Please try again later.',
      retry: 'Retry',
      prev: 'Previous',
      next: 'Next',
      pageOf: 'Page {{page}} / {{totalPages}}',
      paginationLabel: 'News pagination',
      readMore: 'Read more',
      readingTime: '{{minutes}} min read',
      views: '{{views}} views',
      loading: 'Loading news…',
      tagFilter: 'Tag: {{tag}}',
      categoryTitle: '{{category}}',
      categoryLead: 'Rhein News · {{category}}',
      tagTitle: 'Tag: {{tag}}',
      tagLead: 'Rhein News · articles tagged “{{tag}}”',
    },

    detail: {
      breadcrumbHome: 'Home',
      breadcrumbNews: 'News',
      tocTitle: 'On this page',
      relatedTitle: 'Related reading',
      tagsTitle: 'Tags',
      shareLabel: 'Share',
      copyLink: 'Copy link',
      copied: 'Link copied',
      copyFailed: 'Copy failed — please copy manually',
      shareEmail: 'Share by email',
      backToList: 'Back to news',
      readingTime: '{{minutes}} min read',
      views: '{{views}} views',
      author: 'Author',
      publishedAt: 'Published {{date}}',
      updatedAt: 'Updated {{date}}',
      noTranslation: 'This article has no version in the current language; the original Chinese text is shown below.',
      machineTranslated: 'This article was produced with machine translation and reviewed by an editor.',
      archivedNotice: 'This article has been archived and is no longer updated.',
      coverAlt: 'Article cover',
      notFoundTitle: 'Article not found',
      notFoundDesc: 'This article may not be published yet or has been removed.',
      goneTitle: 'This content is no longer available',
      goneDesc: 'This article has been taken offline. Please contact the editorial team if you need it.',
      errorTitle: 'Article failed to load',
      errorDesc: 'The service is temporarily unavailable. Please try again later.',
      retry: 'Retry',
      prevArticle: 'Previous article',
      nextArticle: 'Next article',
      notFoundSeoTitle: 'Page not found',
      loading: 'Loading article…',
      tocLabel: 'On this page',
      aiSummary: 'AI summary',
      keyTakeaways: 'Key takeaways',
      faqTitle: 'Frequently asked questions',
      faqAria: 'Frequently asked questions',
      sourcesTitle: 'Sources & citations',
      sourcesAria: 'Sources & citations',
      machineSummary: 'Structured summary',
    },

    category: {
      breadcrumb: 'Category',
      notFoundTitle: 'Category not found',
      notFoundDesc: 'This category may have been retired. Please go back to the news list.',
      errorTitle: 'Category failed to load',
      errorDesc: 'The service is temporarily unavailable. Please try again later.',
      retry: 'Retry',
    },

    tag: {
      breadcrumb: 'Tag',
      notFoundTitle: 'Tag not found',
      notFoundDesc: 'There are no articles under this tag. Please go back to the news list.',
      errorTitle: 'Tag failed to load',
      errorDesc: 'The service is temporarily unavailable. Please try again later.',
      retry: 'Retry',
    },

    errors: {
      network: 'Network connection failed. Please check your connection and try again.',
      forbidden: 'You do not have permission to view this content.',
      notFound: 'Content not found.',
      gone: 'Content is no longer available.',
      unknown: 'Something went wrong. Please try again later.',
    },
  },
};
