import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import matter from 'gray-matter'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifestPath = 'ai/security/.sync-manifest.json'
const dataPath = '.vitepress/data/security-notes.json'
const articleDir = 'ai/security/papers'
const assetDir = 'ai/security/assets'
const posix = value => value.split(path.sep).join('/')
const json = value => `${JSON.stringify(value, null, 2)}\n`
const text = value => value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '')
const exists = async target => fs.access(target).then(() => true, () => false)
const slugify = value => String(value).normalize('NFKC').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
const plain = value => String(value).replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`#]/g, '').trim()
const relativeInside = (root, target) => {
  const relative = path.relative(root, target)
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}

function ensureInside(root, target, label) {
  if (!relativeInside(root, target)) throw new Error(`${label} 超出允许目录：${target}`)
}

async function walk(root) {
  const files = []
  async function visit(folder) {
    for (const entry of (await fs.readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      if (entry.name.startsWith('.')) continue
      const target = path.join(folder, entry.name)
      if (entry.isSymbolicLink()) throw new Error(`笔记目录不能包含符号链接：${target}`)
      if (entry.isDirectory()) await visit(target)
      else files.push(target)
    }
  }
  await visit(root)
  return files
}

function isArticle(relative) {
  const parts = relative.split('/')
  return /\.md$/i.test(relative) && !parts.slice(0, -1).some(part => /^(images?|assets?|attachments?)$/i.test(part) || /\.assets$/i.test(part))
}

function summaryOf(body) {
  const oneLine = body.match(/\*\*一句话理解[：:]\*\*\s*(.+)/)?.[1]
  if (oneLine) return plain(oneLine).slice(0, 240)
  return plain(body.split('\n').find(line => line.trim() && !/^(?:#|>|!|\||```|~~~|[-*] )/.test(line)) || '').slice(0, 240)
}

function metadataOf(data, body, relative) {
  const id = text(data.document_id || data.arxiv_id || relative.replace(/\.md$/i, ''))
  const slug = slugify(id)
  if (!slug) throw new Error(`无法生成文章地址：${relative}`)
  const heading = body.match(/^#\s+(.+)$/m)?.[1]
  const subtitle = body.match(/^#\s+.+\n+([^#\n][^\n]*)/m)?.[1]
  const plainSubtitle = subtitle && subtitle.length < 160 && !/^[\[>!*`<|$]/.test(subtitle) ? subtitle : ''
  return {
    id, slug, title: text(data.title || heading || path.basename(relative, '.md')),
    subtitle: text(data.subtitle || plainSubtitle || (heading !== data.title && /\p{Script=Han}/u.test(heading || '') ? heading : '')), summary: text(data.summary || data.description || summaryOf(body)),
    tags: Array.isArray(data.tags) ? data.tags.map(text) : text(data.tags).split(/[,，]/).map(tag => tag.trim()).filter(Boolean),
    created: text(data.created), updated: text(data.updated || data.created), published: text(data.published),
    venue: text(data.venue), sourceUrl: text(data.source_url), arxivId: text(data.arxiv_id),
    documentType: text(data.document_type), readingMinutes: Math.max(1, Math.ceil(body.length / 800)),
    url: `/ai/security/papers/${slug}`
  }
}

function splitTarget(raw) {
  const value = raw.trim().replace(/^<|>$/g, '')
  const index = value.indexOf('#')
  let target
  let anchor
  try {
    target = decodeURIComponent(index < 0 ? value : value.slice(0, index))
    anchor = index < 0 ? '' : decodeURIComponent(value.slice(index + 1))
  } catch { throw new Error(`链接含无效 URL 编码：${raw}`) }
  return { target, anchor }
}

function headingAnchor(anchor) {
  if (!anchor) return ''
  if (anchor.startsWith('^')) throw new Error(`暂不支持 Obsidian 块引用 #${anchor}，请改为章节链接。`)
  // Keep this aligned with VitePress's heading slug algorithm.
  return `#${anchor.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u0000-\u001f]/g, '')
    .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g, '-').replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '').replace(/^(\d)/, '_$1').toLowerCase()}`
}

function protectInlineCode(line) {
  const values = []
  return {
    line: line.replace(/(`+)([^`]|(?!\1)`)*?\1/g, match => `\u0000CODE${values.push(match) - 1}\u0000`),
    restore: value => value.replace(/\u0000CODE(\d+)\u0000/g, (_, index) => values[Number(index)])
  }
}

// Read destinations with balanced parentheses, including titles and <space-containing paths>.
function markdownReferences(line) {
  const refs = []
  const opening = /(!?)\[/g
  for (let match; (match = opening.exec(line));) {
    let endLabel = match.index + match[0].length
    let depth = 1
    for (; endLabel < line.length; endLabel++) {
      if (line[endLabel] === '\\') { endLabel++; continue }
      if (line[endLabel] === '[') depth++
      if (line[endLabel] === ']' && --depth === 0) break
    }
    if (depth || line[endLabel + 1] !== '(') continue
    const startDest = endLabel + 2
    let endDest = startDest
    let parentheses = 1
    let angle = false
    for (; endDest < line.length; endDest++) {
      const char = line[endDest]
      if (char === '\\' && !/[A-Za-z]:/.test(line.slice(startDest, startDest + 2))) { endDest++; continue }
      if (char === '<') angle = true
      if (char === '>') angle = false
      if (!angle && char === '(') parentheses++
      if (!angle && char === ')' && --parentheses === 0) break
    }
    if (parentheses) continue
    const destination = line.slice(startDest, endDest)
    const parts = destination.match(/^(<[^>]+>|.+?)(\s+["'][\s\S]*["'])?$/)
    if (!parts) continue
    refs.push({ start: match.index, end: endDest + 1, image: Boolean(match[1]), label: line.slice(match.index + match[0].length, endLabel), destination: parts[1], title: parts[2] || '' })
    opening.lastIndex = endDest + 1
  }
  return refs
}

async function transformNote(note, allNotes, sourceDir, outputs) {
  const managedAssets = new Map()
  const sourceUrl = /^https?:\/\//i.test(note.meta.sourceUrl) ? note.meta.sourceUrl : ''
  const publicSource = sourceUrl ? `[论文原文](${sourceUrl})` : '本地资料（未提供公开链接）'
  const localPath = value => /^(?:[a-z]:[\\/]|\\\\|file:\/\/)/i.test(value)

  async function resolveReference(raw, image, wiki = false) {
    raw = raw.trim().replace(/^<|>$/g, '')
    raw = raw.trim().replace(/^<|>$/g, '')
    if (localPath(raw)) {
      if (image) throw new Error(`${note.relative}：图片使用本机绝对路径，请改为笔记目录内的相对路径：${raw}`)
      return { replacement: publicSource }
    }
    if (/^(?:https?:|mailto:|tel:|data:)/i.test(raw)) return { href: raw }
    if (/^[a-z][a-z\d+.-]*:/i.test(raw)) throw new Error(`${note.relative}：网页无法访问此协议：${raw}`)
    const { target, anchor } = splitTarget(raw)
    if (!target) return { href: headingAnchor(anchor) || '#' }
    if (target.startsWith('/ai/') || target.startsWith('/ctf/') || target.startsWith('/embed/')) return { href: raw }
    if (target.startsWith('/')) throw new Error(`${note.relative}：请使用笔记目录内的相对资源路径：${raw}`)
    const resolved = path.resolve(path.dirname(note.source), target.replace(/\\/g, '/'))
    ensureInside(sourceDir, resolved, `${note.relative} 的引用`)
    const extension = path.extname(target).toLowerCase()
    if (extension === '.md' || (wiki && !extension)) {
      const candidate = extension ? resolved : `${resolved}.md`
      let matches = allNotes.filter(item => item.source === candidate)
      if (!matches.length && wiki && !target.includes('/') && !target.includes('\\')) {
        matches = allNotes.filter(item => path.basename(item.relative, '.md') === target || item.meta.title === target)
      }
      if (matches.length !== 1) throw new Error(`${note.relative}：笔记链接${matches.length ? '有重名' : '不存在'}：${raw}`)
      if (!matches[0].published) throw new Error(`${note.relative}：引用了未发布的草稿：${raw}`)
      if (image) throw new Error(`${note.relative}：暂不支持嵌入整篇笔记 ![[${raw}]]，请改成普通笔记链接。`)
      return { href: `${matches[0].meta.url}${headingAnchor(anchor)}` }
    }
    if (!(await exists(resolved))) throw new Error(`${note.relative}：找不到${image ? '图片' : '附件'}：${raw}`)
    const actual = await fs.realpath(resolved)
    ensureInside(sourceDir, actual, `${note.relative} 的资源`)
    if (!(await fs.stat(actual)).isFile()) throw new Error(`${note.relative}：引用的资源不是文件：${raw}`)
    const sourceRelative = posix(path.relative(sourceDir, resolved))
    const destination = `${assetDir}/${note.meta.slug}/${sourceRelative}`
    managedAssets.set(destination, await fs.readFile(actual))
    return { href: `../assets/${encodeURI(note.meta.slug)}/${sourceRelative.split('/').map(encodeURIComponent).join('/')}${anchor ? `#${anchor}` : ''}` }
  }

  let fence = ''
  let mathBlock = false
  const lines = []
  for (const original of note.body.split('\n')) {
    const fenceMatch = original.match(/^\s*(`{3,}|~{3,})/)
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1]
      else if (fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length) fence = ''
      lines.push(original)
      continue
    }
    if (fence) { lines.push(original); continue }
    if (/^\s*\$\$\s*$/.test(original)) mathBlock = !mathBlock
    if (mathBlock || /^\s*\$\$\s*$/.test(original)) { lines.push(original); continue }
    const provenance = /(?:本地|来源|路径|文件|PDF|资料)/i.test(original)
    let line = provenance ? original.replace(/`(?:[A-Za-z]:[\\/][^`]+|\\\\[^`]+|file:\/\/[^`]+)`/g, publicSource) : original
    line = line.replace(/^>\s*\[!(NOTE|INFO|TIP|HINT|IMPORTANT|WARNING|CAUTION|DANGER|ERROR|SUCCESS|QUESTION|QUOTE|ABSTRACT|SUMMARY|TODO|FAILURE|BUG|EXAMPLE)\][+-]?\s*(.*)$/i,
      (_, kind, title) => `> **${title || ({ NOTE: '笔记', INFO: '信息', TIP: '提示', WARNING: '注意', DANGER: '警告', SUMMARY: '摘要' }[kind.toUpperCase()] || kind)}**`)
    const protectedCode = protectInlineCode(line)
    line = protectedCode.line
    const wikiPattern = /(!?)\[\[([^\]\n]+)\]\]/g
    let wikiMatch
    const wikiRefs = []
    while ((wikiMatch = wikiPattern.exec(line))) wikiRefs.push(wikiMatch)
    for (const match of wikiRefs.reverse()) {
      const [target, alias] = match[2].split('|')
      const image = Boolean(match[1])
      const resolved = await resolveReference(target, image, true)
      const label = image ? path.basename(target) : (alias || target.split('#')[0] || target.split('#')[1])
      const replacement = resolved.replacement || `${image ? '!' : ''}[${label}](<${resolved.href}>)`
      line = line.slice(0, match.index) + replacement + line.slice(match.index + match[0].length)
    }
    // Wiki references above already point into the generated site; do not resolve those twice.
    for (const ref of markdownReferences(line).reverse()) {
      if (/^<?(?:\.\.\/assets\/|\/ai\/security\/papers\/)/.test(ref.destination)) continue
      const resolved = await resolveReference(ref.destination, ref.image)
      const replacement = resolved.replacement || `${ref.image ? '!' : ''}[${ref.label}](<${resolved.href}>${ref.title})`
      line = line.slice(0, ref.start) + replacement + line.slice(ref.end)
    }
    if (provenance) line = line.replace(/\b[A-Za-z]:\\[^\s`<>]+/g, '本地资料路径（网页请参阅论文原文）')
    // Markdown remains readable if a note contains Vue interpolation or HTML-like generic types.
    line = line.replace(/\{\{/g, '&#123;&#123;').replace(/<(?!https?:\/\/|mailto:|[^<>\s]+@[^<>\s]+>|[^<>]*>\))/g, '&lt;')
    lines.push(protectedCode.restore(line))
  }

  let body = lines.join('\n')
  if (note.meta.subtitle) {
    body = body.split('\n').filter(line => line.trim() !== note.meta.subtitle).join('\n')
  }
  if (/^#\s+.+$/m.test(body)) body = body.replace(/(^#\s+.+$)/m, '$1\n\n<ResearchNoteMeta />')
  else body = `# ${note.meta.title}\n\n<ResearchNoteMeta />\n\n${body}`
  const removeLocalPaths = value => {
    if (typeof value === 'string' && /^(?:[a-z]:[\\/]|\\\\|file:\/\/)/i.test(value)) return undefined
    if (Array.isArray(value)) return value.map(removeLocalPaths).filter(item => item !== undefined)
    if (value && typeof value === 'object' && !(value instanceof Date)) return Object.fromEntries(Object.entries(value)
      .map(([key, item]) => [key, removeLocalPaths(item)]).filter(([, item]) => item !== undefined))
    return value
  }
  const data = { ...removeLocalPaths(note.data), researchNote: note.meta, outline: [2, 3] }
  outputs.set(`${articleDir}/${note.meta.slug}.md`, Buffer.from(matter.stringify(body.trim() + '\n', data)))
  for (const [target, bytes] of managedAssets) outputs.set(target, bytes)
}

function allowedManagedFile(relative) {
  return typeof relative === 'string' && !relative.includes('\\') && !relative.split('/').includes('..') &&
    (relative === dataPath || relative.startsWith(`${articleDir}/`) || relative.startsWith(`${assetDir}/`))
}

export async function syncResearch(options = {}) {
  const rootDir = path.resolve(options.rootDir || projectRoot)
  const config = JSON.parse(await fs.readFile(path.join(projectRoot, 'scripts/research.config.json'), 'utf8'))
  const sourceDir = await fs.realpath(path.resolve(options.sourceDir || process.env.RESEARCH_NOTES_SOURCE || config.sourceDir))
  if (relativeInside(sourceDir, rootDir) || relativeInside(rootDir, sourceDir)) throw new Error('笔记源目录和网页目录必须相互独立，避免改写原始笔记。')
  const allNotes = []
  for (const source of await walk(sourceDir)) {
    const relative = posix(path.relative(sourceDir, source))
    if (!isArticle(relative)) continue
    const original = await fs.readFile(source, 'utf8')
    const parsed = matter(original)
    const body = parsed.content.replace(/\r\n/g, '\n')
    const published = parsed.data.draft !== true && parsed.data.publish !== false
    allNotes.push({ source, relative, data: parsed.data, body, published, meta: metadataOf(parsed.data, body, relative) })
  }
  const active = allNotes.filter(note => note.published)
  const seen = new Map()
  for (const note of active) {
    if (seen.has(note.meta.slug)) throw new Error(`重复的论文标识或文章地址：${note.relative} 与 ${seen.get(note.meta.slug)}`)
    seen.set(note.meta.slug, note.relative)
  }
  const outputs = new Map()
  for (const note of active) await transformNote(note, allNotes, sourceDir, outputs)
  const notes = active.map(note => note.meta).sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title, 'zh-CN'))
  outputs.set(dataPath, Buffer.from(json({ notes })))
  let previous = []
  const manifestFile = path.join(rootDir, manifestPath)
  if (await exists(manifestFile)) {
    const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))
    if (manifest.version !== 1 || !Array.isArray(manifest.files) || !manifest.files.every(allowedManagedFile)) throw new Error('同步清单格式无效，请检查 ai/security/.sync-manifest.json。')
    previous = manifest.files
  }
  const managed = [...outputs.keys()].sort()
  const removedPaths = previous.filter(relative => !outputs.has(relative)).sort()
  outputs.set(manifestPath, Buffer.from(json({ version: 1, files: managed })))
  const changedPaths = []
  // Resolve every output before touching disk. An unexpected symlink must never redirect writes.
  for (const relative of [...outputs.keys(), ...removedPaths]) {
    const target = path.resolve(rootDir, relative)
    ensureInside(rootDir, target, '同步目标')
    let current = rootDir
    for (const segment of relative.split('/')) {
      current = path.join(current, segment)
      if (await exists(current)) {
        if ((await fs.lstat(current)).isSymbolicLink()) throw new Error(`同步目标不能是符号链接：${current}`)
      }
    }
    if (outputs.has(relative) && !previous.includes(relative) && relative !== manifestPath && await exists(target)) {
      const old = await fs.readFile(target)
      if (!old.equals(outputs.get(relative))) throw new Error(`目标已有非同步器管理的文件，未覆盖：${relative}`)
    }
  }
  for (const [relative, bytes] of [...outputs].filter(([relative]) => relative !== manifestPath)) {
    const target = path.join(rootDir, relative)
    if (await exists(target) && (await fs.readFile(target)).equals(bytes)) continue
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, bytes)
    changedPaths.push(relative)
  }
  for (const relative of removedPaths) {
    const target = path.join(rootDir, relative)
    if (await exists(target)) { await fs.unlink(target); changedPaths.push(relative) }
  }
  if (!(await exists(manifestFile)) || !(await fs.readFile(manifestFile)).equals(outputs.get(manifestPath))) {
    await fs.mkdir(path.dirname(manifestFile), { recursive: true })
    await fs.writeFile(manifestFile, outputs.get(manifestPath))
    changedPaths.push(manifestPath)
  }
  return { notes, generatedPaths: [...outputs.keys()].sort(), removedPaths, changedPaths: changedPaths.sort() }
}

async function main() {
  const args = process.argv.slice(2)
  const options = {}
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--source' || args[index] === '--root') {
      const key = args[index] === '--source' ? 'sourceDir' : 'rootDir'
      if (!args[index + 1] || args[index + 1].startsWith('--')) throw new Error(`${args[index]} 缺少路径。`)
      options[key] = args[++index]
    } else if (args[index] === '--help') {
      console.log('用法：node scripts/sync-research.mjs [--source 笔记目录] [--root 网站目录]\n也可以设置 RESEARCH_NOTES_SOURCE，或编辑 scripts/research.config.json。')
      return
    } else throw new Error(`未知参数：${args[index]}`)
  }
  const result = await syncResearch(options)
  console.log(`已同步 ${result.notes.length} 篇研究笔记，${result.changedPaths.length} 个文件更新，${result.removedPaths.length} 个过期文件移除。`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(`同步失败：${error.message}`); process.exitCode = 1 })
}
