import { getMigrations } from 'better-auth/db/migration'
import { auth } from './auth.js'
import { database } from './database.js'
import { migrateMenu } from './menu.js'

try {
  const migrations = await getMigrations(auth.options)
  await migrations.runMigrations()
  migrateMenu()
  console.log('Authentication and menu migrations applied.')
} finally {
  database.close()
}
