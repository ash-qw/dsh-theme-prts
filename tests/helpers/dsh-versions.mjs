import { readFileSync } from 'node:fs'
import semver from 'semver'

export const dshRange = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).engines.dsh

// Match DSH app-boot's plugin compatibility check, including prereleases.
export function matchesDshRange(version) {
  return semver.satisfies(version, dshRange, { includePrerelease: true })
}

export const verifiedDshVersions = [
  '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0-rc.5',
  '0.4.0-rc.1', '0.4.0-rc.2',
]
// Exercise a later, double-digit RC without counting it as a Web verification.
export const dshFixtureVersions = [...verifiedDshVersions, '0.3.0-rc.10', '0.4.0-rc.10']
