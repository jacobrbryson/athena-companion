/** System → Installations in the mock: one of each state the page has to hold. */
const at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

export function mockInstallations() {
  const base = { mine: false, person: null, version: null, versionStatus: 'unknown', lastCheckInAt: null };
  return {
    owner: true, latestAndroid: { versionName: '2026.12.27.0736', builtAt: at(8) }, unavailable: [], checkedAt: at(0),
    installs: [
      { ...base, id: 'd1', kind: 'phone', name: 'Pixel 9', mine: true, version: '2026.12.27.0736', versionStatus: 'current', health: { status: 'ok', detail: 'Checking in normally' }, lastCheckInAt: at(0.05), lastCheckInDays: 0 },
      { ...base, id: 'd2', kind: 'phone', name: 'Kitchen tablet', person: 'Sam', version: '2026.12.12.0901', versionStatus: 'behind', health: { status: 'attention', detail: 'Notifications are turned off on the device' }, lastCheckInDays: 1 },
      { ...base, id: 'd3', kind: 'car', name: 'Family car', mine: true, health: { status: 'quiet', detail: 'Not heard from in 12 days' }, lastCheckInAt: at(12 * 24), lastCheckInDays: 12 },
      { ...base, id: 'pc1', kind: 'pc', name: 'DESK-PC', person: 'Robin', version: '1.26.361.1630', versionStatus: 'current', canUnlink: true, health: { status: 'ok', detail: 'Checking in normally' }, lastCheckInDays: 0 },
      { ...base, id: 'home-bridge', kind: 'home', name: 'Home camera bridge', health: { status: 'ok', detail: 'Answered its last check' }, lastCheckInAt: at(0.2), lastCheckInDays: 0 },
      { ...base, id: 'server', kind: 'server', name: "Athena's server", version: 'athena-core-api-00312-abc', health: { status: 'ok', detail: 'Answered this page' }, lastCheckInAt: at(0), lastCheckInDays: 0 },
    ],
  };
}
