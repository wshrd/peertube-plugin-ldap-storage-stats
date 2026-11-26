'use strict'

const { UNASSIGNED_LABEL } = require('./department-store')

function buildTotalFileSizeSql (userIdExpr) {
  const videoChannelJoin = 'INNER JOIN "videoChannel" ON "videoChannel"."id" = "video"."channelId" ' +
    'INNER JOIN "account" ON "videoChannel"."accountId" = "account"."id" ' +
    `WHERE "account"."userId" = ${userIdExpr}`

  const webVideoFiles = 'SELECT "videoFile"."size" AS "size", "video"."id" AS "videoId" FROM "videoFile" ' +
    'INNER JOIN "video" ON "videoFile"."videoId" = "video"."id" AND "video"."isLive" IS FALSE ' +
    videoChannelJoin

  const hlsFiles = 'SELECT "videoFile"."size" AS "size", "video"."id" AS "videoId" FROM "videoFile" ' +
    'INNER JOIN "videoStreamingPlaylist" ON "videoFile"."videoStreamingPlaylistId" = "videoStreamingPlaylist".id ' +
    'INNER JOIN "video" ON "videoStreamingPlaylist"."videoId" = "video"."id" AND "video"."isLive" IS FALSE ' +
    videoChannelJoin

  return 'SELECT COALESCE(SUM("size"), 0) AS "total" ' +
    'FROM (' +
    'SELECT SUM("t1"."size") AS "size" FROM (' + webVideoFiles + ' UNION ' + hlsFiles + ') t1 ' +
    'GROUP BY "t1"."videoId"' +
    ') t2'
}

async function listUsersWithStorage (database, ldapPluginNpm) {
  const totalSizeSql = buildTotalFileSizeSql('u.id')

  const sql = `
    SELECT
      u.id,
      u.username,
      u.email,
      u."pluginAuth",
      u."lastLoginDate",
      (${totalSizeSql}) AS "totalBytes",
      (
        SELECT COUNT(v.id)
        FROM video v
        INNER JOIN "videoChannel" vc ON vc.id = v."channelId"
        INNER JOIN account a ON a.id = vc."accountId"
        WHERE a."userId" = u.id
      ) AS "videosCount"
    FROM "user" u
    WHERE u.blocked = false
    ORDER BY u.username ASC
  `

  const rows = await database.query(sql, { type: 'SELECT' })
  return (rows || []).map(row => ({
    id: Number(row.id),
    username: row.username,
    email: row.email,
    pluginAuth: row.pluginAuth,
    isLdap: row.pluginAuth === ldapPluginNpm,
    totalBytes: Number(row.totalBytes || 0),
    videosCount: Number(row.videosCount || 0),
    lastLoginDate: row.lastLoginDate || null
  }))
}

function aggregateByDepartment (users, departmentMap, getDepartmentForUser, getLdapAccountDisabled) {
  const departments = new Map()

  for (const user of users) {
    const department = getDepartmentForUser(departmentMap, user.id)
    const current = departments.get(department) || {
      department,
      usersCount: 0,
      videosCount: 0,
      totalBytes: 0,
      users: []
    }

    current.usersCount += 1
    current.videosCount += user.videosCount
    current.totalBytes += user.totalBytes
    current.users.push({
      id: user.id,
      username: user.username,
      email: user.email,
      isLdap: user.isLdap,
      totalBytes: user.totalBytes,
      videosCount: user.videosCount,
      department,
      ldapAccountDisabled: getLdapAccountDisabled(departmentMap, user.id, user.isLdap)
    })

    departments.set(department, current)
  }

  const rows = Array.from(departments.values())
    .sort((a, b) => b.totalBytes - a.totalBytes || a.department.localeCompare(b.department))

  const totals = rows.reduce((acc, row) => {
    acc.usersCount += row.usersCount
    acc.videosCount += row.videosCount
    acc.totalBytes += row.totalBytes
    return acc
  }, { usersCount: 0, videosCount: 0, totalBytes: 0 })

  return { rows, totals }
}

function filterZeroStorageStats (rows) {
  const departments = rows
    .map(row => {
      const users = row.users.filter(user => user.totalBytes > 0)
      return {
        ...row,
        users,
        usersCount: users.length,
        videosCount: users.reduce((sum, user) => sum + user.videosCount, 0),
        totalBytes: users.reduce((sum, user) => sum + user.totalBytes, 0)
      }
    })
    .filter(row => row.totalBytes > 0)

  const totals = departments.reduce((acc, row) => {
    acc.usersCount += row.usersCount
    acc.videosCount += row.videosCount
    acc.totalBytes += row.totalBytes
    return acc
  }, { usersCount: 0, videosCount: 0, totalBytes: 0 })

  return { departments, totals }
}

function formatDepartmentForExport (record) {
  const department = String(record?.department || '').trim()
  if (!department || department === UNASSIGNED_LABEL) return ''
  return department
}

async function buildAdDisabledUsersReport ({ database, storageManager, ldapPluginNpm }) {
  const { getAll } = require('./department-store')
  const departmentMap = await getAll(storageManager)
  const users = await listUsersWithStorage(database, ldapPluginNpm)
  const usersById = new Map(users.map(user => [ user.id, user ]))

  const rows = []

  for (const record of Object.values(departmentMap)) {
    if (record?.ldapAccountDisabled !== true) continue

    const user = usersById.get(Number(record.userId))
    if (!user) continue

    rows.push({
      id: user.id,
      username: record.username || user.username,
      email: record.email || user.email,
      department: formatDepartmentForExport(record),
      manager: record.managerCn || record.manager || '',
      managerDepartment: String(record.managerDepartment || '').trim(),
      videosCount: user.videosCount,
      totalBytes: user.totalBytes,
      lastLoginDate: user.lastLoginDate || null
    })
  }

  rows.sort((a, b) => {
    const deptA = a.managerDepartment || a.department || ''
    const deptB = b.managerDepartment || b.department || ''
    return deptA.localeCompare(deptB, 'ru') ||
      a.manager.localeCompare(b.manager, 'ru') ||
      a.username.localeCompare(b.username, 'ru')
  })

  return rows
}

async function buildStatsReport ({ database, storageManager, ldapPluginNpm }) {
  const { getAll, getDepartmentForUser, getLdapAccountDisabled, getSyncMeta } = require('./department-store')

  const [ users, departmentMap, syncMeta ] = await Promise.all([
    listUsersWithStorage(database, ldapPluginNpm),
    getAll(storageManager),
    getSyncMeta(storageManager)
  ])

  const { rows } = aggregateByDepartment(
    users,
    departmentMap,
    getDepartmentForUser,
    getLdapAccountDisabled
  )

  const departments = rows.map(row => ({
    department: row.department,
    usersCount: row.usersCount,
    videosCount: row.videosCount,
    totalBytes: row.totalBytes,
    users: row.users
      .slice()
      .sort((a, b) => b.totalBytes - a.totalBytes || a.username.localeCompare(b.username))
      .map(user => ({
        id: user.id,
        username: user.username,
        email: user.email,
        videosCount: user.videosCount,
        totalBytes: user.totalBytes,
        isLdap: user.isLdap,
        ldapAccountDisabled: user.ldapAccountDisabled
      }))
  }))

  const filtered = filterZeroStorageStats(departments)
  const adDisabledUsers = await buildAdDisabledUsersReport({
    database,
    storageManager,
    ldapPluginNpm
  })

  return {
    syncMeta,
    departments: filtered.departments,
    totals: filtered.totals,
    adDisabledUsers
  }
}

module.exports = {
  listUsersWithStorage,
  aggregateByDepartment,
  filterZeroStorageStats,
  buildAdDisabledUsersReport,
  buildStatsReport
}
