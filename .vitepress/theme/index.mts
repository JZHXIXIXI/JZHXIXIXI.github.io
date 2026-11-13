import DefaultTheme from 'vitepress/theme'
import { h } from 'vue'
import ResearchCatalog from './components/ResearchCatalog.vue'
import ResearchNoteMeta from './components/ResearchNoteMeta.vue'
import ResearchImageViewer from './components/ResearchImageViewer.vue'
import BlogDirectory from './components/BlogDirectory.vue'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, {
    'layout-bottom': () => h(ResearchImageViewer)
  }),
  enhanceApp({ app }) {
    app.component('ResearchCatalog', ResearchCatalog)
    app.component('ResearchNoteMeta', ResearchNoteMeta)
    app.component('BlogDirectory', BlogDirectory)
  }
}
