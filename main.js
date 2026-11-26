'use strict'

const { initSettings } = require('./config/settings')

async function register ({
  registerHook,
  registerSetting,
  settingsManager,
  storageManager,
  getRouter,
  peertubeHelpers
}) {
  await initSettings({ registerSetting })

  registerHook({
    target: 'action:application.listening',
    handler: () => {
      const router = getRouter()
      const createRequireAdmin = require('./api/middleware/auth')
      const installRoutes = require('./api/routes')

      installRoutes({
        router,
        requireAdmin: createRequireAdmin(peertubeHelpers),
        peertubeHelpers,
        settingsManager,
        storageManager
      })

      console.log('[ldap-storage-stats] Routes installed successfully')
    }
  })
}

async function unregister () {
  return
}

module.exports = {
  register,
  unregister
}
