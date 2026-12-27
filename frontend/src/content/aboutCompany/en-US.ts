/**
 * About page (/about) copy - English (en-US).
 *
 * Structure follows AboutCompanyCopy in ./types.ts exactly; content is translated
 * from ./zh-CN.ts. Multi-line copy keeps the line1 / line2 / line3 split because
 * the component renders one key per <br />. Array order is unchanged: the component
 * aligns photos with image imports by index.
 *
 * Tone: B2B ingredient supplier. Research and application areas are described as
 * such, never as treatment or efficacy. All disclaimers are translated in full.
 * No exclamation marks, no absolute superlatives, no dosage or disease claims.
 */
import type { AboutCompanyCopy } from './types';

export const aboutCompanyEnUS: AboutCompanyCopy = {
  seo: {
    description:
      'Rhein Molekül supplies bioactive peptides and plant extracts to food, beverage and biopharma manufacturers, covering research, production and application work.',
    keywords:
      'Rhein Molekül, bioactive peptides, plant extracts, collagen peptide, soy peptide, Xiamen',
  },
  hero: {
    eyebrow: 'Company profile · Bioactive peptides and plant extracts',
    titleLine1: 'Bioactive peptides',
    titleLine2: 'from research to production',
    leadLine1: 'For companies in the food, beverage and biopharmaceutical sectors,',
    leadLine2: 'we supply bioactive peptides and plant extracts,',
    leadLine3: 'and cover research, production and application studies.',
    sub: 'Our products are exported to markets in Europe, the Americas, Japan and South Korea, and Southeast Asia.',
    ctaPrimary: 'Request product documentation',
    ctaOutline: 'View products and applications',
    figureCaption: 'Products and raw materials · Bioactive peptides and plant extracts',
    imageAlt: 'Plant leaves and bioactive peptide powder in a petri dish',
  },

  facts: [
    { name: 'Bioactive peptide products', value: '29', unit: 'items' },
    { name: 'Application areas', value: '6', unit: 'categories' },
    { name: 'Production system', value: 'EU-GMP', unit: 'followed as reference' },
  ],

  productsSection: {
    folio: '01',
    eyebrow: 'Products and applications',
    titleLine1: '29 bioactive peptides,',
    titleLine2: 'for six application areas',
    leadLine1: 'From fish collagen peptide and bovine collagen peptide,',
    leadLine2: 'to soy peptide, pea peptide and mulberry leaf peptide,',
    leadLine3: 'our range covers both animal and plant sources.',
    stripEyebrow: 'Featured products',
    stripLead: 'Animal and plant sources, with eight featured products.',
    stripNote: 'For the complete list, specifications and application data,',
    stripLinkLabel: 'request by email',
    stripLinkAriaLabel: 'Request the complete product list and specifications by email',
    appsEyebrow: 'Six application areas',
    disclaimer:
      'The information above describes product research and application areas and does not constitute a promise of medical efficacy or a claim of product function. Specific applications must comply with applicable regulatory requirements and are subject to the company\'s official technical documentation.',
  },

  advantages: [
    {
      title: 'Production process control',
      desc: 'From acceptance of raw and auxiliary materials through hot-water extraction and enzymatic hydrolysis to sterilization and drying, process control runs through the entire production sequence.',
    },
    {
      title: 'Strict monitoring of raw materials and products',
      desc: 'Raw materials and products undergo strict quality monitoring, securing every checkpoint at both the input and the delivery stage.',
    },
    {
      title: 'Production system',
      desc: 'Production follows EU-GMP requirements. The operating entity and the certification scope are subject to the original certificate.',
    },
    {
      title: 'In-house technical development capability',
      desc: 'The core team has experience in extracting natural bioactive peptides and polysaccharides and continuously develops efficient, high-purity extraction technologies for active ingredients.',
    },
  ],

  photos: [
    {
      width: 1200,
      height: 448,
      title: 'R&D laboratory',
      desc: 'Extraction and separation research on active ingredients',
      alt: 'Reagent bottles and laboratory equipment on a workbench in the R&D laboratory',
    },
    {
      width: 1200,
      height: 536,
      title: 'Enzymatic hydrolysis room',
      desc: 'Intracellular enzyme technology, hydrolysis filtration, decolorization and deodorization',
      alt: 'Stainless-steel hydrolysis tanks and associated piping in the enzymatic hydrolysis room',
    },
    {
      width: 992,
      height: 675,
      title: 'UHT ultra-high-temperature sterilization',
      desc: 'Flash sterilization of protein peptide liquids at ultra-high temperature',
      alt: 'Stainless-steel heat-exchange equipment in the UHT sterilization hall',
    },
    {
      width: 1400,
      height: 613,
      title: 'Spray drying tower',
      desc: 'Spray-drying sterile peptide liquid into bioactive peptides',
      alt: 'Spray drying tower with associated conveying lines',
    },
  ],

  processSteps: [
    { title: 'Acceptance and pre-treatment', desc: 'Cleaning and removal of impurities yield the raw and auxiliary materials.' },
    { title: 'Hot-water extraction and filtration', desc: 'The filtrate passes to enzymatic hydrolysis; the filter residue is separated.' },
    { title: 'Intracellular enzyme technology and hydrolysis', desc: 'Hydrolysis, decolorization and deodorization yield the peptide liquid.' },
    { title: 'UHT ultra-high-temperature sterilization', desc: 'After sterilization the result is a sterile peptide liquid.' },
    { title: 'Spray drying', desc: 'Drying yields the bioactive peptides.' },
    { title: 'Bioactive peptides', desc: 'The finished natural bioactive peptide product.' },
  ],

  products: [
    'Fish Collagen Peptide',
    'Elastin Peptide',
    'Soy Peptide',
    'Pea Peptide',
    'Sea Cucumber Peptide',
    'Oyster Peptide',
    'Bovine Collagen Peptide',
    'Mulberry Leaf Peptide',
  ],

  applications: [
    { title: 'Sports Nutrition', desc: 'Nutritional support concepts for post-exercise recovery and endurance maintenance.' },
    { title: 'Food for Special Medical Purposes', desc: 'Research and application concepts for post-surgical nutrition and protein components.' },
    { title: 'General Foods', desc: 'Use of bioactive peptide ingredients in everyday foods and beverages.' },
    { title: 'Dietary Supplements', desc: 'Research on hydrolyzed collagen in the context of antioxidant and cardiovascular topics.' },
    { title: 'Alcoholic Beverages', desc: 'Flavor and cost control in non-alcoholic beer and fermented alcoholic beverages.' },
    { title: 'Biopharmaceuticals', desc: 'Nitrogen sources for biopharmaceuticals, probiotics and enzyme preparations.' },
  ],

  researchInstitutes: ['Justus Liebig University Giessen', 'Jiangnan University', 'China Agricultural University'],

  qualitySection: {
    folio: '02',
    eyebrow: 'Production and quality',
    titleLine1: 'Four capabilities,',
    titleLine2: 'covering every step from raw material to finished product',
    leadLine1: 'Production process control and monitoring of raw materials and products,',
    leadLine2: 'a certified plant and in-house technical development,',
    leadLine3: 'these four pillars underpin every process step from raw material to finished product.',
    qualCaption: 'Qualifications and certifications',
    qualAlt:
      'Qualification and certification marks: FDA, ISO, SGS, CNAS, MSC, FSSC 22000, Hazard Analysis and Critical Control Point (HACCP), kosher, halal, IAF',
    qualNote: 'Certificate numbers, validity periods and scope of application are subject to the original certificates and official documentation.',
    researchEyebrow: 'R&D and production',
    researchTitleLine1: 'From laboratory to production line,',
    researchTitleLine2: 'with each process step clearly described',
    researchLeadLine1: 'The R&D laboratory, the sample testing room, the sample adjustment room and the enzymatic hydrolysis room carry out R&D verification;',
    researchLeadLine2: 'UHT flash sterilization and the spray drying tower complete production from peptide liquid to finished product.',
    processEyebrow: 'Production process for natural bioactive peptides',
    processIntro: 'The main process route from acceptance of raw and auxiliary materials to the finished bioactive peptide',
    processNote: 'Filter residue branch: after drying, milling and packaging it is used as a by-product.',
    processCtaQuestion: 'Need the complete product list and specifications?',
    processCtaLabel: 'request by email',
    processCtaAriaLabel: 'Request the complete product list and specifications by email',
  },

  companySection: {
    folio: '03',
    eyebrow: 'About the company',
    titleLine1: 'Focused on active proteins and peptides',
    titleLine2: 'and plant extracts',
    leadLine1: 'Research, production and application studies are completed within one integrated chain,',
    leadLine2: 'serving customers in the food, beverage and biopharmaceutical sectors.',
    campusAlt: 'The Entrepreneurship Building and the park surroundings in the Xiamen Torch Innovation and Entrepreneurship Park',
    campusCaption: 'Xiamen Torch Innovation and Entrepreneurship Park · Entrepreneurship Building',
    prose1Line1: 'Rhein Molecular is located in the Xiamen Torch Innovation and Entrepreneurship Park,',
    prose1Line2: 'focusing on animal and plant active proteins, peptides and plant extracts,',
    prose1Line3: 'with products exported to markets in Europe, the Americas, Japan and South Korea, and Southeast Asia.',
    prose2Line1: 'From acceptance of raw and auxiliary materials to spray drying,',
    prose2Line2: 'research, production and application studies are linked within one integrated chain;',
    prose2Line3: 'process control and quality management underpin every product direction.',
    teamEyebrow: 'Team and research collaboration',
    teamTitle: 'A team of bioengineering and industrial technology specialists',
    teamDesc:
      'The core team has experience in extracting natural bioactive peptides and polysaccharides and has developed efficient, high-purity extraction technologies for active ingredients.',
    partnersLabel: 'Partner research institutes',
    partnersMore: 'and other research institutes',
    visionEyebrow: 'Corporate vision',
    visionLine1: 'To build a biotechnology company with international standing,',
    visionLine2: 'with innovation and excellence as our wings,',
    visionLine3: 'dedicated to improving human health and quality of life.',
  },

  contactSection: {
    folio: '04',
    eyebrow: 'Contact us',
    titleLine1: 'Start with a product list,',
    titleLine2: 'and begin the next collaboration',
    leadLine1: 'Companies in the food, beverage and biopharmaceutical sectors are welcome to get in touch;',
    leadLine2: 'please state your company, target category and intended use in your message;',
    leadLine3: 'we will provide product lists and specification documents for your direction.',
    ctaEmail: 'Request product documentation by email',
    ctaPlatform: 'Explore the RMFOOD platform',
    companyName: 'Rhein (Xiamen) Molekül Biotech Co., Ltd.',
    companyNameEn: 'RHEIN (XIAMEN) MOLEKÜL BIOTECH CO., LTD.',
    addressLabel: 'Address',
    phoneLabel: 'Phone',
    mobileLabel: 'Mobile',
    emailLabel: 'Email',
    addressValue: 'Room 604, Entrepreneurship Building, No. 11-1 Torch East Road, Xiamen Torch High-Tech Zone Entrepreneurship Park',
    phoneValue: '0592-5565505',
    phoneAriaLabel: 'Phone: 0592-5565505',
    mobileValue: '+86 15060666902',
    mobileAriaLabel: 'Mobile: +86 15060666902',
    emailValue: 'lambert.chen@rmfood.cn',
    emailAriaLabel: 'Email: lambert.chen@rmfood.cn',
  },

  colophon: {
    note: 'Information note: the company information, images and qualification marks on this page are provided solely for company introduction purposes. The scope of certification, product specifications and other company information are subject to the official certificates, company documents and the latest available information.',
  },
};
