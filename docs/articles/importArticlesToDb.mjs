/** 批量导入 docs/articles 文章属性与正文到 MySQL（一次性脚本，不随项目运行） */
// 运行：node importArticlesToDb.mjs
// 数据库配置取自项目根目录 .env（缺失时用 server 的默认值）
// 注意！创建/更新者固定为id为1的用户，确保该用户已存在数据库中。
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')

// 复用 server 已安装的依赖，脚本自身不额外引入包
const requireFromServer = createRequire(path.join(ROOT, 'apps/server/package.json'))
requireFromServer('dotenv').config({ path: path.join(ROOT, '.env') })
const mysql = requireFromServer('mysql2/promise')

/** 创建/更新用户 ID */
const CREATOR_ID = 1
const INDEX_PATH = path.join(HERE, 'articles.json')

/** 数据库连接配置，默认值与 apps/server/src/config/env.ts 保持一致 */
const DB_CONFIG = {
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME ?? 'mooncake_ich',
}

/** 校验索引条目的必填字段与数据库字段长度 */
function assertArticle(article) {
  for (const field of ['title', 'category', 'source', 'link', 'file']) {
    if (typeof article[field] !== 'string' || article[field].trim() === '') {
      throw new Error(`articles.json 条目缺少字段 ${field}：${JSON.stringify(article)}`)
    }
  }
  if (article.source.length > 30) {
    throw new Error(`参考来源超过 30 个字符：${article.source}`)
  }
  if (article.link.length > 500) {
    throw new Error(`参考来源链接超过 500 个字符：${article.file}`)
  }
  if (article.category.length > 50) {
    throw new Error(`分类名超过 50 个字符：${article.category}`)
  }
}

/** 解析索引并读取全部正文，任一条目异常即中止 */
async function loadArticles() {
  const articles = JSON.parse(await readFile(INDEX_PATH, 'utf8'))
  if (!Array.isArray(articles) || articles.length === 0) {
    throw new Error('articles.json 为空或格式不正确')
  }
  const prepared = []
  for (const article of articles) {
    assertArticle(article)
    const docBody = await readFile(path.join(HERE, article.file), 'utf8')
    if (!docBody.trim()) {
      throw new Error(`正文为空：${article.file}`)
    }
    prepared.push({
      title: article.title,
      category: article.category,
      reference: article.source,
      link: article.link,
      docBody,
    })
  }
  return prepared
}

/** 写入数据库：有效分类缺省则创建，有效标题已存在的文档跳过 */
async function importArticles(connection, articles) {
  const [categoryRows] = await connection.execute(
    'SELECT id, category_name FROM cake_doc_category WHERE delete_time IS NULL',
  )
  const categoryIdByName = new Map(categoryRows.map((row) => [row.category_name, row.id]))
  const [docRows] = await connection.execute(
    'SELECT doc_title FROM cake_doc WHERE delete_time IS NULL',
  )
  const existingTitles = new Set(docRows.map((row) => row.doc_title))

  let imported = 0
  let skipped = 0

  await connection.beginTransaction()
  try {
    for (const article of articles) {
      let categoryId = categoryIdByName.get(article.category)
      if (categoryId === undefined) {
        const [result] = await connection.execute(
          'INSERT INTO cake_doc_category (category_name) VALUES (?)',
          [article.category],
        )
        categoryId = result.insertId
        categoryIdByName.set(article.category, categoryId)
        console.log(`新增分类：${article.category}（id=${categoryId}）`)
      }

      if (existingTitles.has(article.title)) {
        skipped += 1
        console.log(`跳过已存在：${article.title}`)
        continue
      }

      const [result] = await connection.execute(
        `INSERT INTO cake_doc (doc_title, doc_category_id, doc_reference, doc_reference_link,
          creator_id, updater_id) VALUES (?, ?, ?, ?, ?, ?)`,
        [article.title, categoryId, article.reference, article.link, CREATOR_ID, CREATOR_ID],
      )
      await connection.execute('INSERT INTO cake_doc_body (doc_id, doc_body) VALUES (?, ?)', [
        result.insertId,
        article.docBody,
      ])
      existingTitles.add(article.title)
      imported += 1
      console.log(`[${imported}] 导入：${article.title}`)
    }
    await connection.commit()
  } catch (err) {
    await connection.rollback().catch(() => {})
    throw err
  }

  return { imported, skipped }
}

async function main() {
  const articles = await loadArticles()
  console.log(`共读取 ${articles.length} 篇，准备写入 ${DB_CONFIG.database}@${DB_CONFIG.host}`)

  const connection = await mysql.createConnection(DB_CONFIG)
  try {
    const { imported, skipped } = await importArticles(connection, articles)
    console.log(`导入完成：新增 ${imported} 篇，跳过 ${skipped} 篇`)
  } finally {
    await connection.end()
  }
}

main().catch((err) => {
  console.error('导入失败：', err.message)
  process.exitCode = 1
})
