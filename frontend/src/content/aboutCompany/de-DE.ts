/**
 * Unternehmensseite (/about) - deutsche Fassung (de-DE).
 *
 * Die Struktur entspricht exakt AboutCompanyCopy in ./types.ts; der Inhalt ist
 * aus ./zh-CN.ts übersetzt. Mehrzeilige Texte behalten die Aufteilung in
 * line1 / line2 / line3, weil die Komponente jeden Schlüssel als eigene Zeile
 * mit <br /> rendert. Die Reihenfolge der Arrays bleibt unverändert, da die
 * Komponente die Bilder über den Index zuordnet.
 *
 * Ton: B2B-Zulieferer von Rohstoffen. Forschungs- und Anwendungsbereiche werden
 * als solche beschrieben, nie als Behandlung oder Wirksamkeit. Alle
 * Haftungshinweise sind vollständig übersetzt. Keine Ausrufezeichen, keine
 * absoluten Superlative, keine Dosierungs- oder Krankheitsaussagen. Anrede: Sie.
 */
import type { AboutCompanyCopy } from './types';

export const aboutCompanyDeDE: AboutCompanyCopy = {
  seo: {
    description:
      'Rhein Molekül liefert bioaktive Peptide und Pflanzenextrakte an Lebensmittel-, Getränke- und Biopharmahersteller – von der Forschung bis zur Produktion.',
    keywords:
      'Rhein Molekül, bioaktive Peptide, Pflanzenextrakte, Kollagenpeptid, Sojapeptid, Xiamen',
  },
  hero: {
    eyebrow: 'Unternehmensprofil · Bioaktive Peptide und Pflanzenextrakte',
    titleLine1: 'Bioaktive Peptide',
    titleLine2: 'von der Forschung zur Produktion',
    leadLine1: 'Für Unternehmen der Lebensmittel-, Getränke- und Biopharmabranche,',
    leadLine2: 'liefern wir bioaktive Peptide und Pflanzenextrakte,',
    leadLine3: 'und decken Forschung, Produktion und Anwendungsforschung ab.',
    sub: 'Unsere Produkte werden nach Europa, Nord- und Südamerika, Japan, Südkorea und Südostasien exportiert.',
    ctaPrimary: 'Produktunterlagen anfordern',
    ctaOutline: 'Produkte und Anwendungen ansehen',
    figureCaption: 'Produkte und Rohstoffe · Bioaktive Peptide und Pflanzenextrakte',
    imageAlt: 'Pflanzenblätter und bioaktives Peptidpulver in einer Petrischale',
  },

  facts: [
    { name: 'Bioaktive Peptidprodukte', value: '29', unit: 'Produkte' },
    { name: 'Anwendungsbereiche', value: '6', unit: 'Kategorien' },
    { name: 'Produktionssystem', value: 'EU-GMP', unit: 'als Referenz angewandt' },
  ],

  productsSection: {
    folio: '01',
    eyebrow: 'Produkte und Anwendungen',
    titleLine1: '29 bioaktive Peptide,',
    titleLine2: 'für sechs Anwendungsbereiche',
    leadLine1: 'Von Fischkollagenpeptid und Rinderknochenkollagenpeptid,',
    leadLine2: 'bis hin zu Sojapeptid, Erbsenpeptid und Maulbeerblattpeptid,',
    leadLine3: 'umfasst unser Sortiment tierische wie pflanzliche Quellen.',
    stripEyebrow: 'Ausgewählte Produkte',
    stripLead: 'Tierische und pflanzliche Quellen, acht ausgewählte Produkte.',
    stripNote: 'Die vollständige Liste, Spezifikationen und Anwendungsunterlagen,',
    stripLinkLabel: 'per E-Mail anfordern',
    stripLinkAriaLabel: 'Vollständige Produktliste und Spezifikationen per E-Mail anfordern',
    appsEyebrow: 'Sechs Anwendungsbereiche',
    disclaimer:
      'Die vorstehenden Angaben beschreiben Produktforschung und Anwendungsbereiche; sie stellen weder eine Zusage medizinischer Wirksamkeit noch eine Produktfunktionsaussage dar. Die konkrete Anwendung muss den jeweils geltenden regulatorischen Anforderungen entsprechen; maßgeblich sind die offiziellen technischen Unterlagen des Unternehmens.',
  },

  advantages: [
    {
      title: 'Produktionsprozesskontrolle',
      desc: 'Von der Annahme der Roh- und Hilfsstoffe über die Heißwasserextraktion und die enzymatische Hydrolyse bis hin zu Sterilisation und Trocknung begleitet Prozesskontrolle den gesamten Produktionsablauf.',
    },
    {
      title: 'Strenge Überwachung von Rohmaterialien und Produkten',
      desc: 'Rohmaterialien und Produkte unterliegen einer strengen Qualitätsüberwachung, die jeden Prüfpunkt am Eingang wie an der Auslieferung absichert.',
    },
    {
      title: 'Produktionssystem',
      desc: 'Die Produktion folgt den EU-GMP-Anforderungen. Betreiber und Zertifizierungsumfang richten sich nach dem Originalzertifikat.',
    },
    {
      title: 'Eigene technische Entwicklungskompetenz',
      desc: 'Das Kernteam verfügt über Erfahrung in der Extraktion natürlicher bioaktiver Peptide und Polysaccharide und entwickelt kontinuierlich effiziente Extraktionsverfahren für hochreine Wirkstoffe.',
    },
  ],

  photos: [
    {
      width: 1200,
      height: 448,
      title: 'F&E-Labor',
      desc: 'Forschung zur Extraktion und Trennung von Wirkstoffen',
      alt: 'Reagenzflaschen und Laborgeräte auf der Arbeitsfläche im F&E-Labor',
    },
    {
      width: 1200,
      height: 536,
      title: 'Raum für enzymatische Hydrolyse',
      desc: 'Intrazelluläre Enzymtechnologie, Hydrolyse, Filtration sowie Entfärbung und Desodorierung',
      alt: 'Edelstahl-Hydrolysekessel und zugehörige Rohrleitungen im Raum für enzymatische Hydrolyse',
    },
    {
      width: 992,
      height: 675,
      title: 'UHT-Ultrahocherhitzung',
      desc: 'Kurzzeitsterilisation von Proteinpeptidlösungen bei Ultrahochtemperatur',
      alt: 'Edelstahl-Wärmetauscher in der UHT-Sterilisationshalle',
    },
    {
      width: 1400,
      height: 613,
      title: 'Sprühtrocknungsturm',
      desc: 'Sprühtrocknung steriler Peptidlösung zu bioaktiven Peptiden',
      alt: 'Sprühtrocknungsturm mit zugehörigen Förderleitungen',
    },
  ],

  processSteps: [
    { title: 'Annahme und Vorbehandlung', desc: 'Reinigung und Entfernung von Verunreinigungen ergeben die Roh- und Hilfsstoffe.' },
    { title: 'Heißwasserextraktion und Filtration', desc: 'Das Filtrat wird der enzymatischen Hydrolyse zugeführt, der Filterrückstand abgetrennt.' },
    { title: 'Intrazelluläre Enzymtechnologie und Hydrolyse', desc: 'Hydrolyse, Entfärbung und Desodorierung ergeben die Peptidlösung.' },
    { title: 'UHT-Ultrahocherhitzung', desc: 'Nach der Sterilisation entsteht eine sterile Peptidlösung.' },
    { title: 'Sprühtrocknung', desc: 'Die Trocknung ergibt die bioaktiven Peptide.' },
    { title: 'Bioaktive Peptide', desc: 'Das fertige natürliche bioaktive Peptidprodukt.' },
  ],

  products: [
    'Fischkollagenpeptid',
    'Elastinpeptid',
    'Sojapeptid',
    'Erbsenpeptid',
    'Seegurkenpeptid',
    'Austernpeptid',
    'Rinderknochenkollagenpeptid',
    'Maulbeerblattpeptid',
  ],

  applications: [
    { title: 'Sportnahrung', desc: 'Nährstoffkonzepte zur Unterstützung der Regeneration nach dem Sport und zur Aufrechterhaltung der Ausdauer.' },
    { title: 'Lebensmittel für besondere medizinische Zwecke', desc: 'Forschungs- und Anwendungskonzepte für postoperative Ernährung und Proteinkomponenten.' },
    { title: 'Allgemeine Lebensmittel', desc: 'Einsatz bioaktiver Peptidzutaten in Alltagslebensmitteln und Getränken.' },
    { title: 'Nahrungsergänzungsmittel', desc: 'Forschung zu hydrolysiertem Kollagen im Zusammenhang mit Antioxidans- und Herz-Kreislauf-Themen.' },
    { title: 'Alkoholische Getränke', desc: 'Aroma- und Kostensteuerung bei alkoholfreiem Bier und vergorenen alkoholischen Getränken.' },
    { title: 'Biopharmazeutika', desc: 'Stickstoffquellen für Biopharmazeutika, Probiotika und Enzympräparate.' },
  ],

  researchInstitutes: ['Justus-Liebig-Universität Gießen', 'Jiangnan-Universität', 'China Agricultural University'],

  qualitySection: {
    folio: '02',
    eyebrow: 'Produktion und Qualität',
    titleLine1: 'Vier Kompetenzen,',
    titleLine2: 'für jeden Schritt vom Rohstoff bis zum Fertigprodukt',
    leadLine1: 'Produktionsprozesskontrolle sowie Überwachung von Rohmaterialien und Produkten,',
    leadLine2: 'ein zertifiziertes Werk und eigene technische Entwicklung,',
    leadLine3: 'diese vier Säulen tragen jeden Verfahrensschritt vom Rohstoff bis zum Fertigprodukt.',
    qualCaption: 'Qualifikationen und Zertifizierungen',
    qualAlt:
      'Qualifikations- und Zertifizierungszeichen: FDA, ISO, SGS, CNAS, MSC, FSSC 22000, Gefahrenanalyse und kritische Kontrollpunkte (HACCP), koscher, halal, IAF',
    qualNote: 'Zertifikatsnummern, Gültigkeitsdauern und Anwendungsbereiche richten sich nach den Originalzertifikaten und den offiziellen Unterlagen.',
    researchEyebrow: 'Forschung, Entwicklung und Produktion',
    researchTitleLine1: 'Vom Labor zur Produktionslinie,',
    researchTitleLine2: 'jeder Verfahrensschritt klar beschrieben',
    researchLeadLine1: 'F&E-Labor, Probenprüfraum, Probenanpassungsraum und Raum für enzymatische Hydrolyse übernehmen die Forschungsvalidierung;',
    researchLeadLine2: 'UHT-Kurzzeitsterilisation und der Sprühtrocknungsturm vollenden die Produktion von der Peptidlösung bis zum Fertigprodukt.',
    processEyebrow: 'Herstellungsverfahren für natürliche bioaktive Peptide',
    processIntro: 'Der wesentliche Verfahrensweg von der Annahme der Roh- und Hilfsstoffe bis zum fertigen bioaktiven Peptid',
    processNote: 'Zweig Filterrückstand: nach Trocknung, Vermahlung und Verpackung dient er als Nebenprodukt.',
    processCtaQuestion: 'Benötigen Sie die vollständige Produktliste und die Spezifikationen?',
    processCtaLabel: 'per E-Mail anfordern',
    processCtaAriaLabel: 'Vollständige Produktliste und Spezifikationen per E-Mail anfordern',
  },

  companySection: {
    folio: '03',
    eyebrow: 'Über das Unternehmen',
    titleLine1: 'Fokussiert auf aktive Proteine und Peptide',
    titleLine2: 'und Pflanzenextrakte',
    leadLine1: 'Forschung, Produktion und Anwendungsforschung laufen in einer durchgängigen Kette zusammen,',
    leadLine2: 'so bedienen wir Kunden aus der Lebensmittel-, Getränke- und Biopharmabranche.',
    campusAlt: 'Das Entrepreneurship Building und das Parkgelände im Xiamen Torch Innovation and Entrepreneurship Park',
    campusCaption: 'Xiamen Torch Innovation and Entrepreneurship Park · Entrepreneurship Building',
    prose1Line1: 'Rhein Molecular hat seinen Sitz im Xiamen Torch Innovation and Entrepreneurship Park,',
    prose1Line2: 'mit Fokus auf tierische und pflanzliche aktive Proteine, Peptide und Pflanzenextrakte;',
    prose1Line3: 'die Produkte werden nach Europa, Nord- und Südamerika, Japan, Südkorea und Südostasien exportiert.',
    prose2Line1: 'Von der Annahme der Roh- und Hilfsstoffe bis zur Sprühtrocknung,',
    prose2Line2: 'sind Forschung, Produktion und Anwendungsforschung in einer durchgängigen Kette verbunden;',
    prose2Line3: 'Prozesskontrolle und Qualitätsmanagement stützen jeden Produktbereich.',
    teamEyebrow: 'Team und wissenschaftliche Zusammenarbeit',
    teamTitle: 'Ein Expertenteam aus Bioingenieurwesen und Industrietechnik',
    teamDesc:
      'Das Kernteam verfügt über Erfahrung in der Extraktion natürlicher bioaktiver Peptide und Polysaccharide und hat effiziente Extraktionsverfahren für hochreine Wirkstoffe entwickelt.',
    partnersLabel: 'Kooperierende Forschungseinrichtungen',
    partnersMore: 'und weitere Forschungseinrichtungen',
    visionEyebrow: 'Unternehmensvision',
    visionLine1: 'Ein Biotechnologieunternehmen mit internationalem Ansehen aufzubauen,',
    visionLine2: 'mit Innovation und Exzellenz als Flügeln,',
    visionLine3: 'mit dem Ziel, die menschliche Gesundheit und Lebensqualität zu verbessern.',
  },

  contactSection: {
    folio: '04',
    eyebrow: 'Kontakt',
    titleLine1: 'Beginnen Sie mit einer Produktliste,',
    titleLine2: 'und starten Sie die nächste Zusammenarbeit',
    leadLine1: 'Unternehmen aus der Lebensmittel-, Getränke- und Biopharmabranche sind herzlich eingeladen, uns zu kontaktieren;',
    leadLine2: 'bitte nennen Sie in Ihrer Nachricht Ihr Unternehmen, die Zielkategorie und den Verwendungszweck;',
    leadLine3: 'wir stellen Ihnen Produktlisten und Spezifikationsunterlagen für Ihren Anwendungsbereich bereit.',
    ctaEmail: 'Produktunterlagen per E-Mail anfordern',
    ctaPlatform: 'Die RMFOOD-Plattform entdecken',
    companyName: 'Rhein (Xiamen) Molekül Biotech Co., Ltd.',
    companyNameEn: 'RHEIN (XIAMEN) MOLEKÜL BIOTECH CO., LTD.',
    addressLabel: 'Adresse',
    phoneLabel: 'Telefon',
    mobileLabel: 'Mobil',
    emailLabel: 'E-Mail',
    addressValue: 'Raum 604, Entrepreneurship Building, Torch East Road 11-1, Xiamen Torch High-Tech Zone Entrepreneurship Park',
    phoneValue: '0592-5565505',
    phoneAriaLabel: 'Telefon: 0592-5565505',
    mobileValue: '+86 15060666902',
    mobileAriaLabel: 'Mobil: +86 15060666902',
    emailValue: 'lambert.chen@rmfood.cn',
    emailAriaLabel: 'E-Mail: lambert.chen@rmfood.cn',
  },

  colophon: {
    note: 'Hinweis zu den Angaben: Die Unternehmensinformationen, Bilder und Qualifikationszeichen auf dieser Seite dienen ausschließlich der Unternehmensdarstellung. Zertifizierungsumfang, Produktspezifikationen und weitere Unternehmensinformationen richten sich nach den offiziellen Zertifikaten, den Unternehmensunterlagen und dem jeweils aktuellen Stand.',
  },
};
