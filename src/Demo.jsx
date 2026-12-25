import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EngineShard, HostHealth, ShardCard, StorageOutlook, UpgradeReadiness } from './App.jsx'
import { EXPECTED_SHARDS, calculateStorageRunway, protocolUpgradeStatus, shardId, summarizeShards } from './health.js'
import { DEMO_SCENARIOS, demoHostHealth, demoStorageSamples } from './demoData.js'
import './Demo.css'

const DEMO_UPGRADE_DAYS = 21

export default function Demo() {
  const [name, setName] = useState('healthy')
  const [openedAt] = useState(() => Date.now())
  const scenario = DEMO_SCENARIOS[name]
  const { shardInfos, speeds, trends } = scenario
  const health = demoHostHealth(scenario)
  const summary = summarizeShards(shardInfos, trends)
  const healthy = summary.every(shard => shard.status === 'synced')
  const outlook = calculateStorageRunway(demoStorageSamples(openedAt), health.disks[0].free_bytes)
  const upgrade = protocolUpgradeStatus(openedAt + DEMO_UPGRADE_DAYS * 24 * 60 * 60 * 1000)

  return (
    <div className="app">
      <header className="app-header">
        <h1>NodeHomie demo</h1>
        <p className="subtitle">What your Hypersnap node looks like here</p>
      </header>

      <p className="demo-banner" role="note"><strong>Sample data.</strong> These numbers are made up and don't come from a real node.</p>

      <div className="demo-switch" role="group" aria-label="Choose a sample node">
        {Object.entries(DEMO_SCENARIOS).map(([key, { label }]) => (
          <button key={key} type="button" aria-pressed={key === name} onClick={() => setName(key)}>{label}</button>
        ))}
      </div>

      <section className="health-summary" aria-label="Sample node health summary" aria-live="polite">
        <strong>{healthy ? 'Healthy' : 'Synchronizing'}</strong>
        <span>{scenario.summary}</span>
      </section>
      <div className="shards-list demo-shards">
        {shardInfos.filter(shard => EXPECTED_SHARDS.includes(shardId(shard))).map(shard => (
          <ShardCard key={shardId(shard)} shard={shard} speed={speeds[shardId(shard)]} trend={trends[shardId(shard)]} />
        ))}
      </div>
      <HostHealth health={health} />
      <StorageOutlook outlook={outlook} monitorConnected />
      <UpgradeReadiness status={upgrade} version="Sample" />
      <EngineShard shard={shardInfos[0]} speed={speeds[0]} trend={trends[0]} />

      <section className="demo-next">
        <h2>See your own node</h2>
        <p>Already running a node? Connect it with its address. Your browser talks to your node directly.</p>
        <Link className="btn-connect demo-link" to="/">Connect my node</Link>
        <p>New to this? <Link to="/guide">Follow the setup guide</Link>, from bare machine to synced node.</p>
      </section>
    </div>
  )
}
