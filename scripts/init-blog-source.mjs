import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const configPath = path.join(projectRoot, 'scripts/blog.config.json')
const starterTopics = ['AI', 'CTF', '嵌入式', '项目', '随笔']

async function writeIfMissing(target, content) {
  await fs.mkdir(path.dirname(target), { recursive: true })
  try {
    await fs.writeFile(target, content, { encoding: 'utf8', flag: 'wx' })
    return true
  } catch (error) {
    if (error.code === 'EEXIST') return false
    throw error
  }
}

async function main() {
  const args = process.argv.slice(2)
  let sourceDir
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--source' && args[index + 1]) sourceDir = args[++index]
    else if (args[index] === '--help') {
      console.log('用法：node scripts/init-blog-source.mjs [--source 博客源目录]')
      return
    } else throw new Error(`不支持的参数：${args[index]}`)
  }
  if (!sourceDir) {
    const config = JSON.parse(await fs.readFile(configPath, 'utf8'))
    sourceDir = config.sourceDir
  }
  if (!sourceDir) throw new Error('未配置博客源目录，请检查 scripts/blog.config.json。')
  sourceDir = path.resolve(sourceDir)
  if (path.resolve(sourceDir) === projectRoot || sourceDir.startsWith(`${projectRoot}${path.sep}`)) {
    throw new Error('博客源目录必须与网站代码目录分开。')
  }

  let created = 0
  const rootConfig = JSON.stringify({ title: '个人博客', routeBase: '/blog' }, null, 2) + '\n'
  if (await writeIfMissing(path.join(sourceDir, '_blog.json'), rootConfig)) created++
  if (await writeIfMissing(path.join(sourceDir, 'index.md'), '# 个人博客\n')) created++
  for (const topic of starterTopics) {
    const folder = path.join(sourceDir, topic)
    await fs.mkdir(folder, { recursive: true })
    if (await writeIfMissing(path.join(folder, 'index.md'), `# ${topic}\n`)) created++
  }
  console.log(`博客目录已就绪：${sourceDir}（新增 ${created} 个文件；已有文件未覆盖）`)
}

main().catch(error => {
  console.error(`博客目录初始化失败：${error.message}`)
  process.exitCode = 1
})
