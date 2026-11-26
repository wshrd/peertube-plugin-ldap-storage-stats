const PLUGIN_NPM_NAME = 'peertube-plugin-ldap-storage-stats'
const ROOT_ID = 'ldap-storage-stats-admin-root'

async function register ({ registerHook, peertubeHelpers }) {
  const getAuthHeaders = async () => {
    try {
      if (typeof peertubeHelpers.getAuthHeader === 'function') {
        const headers = await peertubeHelpers.getAuthHeader()
        if (headers) return headers
      }
    } catch (_) {}

    try {
      const token = window.localStorage && (
        localStorage.getItem('access_token') ||
        localStorage.getItem('peertube-token')
      )
      if (token) return { Authorization: `Bearer ${token}` }
    } catch (_) {}

    return {}
  }

  const translate = async (key, fallback) => {
    try {
      if (typeof peertubeHelpers.translate === 'function') {
        return await peertubeHelpers.translate(key)
      }
    } catch (_) {}
    return fallback
  }

  const formatBytes = (bytes) => {
    const value = Number(bytes) || 0
    if (value === 0) return '0 B'
    const units = [ 'B', 'KB', 'MB', 'GB', 'TB' ]
    const exponent = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1)
    const scaled = value / Math.pow(1024, exponent)
    return `${scaled.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`
  }

  const formatDate = (value) => {
    if (!value) return '—'
    try {
      return new Date(value).toLocaleString()
    } catch (_) {
      return String(value)
    }
  }

  const escapeHtml = (value) => {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  const csvEscape = (value) => {
    const str = String(value ?? '')
    if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`
    return str
  }

  const downloadCsv = (filename, content) => {
    const blob = new Blob([ `\uFEFF${content}` ], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
  }

  const buildStatsCsv = (rows, totals, labels) => {
    const lines = [
      [
        labels.departmentCol,
        labels.usersCol,
        labels.videosCol,
        labels.storageCol,
        labels.storageBytesCol
      ].map(csvEscape).join(',')
    ]

    for (const row of rows) {
      lines.push([
        row.department,
        row.usersCount,
        row.videosCount,
        formatBytes(row.totalBytes),
        row.totalBytes
      ].map(csvEscape).join(','))
    }

    lines.push([
      labels.totalLabel,
      totals.usersCount || 0,
      totals.videosCount || 0,
      formatBytes(totals.totalBytes || 0),
      totals.totalBytes || 0
    ].map(csvEscape).join(','))

    return lines.join('\r\n')
  }

  const buildUsersCsv = (rows, labels, formatAdDisabled) => {
    const lines = [
      [
        labels.departmentCol,
        labels.usernameCol,
        labels.emailCol,
        labels.adDisabledCol,
        labels.videosCol,
        labels.storageCol,
        labels.storageBytesCol
      ].map(csvEscape).join(',')
    ]

    for (const row of rows) {
      for (const user of row.users || []) {
        lines.push([
          row.department,
          user.username,
          user.email || '',
          formatAdDisabled(user.ldapAccountDisabled),
          user.videosCount || 0,
          formatBytes(user.totalBytes || 0),
          user.totalBytes || 0
        ].map(csvEscape).join(','))
      }
    }

    return lines.join('\r\n')
  }

  const buildAdDisabledCsv = (rows, labels, formatLastLogin) => {
    const lines = [
      [
        labels.departmentCol,
        labels.managerCol,
        labels.managerDepartmentCol,
        labels.usernameCol,
        labels.emailCol,
        labels.lastLoginCol,
        labels.videosCol,
        labels.storageCol,
        labels.storageBytesCol
      ].map(csvEscape).join(',')
    ]

    for (const row of rows) {
      lines.push([
        row.department || '',
        row.manager || '',
        row.managerDepartment || '',
        row.username,
        row.email || '',
        formatLastLogin(row.lastLoginDate),
        row.videosCount || 0,
        formatBytes(row.totalBytes || 0),
        row.totalBytes || 0
      ].map(csvEscape).join(','))
    }

    return lines.join('\r\n')
  }

  const getRouterBase = () => {
    if (typeof peertubeHelpers.getBaseRouterRoute === 'function') {
      return peertubeHelpers.getBaseRouterRoute()
    }
    return '/plugins/ldap-storage-stats/router'
  }

  const fetchStats = async () => {
    const headers = await getAuthHeaders()
    const response = await fetch(`${getRouterBase()}/stats`, {
      headers,
      credentials: 'include'
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(data.message || data.error || `HTTP ${response.status}`)
    }
    return data
  }

  const runSync = async () => {
    const headers = {
      ...(await getAuthHeaders()),
      'Content-Type': 'application/json'
    }
    const response = await fetch(`${getRouterBase()}/sync`, {
      method: 'POST',
      headers,
      credentials: 'include'
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(data.error || data.message || `HTTP ${response.status}`)
    }
    return data
  }

  const renderStatsTable = async (container, stats) => {
    const rows = (stats && stats.departments) || []
    const totals = (stats && stats.totals) || { usersCount: 0, videosCount: 0, totalBytes: 0 }
    const syncMeta = (stats && stats.syncMeta) || {}
    const adDisabledUsers = (stats && stats.adDisabledUsers) || []

    const [
      title,
      syncButton,
      departmentCol,
      usersCol,
      videosCol,
      storageCol,
      totalLabel,
      emptyText,
      lastSyncLabel,
      syncingText,
      syncDoneText,
      syncFailedText,
      loadFailedText,
      retryText,
      syncSummaryLabel,
      syncNotFoundLabel,
      syncWithDepartmentLabel,
      syncErrorsLabel,
      exportCsvButton,
      exportUsersCsvButton,
      exportAdDisabledCsvButton,
      storageBytesCol,
      usernameCol,
      emailCol,
      adDisabledCol,
      managerCol,
      managerDepartmentCol,
      lastLoginCol,
      yesLabel,
      noLabel,
      unknownLabel
    ] = await Promise.all([
      translate('Storage by department', 'Storage by department'),
      translate('Update from AD', 'Update from AD'),
      translate('Department', 'Department'),
      translate('Users', 'Users'),
      translate('Videos', 'Videos'),
      translate('Storage', 'Storage'),
      translate('Total', 'Total'),
      translate('No data yet. Run sync from Active Directory.', 'No data yet. Run sync from Active Directory.'),
      translate('Last sync:', 'Last sync:'),
      translate('Syncing...', 'Syncing...'),
      translate('Sync completed', 'Sync completed'),
      translate('Sync failed', 'Sync failed'),
      translate('Failed to load statistics', 'Failed to load statistics'),
      translate('Retry', 'Retry'),
      translate('Processed {{count}} LDAP users', 'Processed {{count}} LDAP users'),
      translate('Not found in AD: {{count}}', 'Not found in AD: {{count}}'),
      translate('With department: {{count}}', 'With department: {{count}}'),
      translate('Errors: {{count}}', 'Errors: {{count}}'),
      translate('Export CSV', 'Export CSV'),
      translate('Export users CSV', 'Export users CSV'),
      translate('Export AD disabled CSV', 'Export AD disabled CSV'),
      translate('Storage (bytes)', 'Storage (bytes)'),
      translate('Username', 'Username'),
      translate('Email', 'Email'),
      translate('AD disabled', 'AD disabled'),
      translate('Manager', 'Manager'),
      translate('Manager department', 'Manager department'),
      translate('Last login', 'Last login'),
      translate('Yes', 'Yes'),
      translate('No', 'No'),
      translate('N/A', 'N/A')
    ])

    const formatAdDisabled = (value) => {
      if (value === true) return yesLabel
      if (value === false) return noLabel
      return unknownLabel
    }

    const tableBorder = 'var(--input-border-color, rgba(127, 127, 127, 0.35))'
    const cellStyle = `padding: 8px 10px; border-bottom: 1px solid ${tableBorder}`
    const cellRightStyle = `${cellStyle}; text-align:right`
    const headCellStyle = `${cellStyle}; font-weight: 600; border-bottom: 2px solid ${tableBorder}`
    const headCellRightStyle = `${headCellStyle}; text-align:right`
    const footCellStyle = `${cellStyle}; font-weight: 700; border-top: 2px solid ${tableBorder}; border-bottom: none`
    const footCellRightStyle = `${footCellStyle}; text-align:right`
    const nestedHeadStyle = `${cellStyle}; font-size: 13px; font-weight: 600; background: var(--bg-secondary-400, rgba(127,127,127,0.08))`
    const nestedCellStyle = `${cellStyle}; font-size: 13px`
    const nestedCellRightStyle = `${nestedCellStyle}; text-align:right`

    const renderDepartmentUsers = (users) => {
      const list = users || []
      if (!list.length) {
        return `<p style="margin: 0; padding: 8px 10px 8px 28px; font-size: 13px; opacity: 0.85">—</p>`
      }

      return `
        <table style="width:100%; border-collapse: collapse">
          <thead>
            <tr>
              <th style="${nestedHeadStyle}; text-align:left; padding-left: 28px">${escapeHtml(usernameCol)}</th>
              <th style="${nestedHeadStyle}; text-align:left">${escapeHtml(emailCol)}</th>
              <th style="${nestedHeadStyle}; text-align:center">${escapeHtml(adDisabledCol)}</th>
              <th style="${nestedHeadStyle}; text-align:right">${escapeHtml(videosCol)}</th>
              <th style="${nestedHeadStyle}; text-align:right">${escapeHtml(storageCol)}</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(user => `
              <tr>
                <td style="${nestedCellStyle}; padding-left: 28px">${escapeHtml(user.username)}</td>
                <td style="${nestedCellStyle}">${escapeHtml(user.email || '—')}</td>
                <td style="${nestedCellStyle}; text-align:center">${escapeHtml(formatAdDisabled(user.ldapAccountDisabled))}</td>
                <td style="${nestedCellRightStyle}">${user.videosCount || 0}</td>
                <td style="${nestedCellRightStyle}">${formatBytes(user.totalBytes)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `
    }

    const tableRows = rows.length
      ? rows.map((row, index) => {
        const rowBg = index % 2 ? 'var(--bg-secondary-400, rgba(127,127,127,0.08))' : 'transparent'
        return `
          <tr class="ldap-storage-stats-dept-row" data-dept-idx="${index}" style="background:${rowBg}; cursor:pointer">
            <td style="${cellStyle}">
              <span class="ldap-storage-stats-expand-icon" aria-hidden="true" style="display:inline-block; width:1em; opacity:0.75">▶</span>
              ${escapeHtml(row.department)}
            </td>
            <td style="${cellRightStyle}">${row.usersCount}</td>
            <td style="${cellRightStyle}">${row.videosCount}</td>
            <td style="${cellRightStyle}">${formatBytes(row.totalBytes)}</td>
          </tr>
          <tr class="ldap-storage-stats-dept-detail" data-dept-idx="${index}" hidden style="background:${rowBg}">
            <td colspan="4" style="padding: 0; border-bottom: 1px solid ${tableBorder}">
              ${renderDepartmentUsers(row.users)}
            </td>
          </tr>
        `
      }).join('')
      : `<tr><td colspan="4" style="${cellStyle}">${escapeHtml(emptyText)}</td></tr>`

    const formatCountLabel = (template, count) => {
      return String(template).replace('{{count}}', String(count ?? 0))
    }

    const syncSummaryParts = []
    if (syncMeta.usersProcessed) {
      syncSummaryParts.push(formatCountLabel(syncSummaryLabel, syncMeta.usersProcessed))
    }
    if (syncMeta.notFound) {
      syncSummaryParts.push(formatCountLabel(syncNotFoundLabel, syncMeta.notFound))
    }
    if (syncMeta.withDepartment !== undefined) {
      syncSummaryParts.push(formatCountLabel(syncWithDepartmentLabel, syncMeta.withDepartment))
    }
    if (Array.isArray(syncMeta.errors) && syncMeta.errors.length) {
      syncSummaryParts.push(formatCountLabel(syncErrorsLabel, syncMeta.errors.length))
    }

    container.innerHTML = `
      <div class="ldap-storage-stats-panel" style="margin-top: 8px">
        <h3 style="margin: 0 0 12px; font-weight: 700">${escapeHtml(title)}</h3>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom: 12px">
          <button type="button" id="ldap-storage-stats-sync-btn" class="peertube-button">${escapeHtml(syncButton)}</button>
          <button type="button" id="ldap-storage-stats-export-btn" class="peertube-button" ${rows.length ? '' : 'disabled'}>${escapeHtml(exportCsvButton)}</button>
          <button type="button" id="ldap-storage-stats-export-users-btn" class="peertube-button" ${rows.length ? '' : 'disabled'}>${escapeHtml(exportUsersCsvButton)}</button>
          <button type="button" id="ldap-storage-stats-export-ad-disabled-btn" class="peertube-button" ${adDisabledUsers.length ? '' : 'disabled'}>${escapeHtml(exportAdDisabledCsvButton)}</button>
          <span id="ldap-storage-stats-sync-status" style="font-size: 13px; opacity: 0.85"></span>
        </div>
        <p style="margin: 0 0 12px; font-size: 13px; opacity: 0.85">
          ${escapeHtml(lastSyncLabel)} <span id="ldap-storage-stats-last-sync">${formatDate(syncMeta.lastSyncAt)}</span>
        </p>
        ${syncSummaryParts.length ? `<p id="ldap-storage-stats-sync-summary" style="margin: 0 0 12px; font-size: 13px; opacity: 0.85">${escapeHtml(syncSummaryParts.join(' · '))}</p>` : ''}
        <div style="overflow:auto; border:1px solid var(--input-border-color, #ccc); border-radius: 6px">
          <table style="width:100%; border-collapse: collapse; font-size: 14px">
            <thead>
              <tr style="background: var(--bg-secondary-400, rgba(127,127,127,0.12))">
                <th style="${headCellStyle}; text-align:left">${escapeHtml(departmentCol)}</th>
                <th style="${headCellRightStyle}">${escapeHtml(usersCol)}</th>
                <th style="${headCellRightStyle}">${escapeHtml(videosCol)}</th>
                <th style="${headCellRightStyle}">${escapeHtml(storageCol)}</th>
              </tr>
            </thead>
            <tbody id="ldap-storage-stats-body">
              ${tableRows}
            </tbody>
            <tfoot>
              <tr>
                <td style="${footCellStyle}">${escapeHtml(totalLabel)}</td>
                <td style="${footCellRightStyle}">${totals.usersCount || 0}</td>
                <td style="${footCellRightStyle}">${totals.videosCount || 0}</td>
                <td style="${footCellRightStyle}">${formatBytes(totals.totalBytes || 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p id="ldap-storage-stats-error" style="color:#c00; margin-top: 10px; font-size: 13px"></p>
      </div>
    `

    const syncBtn = container.querySelector('#ldap-storage-stats-sync-btn')
    const exportBtn = container.querySelector('#ldap-storage-stats-export-btn')
    const exportUsersBtn = container.querySelector('#ldap-storage-stats-export-users-btn')
    const exportAdDisabledBtn = container.querySelector('#ldap-storage-stats-export-ad-disabled-btn')
    const statusEl = container.querySelector('#ldap-storage-stats-sync-status')
    const errorEl = container.querySelector('#ldap-storage-stats-error')

    if (exportBtn && rows.length) {
      exportBtn.addEventListener('click', () => {
        const csv = buildStatsCsv(rows, totals, {
          departmentCol,
          usersCol,
          videosCol,
          storageCol,
          storageBytesCol,
          totalLabel
        })
        const date = new Date().toISOString().slice(0, 10)
        downloadCsv(`ldap-storage-stats-departments-${date}.csv`, csv)
      })
    }

    if (exportUsersBtn && rows.length) {
      exportUsersBtn.addEventListener('click', () => {
        const csv = buildUsersCsv(rows, {
          departmentCol,
          usernameCol,
          emailCol,
          adDisabledCol,
          videosCol,
          storageCol,
          storageBytesCol
        }, formatAdDisabled)
        const date = new Date().toISOString().slice(0, 10)
        downloadCsv(`ldap-storage-stats-users-${date}.csv`, csv)
      })
    }

    if (exportAdDisabledBtn && adDisabledUsers.length) {
      exportAdDisabledBtn.addEventListener('click', () => {
        const csv = buildAdDisabledCsv(adDisabledUsers, {
          departmentCol,
          managerCol,
          managerDepartmentCol,
          usernameCol,
          emailCol,
          lastLoginCol,
          videosCol,
          storageCol,
          storageBytesCol
        }, formatDate)
        const date = new Date().toISOString().slice(0, 10)
        downloadCsv(`ldap-storage-stats-ad-disabled-${date}.csv`, csv)
      })
    }

    container.querySelectorAll('.ldap-storage-stats-dept-row').forEach(rowEl => {
      rowEl.addEventListener('click', () => {
        const idx = rowEl.getAttribute('data-dept-idx')
        const detailEl = container.querySelector(`.ldap-storage-stats-dept-detail[data-dept-idx="${idx}"]`)
        const iconEl = rowEl.querySelector('.ldap-storage-stats-expand-icon')
        if (!detailEl) return

        const expanded = !detailEl.hidden
        detailEl.hidden = expanded
        if (iconEl) iconEl.textContent = expanded ? '▶' : '▼'
      })
    })

    syncBtn.addEventListener('click', async () => {
      errorEl.textContent = ''
      statusEl.textContent = syncingText
      syncBtn.disabled = true

      try {
        const result = await runSync()
        statusEl.textContent = result.message || syncDoneText
        const nextStats = result.stats || await fetchStats()
        await renderStatsTable(container, nextStats)
      } catch (err) {
        errorEl.textContent = err.message || syncFailedText
        statusEl.textContent = ''
      } finally {
        syncBtn.disabled = false
      }
    })
  }

  const mountStatsPanel = async (mountEl) => {
    if (!mountEl || mountEl.dataset.ldapStorageStatsMounted === '1') return
    mountEl.dataset.ldapStorageStatsMounted = '1'

    mountEl.innerHTML = `<p>${escapeHtml(await translate('Loading storage statistics...', 'Loading storage statistics...'))}</p>`

    try {
      const stats = await fetchStats()
      await renderStatsTable(mountEl, stats)
    } catch (err) {
      const retryText = await translate('Retry', 'Retry')
      const loadFailedText = await translate('Failed to load statistics', 'Failed to load statistics')
      mountEl.innerHTML = `
        <p style="color:#c00">${escapeHtml(err.message || loadFailedText)}</p>
        <button type="button" id="ldap-storage-stats-retry-btn" class="peertube-button">${escapeHtml(retryText)}</button>
      `
      const retryBtn = mountEl.querySelector('#ldap-storage-stats-retry-btn')
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          delete mountEl.dataset.ldapStorageStatsMounted
          mountStatsPanel(mountEl)
        })
      }
    }
  }

  const findSettingsForm = () => {
    const marker = document.querySelector(
      '#department-attribute, #department-attribute-wrapper, input[id="department-attribute"]'
    )
    if (!marker) return null
    return marker.closest('form') || marker.closest('main') || document.body
  }

  const ensureMountElement = () => {
    const form = findSettingsForm()
    if (!form) return null

    let mountEl = form.querySelector(`#${ROOT_ID}`)
    if (!mountEl) {
      mountEl = document.createElement('div')
      mountEl.id = ROOT_ID
      mountEl.style.marginTop = '16px'

      const submitButton = form.querySelector('button[type="submit"], input[type="submit"]')
      if (submitButton && submitButton.parentElement) {
        submitButton.parentElement.insertBefore(mountEl, submitButton)
      } else {
        form.appendChild(mountEl)
      }
    }

    return mountEl
  }

  let mountTimer = null
  const tryMountPanel = () => {
    if (mountTimer) window.clearTimeout(mountTimer)
    mountTimer = window.setTimeout(() => {
      const mountEl = ensureMountElement()
      if (mountEl) mountStatsPanel(mountEl)
    }, 100)
  }

  registerHook({
    target: 'action:application.init',
    handler: () => tryMountPanel()
  })

  registerHook({
    target: 'action:admin-plugin-settings.init',
    handler: ({ npmName }) => {
      if (npmName && npmName !== PLUGIN_NPM_NAME) return
      window.setTimeout(() => tryMountPanel(), 0)
    }
  })

  if (typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => tryMountPanel())
    observer.observe(document.documentElement, { childList: true, subtree: true })
  }
}

export { register }
