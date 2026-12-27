/**
 * /platform (platform capabilities) copy.
 *
 * Four acts mirror PLATFORM_ACTS in PlatformPage.tsx; markers are Roman numerals,
 * matching the Latin-locale convention used by the home and about chapter rails.
 * Tone discipline matches the about page: evidence-first, no medical claims,
 * no invented customer or case numbers.
 */
export default {
  platform: {
    hero: {
      eyebrow: 'Capability overview',
      title: 'Four capability pillars, one auditable chain',
      lead: 'From the data foundation and research pipeline to algorithm engines and the product interface — every layer is operable in public preview, with traceable numbers and reviewable methods.',
    },
    acts: {
      railLabel: 'Chapter navigation',
      pillars: { marker: 'I', label: 'Capability pillars' },
      pipeline: { marker: 'II', label: 'Research pipeline' },
      engines: { marker: 'III', label: 'Algorithm engines' },
      interface: { marker: 'IV', label: 'Product interface' },
    },
  },
}
