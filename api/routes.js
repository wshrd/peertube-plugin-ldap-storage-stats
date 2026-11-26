'use strict'

const { LDAP_PLUGIN_NPM } = require('../config/settings')
const { syncDepartmentsFromLdap } = require('../services/ldap-sync')
const { buildStatsReport } = require('../services/storage-stats')
const { getDepartmentForUser, getAll, getSyncMeta } = require('../services/department-store')
const { formatBytes } = require('../utils/format-bytes')

module.exports = function installRoutes (opts) {
  const {
    router,
    requireAdmin,
    peertubeHelpers,
    settingsManager,
    storageManager
  } = opts || {}

  if (!router) return

  const database = peertubeHelpers.database

  router.get('/stats', requireAdmin, async (req, res) => {
    try {
      const report = await buildStatsReport({
        database,
        storageManager,
        ldapPluginNpm: LDAP_PLUGIN_NPM
      })

      return res.json({
        ...report,
        formatted: {
          totals: {
            totalBytes: formatBytes(report.totals.totalBytes)
          },
          departments: report.departments.map(row => ({
            ...row,
            totalBytesFormatted: formatBytes(row.totalBytes)
          }))
        }
      })
    } catch (err) {
      console.error('[ldap-storage-stats] Failed to build stats report:', err.message || err)
      return res.status(500).json({ error: 'internal_error', message: err.message })
    }
  })

  router.get('/departments/:userId', requireAdmin, async (req, res) => {
    try {
      const userId = String(req.params.userId)
      const [ map, meta ] = await Promise.all([
        getAll(storageManager),
        getSyncMeta(storageManager)
      ])

      return res.json({
        userId: Number(userId),
        department: getDepartmentForUser(map, userId),
        record: map[userId] || null,
        syncMeta: meta
      })
    } catch (err) {
      console.error('[ldap-storage-stats] Failed to load user department:', err.message || err)
      return res.status(500).json({ error: 'internal_error', message: err.message })
    }
  })

  router.post('/sync', requireAdmin, async (req, res) => {
    try {
      const result = await syncDepartmentsFromLdap({
        database,
        storageManager,
        settingsManager
      })

      if (!result.ok) {
        return res.status(400).json(result)
      }

      const report = await buildStatsReport({
        database,
        storageManager,
        ldapPluginNpm: LDAP_PLUGIN_NPM
      })

      return res.json({
        ...result,
        stats: report
      })
    } catch (err) {
      console.error('[ldap-storage-stats] LDAP sync failed:', err.message || err)
      return res.status(500).json({ error: 'internal_error', message: err.message })
    }
  })
}
