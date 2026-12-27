/**
 * Texte für /platform (Plattformfähigkeiten).
 *
 * Vier Akte entsprechend PLATFORM_ACTS in PlatformPage.tsx; die Marker sind
 * römische Ziffern wie in der Kapitelspur der Start- und About-Seite.
 * Tonhaltung wie auf der About-Seite: evidenzorientiert, keine medizinischen
 * Versprechen, keine erfundenen Kunden- oder Fallzahlen.
 */
export default {
  platform: {
    hero: {
      eyebrow: 'Fähigkeitsübersicht',
      title: 'Vier Fähigkeitssäulen, eine prüfbare Kette',
      lead: 'Von der Datenbasis über die F&E-Pipeline bis zu Algorithmus-Engines und der Produktoberfläche – jede Ebene ist in der öffentlichen Vorschau bedienbar, mit nachvollziehbaren Zahlen und prüfbaren Methoden.',
    },
    acts: {
      railLabel: 'Kapitelnavigation',
      pillars: { marker: 'I', label: 'Fähigkeitssäulen' },
      pipeline: { marker: 'II', label: 'F&E-Pipeline' },
      engines: { marker: 'III', label: 'Algorithmus-Engines' },
      interface: { marker: 'IV', label: 'Produktoberfläche' },
    },
  },
}
