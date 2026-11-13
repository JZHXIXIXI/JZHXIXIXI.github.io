import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { syncBlog } from './sync-blog.mjs'

async function fixture(t) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'blog-sync-test-'))
  const sourceDir = path.join(temp, 'source')
  const rootDir = path.join(temp, 'site')
  await fs.mkdir(sourceDir, { recursive: true })
  await fs.mkdir(rootDir, { recursive: true })
  t.after(async () => fs.rm(temp, { recursive: true, force: true }))
  const writeSource = async (relative, content = '') => {
    const target = path.join(sourceDir, relative)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, content)
  }
  const readSite = relative => fs.readFile(path.join(rootDir, relative), 'utf8')
  await writeSource('_blog.json', JSON.stringify({ title: '我的博客', routeBase: '/blog' }))
  await writeSource('index.md', '# 我的博客\n')
  return { temp, sourceDir, rootDir, writeSource, readSite }
}

test('builds a recursive directory tree, publishes references, and creates per-folder launchers', async t => {
  const f = await fixture(t)
  await f.writeSource('智能体安全/_folder.json', JSON.stringify({ title: 'Agent 安全', slug: 'security' }))
  await f.writeSource('智能体安全/index.md', '---\ntitle: Agent 安全\n---\n\n专题目录。\n')
  await f.writeSource('智能体安全/基础.md', '---\ntitle: 基础笔记\nsummary: 一段说明\nupdated: 2026-11-13\n---\n\n![图](images/figure.png)\n\n本地文件：F:\\private\\paper.pdf\n')
  await f.writeSource('智能体安全/草稿.md', '---\ndraft: true\n---\n\n尚未公开。\n')
  await f.writeSource('智能体安全/images/figure.png', 'image bytes')
  await fs.mkdir(path.join(f.sourceDir, '智能体安全', '威胁模型'), { recursive: true })

  const result = await syncBlog({ rootDir: f.rootDir, sourceDir: f.sourceDir })
  const tree = JSON.parse(await f.readSite('.vitepress/data/blog-tree.json'))
  const security = tree.tree.directories.find(item => item.path === '智能体安全')
  assert.equal(tree.version, 1)
  assert.equal(tree.routeBase, '/blog')
  assert.equal(tree.tree.url, '/blog/')
  assert.equal(security.title, 'Agent 安全')
  assert.equal(security.url, '/blog/security/')
  assert.equal(security.notes.length, 1)
  assert.equal(security.notes[0].url, '/blog/security/基础')
  assert.deepEqual(security.directories.map(item => item.path), ['智能体安全/威胁模型'])
  const page = await f.readSite('blog/security/基础.md')
  assert.match(page, /\/blog\/assets\/%E6%99%BA%E8%83%BD%E4%BD%93%E5%AE%89%E5%85%A8\/images\/figure\.png/)
  assert.doesNotMatch(page, /F:\\private\\paper\.pdf/)
  assert.equal(await f.readSite('blog/assets/智能体安全/images/figure.png'), 'image bytes')
  assert.equal(result.scopePath, '')
  assert.ok(result.generatedPaths.includes('.vitepress/data/blog-tree.json'))
  assert.ok(result.generatedPaths.includes('blog/.blog-manifest.json'))
  assert.ok(!JSON.stringify(tree).includes(f.sourceDir))
  assert.match(await fs.readFile(path.join(f.sourceDir, '智能体安全', '发布本目录.cmd'), 'utf8'), /发布博客内容\.cmd/)
  assert.match(await fs.readFile(path.join(f.sourceDir, '发布整站.cmd'), 'utf8'), /发布博客内容\.cmd/)
})

test('scoped sync updates only that branch and keeps the last published sibling tree', async t => {
  const f = await fixture(t)
  await f.writeSource('安全/旧文章.md', '# 旧文章\n')
  await f.writeSource('CTF/已发布.md', '# 已发布\n')
  await syncBlog({ rootDir: f.rootDir, sourceDir: f.sourceDir })

  await fs.rm(path.join(f.sourceDir, '安全', '旧文章.md'))
  await f.writeSource('安全/新文章.md', '# 新文章\n')
  await f.writeSource('CTF/尚未发布.md', '# 尚未发布\n')
  const result = await syncBlog({ rootDir: f.rootDir, scopePath: path.join(f.sourceDir, '安全') })
  const tree = JSON.parse(await f.readSite('.vitepress/data/blog-tree.json'))
  const ctf = tree.tree.directories.find(item => item.path === 'CTF')
  const security = tree.tree.directories.find(item => item.path === '安全')

  assert.deepEqual(security.notes.map(note => note.title), ['新文章'])
  assert.deepEqual(ctf.notes.map(note => note.title), ['已发布'])
  assert.ok(result.removedPaths.includes('blog/安全/旧文章.md'))
  await assert.rejects(f.readSite('blog/CTF/尚未发布.md'), { code: 'ENOENT' })

  await syncBlog({ rootDir: f.rootDir, sourceDir: f.sourceDir })
  const fullTree = JSON.parse(await f.readSite('.vitepress/data/blog-tree.json'))
  const fullCtf = fullTree.tree.directories.find(item => item.path === 'CTF')
  assert.deepEqual(fullCtf.notes.map(note => note.title), ['尚未发布', '已发布'])
})

test('scoped notes cannot introduce links to an unpublished sibling page', async t => {
  const f = await fixture(t)
  await f.writeSource('安全/入口.md', '# 入口\n')
  await f.writeSource('CTF/旧文章.md', '# 旧文章\n')
  await syncBlog({ rootDir: f.rootDir, sourceDir: f.sourceDir })
  await f.writeSource('CTF/新文章.md', '# 新文章\n')
  await f.writeSource('安全/入口.md', '[新文章](../CTF/新文章.md)\n')
  await assert.rejects(
    syncBlog({ rootDir: f.rootDir, scopePath: path.join(f.sourceDir, '安全') }),
    /链接目标尚未发布/
  )
})

test('missing resources fail before publication files are written', async t => {
  const f = await fixture(t)
  await f.writeSource('主题/文章.md', '![缺失图片](images/missing.png)\n')
  await assert.rejects(syncBlog({ rootDir: f.rootDir, sourceDir: f.sourceDir }), /找不到附件/)
  await assert.rejects(fs.access(path.join(f.rootDir, '.vitepress/data/blog-tree.json')), { code: 'ENOENT' })
  await assert.rejects(fs.access(path.join(f.rootDir, 'blog/.blog-manifest.json')), { code: 'ENOENT' })
})

test('does not overwrite handwritten output and validates the manifest before syncing', async t => {
  const f = await fixture(t)
  await f.writeSource('主题/文章.md', '# 新笔记\n')
  await fs.mkdir(path.join(f.rootDir, 'blog', '主题'), { recursive: true })
  await fs.writeFile(path.join(f.rootDir, 'blog', '主题', '文章.md'), '# 手写页面\n')
  await assert.rejects(syncBlog({ rootDir: f.rootDir, sourceDir: f.sourceDir }), /拒绝覆盖/)
  assert.equal(await f.readSite('blog/主题/文章.md'), '# 手写页面\n')

  await fs.writeFile(path.join(f.rootDir, 'blog/.blog-manifest.json'), JSON.stringify({ version: 1, files: ['../index.md'], entries: {} }))
  await assert.rejects(syncBlog({ rootDir: f.rootDir, sourceDir: f.sourceDir }), /清单格式无效/)
})
