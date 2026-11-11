import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { syncResearch } from './sync-research.mjs'

async function fixture(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'research-sync-'))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  const sourceDir = path.join(base, 'vault')
  const rootDir = path.join(base, 'site')
  await fs.mkdir(sourceDir)
  await fs.mkdir(rootDir)
  const write = async (relative, content) => {
    const target = path.join(sourceDir, relative)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, content)
  }
  const read = relative => fs.readFile(path.join(rootDir, relative), 'utf8')
  return { sourceDir, rootDir, write, read, run: () => syncResearch({ sourceDir, rootDir }) }
}

const article = (id, extra = '', body = '# Test\n\n中文副标题\n\n**一句话理解：** 测试说明。') => `---\ndocument_id: "${id}"\nsource_url: "https://arxiv.org/abs/${id}"\ncreated: "2026-11-10"\nupdated: "2026-11-11"\n${extra}---\n\n${body}\n`

test('publishes actual referenced assets and metadata, leaves source untouched, and is deterministic', async t => {
  const f = await fixture(t)
  const source = article('2503.09648', 'tags: [工具安全, 综述]\n', '# Test\n\n可信综述\n\n**一句话理解：** 测试说明。\n\n![图](images/figure.png)\n\n[附件](images/paper.pdf)\n\n[原文](https://example.com/paper(a))\n\n- 本地来源：`G:\\研究\\秘密.pdf`\n\n```js\nconst value = "G:\\\\example"\n```\n\nHello {{ value }} and <T>.')
  await f.write('note.md', source)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7ZkAAAAASUVORK5CYII=', 'base64')
  await f.write('images/figure.png', png)
  await f.write('images/paper.pdf', 'pdf fixture')
  await f.write('images/unused.png', 'do not publish')
  await f.write('images/index.md', '# 图片索引')
  const result = await f.run()
  assert.equal(result.notes.length, 1)
  assert.equal(result.notes[0].url, '/ai/security/papers/2503-09648')
  assert.equal(result.notes[0].subtitle, '可信综述')
  assert.equal(result.notes[0].summary, '测试说明。')
  assert.deepEqual(result.notes[0].tags, ['工具安全', '综述'])
  const output = await f.read('ai/security/papers/2503-09648.md')
  assert.match(output, /# Test\n\n<ResearchNoteMeta \/>/)
  assert.match(output, /\.\.\/assets\/2503-09648\/images\/figure\.png/)
  assert.match(output, /https:\/\/example.com\/paper\(a\)/)
  assert.doesNotMatch(output, /秘密\.pdf/)
  assert.match(output, /const value = "G:/)
  assert.match(output, /&#123;&#123; value }}/)
  assert.match(output, /&lt;T>/)
  assert.equal(await fs.readFile(path.join(f.sourceDir, 'note.md'), 'utf8'), source)
  assert.deepEqual(await fs.readFile(path.join(f.rootDir, 'ai/security/assets/2503-09648/images/figure.png')), png)
  assert.equal(result.generatedPaths.some(value => value.includes('unused')), false)
  assert.equal(result.generatedPaths.includes('ai/security/.sync-manifest.json'), true)
  assert.deepEqual((await f.run()).changedPaths, [])
})

test('converts wiki links and image embeds, callouts, and skips drafts', async t => {
  const f = await fixture(t)
  await f.write('first.md', article('first', '', '# First\n\n[[second#Some Heading|下一篇]]\n\n![[images/图.png|400]]\n\n> [!warning] 注意权限\n> 内容'))
  await f.write('second.md', article('second'))
  await f.write('draft.md', article('draft', 'draft: true\n'))
  await f.write('private.md', article('private', 'publish: false\n'))
  await f.write('images/图.png', 'image')
  const result = await f.run()
  assert.equal(result.notes.length, 2)
  const output = await f.read('ai/security/papers/first.md')
  assert.match(output, /\[下一篇\]\(<\/ai\/security\/papers\/second#some-heading>\)/)
  assert.match(output, /\.\.\/assets\/first\/images\/%E5%9B%BE\.png/)
  assert.match(output, /> \*\*注意权限\*\*/)
})

test('missing image stops before writing any publication files', async t => {
  const f = await fixture(t)
  await f.write('note.md', article('one', '', '# One\n\n![missing](images/missing.png)'))
  await assert.rejects(f.run(), /找不到图片/)
  assert.deepEqual(await fs.readdir(f.rootDir), [])
})

test('duplicate identifiers do not overwrite articles', async t => {
  const f = await fixture(t)
  await f.write('first.md', article('same'))
  await f.write('second.md', article('same'))
  await assert.rejects(f.run(), /重复的论文标识/)
  assert.deepEqual(await fs.readdir(f.rootDir), [])
})

test('rejects links to unpublished notes and missing or unknown note embeds', async t => {
  const f = await fixture(t)
  await f.write('one.md', article('one', '', '# One\n\n[[draft]]'))
  await f.write('draft.md', article('draft', 'draft: true\n'))
  await assert.rejects(f.run(), /未发布的草稿/)
  await f.write('one.md', article('one', '', '# One\n\n[[missing]]'))
  await assert.rejects(f.run(), /笔记链接不存在/)
  await f.write('one.md', article('one', '', '# One\n\n![[draft]]'))
  await assert.rejects(f.run(), /未发布的草稿/)
})

test('cleans only files recorded in its manifest', async t => {
  const f = await fixture(t)
  await f.write('one.md', article('one', '', '# One\n\n![图](images/figure.png)'))
  await f.write('images/figure.png', 'image')
  await f.run()
  const handFile = path.join(f.rootDir, 'ai/security/papers/handwritten.md')
  await fs.writeFile(handFile, '# Keep me')
  await f.write('one.md', article('one', 'draft: true\n'))
  const result = await f.run()
  assert.equal(result.removedPaths.includes('ai/security/papers/one.md'), true)
  assert.equal(result.removedPaths.some(value => value.endsWith('figure.png')), true)
  assert.equal(await fs.readFile(handFile, 'utf8'), '# Keep me')
})

test('rejects assets outside source and corrupted manifests outside managed directories', async t => {
  const f = await fixture(t)
  await f.write('one.md', article('one', '', '# One\n\n![图](../outside.png)'))
  await assert.rejects(f.run(), /超出允许目录/)
  await f.write('one.md', article('one'))
  await f.run()
  await fs.writeFile(path.join(f.rootDir, 'ai/security/.sync-manifest.json'), JSON.stringify({ version: 1, files: ['index.md'] }))
  await assert.rejects(f.run(), /同步清单格式无效/)
})

test('does not overwrite an existing handwritten article', async t => {
  const f = await fixture(t)
  await f.write('one.md', article('one'))
  await fs.mkdir(path.join(f.rootDir, 'ai/security/papers'), { recursive: true })
  await fs.writeFile(path.join(f.rootDir, 'ai/security/papers/one.md'), '# Handwritten')
  await assert.rejects(f.run(), /非同步器管理的文件/)
  assert.equal(await f.read('ai/security/papers/one.md'), '# Handwritten')
})

test('preserves angle links and code examples while removing local provenance metadata', async t => {
  const f = await fixture(t)
  await f.write('one.md', article('one', "title: English paper\nlocal_pdf: 'G:\\private\\paper.pdf'\n", '# 中文论文标题\n\n[原文](<https://example.com/paper>)\n\n[本地PDF](G:\\private\\paper.pdf)\n\n示例命令 `C:\\examples\\file.txt`\n\n```markdown\n> [!NOTE] sample\n```'))
  const result = await f.run()
  const output = await f.read('ai/security/papers/one.md')
  assert.equal(result.notes[0].subtitle, '中文论文标题')
  assert.match(output, /\[原文\]\(<https:\/\/example.com\/paper>\)/)
  assert.doesNotMatch(output, /private|local_pdf/)
  assert.match(output, /`C:\\examples\\file.txt`/)
  assert.match(output, /```markdown\n> \[!NOTE\] sample\n```/)
})

test('uses VitePress compatible heading anchors for Chinese and numbered headings', async t => {
  const f = await fixture(t)
  await f.write('one.md', article('one', '', '# One\n\n[[two#1. 来源、版本与证据|章节]]'))
  await f.write('two.md', article('two', '', '# Two\n\n## 1. 来源、版本与证据'))
  await f.run()
  assert.match(await f.read('ai/security/papers/one.md'), /\/two#_1-来源、版本与证据/)
})
