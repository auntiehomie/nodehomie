import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CodeBlock } from './GuideParts.jsx'
import './SetupGuide.css'

const PROBLEMS = [
  {
    id: 'health-check',
    title: 'Quick health check',
    fix: (
      <>
        <p className="gp">Shows the version, and the height and seconds behind for each shard. A synced shard is normally less than 10 seconds behind.</p>
        <CodeBlock>{`curl -s http://localhost:3381/v1/info | jq '.version, (.shardInfos[] | {shardId, maxHeight, blockDelay})'`}</CodeBlock>
      </>
    ),
  },
  {
    id: 'show-errors',
    title: 'Show only the errors in the log',
    fix: (
      <>
        <CodeBlock>{`docker logs --tail 150000 hypersnap-hypersnap-1 2>&1 | sed 's/\\x1b\\[[0-9;]*m//g' | grep -E ' ERROR |panicked at' | sed -E 's/^[^ ]+ +//; s/[0-9]{3,}/N/g' | cut -c1-200 | sort | uniq -c | sort -rn | head -20`}</CodeBlock>
        <p className="gp"><code>docker logs --since</code> is very slow on a large log; <code>--tail</code> is fast.</p>
      </>
    ),
  },
  {
    id: 'shard-behind',
    title: 'A shard is stuck or far behind',
    fix: (
      <>
        <p className="gp">Check in this order:</p>
        <ol className="glist">
          <li><code>docker ps</code> — is node running?</li>
          <li><code>df -h /mnt/ssd2</code> — disk full?</li>
          <li><code>timedatectl</code> — NTP synced? (clock drift breaks block validation)</li>
          <li>Is port 3382 UDP open? (gossip protocol)</li>
        </ol>
      </>
    ),
  },
  {
    id: 'shards-not-moving',
    title: 'Shards 1 and 2 never move after a restart',
    fix: (
      <>
        <p className="gp">If the node started while shard 0 was far behind, shards 1/2 can sit in <code>phase=Unstarted</code> with "Timed out waiting for confirmation. Sync ended early" repeating. Let shard 0 catch up first, then restart once.</p>
        <CodeBlock>{`docker logs --tail 3000 hypersnap-hypersnap-1 2>&1 | grep -o 'phase=[A-Za-z]*' | sort | uniq -c
docker restart hypersnap-hypersnap-1`}</CodeBlock>
      </>
    ),
  },
  {
    id: 'restarting',
    title: 'Node keeps restarting, or "Too many open files"',
    fix: (
      <>
        <p className="gp">Start with the last lines of the log:</p>
        <CodeBlock>{`./snapchain.sh logs | tail -50`}</CodeBlock>
        <p className="gp">Then see how often it restarts, and whether it ran out of open files:</p>
        <CodeBlock>{`docker inspect -f 'restarts={{.RestartCount}} started={{.State.StartedAt}}' hypersnap-hypersnap-1
docker logs --tail 50000 hypersnap-hypersnap-1 2>&1 | grep -c 'Too many open files'`}</CodeBlock>
        <p className="gp">If "Too many open files" shows up (common right after a snapshot restore, which creates tens of thousands of files), raise the limit under the hypersnap service in <code>docker-compose.yml</code>, then recreate the container:</p>
        <CodeBlock>{`    ulimits:
      nofile:
        soft: 1048576
        hard: 1048576`}</CodeBlock>
        <p className="gp">Panics like <code>host.rs:430</code> or <code>mempool.rs:1370</code> ("decision tx is closed") right after a shutdown are side effects of the shutdown, not the cause. Look for the line just before "Received shutdown signal".</p>
      </>
    ),
  },
  {
    id: 'shard-0-reserved',
    title: 'Node panics with "Shard ID 0 is reserved"',
    fix: (
      <>
        <CodeBlock>{`./snapchain.sh down
sed -i 's/shard_ids = \\[0,1,2\\]/shard_ids = [1,2]/' ~/snapchain/docker-compose.yml
./snapchain.sh up`}</CodeBlock>
      </>
    ),
  },
  {
    id: 'consecutive-events',
    title: '"post-fork block events must be consecutive"',
    fix: (
      <>
        <p className="gp">Don't hand-inject events. Stop the node, delete only that shard's folder, and start it again. It restores the shard from the snapshot. The shard folder must be a normal directory inside <code>.rocks</code>, not a separate bind mount, or the restore can't install it.</p>
        <CodeBlock>{`docker stop hypersnap-hypersnap-1
sudo rm -rf ~/hypersnap/.rocks/shard-1
docker start hypersnap-hypersnap-1
du -sh ~/hypersnap/.rocks/.snapshot-restore-shard-1   # restore progress`}</CodeBlock>
      </>
    ),
  },
  {
    id: 'resync-shard',
    title: 'Wipe and sync a shard again',
    fix: (
      <>
        <p className="gp">This deletes that shard's data and downloads it again, so use it when the steps above did not help.</p>
        <CodeBlock>{`./snapchain.sh down
sudo rm -rf /mnt/ssd2/.rocks/shard-2
./snapchain.sh up`}</CodeBlock>
      </>
    ),
  },
  {
    id: 'disk-full',
    title: 'System drive is full',
    fix: (
      <>
        <CodeBlock>{`sudo du -sh /* 2>/dev/null | sort -h | tail -15
du -sh ~/snapchain/.*/ 2>/dev/null | sort -h`}</CodeBlock>
      </>
    ),
  },
  {
    id: 'move-shard',
    title: 'Move a shard to another drive to free up space',
    fix: (
      <>
        <CodeBlock>{`./snapchain.sh down
sudo mv /mnt/ssd2/.rocks/shard-1 /mnt/ssd/.rocks/shard-1
sudo ln -s /mnt/ssd/.rocks/shard-1 /mnt/ssd2/.rocks/shard-1
./snapchain.sh up`}</CodeBlock>
      </>
    ),
  },
  {
    id: 'high-cpu',
    title: 'High CPU use',
    fix: (
      <>
        <p className="gp">The bundled statsd/graphite container can use almost as much CPU as the node. If you use NodeHomie instead of Grafana, stop it:</p>
        <CodeBlock>{`docker update --restart=no hypersnap-statsd-1 hypersnap-grafana-1
docker stop hypersnap-statsd-1 hypersnap-grafana-1`}</CodeBlock>
      </>
    ),
  },
  {
    id: 'watchdog',
    title: 'A watchdog restarts the node while it catches up',
    fix: (
      <>
        <p className="gp">A stall watchdog will restart a node whose shards 1/2 are waiting on shard 0, which throws away catch-up progress. Pause it until all shards are current.</p>
        <CodeBlock>{`sudo systemctl stop hypersnap-watchdog
sudo systemctl start hypersnap-watchdog   # once all shards are within 60s`}</CodeBlock>
      </>
    ),
  },
  {
    id: 'reachable-through-mesh',
    title: 'Validators show "reachable through mesh"',
    fix: (
      <>
        <p className="gp">Not every validator has to connect to you directly. Gossip relays your votes through the validators you are meshed with, so one hop is fine. Busy validators can also hit Hypersnap's limit of 100 incoming connections and close new ones right away (ApplicationClosed, code 0). Restarting gives up the connections you already hold, so don't restart just for this.</p>
      </>
    ),
  },
  {
    id: 'absent-validators',
    title: 'Validators "absent from peer list", or connecting then closing',
    fix: (
      <>
        <p className="gp">Some validators drop peers that are far behind on shards 1/2; that clears once you're synced. If the closes continue when you're synced, it's on their side. Ask them for their log line. After changing NAT or tunnel rules, clear stale connection tracking on both ends:</p>
        <CodeBlock>{`sudo conntrack -D -p udp --orig-port-src 3382; sudo conntrack -D -p udp --orig-port-dst 3382`}</CodeBlock>
        <p className="gp">"Could not load peer connections (HTTP 400)" means the node's peer query timed out while it was busy. It's not a disconnect.</p>
      </>
    ),
  },
]

export default function Troubleshooting() {
  const { hash } = useLocation()
  // The page is drawn after the browser looks for the #fix, so scroll to it here.
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView() }, [hash])

  return (
    <div className="app">
      <header className="app-header">
        <h1>Hypersnap node troubleshooting</h1>
        <p className="subtitle">Fixes for a node that is stuck, restarting or not connecting</p>
      </header>

      <div className="guide-section trouble-card">
        <p className="gp">From real outages on a running node. Paths and the container name <code>hypersnap-hypersnap-1</code> follow the <Link to="/guide">setup guide</Link>, so change them if yours differ, and use the same <code>-f</code> compose files you normally start the node with.</p>
        <ul className="glist">
          {PROBLEMS.map(({ id, title }) => <li key={id}><a className="guide-ext-link" href={`#${id}`}>{title}</a></li>)}
        </ul>
      </div>

      {PROBLEMS.map(({ id, title, fix }) => (
        <section key={id} id={id} className="guide-section trouble-card">
          <h2>{title}</h2>
          {fix}
        </section>
      ))}

      <div className="guide-section trouble-card">
        <h2>See it before it breaks</h2>
        <p className="gp">NodeHomie shows shard delay, peers and disk space on your phone. <Link to="/">Connect your node</Link> or <Link to="/demo">look at a sample node</Link> first.</p>
      </div>
    </div>
  )
}
