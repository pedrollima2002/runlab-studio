export function isPublicBrowserKey(value: string) {
  if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(value)) return true
  try {
    const parts = value.split('.')
    return parts.length === 3 && JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'
  } catch {
    return false
  }
}

export function isPublicSupabaseUrl(endpoint: string) {
  try {
    const url = new URL(endpoint)
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    return !url.username && !url.password && !url.search && !url.hash
      && (url.protocol === 'https:' || (local && url.protocol === 'http:'))
  } catch {
    return false
  }
}
