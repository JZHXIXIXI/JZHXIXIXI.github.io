<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'
import catalog from '../../data/security-notes.json'

type ResearchNote = {
  id: string
  title: string
  subtitle?: string
  summary?: string
  tags?: string[]
  updated?: string
  created?: string
  published?: string
  venue?: string
  arxivId?: string
  readingMinutes?: number
  url: string
}

const notes = catalog.notes as ResearchNote[]
const query = ref('')
const selectedTag = ref('')
const sortBy = ref('updated')
const tags = computed(() => [...new Set(notes.flatMap(note => note.tags || []))]
  .filter(tag => tag !== '论文笔记' && tag !== '智能体安全')
  .sort((a, b) => a.localeCompare(b, 'zh-CN')))
const latestUpdate = computed(() => notes.map(note => note.updated || note.created || '')
  .sort().at(-1) || '')
const visibleNotes = computed(() => {
  const term = query.value.trim().toLocaleLowerCase()
  return notes.filter(note => {
    const text = [note.id, note.arxivId, note.title, note.subtitle, note.summary, note.venue, ...(note.tags || [])]
      .filter(Boolean).join(' ').toLocaleLowerCase()
    return (!term || text.includes(term)) && (!selectedTag.value || note.tags?.includes(selectedTag.value))
  }).sort((a, b) => {
    const first = sortBy.value === 'published' ? a.published : a.updated || a.created
    const second = sortBy.value === 'published' ? b.published : b.updated || b.created
    return (second || '').localeCompare(first || '') || a.title.localeCompare(b.title, 'zh-CN')
  })
})
const hasFilters = computed(() => Boolean(query.value || selectedTag.value))

function resetFilters() {
  query.value = ''
  selectedTag.value = ''
}

function displayDate(value?: string) {
  return value ? value.slice(0, 10) : ''
}
</script>

<template>
  <div class="research-catalog">
    <header class="research-intro">
      <p class="research-eyebrow">RESEARCH NOTES</p>
      <h1>智能体安全</h1>
      <p class="research-lead">从一篇论文开始，理解智能体的攻击面、信任边界与防御方法。</p>
      <div class="collection-meta">
        <span><strong>{{ notes.length }}</strong> 篇论文笔记</span>
        <span v-if="latestUpdate">最近更新 <time :datetime="latestUpdate">{{ displayDate(latestUpdate) }}</time></span>
      </div>
    </header>

    <section class="catalog-browser" aria-label="查找论文笔记">
      <div class="catalog-toolbar">
        <div class="catalog-search" role="search">
          <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg>
          <label class="sr-only" for="research-query">搜索论文标题、标签或摘要</label>
          <input id="research-query" v-model="query" type="search" placeholder="搜索标题、标签或摘要…" autocomplete="off" />
        </div>
        <div class="catalog-sort">
          <label class="sr-only" for="research-sort">论文排序</label>
          <select id="research-sort" v-model="sortBy">
            <option value="updated">最近更新</option>
            <option value="published">论文时间</option>
          </select>
        </div>
      </div>

      <div v-if="tags.length" class="catalog-tags" aria-label="按主题筛选">
        <button type="button" :aria-pressed="selectedTag === ''" @click="selectedTag = ''">全部</button>
        <button v-for="tag in tags" :key="tag" type="button" :aria-pressed="selectedTag === tag" @click="selectedTag = selectedTag === tag ? '' : tag">{{ tag }}</button>
      </div>

      <div class="catalog-results-meta">
        <p role="status" aria-live="polite">{{ hasFilters ? `找到 ${visibleNotes.length} 篇笔记` : '全部论文' }}</p>
        <button v-if="hasFilters" type="button" class="clear-filters" @click="resetFilters">清空筛选</button>
      </div>

      <div v-if="visibleNotes.length" class="research-list">
        <article v-for="note in visibleNotes" :key="note.id" class="research-card">
          <div v-if="note.venue || note.published" class="paper-origin">
            <span v-if="note.venue">{{ note.venue }}</span>
            <time v-if="note.published" :datetime="note.published">{{ displayDate(note.published) }}</time>
          </div>
          <h2><a :href="withBase(note.url)">{{ note.subtitle || note.title }}<span aria-hidden="true" class="card-arrow">↗</span></a></h2>
          <p v-if="note.subtitle && note.subtitle !== note.title" class="paper-title">{{ note.title }}</p>
          <p v-if="note.summary" class="paper-summary">{{ note.summary }}</p>
          <div class="paper-tags"><span v-for="tag in (note.tags || []).filter(tag => tag !== '论文笔记' && tag !== '智能体安全')" :key="tag">{{ tag }}</span></div>
          <footer class="paper-footer">
            <span v-if="note.updated || note.created">更新于 <time :datetime="note.updated || note.created">{{ displayDate(note.updated || note.created) }}</time></span>
            <span v-if="note.readingMinutes">约 {{ note.readingMinutes }} 分钟阅读</span>
          </footer>
        </article>
      </div>

      <div v-else class="catalog-empty">
        <p>{{ notes.length ? '暂时没有匹配的笔记' : '第一篇笔记正在路上' }}</p>
        <span>{{ notes.length ? '换一个关键词，或选择其他主题试试。' : '这里会陆续整理智能体安全方向的论文阅读。' }}</span>
        <button v-if="hasFilters" type="button" @click="resetFilters">查看全部笔记</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.research-catalog { padding: 8px 0 24px; }
.research-intro { padding-bottom: 32px; border-bottom: 1px solid var(--vp-c-divider); }
.research-eyebrow { margin: 0 0 16px; color: var(--vp-c-brand-1); font-size: 12px; font-weight: 700; letter-spacing: .15em; }
.research-intro h1 { margin: 0; font-size: clamp(32px, 5vw, 44px); line-height: 1.25; letter-spacing: -.03em; }
.research-lead { margin: 18px 0 24px; max-width: 520px; color: var(--vp-c-text-2); line-height: 1.85; }
.collection-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 24px; color: var(--vp-c-text-2); font-size: 13px; }
.collection-meta strong { color: var(--vp-c-text-1); font-size: 17px; margin-right: 3px; }
.catalog-browser { margin-top: 28px; }
.catalog-toolbar { display: flex; gap: 12px; }
.catalog-search { display: flex; flex: 1; min-width: 0; align-items: center; gap: 10px; border: 1px solid var(--vp-c-divider); border-radius: 10px; padding: 0 14px; background: var(--vp-c-bg-soft); }
.catalog-search:focus-within { border-color: var(--vp-c-brand-1); box-shadow: 0 0 0 2px var(--vp-c-brand-soft); }
.catalog-search svg { width: 19px; height: 19px; flex: none; fill: none; stroke: var(--vp-c-text-3); stroke-width: 1.7; }
.catalog-search input { min-width: 0; width: 100%; height: 44px; background: transparent; color: var(--vp-c-text-1); outline: none; font: inherit; font-size: 14px; }
.catalog-search input::placeholder { color: var(--vp-c-text-3); }
.catalog-sort select { height: 46px; padding: 0 12px; border: 1px solid var(--vp-c-divider); border-radius: 10px; background: var(--vp-c-bg); color: var(--vp-c-text-2); font-size: 13px; cursor: pointer; }
.catalog-tags { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.catalog-tags button { border: 1px solid transparent; border-radius: 6px; padding: 4px 10px; color: var(--vp-c-text-2); font-size: 12px; line-height: 1.65; cursor: pointer; transition: background .2s, color .2s; }
.catalog-tags button:hover { background: var(--vp-c-bg-soft); }
.catalog-tags button[aria-pressed="true"] { background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1); border-color: var(--vp-c-brand-soft); }
.catalog-results-meta { display: flex; align-items: center; justify-content: space-between; min-height: 52px; margin: 14px 0 0; color: var(--vp-c-text-3); font-size: 12px; }
.catalog-results-meta p { margin: 0; }
.clear-filters { color: var(--vp-c-brand-1); cursor: pointer; }
.research-list { display: grid; gap: 16px; }
.research-card { position: relative; padding: 26px 28px 20px; border: 1px solid var(--vp-c-divider); border-radius: 14px; background: var(--vp-c-bg); transition: border-color .2s, box-shadow .2s; }
.research-card:hover { border-color: var(--vp-c-brand-2); box-shadow: 0 4px 20px rgba(0, 0, 0, .035); }
.paper-origin { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 12px; color: var(--vp-c-text-3); font-size: 12px; }
.paper-origin span { color: var(--vp-c-brand-1); font-weight: 600; }
.research-card h2 { margin: 0; padding: 0; border: 0; font-size: 21px; line-height: 1.5; letter-spacing: -.02em; }
.research-card h2 a { display: flex; gap: 18px; justify-content: space-between; color: var(--vp-c-text-1); text-decoration: none; font-weight: 650; }
.research-card h2 a::after { position: absolute; inset: 0; content: ''; border-radius: 14px; }
.research-card h2 a:focus-visible { outline: none; }
.research-card:focus-within { outline: 2px solid var(--vp-c-brand-1); outline-offset: 3px; }
.card-arrow { flex: none; color: var(--vp-c-text-3); font-weight: 400; transition: color .2s; }
.research-card:hover .card-arrow { color: var(--vp-c-brand-1); }
.paper-title { margin: 7px 0 0; color: var(--vp-c-text-3); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.paper-summary { margin: 16px 0; color: var(--vp-c-text-2); font-size: 14px; line-height: 1.9; }
.paper-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.paper-tags span { padding: 2px 8px; border-radius: 4px; background: var(--vp-c-bg-soft); color: var(--vp-c-text-2); font-size: 11px; line-height: 1.8; }
.paper-footer { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-top: 22px; padding-top: 14px; border-top: 1px solid var(--vp-c-divider); color: var(--vp-c-text-3); font-size: 12px; }
.catalog-empty { display: flex; flex-direction: column; align-items: center; padding: 48px 16px; border: 1px dashed var(--vp-c-divider); border-radius: 14px; text-align: center; }
.catalog-empty p { margin: 0 0 8px; font-weight: 600; }
.catalog-empty span { color: var(--vp-c-text-3); font-size: 14px; }
.catalog-empty button { margin-top: 20px; color: var(--vp-c-brand-1); font-size: 13px; cursor: pointer; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
button:focus-visible, select:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 3px; }
@media (max-width: 640px) {
  .research-intro { padding-bottom: 24px; }
  .research-lead { font-size: 14px; }
  .catalog-toolbar { gap: 8px; }
  .catalog-search { padding: 0 10px; gap: 7px; }
  .catalog-search input { font-size: 13px; }
  .catalog-sort select { padding: 0 8px; font-size: 12px; }
  .research-card { padding: 20px 18px 16px; }
  .research-card h2 { font-size: 18px; }
  .paper-footer { gap: 6px 14px; font-size: 11px; }
}
</style>
