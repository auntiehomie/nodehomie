// Made-up numbers for the demo page. Nothing here comes from a real node.
const GIB = 1024 ** 3
const DAY_MS = 24 * 60 * 60 * 1000

export const DEMO_SCENARIOS = {
  healthy: {
    label: 'Healthy node',
    summary: 'Every shard is keeping up with the network.',
    shardInfos: [
      { shardId: 0, blockDelay: 1, maxHeight: 4_000_000, mempoolSize: 3 },
      { shardId: 1, blockDelay: 1, maxHeight: 9_000_000 },
      { shardId: 2, blockDelay: 2, maxHeight: 9_100_000 },
    ],
    speeds: { 0: 1, 1: 1, 2: 1 },
    trends: {},
    peers: 24,
    freeGib: 900,
    memory: '9.5GiB',
    cpu: 18,
  },
  catchingUp: {
    label: 'Node catching up',
    summary: 'Shard 2 is behind after a restart, and the disk is filling up.',
    shardInfos: [
      { shardId: 0, blockDelay: 2, maxHeight: 4_000_000, mempoolSize: 5 },
      { shardId: 1, blockDelay: 4, maxHeight: 9_000_000 },
      { shardId: 2, blockDelay: 7_800, maxHeight: 8_640_000 },
    ],
    speeds: { 0: 1, 1: 1, 2: 420 },
    trends: { 2: { advancing: true, stalled: false } },
    peers: 17,
    freeGib: 90,
    memory: '14.2GiB',
    cpu: 86,
  },
}

export function demoHostHealth(scenario) {
  return {
    container: { running: true, cpu_percent: scenario.cpu, memory_usage: scenario.memory, memory_limit: '32GiB', restart_count: 0 },
    disks: [{ name: 'database', used_percent: Math.round(100 * (1 - scenario.freeGib / 1800)), free_bytes: scenario.freeGib * GIB }],
    warnings: [],
  }
}

/** A steady day of database growth, in the shape the monitor stores. */
export function demoStorageSamples(now) {
  return Array.from({ length: 25 }, (_, hour) => ({
    size: 850 * GIB + (hour / 24) * 4 * GIB,
    sampledAt: now - DAY_MS + hour * (DAY_MS / 24),
  }))
}
