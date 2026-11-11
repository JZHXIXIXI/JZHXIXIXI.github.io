<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'

const { frontmatter } = useData()
const note = computed(() => frontmatter.value.researchNote)
const sourceUrl = computed(() => /^https?:\/\//i.test(note.value?.sourceUrl || '') ? note.value.sourceUrl : '')
const formatDate = (value: string) => value?.slice(0, 10)
</script>

<template>
  <aside v-if="note" class="research-note-meta" aria-label="论文信息">
    <p v-if="note.subtitle && note.subtitle !== note.title" class="note-subtitle">{{ note.subtitle }}</p>
    <div class="note-facts">
      <span v-if="note.venue" class="note-venue">{{ note.venue }}</span>
      <span v-if="note.published">论文发表于 <time :datetime="note.published">{{ formatDate(note.published) }}</time></span>
      <span v-if="note.updated || note.created">笔记更新 <time :datetime="note.updated || note.created">{{ formatDate(note.updated || note.created) }}</time></span>
      <span v-if="note.readingMinutes">约 {{ note.readingMinutes }} 分钟阅读</span>
    </div>
    <div class="note-links">
      <a v-if="sourceUrl" :href="sourceUrl" target="_blank" rel="noopener noreferrer">阅读论文原文 <span aria-hidden="true">↗</span></a>
      <a :href="withBase('/ai/security/')">全部智能体安全笔记 <span aria-hidden="true">→</span></a>
    </div>
    <div v-if="note.tags?.length" class="note-tags"><span v-for="tag in note.tags.filter((tag: string) => tag !== '论文笔记')" :key="tag">{{ tag }}</span></div>
    <p class="note-reading-hint">文中图片可点按放大查看。</p>
  </aside>
</template>

<style scoped>
.research-note-meta { margin: 22px 0 32px; padding: 20px 22px; border: 1px solid var(--vp-c-divider); border-left: 3px solid var(--vp-c-brand-1); border-radius: 0 10px 10px 0; background: var(--vp-c-bg-soft); }
.note-subtitle { margin: 0 0 14px; color: var(--vp-c-text-2); font-size: 16px; font-weight: 500; line-height: 1.7; }
.note-facts { display: flex; flex-wrap: wrap; gap: 5px 16px; color: var(--vp-c-text-3); font-size: 12px; line-height: 1.8; }
.note-venue { color: var(--vp-c-text-2); font-weight: 600; }
.note-links { display: flex; flex-wrap: wrap; gap: 8px 22px; margin-top: 14px; font-size: 13px; }
.note-links a { color: var(--vp-c-brand-1); text-decoration: none; }
.note-links a:hover { text-decoration: underline; }
.note-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 15px; }
.note-tags span { padding: 1px 7px; border: 1px solid var(--vp-c-divider); border-radius: 4px; color: var(--vp-c-text-2); font-size: 11px; line-height: 1.8; }
.note-reading-hint { margin: 12px 0 0; color: var(--vp-c-text-3); font-size: 11px; line-height: 1.7; }
@media (max-width: 640px) {
  .research-note-meta { padding: 16px; }
  .note-subtitle { font-size: 14px; }
}
</style>
