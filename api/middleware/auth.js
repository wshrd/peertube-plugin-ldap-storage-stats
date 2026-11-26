'use strict'

module.exports = function createRequireAdmin (peertubeHelpers) {
  return async function requireAdmin (req, res, next) {
    try {
      let user = req.authUser || null
      const authHeader = req.headers.authorization

      if (!user && authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.substring(7)
        if (token && token.trim()) {
          const serverUrl = peertubeHelpers.config.getWebserverUrl()
          const response = await fetch(`${serverUrl}/api/v1/users/me`, {
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json'
            }
          })

          if (response.ok) {
            user = await response.json()
          }
        }
      }

      if (!user) {
        return res.status(401).json({ error: 'unauthorized' })
      }

      const roleId = user.role && typeof user.role === 'object'
        ? user.role.id
        : user.role

      if (roleId !== 0) {
        return res.status(403).json({ error: 'forbidden' })
      }

      req.authUser = user
      return next()
    } catch (err) {
      return res.status(401).json({ error: 'unauthorized' })
    }
  }
}
