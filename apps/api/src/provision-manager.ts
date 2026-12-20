import { createAuth } from './auth.js'
import { database } from './database.js'

const username = process.env.MANAGER_USERNAME
const password = process.env.MANAGER_PASSWORD
if (!username || !password) throw new Error('Supply MANAGER_USERNAME and MANAGER_PASSWORD through the environment.')

try {
  const existing = database.prepare('SELECT id FROM user WHERE username = ?').get(username.toLowerCase())
  if (existing) throw new Error('This username already exists; provisioning does not overwrite credentials.')
  const provisioningAuth = createAuth(true)
  await provisioningAuth.api.signUpEmail({
    body: {
      username,
      password,
      name: 'Menu Manager',
      email: `${crypto.randomUUID()}@manager.invalid`,
    },
  })
  console.log("Manager provisioned. Better Auth's own sign-up endpoint stays disabled; self-service signup is /api/signup.")
} finally {
  database.close()
}
