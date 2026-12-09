module.exports = graphdb

function graphdb (entries) {
  // Validate entries
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
    console.warn('[graphdb] Invalid entries provided, using empty object')
    entries = {}
  }

  const api = {
    get,
    has,
    keys,
    is_empty,
    root,
    raw,
    put,
    delete: del
  }

  return api

  function get (path) {
    return entries[path] || null
  }

  function has (path) {
    return path in entries
  }
  function keys () {
    return Object.keys(entries)
  }

  function is_empty () {
    return Object.keys(entries).length === 0
  }

  function root () {
    return entries['/'] || null
  }

  function raw () {
    return entries
  }

  function put (path, entry) {
    if (typeof path !== 'string' || !path || path.includes('|')) {
      console.warn('[graphdb] Invalid path for put:', path)
      return false
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      console.warn('[graphdb] Invalid entry for put:', path)
      return false
    }
    entries[path] = entry
    return true
  }

  function del (path) {
    if (typeof path !== 'string' || !path) {
      console.warn('[graphdb] Invalid path for delete:', path)
      return false
    }
    if (path === '/') {
      console.warn('[graphdb] Cannot delete root entry "/"')
      return false
    }
    if (!(path in entries)) return false
    delete entries[path]
    for (const entry of Object.values(entries)) {
      if (!entry || typeof entry !== 'object') continue
      if (Array.isArray(entry.subs)) entry.subs = entry.subs.filter(sub => sub !== path)
      if (Array.isArray(entry.hubs)) entry.hubs = entry.hubs.filter(hub => hub !== path)
    }
    return true
  }
}
