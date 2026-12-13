import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const defaultPath = fileURLToPath(new URL('../data/emenu.sqlite', import.meta.url))
const databasePath = process.env.DATABASE_PATH ? resolve(process.env.DATABASE_PATH) : defaultPath
mkdirSync(dirname(databasePath), { recursive: true })
export const database = new DatabaseSync(databasePath)
database.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
