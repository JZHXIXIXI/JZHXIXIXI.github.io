import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import matter from 'gray-matter'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const defaultOutputRoot = 'blog'
const dataPath = '.vitepress/data/blog-tree.json'
const manifestPath = 'blog/.blog-manifest.json'
const configPath = path.join(projectRoot, 'scripts', 'blog.config.json')
const launcherName = '发布本目录.cmd'
const rootLauncherName = '发布整站.cmd'
const mediaDirectory = /^(?:images?|assets?|attachments?)$/i
const posix = value => value.split(path.sep).join('/')
const exists = target => fs.access(target).then(() => true, () => false)
const json = value => `${JSON.stringify(value, null, 2)}\n`
const text = value => value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '')
const publicSourceName = sourceRoot => path.basename(sourceRoot)

function inside(root, target) {
  const relative = path.relative(root, target)
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}

function absolutePath(value) {
  return path.isAbsolute(value) || /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\')
}

function ensureInside(root, target, label) {
  if (!inside(root, target)) throw new Error(`${label} 超出公开博客目录：${target}`)
}

function slugify(value) {
  return String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0000-\u001f]/g, '').replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g, '-')
    .replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '').replace(/^(\d)/, '_$1').toLowerCase()
}

function cleanPublicValue(value) {
  if (typeof value === 'string' && /^(?:[a-z]:[\\/]|\\\\|file:\/\/)/i.test(value)) return undefined
  if (Array.isArray(value)) return value.map(cleanPublicValue).filter(item => item !== undefined)
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cleanPublicValue(item)])
      .filter(([, item]) => item !== undefined))
  }
  return value
}

function summaryOf(body) {
  const line = body.match(/\*\*(?:一句话理解|摘要)[：:]\*\*\s*(.+)/)?.[1]
  if (line) return line.replace(/[*_`]/g, '').trim().slice(0, 240)
  return body.split('\n').map(line => line.trim()).find(line => line && !/^(?:#|>|!|\||```|~~~|[-*] )/.test(line))?.slice(0, 240) || ''
}

function parseTags(value) {
  if (Array.isArray(value)) return value.map(text)
  return text(value).split(/[,，]/).map(item => item.trim()).filter(Boolean)
}

function localPath(value) {
  return /^(?:[a-z]:[\\/]|\\\\|file:\/\/)/i.test(value)
}

function redactLocalPaths(value) {
  return value.replace(/(?:\b[a-z]:[\\/]|\\\\|file:\/\/)[^\s`<>()[\]{}]+/gi, '本地资料路径（网页无法访问）')
}

function splitLink(raw) {
  const value = raw.trim().replace(/^<|>$/g, '')
  const hash = value.indexOf('#')
  return { target: hash < 0 ? value : value.slice(0, hash), anchor: hash < 0 ? '' : value.slice(hash + 1) }
}

function headingAnchor(value) {
  if (!value) return ''
  if (value.startsWith('^')) throw new Error(`暂不支持块引用：#${value}`)
  return `#${slugify(value)}`
}

function isMarkdownArticle(relative) {
  const parts = relative.split('/')
  return /\.md$/i.test(relative) && path.basename(relative).toLowerCase() !== 'index.md' &&
    !parts.slice(0, -1).some(part => mediaDirectory.test(part) || /^\.assets$/i.test(part) || part.startsWith('.'))
}

async function walk(folder, root, directories = ['']) {
  const files = []
  const entries = await fs.readdir(folder, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))) {
    if (entry.name.startsWith('.')) continue
    const target = path.join(folder, entry.name)
    const stat = await fs.lstat(target)
    if (stat.isSymbolicLink()) throw new Error(`博客源目录不能包含符号链接：${target}`)
    const relative = posix(path.relative(root, target))
    if (entry.isDirectory()) {
      if (!mediaDirectory.test(entry.name)) {
        directories.push(relative)
        files.push(...await walk(target, root, directories))
      }
    } else files.push({ target, relative })
  }
  return folder === root ? { files, directories } : files
}

async function findBlogRoot(scopePath, sourceDir) {
  if (sourceDir) {
    const root = await fs.realpath(path.resolve(sourceDir))
    if (!(await fs.stat(root)).isDirectory() || !(await exists(path.join(root, '_blog.json')))) {
      throw new Error(`博客源目录必须是包含 _blog.json 的文件夹：${sourceDir}`)
    }
    return root
  }
  let current = await fs.realpath(path.resolve(scopePath))
  if (!(await fs.stat(current)).isDirectory()) current = path.dirname(current)
  while (true) {
    if (await exists(path.join(current, '_blog.json'))) return current
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  throw new Error(`找不到博客源根目录的 _blog.json：${scopePath}`)
}

async function readJson(target, fallback = {}) {
  if (!(await exists(target))) return fallback
  try { return JSON.parse(await fs.readFile(target, 'utf8')) } catch (error) { throw new Error(`JSON 文件无效：${target}（${error.message}）`) }
}

function folderConfig(folder, root, configs) {
  const relative = posix(path.relative(root, folder))
  return configs.get(relative) || {}
}

async function loadFolders(root, files) {
  const folders = new Map([['', { sourcePath: '', absolute: root, parentPath: null, name: '' }]])
  for (const item of files) {
    let current = path.dirname(item.target)
    while (inside(root, current)) {
      const relative = posix(path.relative(root, current))
      if (!folders.has(relative)) folders.set(relative, { sourcePath: relative, absolute: current, parentPath: posix(path.dirname(relative)) === '.' ? '' : posix(path.dirname(relative)), name: path.basename(current) })
      if (current === root) break
      current = path.dirname(current)
    }
  }
  const configs = new Map()
  for (const folder of folders.values()) configs.set(folder.sourcePath, await readJson(path.join(folder.absolute, '_folder.json'), {}))
  return { folders, configs }
}

function sourceScope(root, scope) {
  const relative = posix(path.relative(root, scope))
  return relative === '.' ? '' : relative
}

function normalizedRouteBase(value) {
  const routeBase = String(value || '/blog').replace(/^\/+|\/+$/g, '')
  const parts = routeBase.split('/')
  if (!routeBase || parts.some(part => !part || part === '.' || part === '..' || /[?#\\]/.test(part))) {
    throw new Error(`无效的博客 routeBase：${value}`)
  }
  return routeBase
}

function inScope(sourcePath, scopeRelative) {
  return !scopeRelative || sourcePath === scopeRelative || sourcePath.startsWith(`${scopeRelative}/`)
}

function ancestorOf(sourcePath, scopeRelative) {
  return !scopeRelative || scopeRelative === sourcePath || scopeRelative.startsWith(`${sourcePath}/`)
}

async function metadataForArticle(item, parsed, folderMeta, sourceRoot, routeBase) {
  const body = parsed.content.replace(/\r\n/g, '\n')
  const heading = body.match(/^#\s+(.+)$/m)?.[1]
  const sourcePath = item.relative
  const relativeFolder = posix(path.dirname(sourcePath)) === '.' ? '' : posix(path.dirname(sourcePath))
  const explicitSlug = parsed.data.slug || parsed.data.urlSlug
  const fileStem = path.basename(sourcePath).replace(/\.md$/i, '')
  const fileSlug = slugify(explicitSlug || fileStem)
  if (!fileSlug) throw new Error(`无法生成文章地址：${sourcePath}`)
  const folderSlug = folderMeta.slugPath
  const route = `${folderSlug ? `${folderSlug}/` : ''}${fileSlug}`
  return {
    sourcePath,
    folderPath: relativeFolder,
    title: text(parsed.data.title || heading || fileStem),
    summary: text(parsed.data.summary || parsed.data.description || summaryOf(body)),
    tags: parseTags(parsed.data.tags),
    type: text(parsed.data.type || 'note'),
    date: text(parsed.data.date || parsed.data.published || parsed.data.created),
    updated: text(parsed.data.updated || parsed.data.date || parsed.data.created),
    readingMinutes: Math.max(1, Math.ceil(body.length / 800)),
    slug: fileSlug,
    route,
    url: `/${routeBase}/${route}`.replace(/\/+/g, '/'),
    published: parsed.data.draft !== true && parsed.data.publish !== false,
    sourceFile: item.target,
    body,
    data: parsed.data
  }
}

function folderDisplay(folder, config, indexParsed, slugPath) {
  const body = indexParsed?.content?.replace(/\r\n/g, '\n') || ''
  const heading = body.match(/^#\s+(.+)$/m)?.[1]
  const title = text(config.title || indexParsed?.data?.title || heading || folder.name || '博客')
  const description = text(config.description || indexParsed?.data?.description || summaryOf(body))
  return { sourcePath: folder.sourcePath, name: folder.name, title, description, route: `/${slugPath ? `${slugPath}/` : ''}`, order: Number(config.order || 0), parentPath: folder.parentPath, slugPath, publish: config.publish !== false && indexParsed?.data?.publish !== false }
}

function protectCode(line) {
  const slots = []
  const protectedLine = line.replace(/(`+)([\s\S]*?)\1/g, match => `\u0000CODE${slots.push(match) - 1}\u0000`)
  return { line: protectedLine, restore: value => value.replace(/\u0000CODE(\d+)\u0000/g, (_, index) => slots[Number(index)]) }
}

async function transformBody(note, activeNotes, sourceRoot, routeBase, scopeRelative, publishedFiles, outputs, assetPaths = []) {
  const sourceUrl = /^https?:\/\//i.test(note.data.source_url || note.data.sourceUrl || '') ? (note.data.source_url || note.data.sourceUrl) : ''
  const noteDir = path.dirname(note.sourceFile)
  const resolveReference = async (raw, image, wiki = false) => {
    if (localPath(raw)) {
      if (image) throw new Error(`${note.sourcePath}：图片不能使用本机绝对路径：${raw}`)
      return { replacement: sourceUrl ? `[公开来源](${sourceUrl})` : '本地资料（网页无法访问）' }
    }
    if (/^(?:https?:|mailto:|tel:|data:)/i.test(raw)) return { href: raw }
    if (/^[a-z][a-z\d+.-]*:/i.test(raw)) throw new Error(`${note.sourcePath}：无法发布此链接协议：${raw}`)
    const { target, anchor } = splitLink(raw)
    if (!target) return { href: headingAnchor(anchor) || '#' }
    const resolved = path.resolve(noteDir, target.replace(/\\/g, '/'))
    ensureInside(sourceRoot, resolved, `${note.sourcePath} 的引用`)
    const extension = path.extname(target).toLowerCase()
    if (extension === '.md' || (wiki && !extension)) {
      const candidate = extension ? resolved : `${resolved}.md`
      const matched = activeNotes.filter(item => item.sourceFile === candidate)
      if (matched.length !== 1) throw new Error(`${note.sourcePath}：笔记链接不存在或有重名：${raw}`)
      const linkedOutput = `${defaultOutputRoot}/${matched[0].route}.md`
      if (!inScope(matched[0].folderPath, scopeRelative) && !publishedFiles.has(linkedOutput)) {
        throw new Error(`${note.sourcePath}：链接目标尚未发布，请先发布其所在目录：${raw}`)
      }
      return { href: `${matched[0].url}${headingAnchor(anchor)}` }
    }
    if (!(await exists(resolved))) throw new Error(`${note.sourcePath}：找不到附件：${raw}`)
    const stat = await fs.stat(resolved)
    if (!stat.isFile()) throw new Error(`${note.sourcePath}：附件不是文件：${raw}`)
    const relative = posix(path.relative(sourceRoot, resolved))
    const scopedAssetPath = scopeRelative
      ? `${scopeRelative}/${relative.startsWith(`${scopeRelative}/`) ? relative.slice(scopeRelative.length + 1) : `_shared/${relative}`}`
      : relative
    const destination = `${defaultOutputRoot}/assets/${scopedAssetPath}`
    outputs.set(destination, await fs.readFile(resolved))
    assetPaths.push(destination)
    return { href: `/${destination.split('/').map(encodeURIComponent).join('/')}${anchor ? `#${anchor}` : ''}` }
  }

  const lines = []
  let fence = ''
  for (const original of note.body.split('\n')) {
    const fenceMatch = original.match(/^\s*(`{3,}|~{3,})/)
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1]
      else if (fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length) fence = ''
      lines.push(original)
      continue
    }
    if (fence) { lines.push(redactLocalPaths(original)); continue }
    const protectedLine = protectCode(original)
    let line = protectedLine.line
    const wikiMatches = [...line.matchAll(/(!?)\[\[([^\]\n]+)\]\]/g)]
    for (const match of wikiMatches.reverse()) {
      const image = Boolean(match[1])
      const [target, alias] = match[2].split('|')
      const resolved = await resolveReference(target.trim(), image, true)
      const label = alias || path.basename(target.split('#')[0]) || target
      const replacement = resolved.replacement || `${image ? '!' : ''}[${label}](<${resolved.href}>)`
      line = line.slice(0, match.index) + replacement + line.slice(match.index + match[0].length)
    }
    const markdownMatches = [...line.matchAll(/(!?)\[([^\]]*)\]\((<[^>]+>|[^)\s]+)(?:\s+["'][^)]*["'])?\)/g)]
    for (const match of markdownMatches.reverse()) {
      if (/^(?:https?:|mailto:|tel:|data:)/i.test(match[3].replace(/^<|>$/g, ''))) continue
      const resolved = await resolveReference(match[3], Boolean(match[1]))
      const replacement = resolved.replacement || `${match[1] ? '!' : ''}[${match[2]}](<${resolved.href}>)`
      line = line.slice(0, match.index) + replacement + line.slice(match.index + match[0].length)
    }
    line = redactLocalPaths(line)
    lines.push(protectedLine.restore(line))
  }
  let body = lines.join('\n')
  const h1 = body.match(/^#\s+.+$/m)
  if (!h1) body = `# ${note.title}\n\n${body}`
  return body.trim() + '\n'
}

function injectDirectory(body, route) {
  const component = route ? `<BlogDirectory path="${route}" />` : '<BlogDirectory />'
  if (body.includes('<BlogDirectory')) return body
  const h1 = body.match(/^#\s+.+$/m)
  if (!h1) return `# 博客目录\n\n${component}\n\n${body}`
  return body.slice(0, h1.index + h1[0].length) + `\n\n${component}` + body.slice(h1.index + h1[0].length)
}

function mergeScopedTree(previousTree, currentTree, scopeRelative) {
  if (!scopeRelative) return currentTree
  const parts = scopeRelative.split('/')
  const emptyNode = node => ({ ...node, directories: [], notes: [] })
  const findChild = (node, sourcePath) => node?.directories?.find(item => item.path === sourcePath)
  const mergeNode = (current, previous, depth) => {
    if (depth === parts.length) return current
    if (!current) return undefined
    const nextPath = parts.slice(0, depth + 1).join('/')
    const currentChildren = current.directories || []
    const previousChildren = previous?.directories || []
    const currentTarget = findChild(current, nextPath)
    const previousTarget = findChild(previous, nextPath)
    const mergedTarget = mergeNode(currentTarget, previousTarget, depth + 1)
    const children = []
    const seen = new Set()
    for (const child of currentChildren) {
      if (child.path === nextPath) {
        if (mergedTarget) children.push(mergedTarget)
        seen.add(child.path)
      } else {
        const oldChild = findChild(previous, child.path)
        if (oldChild) { children.push(oldChild); seen.add(child.path) }
      }
    }
    for (const child of previousChildren) {
      if (child.path !== nextPath && !seen.has(child.path)) children.push(child)
    }
    return { ...current, directories: children, notes: previous?.notes || [] }
  }
  const previousRoot = previousTree?.tree || { path: '', title: currentTree.tree.title, url: currentTree.tree.url, directories: [], notes: [] }
  return { ...currentTree, tree: mergeNode(currentTree.tree, previousRoot, 0) || emptyNode(currentTree.tree) }
}

async function readPublishedTree(rootDir) {
  const target = path.join(rootDir, dataPath)
  if (!(await exists(target))) return null
  const value = await readJson(target, null)
  if (!value || value.version !== 1 || !value.tree || value.tree.path !== '') throw new Error('已发布的博客目录树格式无效，停止局部同步。')
  return value
}

async function assertNoSymlinks(rootDir, target) {
  const relative = path.relative(rootDir, target)
  ensureInside(rootDir, target, '同步目标')
  let current = rootDir
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment)
    try {
      const stat = await fs.lstat(current)
      if (stat.isSymbolicLink()) throw new Error(`同步目标路径包含符号链接：${current}`)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      break
    }
  }
}

function launcherContent(projectRoot) {
  const project = projectRoot.replace(/\\/g, '/')
  return `@echo off\r\nchcp 65001 >nul\r\ncall "${project}/发布博客内容.cmd" "%~dp0"\r\nif errorlevel 1 pause\r\n`
}

async function writeLaunchers(sourceRoot, folders, rootDir) {
  const content = launcherContent(rootDir)
  const rootTarget = path.join(sourceRoot, rootLauncherName)
  await writeLauncher(rootTarget, content)
  for (const folder of folders.values()) {
    const target = path.join(folder.absolute, launcherName)
    await writeLauncher(target, launcherContent(rootDir))
  }
}

async function writeLauncher(target, content) {
  const generated = `@echo off\r\nREM Generated by my-blog.\r\n`
  const body = content.replace('@echo off\r\n', generated)
  if (!(await exists(target))) {
    await fs.writeFile(target, body, 'utf8')
    return
  }
  const stat = await fs.lstat(target)
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`发布脚本目标不是普通文件：${target}`)
  const current = await fs.readFile(target, 'utf8')
  if (current.startsWith(generated) && current !== body) await fs.writeFile(target, body, 'utf8')
}

async function loadManifest(rootDir) {
  const target = path.join(rootDir, manifestPath)
  if (!(await exists(target))) return { version: 1, files: [], entries: {} }
  const manifest = await readJson(target)
  const safeOutput = relative => typeof relative === 'string' && (relative === dataPath || safeEntry(relative))
  const safeEntry = relative => typeof relative === 'string' && relative.startsWith('blog/') &&
    !absolutePath(relative) && !relative.includes('\\') && !relative.includes('\0') && relative.split('/').every(Boolean) &&
    !relative.split('/').some(part => part === '..' || part === '.')
  if (manifest.version !== 1 || !Array.isArray(manifest.files) || !manifest.files.every(safeOutput) ||
    !manifest.entries || typeof manifest.entries !== 'object' || Array.isArray(manifest.entries) ||
    !Object.values(manifest.entries).every(paths => Array.isArray(paths) && paths.every(safeEntry))) {
    throw new Error('博客同步清单格式无效或包含管理目录外的路径。')
  }
  return manifest
}

export async function syncBlog({ rootDir = projectRoot, sourceDir, scopePath } = {}) {
  rootDir = path.resolve(rootDir)
  let configuredSource = sourceDir || process.env.BLOG_SOURCE_ROOT
  if (!configuredSource) {
    const config = await readJson(configPath)
    configuredSource = config.sourceDir
  }
  const requestedScope = scopePath
    ? (absolutePath(scopePath) ? scopePath : path.resolve(sourceDir || configuredSource, scopePath))
    : configuredSource
  const sourceRoot = await findBlogRoot(requestedScope, sourceDir || (!scopePath ? configuredSource : undefined))
  const sourceConfig = await readJson(path.join(sourceRoot, '_blog.json'))
  const routeBase = normalizedRouteBase(sourceConfig.routeBase)
  const scopeAbsolute = await fs.realpath(scopePath ? requestedScope : sourceRoot)
  ensureInside(sourceRoot, scopeAbsolute, '发布范围')
  if (!(await fs.stat(scopeAbsolute)).isDirectory()) throw new Error(`发布范围必须是博客文件夹：${scopePath}`)
  const scopeRelative = sourceScope(sourceRoot, scopeAbsolute)
  const walked = await walk(sourceRoot, sourceRoot)
  const { files } = walked
  const { folders, configs } = await loadFolders(sourceRoot, files)
  for (const relative of walked.directories) {
    if (folders.has(relative)) continue
    const absolute = path.join(sourceRoot, ...relative.split('/'))
    const parentPath = posix(path.dirname(relative)) === '.' ? '' : posix(path.dirname(relative))
    folders.set(relative, { sourcePath: relative, absolute, parentPath, name: path.basename(absolute) })
    configs.set(relative, await readJson(path.join(absolute, '_folder.json'), {}))
  }
  const folderRecords = new Map()
  const folderSlugs = new Map([['', '']])
  for (const folder of [...folders.values()].sort((a, b) => a.sourcePath.split('/').length - b.sourcePath.split('/').length || a.sourcePath.localeCompare(b.sourcePath))) {
    const config = folderConfig(folder.absolute, sourceRoot, configs)
    const parentSlug = folderSlugs.get(folder.parentPath || '') || ''
    const slug = folder.sourcePath ? slugify(config.slug || folder.name) : ''
    if (folder.sourcePath && !slug) throw new Error(`目录无法生成博客地址：${folder.sourcePath}`)
    folderSlugs.set(folder.sourcePath, parentSlug ? `${parentSlug}/${slug}` : slug)
    const indexFile = path.join(folder.absolute, 'index.md')
    const parsed = await exists(indexFile) ? matter(await fs.readFile(indexFile, 'utf8')) : null
    folderRecords.set(folder.sourcePath, { ...folder, slug: slugify(config.slug || folder.name), slugPath: folderSlugs.get(folder.sourcePath), parsed, display: folderDisplay(folder, config, parsed, folderSlugs.get(folder.sourcePath)), publish: config.publish !== false && parsed?.data?.publish !== false })
  }
  const folderRouteOwners = new Map()
  for (const record of folderRecords.values()) {
    if (!record.sourcePath) continue
    if (folderRouteOwners.has(record.slugPath)) throw new Error(`博客目录地址重复：${record.sourcePath} 与 ${folderRouteOwners.get(record.slugPath)}`)
    folderRouteOwners.set(record.slugPath, record.sourcePath)
  }
  for (const record of folderRecords.values()) {
    if (record.sourcePath && !folderRecords.get(record.parentPath)?.publish) record.publish = false
  }
  const notes = []
  const activeNotes = []
  for (const item of files.filter(file => isMarkdownArticle(file.relative))) {
    const parsed = matter(await fs.readFile(item.target, 'utf8'))
    const folderPath = posix(path.dirname(item.relative)) === '.' ? '' : posix(path.dirname(item.relative))
    const folder = folderRecords.get(folderPath)
    if (!folder || !folder.publish) continue
    const note = await metadataForArticle(item, parsed, { slugPath: folder.slugPath }, sourceRoot, routeBase)
    note.published = parsed.data.draft !== true && parsed.data.publish !== false
    if (note.published) { notes.push(note); activeNotes.push(note) }
  }
  const routes = new Map()
  for (const note of activeNotes) {
    if (folderRouteOwners.has(note.route)) throw new Error(`博客文章地址与目录地址重复：${note.sourcePath} 与 ${folderRouteOwners.get(note.route)}`)
    if (routes.has(note.route)) throw new Error(`博客地址重复：${note.sourcePath} 与 ${routes.get(note.route)}`)
    routes.set(note.route, note.sourcePath)
  }
  const treeFolders = [...folderRecords.values()].filter(folder => folder.publish)
  const routePrefix = `/${routeBase}`
  const notesByFolder = new Map()
  for (const note of notes) {
    const item = { title: note.title, url: note.url, sourcePath: note.sourcePath, summary: note.summary, updated: note.updated }
    const list = notesByFolder.get(note.folderPath) || []
    list.push(item)
    notesByFolder.set(note.folderPath, list)
  }
  const directoryByPath = new Map()
  for (const folder of treeFolders) {
    const directory = {
      path: folder.sourcePath,
      title: folder.display.title,
      url: `${routePrefix}/${folder.slugPath ? `${folder.slugPath}/` : ''}`.replace(/\/+/g, '/'),
      directories: [],
      notes: (notesByFolder.get(folder.sourcePath) || []).sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'))
    }
    directoryByPath.set(folder.sourcePath, directory)
  }
  for (const folder of treeFolders) {
    if (!folder.sourcePath) continue
    const parent = directoryByPath.get(folder.parentPath)
    if (parent) parent.directories.push(directoryByPath.get(folder.sourcePath))
  }
  for (const directory of directoryByPath.values()) {
    directory.directories.sort((a, b) => {
      const orderDifference = folderRecords.get(a.path).display.order - folderRecords.get(b.path).display.order
      return orderDifference || a.title.localeCompare(b.title, 'zh-CN')
    })
  }
  const rootDirectory = directoryByPath.get('') || {
    path: '', title: text(sourceConfig.title || '博客'), url: `${routePrefix}/`, directories: [], notes: []
  }
  rootDirectory.title = text(sourceConfig.title || rootDirectory.title || '博客')
  await assertNoSymlinks(rootDir, path.join(rootDir, manifestPath))
  await assertNoSymlinks(rootDir, path.join(rootDir, dataPath))
  const previous = await loadManifest(rootDir)
  const currentTree = { version: 1, sourceRoot: publicSourceName(sourceRoot), routeBase: routePrefix, tree: rootDirectory }
  const tree = scopeRelative
    ? mergeScopedTree(await readPublishedTree(rootDir), currentTree, scopeRelative)
    : currentTree
  const outputs = new Map()
  const generatedEntries = {}
  const eligibleFolders = [...folderRecords.values()].filter(folder => folder.publish && (inScope(folder.sourcePath, scopeRelative) || ancestorOf(folder.sourcePath, scopeRelative)))
  for (const folder of eligibleFolders) {
    const folderPath = folder.slugPath ? `${defaultOutputRoot}/${folder.slugPath}` : defaultOutputRoot
    const folderAssets = []
    const indexRelative = folder.sourcePath ? `${folder.sourcePath}/index.md` : 'index.md'
    const sourceBody = folder.parsed ? await transformBody({ ...metadataForArticle({ relative: indexRelative, target: path.join(folder.absolute, 'index.md') }, folder.parsed, { slugPath: folder.slugPath }, sourceRoot, routeBase), data: folder.parsed.data, body: folder.parsed.content.replace(/\r\n/g, '\n'), sourcePath: indexRelative, sourceFile: path.join(folder.absolute, 'index.md'), title: folder.display.title }, activeNotes, sourceRoot, routeBase, scopeRelative, new Set(previous.files), outputs, folderAssets) : `# ${folder.display.title}\n\n${folder.display.description ? `${folder.display.description}\n\n` : ''}`
    outputs.set(`${folderPath}/index.md`, Buffer.from(matter.stringify(injectDirectory(sourceBody, folder.sourcePath), { ...cleanPublicValue(folder.parsed?.data || {}), blogFolder: folder.display })))
    generatedEntries[folder.sourcePath] = [...new Set([`${folderPath}/index.md`, ...folderAssets])]
  }
  for (const note of activeNotes.filter(note => inScope(note.folderPath, scopeRelative))) {
    const output = `${defaultOutputRoot}/${note.route}.md`
    const noteAssets = []
    const body = await transformBody(note, activeNotes, sourceRoot, routeBase, scopeRelative, new Set(previous.files), outputs, noteAssets)
    const { body: _body, data: _data, sourceFile: _sourceFile, ...publicNote } = note
    outputs.set(output, Buffer.from(matter.stringify(body, { ...cleanPublicValue(note.data), blogNote: cleanPublicValue(publicNote) })))
    generatedEntries[note.sourcePath] = [...new Set([...noteAssets, output])]
  }
  outputs.set(dataPath, Buffer.from(json(tree)))
  const currentScopeOutputs = new Set([...outputs.keys()])
  const previousEntries = previous.entries || {}
  let removedPaths = []
  for (const [sourcePath, generated] of Object.entries(previousEntries)) {
    if (!inScope(sourcePath, scopeRelative)) continue
    for (const relative of generated) if (!currentScopeOutputs.has(relative)) removedPaths.push(relative)
  }
  const allEntries = { ...previousEntries, ...generatedEntries }
  for (const sourcePath of Object.keys(allEntries)) if (inScope(sourcePath, scopeRelative) && !generatedEntries[sourcePath]) delete allEntries[sourcePath]
  const retainedPaths = new Set(Object.values(allEntries).flat())
  removedPaths = removedPaths.filter(relative => !retainedPaths.has(relative))
  const managedFiles = new Set([...previous.files, ...outputs.keys()].filter(Boolean))
  for (const relative of removedPaths) managedFiles.delete(relative)
  outputs.set(manifestPath, Buffer.from(json({ version: 1, sourceRoot: publicSourceName(sourceRoot), routeBase: routePrefix, files: [...managedFiles].sort(), entries: allEntries })))
  const changedPaths = []
  const targets = [...outputs.keys(), ...removedPaths]
  for (const relative of targets) {
    const target = path.resolve(rootDir, relative)
    await assertNoSymlinks(rootDir, target)
    if (await exists(target)) {
      const stat = await fs.lstat(target)
      if (!stat.isFile()) throw new Error(`同步目标不是普通文件：${relative}`)
      if (outputs.has(relative)) {
        const same = (await fs.readFile(target)).equals(outputs.get(relative))
        if (!same && !previous.files.includes(relative) && relative !== manifestPath && relative !== dataPath) {
          throw new Error(`同步目标已存在且不归博客同步器管理，拒绝覆盖：${relative}`)
        }
      }
    }
  }
  await writeLaunchers(sourceRoot, folders, rootDir)
  for (const relative of [...outputs.keys(), ...removedPaths]) {
    const target = path.resolve(rootDir, relative)
    if (outputs.has(relative)) {
      if (await exists(target)) {
        if ((await fs.readFile(target)).equals(outputs.get(relative))) continue
        if (!previous.files.includes(relative) && relative !== manifestPath && relative !== dataPath) {
          throw new Error(`同步目标已存在且不归博客同步器管理，拒绝覆盖：${relative}`)
        }
      }
      await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, outputs.get(relative)); changedPaths.push(relative)
    } else if (await exists(target)) { await fs.unlink(target); changedPaths.push(relative) }
  }
  return { notes, tree, generatedPaths: [...outputs.keys()].sort(), removedPaths: [...new Set(removedPaths)].sort(), changedPaths: changedPaths.sort(), sourceRoot, scopePath: scopeRelative, routeBase: routePrefix }
}

async function main() {
  const args = process.argv.slice(2); const options = {}
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--scope') { options.scopePath = args[++i]; continue }
    if (args[i] === '--source') { options.sourceDir = args[++i]; continue }
    if (args[i] === '--root') { options.rootDir = args[++i]; continue }
    if (args[i] === '--help') { console.log('用法：node scripts/sync-blog.mjs [--source <博客源根目录>] [--scope <博客目录>] [--root <网站目录>]'); return }
    throw new Error(`未知参数：${args[i]}`)
  }
  const result = await syncBlog(options)
  console.log(`已同步博客：${result.notes.length} 篇文章，${result.changedPaths.length} 个文件更新。`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(`博客同步失败：${error.message}`); process.exitCode = 1 })
