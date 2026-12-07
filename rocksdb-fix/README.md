# Hypersnap RocksDB cleanup fix

Built from farcasterorg/hypersnap main @ `5d5cd82` (0.17.22, the Nov 28 nightly) plus `rocksdb-tuning.patch`.

## Why
Hypersnap never sets RocksDB's `ttl`, so RocksDB's default applies: every data file is rewritten
once it is 30 days old. Data that was loaded in one go (snapshot restore / catch-up) ages out
all at once, and the rewrite saturates a slow disk for hours. On 12/7 that froze shard 2 and
left it ~12 minutes behind.

## New settings (all optional; unset = exactly today's behavior)
| Env var | Effect |
| --- | --- |
| `SNAPCHAIN_ROCKSDB__TTL_SECONDS` | Age-based rewrite. `0` = off. RocksDB default is 2592000 (30 days). |
| `SNAPCHAIN_ROCKSDB__PERIODIC_COMPACTION_SECONDS` | Periodic compaction. `0` = off. |
| `SNAPCHAIN_ROCKSDB__COMPACTION_RATE_LIMIT_BYTES_PER_SEC` | Caps flush + compaction writes per database. Unset/0 = no cap. |
| `SNAPCHAIN_ROCKSDB__MAX_BACKGROUND_JOBS` | RocksDB max_background_jobs. |

Applied to every database the node opens for writing (global + each shard), before any snapshot
restore. The node logs "RocksDB tuning overrides" at startup when any is set. After restart, each
shard's `OPTIONS-*` file shows the values in effect (e.g. `ttl=0`).

## Tests
- New: config parses the env vars; settings reach the RocksDB OPTIONS file; unset keeps `ttl=2592000`.
- Existing config + storage tests: 55 passed.

## Files
- `hypersnap`: patched binary, Linux x86_64 release, stripped. Check with `sha256sum -c hypersnap.sha256`.
- `Dockerfile.rocksfix`: layers the binary onto the image you already run.
- `rocksdb-tuning.patch`: the source change (`git apply` on 5d5cd82).

## Roll back
Remove the `image:` line for hypersnap:rocksfix and the SNAPCHAIN_ROCKSDB__ lines from
docker-compose.override.yml (put back the nightly image line) and recreate. Data stays compatible:
these are runtime options only.
