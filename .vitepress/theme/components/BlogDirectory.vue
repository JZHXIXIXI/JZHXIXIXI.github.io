<script setup lang="ts">
import { computed } from 'vue'
import generatedTree from '../../data/blog-tree.json'

type BlogNote = {
  title?: string
  url?: string
  sourcePath?: string
  summary?: string
  updated?: string
}

type BlogNode = {
  path?: string
  title?: string
  url?: string
  directories?: BlogNode[]
  notes?: BlogNote[]
}

type BlogTreeData = {
  routeBase?: string
  tree?: BlogNode | BlogNode[]
}

const props = defineProps<{ path?: string }>()
const data = generatedTree as BlogTreeData
const root = computed(() => {
  const tree = data.tree
  if (!tree) return { path: '', title: '博客', url: '/blog/', directories: [], notes: [] } satisfies BlogNode
  if (Array.isArray(tree)) return { path: '', title: '博客', url: '/blog/', directories: tree, notes: [] } satisfies BlogNode
  if (!props.path || props.path === tree.path || props.path === '') return tree
  return findNode(tree, props.path) || tree
})

function findNode(node: BlogNode, target: string): BlogNode | undefined {
  if (node.path === target) return node
  for (const child of node.directories || []) {
    const result = findNode(child, target)
    if (result) return result
  }
  return undefined
}

function noteLabel(note: BlogNote) {
  return note.title || note.sourcePath?.split(/[\\/]/).pop()?.replace(/\.md$/i, '') || '未命名文章'
}

function dateLabel(value?: string) {
  if (!value) return ''
  return value.slice(0, 10)
}
</script>

<template>
  <section class="blog-directory" aria-label="博客目录">
    <header class="blog-directory__header">
      <h2>目录</h2>
      <span v-if="(root.directories?.length || 0) + (root.notes?.length || 0)" class="blog-directory__count">
        {{ (root.directories?.length || 0) + (root.notes?.length || 0) }} 项
      </span>
    </header>

    <ul v-if="root.directories?.length" class="blog-directory__folders">
      <li v-for="directory in root.directories" :key="directory.path || directory.url">
        <a :href="directory.url">{{ directory.title || directory.path }}</a>
      </li>
    </ul>

    <ul v-if="root.notes?.length" class="blog-directory__notes">
      <li v-for="note in root.notes" :key="note.url || note.sourcePath">
        <a :href="note.url">{{ noteLabel(note) }}</a>
        <time v-if="note.updated" :datetime="note.updated">{{ dateLabel(note.updated) }}</time>
        <p v-if="note.summary">{{ note.summary }}</p>
      </li>
    </ul>

    <p v-if="!root.directories?.length && !root.notes?.length" class="blog-directory__empty">暂无已发布文章</p>
  </section>
</template>

<style scoped>
.blog-directory {
  margin: 1.5rem 0;
}

.blog-directory__header {
  display: flex;
  align-items: baseline;
  gap: .75rem;
  border-bottom: 1px solid var(--vp-c-divider);
  margin-bottom: .75rem;
}

.blog-directory__header h2 {
  border: 0;
  margin: 0;
  padding-bottom: .55rem;
}

.blog-directory__count,
.blog-directory time {
  color: var(--vp-c-text-2);
  font-size: .86rem;
}

.blog-directory ul {
  list-style: none;
  margin: 0;
  padding: 0;
}

.blog-directory li {
  border-bottom: 1px solid var(--vp-c-divider);
  padding: .7rem 0;
}

.blog-directory__notes li {
  display: grid;
  gap: .25rem .75rem;
  grid-template-columns: minmax(0, 1fr) auto;
}

.blog-directory__notes p {
  color: var(--vp-c-text-2);
  grid-column: 1 / -1;
  margin: 0;
  overflow-wrap: anywhere;
}

.blog-directory__empty {
  color: var(--vp-c-text-2);
}
</style>
