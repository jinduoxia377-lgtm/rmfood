/**
 * Deutsches Sprachpaket
 * Modulare Dateien (ai/common/nav/pages/*) werden in den translation-Namespace gemerged
 */
import { deepMerge } from '../utils'
import ai from './ai'
import common from './common'
import nav from './nav'
import dashboard from './pages/dashboard'
import formula from './pages/formula'
import batch from './pages/batch'
import experiment from './pages/experiment'
import stability from './pages/stability'
import document from './pages/document'
import doe from './pages/doe'
import compliance from './pages/compliance'
import labelCheck from './pages/labelCheck'
import ingredient from './pages/ingredient'
import label from './pages/label'
import agent from './pages/agent'
import peptide from './pages/peptide'
import academic from './pages/academic'
import workflow from './pages/workflow'
import regulations from './pages/regulations'
import internationalRegulation from './pages/internationalRegulation'
import terminology from './pages/terminology'
import database from './pages/database'
import analytics from './pages/analytics'
import integrations from './pages/integrations'
import notification from './pages/notification'
import auditLog from './pages/auditLog'
import organizations from './pages/organizations'
import userManagement from './pages/userManagement'
import settings from './pages/settings'
import whitelist from './pages/whitelist'
import landing from './pages/landing'
import experimentForm from './pages/experimentForm'
import experimentCalendar from './pages/experimentCalendar'
import experimentShare from './pages/experimentShare'
import experimentDetail from './pages/experimentDetail'
import home from './pages/home'
import about from './pages/about'
import auth from './pages/auth'
import peptideCatalog from './pages/peptideCatalog'
import herbCatalog from './pages/herbCatalog'
import collaborationInquiries from './pages/collaborationInquiries'
import news from './pages/news'
import newsAdmin from './pages/newsAdmin'
import notFound from './pages/notFound'
import platform from './pages/platform'
import products from './pages/products'
import quality from './pages/quality'
import partners from './pages/partners'
import contact from './pages/contact'
// Seitentitel (document.title) — Geschwister-Namespace zu pages.*, nicht verschachtelt.
import titles from './titles'

export default {
  translation: deepMerge(
    { ai },
    common,
    nav,
    titles,
    { pages: deepMerge({}, dashboard, formula, batch, experiment, stability, document, doe, compliance, labelCheck, ingredient, label, agent, peptide, academic, workflow, regulations, internationalRegulation, terminology, database, analytics, integrations, notification, auditLog, organizations, userManagement, settings, whitelist, experimentForm, experimentCalendar, experimentShare, experimentDetail, landing, home, about, auth, peptideCatalog, herbCatalog, collaborationInquiries, news, newsAdmin, notFound, platform, products, quality, partners, contact) },
  ),
}
