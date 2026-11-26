'use strict'

const { LDAP_PLUGIN_NPM } = require('../config/settings')
const { loadLdapPluginSettings } = require('./ldap-config')
const { lookupUserDepartment } = require('./ldap-client')
const { getAll, saveAll, saveSyncMeta, normalizeDepartment } = require('./department-store')

function logSyncResult (meta) {
  const errorCount = Array.isArray(meta.errors) ? meta.errors.length : 0
  console.log(
    `[ldap-storage-stats] Sync done: processed=${meta.usersProcessed}, notFound=${meta.notFound}, withDepartment=${meta.withDepartment ?? 0}, foundDisabled=${meta.foundDisabled ?? 0}, errors=${errorCount}` +
    (meta.departmentAttribute ? `, attribute=${meta.departmentAttribute}` : '')
  )
}

function logFoundDisabledUsers (foundDisabledUsers) {
  if (!foundDisabledUsers.length) return

  console.warn(`[ldap-storage-stats] LDAP users found with disabled-inclusive AD search (${foundDisabledUsers.length}):`)
  for (const user of foundDisabledUsers) {
    const loginInfo = user.lastLogin
      ? `lastLogin=${user.lastLogin}`
      : `lastLogin=never created=${user.createdAt || '-'}`
    console.warn(
      `[ldap-storage-stats] LDAP user found (AD disabled): username=${user.username} userId=${user.userId} department=${user.department || '-'} manager=${user.manager || '-'} ${loginInfo}`
    )
  }
}

function logNotFoundUsers (notFoundUsers) {
  if (!notFoundUsers.length) return

  console.warn(`[ldap-storage-stats] LDAP users not found in AD (${notFoundUsers.length}):`)
  for (const user of notFoundUsers) {
    const loginInfo = user.lastLogin
      ? `lastLogin=${user.lastLogin}`
      : `lastLogin=never created=${user.createdAt || '-'}`
    console.warn(
      `[ldap-storage-stats] LDAP user not found in AD: username=${user.username} userId=${user.userId} ${loginInfo}`
    )
  }
}

function formatLoginDate (value) {
  if (!value) return null
  try {
    return new Date(value).toISOString()
  } catch (_) {
    return String(value)
  }
}

async function listLdapUsers (database) {
  const rows = await database.query(
    `SELECT id, username, email, "lastLoginDate", "createdAt" FROM "user" WHERE "pluginAuth" = :pluginAuth AND blocked = false ORDER BY username ASC`,
    {
      replacements: { pluginAuth: LDAP_PLUGIN_NPM },
      type: 'SELECT'
    }
  )

  return (rows || []).map(row => ({
    id: Number(row.id),
    username: row.username,
    email: row.email,
    lastLoginDate: row.lastLoginDate,
    createdAt: row.createdAt
  }))
}

async function syncDepartmentsFromLdap ({ database, storageManager, settingsManager }) {
  const ldapConfigResult = await loadLdapPluginSettings(database)
  if (!ldapConfigResult.ok) {
    return { ok: false, error: ldapConfigResult.error }
  }

  const departmentAttribute = await settingsManager.getSetting('department-attribute') || 'department'
  const users = await listLdapUsers(database)

  if (!users.length) {
    const meta = {
      lastSyncAt: new Date().toISOString(),
      usersProcessed: 0,
      usersUpdated: 0,
      notFound: 0,
      withDepartment: 0,
      departmentAttribute,
      errors: []
    }
    await saveSyncMeta(storageManager, meta)
    logSyncResult(meta)
    return {
      ok: true,
      message: 'No LDAP users found in PeerTube.',
      meta
    }
  }

  const existingMap = await getAll(storageManager)
  const nextMap = { ...existingMap }
  const errors = []
  const notFoundUsers = []
  const foundDisabledUsers = []
  let usersUpdated = 0
  let notFound = 0
  let withDepartment = 0
  let foundDisabled = 0

  for (const user of users) {
    try {
      const lookup = await lookupUserDepartment(
        ldapConfigResult.settings,
        user.username,
        departmentAttribute,
        user.email
      )

      if (!lookup.found) {
        notFound += 1
        notFoundUsers.push({
          userId: user.id,
          username: user.username,
          lastLogin: formatLoginDate(user.lastLoginDate),
          createdAt: formatLoginDate(user.createdAt)
        })
      } else {
        if (lookup.foundViaDisabledPass) {
          foundDisabled += 1
          foundDisabledUsers.push({
            userId: user.id,
            username: user.username,
            department: lookup.department || '',
            manager: lookup.managerCn || lookup.manager || '',
            managerDepartment: lookup.managerDepartment || '',
            lastLogin: formatLoginDate(user.lastLoginDate),
            createdAt: formatLoginDate(user.createdAt),
            accountDisabled: lookup.accountDisabled === true
          })
        }
        if (lookup.department) {
          withDepartment += 1
        }
      }

      const department = normalizeDepartment(lookup.department)
      nextMap[String(user.id)] = {
        userId: user.id,
        username: user.username,
        email: user.email,
        department,
        manager: lookup.manager || '',
        managerCn: lookup.managerCn || '',
        managerDepartment: lookup.managerDepartment || '',
        ldapFound: lookup.found,
        ldapAccountDisabled: lookup.accountDisabled === true,
        ldapFoundViaDisabledPass: lookup.foundViaDisabledPass === true,
        syncedAt: new Date().toISOString()
      }
      usersUpdated += 1
    } catch (err) {
      console.warn(`[ldap-storage-stats] LDAP sync failed for user ${user.username}:`, err.message || err)
      errors.push({ username: user.username, error: err.message })
    }
  }

  await saveAll(storageManager, nextMap)

  const meta = {
    lastSyncAt: new Date().toISOString(),
    usersProcessed: users.length,
    usersUpdated,
    notFound,
    withDepartment,
    foundDisabled,
    departmentAttribute,
    errors
  }
  await saveSyncMeta(storageManager, meta)
  logSyncResult(meta)
  logFoundDisabledUsers(foundDisabledUsers)
  logNotFoundUsers(notFoundUsers)

  return {
    ok: true,
    message: `Synced ${usersUpdated} LDAP users.`,
    meta
  }
}

module.exports = {
  syncDepartmentsFromLdap,
  listLdapUsers
}
