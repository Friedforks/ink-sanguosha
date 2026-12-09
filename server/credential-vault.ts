/** Process-local credential vault for BYOK model seats.

 * Default mode ("memory") keeps user API-key ciphertext only in this process:
 * rooms are persisted with a blank `ai.cipher` unless the provider explicitly
 * opted into cross-restart persistence (`keepForRematch`). The legacy
 * Cloudflare Worker path (frozen) sets INK_CREDENTIAL_MODE=persisted, where
 * the vault is a pass-through and ciphers live in the room payload as before.
 */
const vault = new Map<string, { cipher: string; at: number }>()
const MAX_ENTRIES = 4096
// Slightly above the 24h room TTL; idle entries are dropped on lookup.
const TTL_MS = 36 * 60 * 60 * 1000

export function credentialMode(): 'memory' | 'persisted' {
  return process.env.INK_CREDENTIAL_MODE === 'persisted' ? 'persisted' : 'memory'
}

/** Store or pass through a freshly sealed cipher for the given seat scope. */
export function vaultPut(scope: string, cipher: string, keep: boolean): string {
  if (!cipher) return ''
  if (keep || credentialMode() === 'persisted') return cipher
  vault.set(scope, { cipher, at: Date.now() })
  if (vault.size > MAX_ENTRIES) {
    let oldest = ''
    let oldestAt = Infinity
    for (const [key, entry] of vault) {
      if (entry.at < oldestAt) {
        oldest = key
        oldestAt = entry.at
      }
    }
    if (oldest) vault.delete(oldest)
  }
  return ''
}

export function vaultGet(scope: string): string {
  const entry = vault.get(scope)
  if (!entry) return ''
  if (Date.now() - entry.at > TTL_MS) {
    vault.delete(scope)
    return ''
  }
  return entry.cipher
}

export function vaultDrop(scope: string): void {
  vault.delete(scope)
}

export function vaultDropRoom(code: string): void {
  const prefix = code + '/'
  for (const scope of vault.keys()) {
    if (scope.startsWith(prefix)) vault.delete(scope)
  }
}

export function vaultSize(): number {
  return vault.size
}
