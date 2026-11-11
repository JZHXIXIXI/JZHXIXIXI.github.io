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

export async function collectPublishPaths(rootDir, syncResult, upstream = '') {
  const historical = []
  for (const ref of ['HEAD', upstream].filter(Boolean)) {
    const result = await git(rootDir, ['show', `${ref}:ai/security/.sync-manifest.json`], { allowFailure: true })
    if (result.code === 0) {
      const manifest = JSON.parse(result.stdout)
      if (manifest.version !== 1 || !Array.isArray(manifest.files)) throw new Error('历史同步清单无效，停止发布。')
      historical.push(...manifest.files)
    }
  }
  const managed = [...(syncResult.generatedPaths ?? []), ...(syncResult.removedPaths ?? []), ...historical].map(relativePath)
  for (const item of managed) {
    if (!/^(?:ai\/security\/(?:papers\/|assets\/|\.sync-manifest\.json$)|\.vitepress\/data\/security-notes\.json$)/.test(item)) {
      throw new Error(`同步器返回了管理范围外的路径：${item}`)
    }
  }
  const selected = []
  for (const item of new Set([...FEATURE_PATHS, ...managed])) {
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
  sourceDir, syncFn, buildFn = defaultBuild, fetchRemote = true, checkOnly = false, log = console.log
} = {}) {
  const { remote, upstream } = await checkRepository(rootDir, fetchRemote)
  const head = (await git(rootDir, ['rev-parse', 'HEAD'])).stdout
  log('正在同步研究笔记和实际引用的图片…')
  if (!syncFn) ({ syncResearch: syncFn } = await import('./sync-research.mjs'))
  const syncResult = await syncFn({ rootDir, sourceDir })
  const paths = await collectPublishPaths(rootDir, syncResult, upstream)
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
      await git(rootDir, ['commit', '--only', `--pathspec-from-file=${candidate.pathspecPath}`, '--pathspec-file-nul', '-m', 'docs: publish agent security notes'], { inherit: true })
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const options = {}
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--check') { options.checkOnly = true; options.fetchRemote = false; continue }
    if (!['--source', '--root'].includes(args[index]) || !args[index + 1]) throw new Error(`不支持的参数：${args[index]}`)
    options[args[index] === '--source' ? 'sourceDir' : 'rootDir'] = path.resolve(args[++index])
  }
  publishResearch(options).catch((error) => {
    console.error(`\n发布失败：${error.message}`)
    process.exitCode = 1
  })
}
