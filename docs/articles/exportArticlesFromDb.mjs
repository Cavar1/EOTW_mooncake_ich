/** 从 MySQL 导出文章属性与正文到 docs/articles（一次性脚本，不随项目运行） */
// 运行：node exportArticlesFromDb.mjs
// 数据库配置取自项目根目录 .env（缺失时用 server 的默认值）
// 行为：以数据库为唯一数据源，重写本目录下的 articles.json 与全部 .md 文件；
//       目录里不再属于数据库索引的旧 .md 文件会被删除。
import { readFile, readdir, writeFile, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')

// 复用 server 已安装的依赖，脚本自身不额外引入包
const requireFromServer = createRequire(path.join(ROOT, 'apps/server/package.json'))
requireFromServer('dotenv').config({ path: path.join(ROOT, '.env') })
const mysql = requireFromServer('mysql2/promise')

const INDEX_PATH = path.join(HERE, 'articles.json')

/** 数据库连接配置，默认值与 apps/server/src/config/env.ts 保持一致 */
const DB_CONFIG = {
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? '1234',
  database: process.env.DB_NAME ?? 'mooncake_ich',
}

/** 文件名不允许出现的 Windows 非法字符，映射为合法替代符 */
const FILENAME_ILLEGAL = /[\\/:*?"<>|]/g
const FILENAME_REPLACEMENTS = {
  '\\': '＼',
  '/': '／',
  ':': '：',
  '*': '＊',
  '?': '？',
  '"': '”',
  '<': '＜',
  '>': '＞',
  '|': '｜',
}

/** 标题转文件名（保留可读性，仅替换非法字符并去掉首尾空白与句点） */
function toFileName(title) {
  const safe = title
    .replace(FILENAME_ILLEGAL, (ch) => FILENAME_REPLACEMENTS[ch] ?? '')
    .replace(/[.\s]+$/, '')
    .trim()
  return `${safe}.md`
}

async function loadArticles(connection) {
  const [rows] = await connection.execute(
    `SELECT d.id, d.doc_title, c.category_name, d.doc_reference, d.doc_reference_link,
            b.doc_body
       FROM cake_doc d
       JOIN cake_doc_category c ON c.id = d.doc_category_id AND c.delete_time IS NULL
       JOIN cake_doc_body b ON b.doc_id = d.id
      WHERE d.delete_time IS NULL
      ORDER BY d.id ASC`,
  )
  if (rows.length === 0) {
    throw new Error('数据库中没有有效文档（cake_doc 全被软删除？）')
  }
  const seen = new Set()
  return rows.map((row, index) => {
    const file = `${String(index + 1).padStart(3, '0')}-${toFileName(row.doc_title)}`
    if (seen.has(file)) {
      throw new Error(`文件名重复：${file}`)
    }
    seen.add(file)
    return {
      title: row.doc_title,
      category: row.category_name,
      source: row.doc_reference,
      link: row.doc_reference_link,
      file,
      docBody: row.doc_body,
    }
  })
}

async function exportArticles(connection, articles) {
  const keepFiles = new Set(articles.map((a) => a.file))
  const removed = []

  // 清掉目录里不再属于数据库索引的旧 .md 文件
  for (const entry of await readdir(HERE)) {
    if (entry.endsWith('.md') && !keepFiles.has(entry)) {
      await unlink(path.join(HERE, entry))
      removed.push(entry)
    }
  }

  for (const article of articles) {
    await writeFile(path.join(HERE, article.file), article.docBody, 'utf8')
  }

  const index = articles.map(({ docBody, ...meta }) => meta)
  await writeFile(INDEX_PATH, JSON.stringify(index, null, 2) + '\n', 'utf8')

  return { removed }
}

async function main() {
  const connection = await mysql.createConnection(DB_CONFIG)
  try {
    const articles = await loadArticles(connection)
    console.log(`从 ${DB_CONFIG.database}@${DB_CONFIG.host} 读取到 ${articles.length} 篇有效文档`)

    const { removed } = await exportArticles(connection, articles)
    if (removed.length > 0) {
      console.log(`清理旧文件 ${removed.length} 个：`)
      for (const name of removed) console.log(`  - ${name}`)
    }
    console.log(`导出完成：${articles.length} 个 .md + articles.json`)
  } finally {
    await connection.end()
  }
}

main().catch((err) => {
  console.error('导出失败：', err.message)
  process.exitCode = 1
})
