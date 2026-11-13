import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const FEATURE_PATHS = [
  '.gitignore', 'package.json', 'package-lock.json', 'index.md',
  '.vitepress/config.mts', '.vitepress/theme/index.mts', '.vitepress/theme/custom.css',
  '.vitepress/theme/components/ResearchCatalog.vue',
  '.vitepress/theme/components/ResearchNoteMeta.vue',
  '.vitepress/theme/components/ResearchImageViewer.vue',
  'ai/security/index.md',
  'scripts/sync-research.mjs', 'scripts/research.config.json', 'scripts/sync-research.test.mjs',
  'scripts/publish-research.mjs', 'scripts/publish-research.test.mjs',
  '发布研究笔记.cmd', '预览研究笔记.cmd', 'RESEARCH-PUBLISHING.md'
]

// Files needed to build the site when a folder-based blog publication is run.
// Generated blog content is selected separately from this list via its manifest.
export const BLOG_FEATURE_PATHS = [
  ...FEATURE_PATHS,
  '.vitepress/theme/components/BlogDirectory.vue',
  '.vitepress/data/blog-tree.json',
  'scripts/sync-blog.mjs', 'scripts/sync-blog.test.mjs', 'scripts/blog.config.json', 'scripts/init-blog-source.mjs',
  '发布博客内容.cmd', '预览博客内容.cmd',
  // Keep the earlier names recognized for repositories that already created them.
  '发布博客目录.cmd', '预览博客目录.cmd', 'BLOG-PUBLISHING.md'
]

export async function run(command, args, { cwd, env = {}, inherit = false, allowFailure = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd, env: { ...process.env, ...env }, windowsHide: true,
      stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (data) => { stdout += data })
    child.stderr?.on('data', (data) => { stderr += data })
    child.on('error', reject)
    child.on('close', (code) => {
      const result = { code, stdout: stdout.trim(), stderr: stderr.trim() }
      if (code === 0 || allowFailure) resolve(result)
      else reject(new Error(`${command} ${args[0]} 失败（${code}）${stderr ? `：\n${stderr.trim()}` : ''}`))
    })
  })
}

const git = (rootDir, args, options = {}) => run('git', args, { cwd: rootDir, ...options })
const exists = async (target) => fs.access(target).then(() => true, () => false)

function relativePath(value) {
  const normalized = value.replaceAll('\\', '/')
  if (!normalized || path.isAbsolute(value) || /^[A-Za-z]:/.test(value) || normalized.split('/').includes('..') || normalized.includes('\0')) {
    throw new Error(`无效的发布路径：${value}`)
  }
  return normalized
}

function normalizeScopePath(value = '') {
  const normalized = String(value).replaceAll('\\', '/').replace(/^\.\/$/, '')
  if (!normalized || normalized === '.') return ''
  const parts = normalized.split('/')
  if (path.isAbsolute(value) || /^[A-Za-z]:/.test(normalized) || parts.some(part => !part || part === '.' || part === '..') || normalized.includes('\0')) {
    throw new Error(`无效的博客目录范围：${value}`)
  }
  return parts.join('/')
}

function sourcePathInScope(sourcePath, scopePath) {
  return !scopePath || !sourcePath || sourcePath === scopePath || sourcePath.startsWith(`${scopePath}/`) || scopePath.startsWith(`${sourcePath}/`)
}

function blogManifestPaths(manifest, scopePath) {
  if (!manifest || manifest.version !== 1 || !Array.isArray(manifest.files)) throw new Error('历史博客同步清单无效，停止发布。')
  const safeOutput = value => {
    try {
      const normalized = relativePath(value)
      return normalized === '.vitepress/data/blog-tree.json' || normalized.startsWith('blog/')
    } catch { return false }
  }
  if (!manifest.files.every(safeOutput)) throw new Error('历史博客同步清单包含管理范围外的路径，停止发布。')
  if (!scopePath) return manifest.files
  if (!manifest.entries || typeof manifest.entries !== 'object' || Array.isArray(manifest.entries)) {
    const scopePrefix = `blog/${scopePath}/`
    const assetPrefix = `blog/assets/${scopePath}/`
    return manifest.files.filter(item => item === 'blog/.blog-manifest.json' || item === '.vitepress/data/blog-tree.json' || item.startsWith(scopePrefix) || item.startsWith(assetPrefix))
  }
  const paths = new Set(['blog/.blog-manifest.json', '.vitepress/data/blog-tree.json'])
  for (const [sourcePath, generated] of Object.entries(manifest.entries)) {
    if (sourcePath && (sourcePath.startsWith('/') || /^[A-Za-z]:/.test(sourcePath) || sourcePath.includes('\\') || sourcePath.split('/').some(part => part === '.' || part === '..'))) {
      throw new Error('博客同步清单包含无效的源路径，停止发布。')
    }
    if (!Array.isArray(generated) || generated.some(item => !safeOutput(item) || !manifest.files.includes(item))) {
      throw new Error('博客同步清单包含无效的生成路径，停止发布。')
    }
    if (!sourcePathInScope(sourcePath, scopePath)) continue
    for (const relative of generated) paths.add(relative)
  }
  return [...paths]
}

export async function collectPublishPaths(rootDir, syncResult, upstream = '', mode = 'research', requestedScope = '') {
  const isBlog = mode === 'blog'
  if (mode !== 'research' && !isBlog) throw new Error(`未知发布模式：${mode}`)
  const manifestPath = isBlog ? 'blog/.blog-manifest.json' : 'ai/security/.sync-manifest.json'
  const dataPath = isBlog ? '.vitepress/data/blog-tree.json' : '.vitepress/data/security-notes.json'
  const scopePath = isBlog ? normalizeScopePath(syncResult.scopePath ?? requestedScope) : ''
  const scopePrefix = scopePath ? `blog/${scopePath}/` : 'blog/'
  const scopeAssetPrefix = scopePath ? `blog/assets/${scopePath}/` : 'blog/assets/'
  const historical = []
  const historicalManaged = new Set()
  for (const ref of ['HEAD', upstream].filter(Boolean)) {
    const result = await git(rootDir, ['show', `${ref}:${manifestPath}`], { allowFailure: true })
    if (result.code === 0) {
      const manifest = JSON.parse(result.stdout)
      const selected = isBlog ? blogManifestPaths(manifest, scopePath) : manifest.files
      historical.push(...selected)
      selected.forEach(item => historicalManaged.add(item))
    }
  }
  let currentBlogManaged = []
  if (isBlog && await exists(path.join(rootDir, manifestPath))) {
    const current = JSON.parse(await fs.readFile(path.join(rootDir, manifestPath), 'utf8'))
    currentBlogManaged = blogManifestPaths(current, scopePath)
  }
  const currentManaged = new Set(currentBlogManaged)
  const fallbackAllowed = item => !scopePath || item.startsWith(scopePrefix) || item.startsWith(scopeAssetPrefix)
  const rawManaged = [...(syncResult.generatedPaths ?? []), ...(syncResult.removedPaths ?? [])]
  const managed = [...rawManaged, ...historical, ...(isBlog ? [manifestPath, dataPath] : [])].map(relativePath)
  for (const item of managed) {
    const allowed = isBlog
      ? (item === manifestPath || item === dataPath || currentManaged.has(item) || historicalManaged.has(item) || fallbackAllowed(item))
      : /^(?:ai\/security\/(?:papers\/|assets\/|\.sync-manifest\.json$)|\.vitepress\/data\/security-notes\.json$)/
    if (!allowed) {
      throw new Error(`同步器返回了管理范围外的路径：${item}`)
    }
  }
  const selected = []
  const featurePaths = isBlog ? BLOG_FEATURE_PATHS : FEATURE_PATHS
  for (const item of new Set([...featurePaths, ...managed])) {
    const tracked = await git(rootDir, ['ls-files', '--error-unmatch', '--', `:(literal)${item}`], { allowFailure: true })
    const inHead = await git(rootDir, ['cat-file', '-e', `HEAD:${item}`], { allowFailure: true })
    if (tracked.code === 0 || inHead.code === 0 || await exists(path.join(rootDir, item)) || historical.includes(item)) selected.push(item)
  }
  return selected.sort()
}

async function checkRepository(rootDir, fetchRemote) {
  const branch = (await git(rootDir, ['branch', '--show-current'])).stdout
  if (branch !== 'main') throw new Error(`当前分支是「${branch || '分离 HEAD'}」，请切换到 main 后发布。`)
  for (const marker of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply']) {
    const markerPath = (await git(rootDir, ['rev-parse', '--git-path', marker])).stdout
    if (await exists(path.resolve(rootDir, markerPath))) throw new Error('仓库有未完成的合并、变基或挑选，请先完成后再发布。')
  }
  const remote = (await git(rootDir, ['config', '--get', 'branch.main.remote'], { allowFailure: true })).stdout
  const mergeRef = (await git(rootDir, ['config', '--get', 'branch.main.merge'], { allowFailure: true })).stdout
  if (!remote || remote === '.' || mergeRef !== 'refs/heads/main') {
    throw new Error('main 尚未关联远程 main 分支。请先配置远程仓库和 upstream，再重新发布。')
  }
  if (fetchRemote) await git(rootDir, ['fetch', '--no-tags', remote, 'main'], { inherit: true })
  const upstream = `${remote}/main`
  const ancestor = await git(rootDir, ['merge-base', '--is-ancestor', upstream, 'HEAD'], { allowFailure: true })
  if (ancestor.code !== 0) throw new Error('远程 main 已有本地尚未包含的提交，请先同步并解决冲突，再重新发布。')
  return { remote, upstream }
}

async function defaultBuild(candidateDir) {
  const cli = path.join(candidateDir, 'node_modules', 'vitepress', 'bin', 'vitepress.js')
  if (!await exists(cli)) throw new Error('尚未安装网站依赖，请先在网站目录运行 npm ci。')
  await run(process.execPath, [cli, 'build'], { cwd: candidateDir, inherit: true })
}

async function createCandidate(rootDir, paths) {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'research-publish-'))
  const candidateDir = path.join(tempDir, 'site')
  const indexPath = path.join(tempDir, 'candidate-index')
  const pathspecPath = path.join(tempDir, 'paths')
  const env = { GIT_INDEX_FILE: indexPath }
  try {
    await fs.mkdir(candidateDir)
    await fs.writeFile(pathspecPath, paths.map((item) => `:(top,literal)${item}\0`).join(''))
    await git(rootDir, ['read-tree', 'HEAD'], { env })
    const candidatePaths = []
    for (const item of paths) {
      if (await exists(path.join(rootDir, item)) || (await git(rootDir, ['cat-file', '-e', `HEAD:${item}`], { allowFailure: true })).code === 0) candidatePaths.push(item)
    }
    await fs.writeFile(pathspecPath, candidatePaths.map((item) => `:(top,literal)${item}\0`).join(''))
    if (candidatePaths.length) await git(rootDir, ['add', '--all', `--pathspec-from-file=${pathspecPath}`, '--pathspec-file-nul'], { env })
    const tree = (await git(rootDir, ['write-tree'], { env })).stdout
    const prefix = `${candidateDir.replaceAll('\\', '/')}/`
    await git(rootDir, ['checkout-index', '--all', `--prefix=${prefix}`], { env })
    const dependencies = path.join(rootDir, 'node_modules')
    if (await exists(dependencies)) await fs.symlink(dependencies, path.join(candidateDir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
    return { tempDir, candidateDir, pathspecPath, env, tree, hasPaths: candidatePaths.length > 0 }
  } catch (error) {
    await removeTemporaryDirectory(tempDir)
    throw error
  }
}

async function removeTemporaryDirectory(tempDir) {
  const target = path.resolve(tempDir)
  const parent = path.resolve(os.tmpdir())
  if (path.dirname(target) !== parent || !path.basename(target).startsWith('research-publish-')) {
    throw new Error('临时目录不在预期位置，停止清理。')
  }
  await fs.rm(target, { recursive: true, force: true })
}

export async function publishResearch({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  sourceDir, blogScope, publishMode, syncFn, syncBlogFn, buildFn = defaultBuild, fetchRemote = true, checkOnly = false,
  log = console.log, commitMessage
} = {}) {
  const mode = publishMode || (blogScope != null ? 'blog' : 'research')
  const { remote, upstream } = await checkRepository(rootDir, fetchRemote)
  const head = (await git(rootDir, ['rev-parse', 'HEAD'])).stdout
  log(mode === 'blog' ? '正在同步博客目录和实际引用的资源…' : '正在同步研究笔记和实际引用的图片…')
  if (mode === 'blog') {
    if (!syncBlogFn) ({ syncBlog: syncBlogFn } = await import('./sync-blog.mjs'))
    // The folder launcher may pass an absolute source path. The synchronizer
    // validates and resolves it, then returns the normalized relative scopePath
    // used for publish isolation.
    const requestedScope = blogScope ?? ''
    const syncResult = await syncBlogFn({ rootDir, sourceDir, scopePath: requestedScope })
    const paths = await collectPublishPaths(rootDir, syncResult, upstream, mode, requestedScope)
    return publishWithSyncResult({ rootDir, sourceDir, syncResult, paths, remote, upstream, head, buildFn, fetchRemote, checkOnly, log, commitMessage: commitMessage || 'docs: publish blog notes' })
  }
  if (!syncFn) ({ syncResearch: syncFn } = await import('./sync-research.mjs'))
  const syncResult = await syncFn({ rootDir, sourceDir })
  const paths = await collectPublishPaths(rootDir, syncResult, upstream, mode)
  return publishWithSyncResult({ rootDir, sourceDir, syncResult, paths, remote, upstream, head, buildFn, fetchRemote, checkOnly, log, commitMessage: commitMessage || 'docs: publish agent security notes' })
}

async function publishWithSyncResult({ rootDir, syncResult, paths, remote, upstream, head, buildFn, checkOnly, log, commitMessage }) {
  const allowed = new Set(paths)
  const pending = (await git(rootDir, ['diff', '--name-only', '-z', `${upstream}..HEAD`])).stdout.split('\0').filter(Boolean)
  const unrelatedCommits = pending.filter((item) => !allowed.has(item))
  if (unrelatedCommits.length) {
    throw new Error(`存在尚未推送、且不属于研究笔记发布的提交。请先单独处理这些提交：\n${unrelatedCommits.join('\n')}`)
  }
  log('正在构建本次将提交的内容；其他本地改动会保留在本地。')
  const candidate = await createCandidate(rootDir, paths)
  let committed = false
  try {
    await buildFn(candidate.candidateDir)
    if ((await git(rootDir, ['rev-parse', 'HEAD'])).stdout !== head) {
      throw new Error('构建期间仓库提交发生变化，请重新运行发布。')
    }
    // 验证构建期间原目录没有产生新的改动，确保提交与已验证快照一致。
    await git(rootDir, ['read-tree', 'HEAD'], { env: candidate.env })
    if (candidate.hasPaths) await git(rootDir, ['add', '--all', `--pathspec-from-file=${candidate.pathspecPath}`, '--pathspec-file-nul'], { env: candidate.env })
    if ((await git(rootDir, ['write-tree'], { env: candidate.env })).stdout !== candidate.tree) {
      throw new Error('构建期间发布文件发生变化，请重新运行发布。')
    }
    if (checkOnly) {
      log('发布内容检查通过；尚未提交或推送。')
      return { ...syncResult, paths, committed: false, checked: true }
    }
    const headTree = (await git(rootDir, ['rev-parse', 'HEAD^{tree}'])).stdout
    if (candidate.tree !== headTree) {
      // --only 仅提交明确列出的路径，保留其他已暂存内容。
      const stagePaths = []
      for (const item of paths) {
        if (await exists(path.join(rootDir, item)) || (await git(rootDir, ['ls-files', '--error-unmatch', '--', `:(literal)${item}`], { allowFailure: true })).code === 0) stagePaths.push(item)
      }
      if (stagePaths.length) {
        const stagePathspec = path.join(candidate.tempDir, 'stage-paths')
        await fs.writeFile(stagePathspec, stagePaths.map(item => `:(top,literal)${item}\0`).join(''))
        await git(rootDir, ['add', '--all', `--pathspec-from-file=${stagePathspec}`, '--pathspec-file-nul'])
      }
      await git(rootDir, ['commit', '--only', `--pathspec-from-file=${candidate.pathspecPath}`, '--pathspec-file-nul', '-m', commitMessage], { inherit: true })
      committed = true
      if ((await git(rootDir, ['rev-parse', 'HEAD^{tree}'])).stdout !== candidate.tree) {
        throw new Error('提交内容与构建快照不一致，已停止推送。请检查 Git hooks 或并发改动。')
      }
    }
    try {
      await git(rootDir, ['push', remote, 'HEAD:refs/heads/main'], { inherit: true })
    } catch (error) {
      throw new Error(`推送未完成，本地笔记和提交均已保留。检查网络或 GitHub 登录后，再运行发布即可重试。\n${error.message}`)
    }
    log('已推送到 GitHub，网页将在 GitHub Actions 部署成功后更新。')
    return { ...syncResult, paths, committed }
  } finally {
    await removeTemporaryDirectory(candidate.tempDir)
  }
}

export const publishBlog = (options = {}) => publishResearch({
  ...options,
  publishMode: 'blog',
  blogScope: options.blogScope ?? options.scopePath ?? ''
})

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const options = {}
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--check') { options.checkOnly = true; options.fetchRemote = false; continue }
    if (args[index] === '--blog') { options.publishMode = 'blog'; options.blogScope = ''; continue }
    if (!['--source', '--root', '--blog-scope', '--scope'].includes(args[index]) || !args[index + 1]) throw new Error(`不支持的参数：${args[index]}`)
    const flag = args[index]
    const value = args[++index]
    options[flag === '--source' ? 'sourceDir' : flag === '--root' ? 'rootDir' : 'blogScope'] =
      flag === '--source' || flag === '--root' ? path.resolve(value) : value
  }
  publishResearch(options).catch((error) => {
    console.error(`\n发布失败：${error.message}`)
    process.exitCode = 1
  })
}
