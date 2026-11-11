import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { run, publishResearch } from './publish-research.mjs'

const git = (cwd, ...args) => run('git', args, { cwd })

async function fixture(t) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'research-publish-test-'))
  const root = path.join(temp, 'repo')
  const remote = path.join(temp, 'remote.git')
  await fs.mkdir(root)
  await git(temp, 'init', '--bare', remote)
  await git(root, 'init', '-b', 'main')
  await git(root, 'config', 'core.autocrlf', 'false')
  await git(root, 'config', 'user.email', 'test@example.com')
  await git(root, 'config', 'user.name', 'Research test')
  await fs.writeFile(path.join(root, 'index.md'), 'initial home\n')
  await fs.writeFile(path.join(root, 'unrelated.md'), 'initial other\n')
  await git(root, 'add', 'index.md', 'unrelated.md')
  await git(root, 'commit', '-m', 'initial')
  await git(root, 'remote', 'add', 'origin', remote)
  await git(root, 'push', '-u', 'origin', 'main')
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(temp)), path.resolve(os.tmpdir()))
    assert.ok(path.basename(temp).startsWith('research-publish-test-'))
    await fs.rm(temp, { recursive: true, force: true })
  })
  return { root, remote, temp }
}

async function syncFixture({ rootDir }) {
  const note = 'ai/security/papers/example.md'
  await fs.mkdir(path.dirname(path.join(rootDir, note)), { recursive: true })
  await fs.writeFile(path.join(rootDir, note), '# Published note\n')
  return { generatedPaths: [note], removedPaths: [] }
}

test('只提交发布清单，保留其他已暂存和未暂存改动；构建使用实际候选快照', async (t) => {
  const { root } = await fixture(t)
  await fs.writeFile(path.join(root, 'unrelated.md'), 'staged other\n')
  await git(root, 'add', 'unrelated.md')
  await fs.writeFile(path.join(root, 'unrelated.md'), 'working other\n')
  await fs.writeFile(path.join(root, 'index.md'), 'new home\n')
  await fs.mkdir(path.join(root, 'ai/security'), { recursive: true })
  await fs.writeFile(path.join(root, 'ai/security/handwritten.md'), '# Not managed\n')
  const stagedBefore = (await git(root, 'show', ':unrelated.md')).stdout
  const messages = []
  await publishResearch({ rootDir: root, syncFn: syncFixture, log: (value) => messages.push(value), buildFn: async (candidate) => {
    assert.equal(await fs.readFile(path.join(candidate, 'unrelated.md'), 'utf8'), 'initial other\n')
    assert.equal(await fs.readFile(path.join(candidate, 'index.md'), 'utf8'), 'new home\n')
    assert.equal(await fs.readFile(path.join(candidate, 'ai/security/papers/example.md'), 'utf8'), '# Published note\n')
    await assert.rejects(fs.access(path.join(candidate, 'ai/security/handwritten.md')))
  } })
  assert.equal((await git(root, 'show', ':unrelated.md')).stdout, stagedBefore)
  assert.equal(await fs.readFile(path.join(root, 'unrelated.md'), 'utf8'), 'working other\n')
  const committed = (await git(root, 'diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD')).stdout.split('\n')
  assert.deepEqual(committed.sort(), ['ai/security/papers/example.md', 'index.md'])
  assert.ok(messages.at(-1).startsWith('已推送'))
})

test('构建失败不会创建提交，不改变其他暂存内容', async (t) => {
  const { root } = await fixture(t)
  const head = (await git(root, 'rev-parse', 'HEAD')).stdout
  await fs.writeFile(path.join(root, 'unrelated.md'), 'staged other\n')
  await git(root, 'add', 'unrelated.md')
  await assert.rejects(publishResearch({ rootDir: root, syncFn: syncFixture, log: () => {}, buildFn: async () => { throw new Error('bad build') } }), /bad build/)
  assert.equal((await git(root, 'rev-parse', 'HEAD')).stdout, head)
  assert.equal((await git(root, 'show', ':unrelated.md')).stdout, 'staged other')
})

test('推送失败保留本地提交，且不报告成功', async (t) => {
  const { root, remote, temp } = await fixture(t)
  const messages = []
  await assert.rejects(publishResearch({ rootDir: root, syncFn: syncFixture, log: (value) => messages.push(value), buildFn: async () => {
    // 远程检查后模拟网络/仓库不可用；安全重命名在本测试临时目录内。
    assert.equal(path.dirname(remote), temp)
    await fs.rename(remote, path.join(temp, 'unavailable.git'))
  } }), /推送未完成/)
  assert.equal((await git(root, 'show', 'HEAD:ai/security/papers/example.md')).stdout, '# Published note')
  assert.ok(messages.every((value) => !value.startsWith('已推送')))
})

test('拒绝把之前无关的本地提交推送到网页', async (t) => {
  const { root } = await fixture(t)
  await fs.writeFile(path.join(root, 'unrelated.md'), 'unpublished change\n')
  await git(root, 'add', 'unrelated.md')
  await git(root, 'commit', '-m', 'unrelated work')
  await assert.rejects(publishResearch({ rootDir: root, syncFn: syncFixture, log: () => {}, buildFn: async () => {} }), /不属于研究笔记发布/)
})

test('拒绝非main分支', async (t) => {
  const { root } = await fixture(t)
  await git(root, 'checkout', '-b', 'other')
  await assert.rejects(publishResearch({ rootDir: root, syncFn: syncFixture, log: () => {} }), /切换到 main/)
})

async function publishedFixture(t) {
  const f = await fixture(t)
  const old = 'ai/security/papers/old.md'
  const manifest = 'ai/security/.sync-manifest.json'
  await fs.mkdir(path.join(f.root, 'ai/security/papers'), { recursive: true })
  await fs.writeFile(path.join(f.root, old), '# Old note\n')
  await fs.writeFile(path.join(f.root, manifest), JSON.stringify({ version: 1, files: [old] }))
  await git(f.root, 'add', old, manifest)
  await git(f.root, 'commit', '-m', 'previous publication')
  await git(f.root, 'push')
  // A preview already removed the note, then a second sync no longer reports it.
  await fs.unlink(path.join(f.root, old))
  await fs.writeFile(path.join(f.root, manifest), JSON.stringify({ version: 1, files: [] }))
  const syncFn = async () => ({ generatedPaths: [manifest], removedPaths: [] })
  return { ...f, old, manifest, syncFn }
}

test('预览已删除的文章在发布时仍被删除，包括已暂存删除', async t => {
  const f = await publishedFixture(t)
  await git(f.root, 'add', '--all', f.old)
  await publishResearch({ rootDir: f.root, syncFn: f.syncFn, log: () => {}, buildFn: async candidate => {
    await assert.rejects(fs.access(path.join(candidate, f.old)))
  } })
  assert.notEqual((await run('git', ['cat-file', '-e', `HEAD:${f.old}`], { cwd: f.root, allowFailure: true })).code, 0)
})

test('删除提交推送失败后可重试，不把自己的删除误认为无关提交', async t => {
  const f = await publishedFixture(t)
  const unavailable = path.join(f.temp, 'unavailable.git')
  await assert.rejects(publishResearch({ rootDir: f.root, syncFn: f.syncFn, log: () => {}, buildFn: async () => {
    await fs.rename(f.remote, unavailable)
  } }), /推送未完成/)
  await fs.rename(unavailable, f.remote)
  const result = await publishResearch({ rootDir: f.root, syncFn: f.syncFn, log: () => {}, buildFn: async () => {} })
  assert.equal(result.committed, false)
  assert.equal((await git(f.root, 'rev-parse', 'HEAD')).stdout, (await git(f.root, 'rev-parse', 'origin/main')).stdout)
})

test('仅检查模式验证快照，不提交或改变暂存内容', async t => {
  const { root } = await fixture(t)
  const head = (await git(root, 'rev-parse', 'HEAD')).stdout
  await fs.writeFile(path.join(root, 'unrelated.md'), 'staged other\n')
  await git(root, 'add', 'unrelated.md')
  const indexBefore = (await git(root, 'diff', '--cached')).stdout
  const result = await publishResearch({ rootDir: root, syncFn: syncFixture, checkOnly: true, fetchRemote: false, log: () => {}, buildFn: async () => {} })
  assert.equal(result.checked, true)
  assert.equal((await git(root, 'rev-parse', 'HEAD')).stdout, head)
  assert.equal((await git(root, 'diff', '--cached')).stdout, indexBefore)
})
