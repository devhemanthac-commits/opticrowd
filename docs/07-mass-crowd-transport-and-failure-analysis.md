# OptiCrowd — Mass-Crowd Transport, 2–5s Setup & Failure Analysis

> **Purpose:** Brutally honest systems-engineering analysis BEFORE writing code—covering the optimal data transport, the real physics of a **2–5 second** setup, laptop-to-phone communication, mass-crowd scaling, low-internet survival, and every major failure mode.  
> **AWS quotas cited below are verified from official AWS API Gateway WebSocket documentation** (not guesses).

---

## 1. The Best & Most Optimal Way to Send Light Data to Phones

### Compare the 3 Possible Approaches
| Approach | Payload at 10,000 Phones | Weak Internet | AWS / Wi-Fi Survival | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **Per-frame color streaming (30 FPS)** | `300,000 msgs/sec` (~9 MB/s outbound) | Instant collapse | Dead in seconds | ❌ Never |
| **Per-phone pixel list per cue** | `10,000 custom payloads` per change | High loss / stagger | Slow + expensive | ❌ Bad |
| **Manifest-Once + Local Math + Tiny `COMMIT`** | **1 cached manifest (1–5 KB)** + **~75-byte `COMMIT`** per phone | **Survives total dropout during playback** | **Optimal** | ✅ **Use this** |

### Exact Winning Protocol Design
1. **Preset Math Baked Into Client (`< 5 KB`):** All 13 deterministic effect formulas live locally inside the Android app & guest PWA. Phones never download video or effect code.
2. **Show Manifest (S3 / CDN, immutable by `showVersion` + hash):** Small JSON (**~1–5 KB gzipped**) describing the timeline, palette, speed, seed, `mapVersion`, and safety bounds.
   - For `IMAGE` / `LOGO` presets: attach one downsampled `64×64` or `128×128` PNG/WebP (**~2–15 KB**) cached once—never send the original multi-MB photo.
3. **Tiny Live Control Messages (WebSocket):**
   - `PREPARE` (**~120 bytes**): `{v, eventId, showVersion, mapVersion, epoch, manifestUrl, hash, leaseUntilMs}`
   - `COMMIT` (**~75 bytes**): `{v, epoch, showVersion, startAtMs, leaseUntilMs}`
   - `STOP` (**~35 bytes**): `{v, epoch, stop: 1}` *(highest priority; increments `epoch` so any delayed old `COMMIT` is silently ignored)*
4. **Late-Arrival Fast-Forward:** If a `COMMIT` arrives `800 ms` late on slow 3G, the phone does **NOT** start `800 ms` behind—it computes `elapsedMs = estimatedServerNow - startAtMs` and jumps straight to the exact same frame as everyone else!
5. **Playback Without Internet:** Once `COMMIT` arrives, a phone can **lose 100% of internet** and keep rendering perfectly in sync until `leaseUntilMs` expires (e.g., 20–30 s), then fades safely to neutral `#09132B`.

---

## 2. The 2–5 Second Setup Reality Check (Exact Latency Budget)

**Be honest about the boundary:** You cannot force 1,000 strangers to pull out phones, open cameras, scan a QR, and click "Allow" in 2 seconds (human reaction alone takes 5–10 s).  
**What *CAN* finish in 2–5 seconds** is the **active Scan → Map → Ready → Synchronized Show Start** pipeline (for pre-joined phones holding up markers):

| Phase | Target Time | How We Achieve It |
| :--- | :--- | :--- |
| **Pre-warm** *(async as crowd enters)* | *Before Scan* | Guest opens QR → lightweight cached page (`<= 300 KB`) → gets `{participantId, markerId, zoneId}` → displays `4×4 ArUco` + white border. WS connects & runs 5-sample NTP sync in background (~`0.3–1.0 s`). |
| **1. Camera Scan + Consensus** | **0.5 – 1.2 s** | Rear camera locked at 1080p, focus/exposure locked. `DICT_4X4_50` detects **ALL visible markers simultaneously** (~`10–25 ms/frame` native, ~`25–60 ms/frame` WASM). Median of 3–5 frames kills jitter & glare. |
| **2. Upload Geometry → Map Version** | **0.2 – 0.6 s** | Single tiny JSON batch (`< 4 KB` for 50 markers) → validate → assign `mapVersion`. Zero video uploaded. |
| **3. Push `PREPARE` + Fetch Manifest** | **0.3 – 1.0 s** | `PREPARE` (~120 bytes) pushed over warm WS. Phones fetch tiny `1–5 KB` manifest JSON from CDN/S3 (if not already cached). |
| **4. `READY_ACK` + `COMMIT` Lead** | **1.0 – 2.0 s** | Phones reply ACK; controller sends `COMMIT` with `startAtMs = serverNow + 2.0 s` *(use `+4–5 s` lead for huge crowds so staggered fan-out still starts simultaneously)*. |
| **TOTAL (Scan → Show Live)** | **~2.0 – 4.8 s** | ✅ **Realistically achievable for 4–50+ visible phones on warm connections!** |

### Physical Limit of Single-Camera Scanning (Do NOT Ignore!)
- On a `1920×1080` frame, a reliable `4×4` ArUco marker needs roughly **≥ 28–40 px** wide (with white quiet border).
- **One 1080p frame** can reliably map **~40–80 well-spaced phones** at once—**not** 5,000 tiny distant screens.
- **How to scale to mass crowds:**
  1. **Hierarchical Zone Scanning:** Scan Block A, Block B, Block C sequentially (each linked to `T_global_zone` via fixed matte anchor markers), OR
  2. **4K camera / multi-camera zone feeds** stitched into the single global coordinate frame.

---

## 3. Laptop Controller → Phones: Optimal Communication Path

### Primary Path (Works Across Any Network & Carrier)
`Organizer Laptop / Console` → `HTTPS/WS` → `AWS API Gateway` → `Zone-Sharded Fan-Out` → `Attendee Phones (4G/5G/Wi-Fi)`
- Works even when phones are on different mobile carriers (Jio, Airtel, Wi-Fi).
- Zero router configuration, real TLS/HTTPS (required by iOS/Android for camera & Wake Lock).

### Why NOT Direct Laptop Hotspot / Local Wi-Fi for Mass Crowds?
- Phone/laptop hotspots cap at **8–32 clients** and collapse under RF interference in crowded halls.
- College/venue Wi-Fi almost always blocks peer-to-peer traffic (**AP client isolation**).
- Self-signed local `http://` breaks browser `getUserMedia()` and `navigator.wakeLock`.
- **Keep a clean transport adapter interface** so a *small* 4-phone demo can optionally swap to a dedicated pocket router if venue internet dies completely.

---

## 4. Mass-Crowd Scaling Math & Verified AWS Limits

From **official AWS API Gateway WebSocket documentation**:
- **New connections rate:** `500 / sec` default *(adjustable via quota request)*
- **New connections burst:** `500` *(fixed — cannot be increased)*
- **Concurrent connections:** No hard quota *(limited by connect rate & traffic)*
- **Max connection duration:** **`2 hours`** *(hard limit — mid-concert disconnects WILL happen!)*
- **Idle connection timeout:** **`10 minutes`** *(600 s)*
- **Max message payload:** `128 KB` *(fixed)* | **Max frame:** `32 KB`
- **Account/region RPS:** `10,000 RPS` default *(2,500 in some smaller/newer regions)*

### Critical Fan-Out Bottleneck (`PostToConnection` is NOT Multicast!)
Every outbound WebSocket message is **1 separate HTTP call per phone**:
- **4 – 500 phones (Hackathon / Hall):** 1 Lambda sending batched concurrent calls (e.g. concurrency 50) finishes in **< 0.5 s**. Totally fine.
- **1,000 – 5,000 phones:** Shard DynamoDB connections by `eventId + zoneId + shardId` (~250–500 phones/shard). Fan out **parallel Lambdas per shard** + set `startAtMs` lead to **+5–10 s** so staggered delivery still turns on **together**.
- **10,000 – 100,000+ phones (True Stadium Scale):** Replace per-phone API Gateway loops with **managed pub/sub / topic broadcast** (e.g. IoT Core MQTT topics, ALB/ECS WebSocket nodes, or CDN-cached cue manifest polling + ETag).

---

## 5. Low-Internet & Flaky Connection Defense (5 Layers)
1. **Zero per-frame dependency** — once `COMMIT` lands, internet can drop completely for the duration of the lease.
2. **Pre-scheduled future `startAtMs`** — absorbs `1–4 s` mobile network lag spikes without causing visual stagger.
3. **Graceful expiry** — lost connection past `leaseUntilMs` transitions to neutral `#09132B` (never stays stuck flashing wrong color).
4. **Full-jitter reconnect backoff** — `delay = random(0, min(maxCap, base * 2^attempt))`. Prevents 2,000 disconnected phones from DDoS-ing your own API simultaneously.
5. **HTTP Fallback** — if a strict firewall kills WebSockets, phone can poll a tiny cached `/events/{id}/active-command` endpoint (CDN-cached, `1–2 s` max-age) for `COMMIT` / `STOP`.

---

## 6. Complete Engineering Failure Matrix

| # | Engineering Failure | Root Cause | Concrete Mitigation |
| :--- | :--- | :--- | :--- |
| **1** | **QR-Scan Thundering Herd** | 1,000+ phones hit WS `$connect` at once (`> 500/s` limit) | HTTP join first; randomized WS connect jitter (0–3 s); full-jitter retry backoff |
| **2** | **2-Hour Mid-Show Disconnect** | API GW WebSocket hard-closes every connection at 2 h | Client tracks connect age; proactively reconnects with jitter at ~`100–110 min` between shows |
| **3** | **10-Minute Silent Drop** | API GW closes idle WS after 600 s | Lightweight ping heartbeat every ~`4–5 min` (don't write DynamoDB on every ping!) |
| **4** | **Zombie Connections Blocking Fan-Out** | Dead phones return `410 GoneException` on `PostToConnection` | Catch `410` immediately, delete connection record async, never block active sends |
| **5** | **Stale `COMMIT` Arriving After `STOP`** | Delayed 3G packet delivers old `PLAY` cue after organizer pressed `STOP` | Strict monotonic **`authorityEpoch`**; `STOP` bumps epoch; phones reject any command `< currentEpoch` |
| **6** | **Asymmetric Wi-Fi Skewing Clock Sync** | Cellular uplink 90 ms, downlink 20 ms | 5–8 RTT samples on **monotonic clock**; pick lowest-RTT subset; gate `READY_ACK` on `uncertaintyMs` |
| **7** | **DynamoDB Hot Partition** | 5,000 heartbeats/scans updating 1 event record | Partition by `EVENT#<id>#ZONE#<z>#SHARD#<s>`; aggregate counts lazily, never global counter per tick |
| **8** | **App Background / Lock / Phone Call** | OS freezes JS/timers & invalidates Wake Lock / AR pose | `visibilitychange` / `onPause` stops rendering → neutral → re-checks `authorityEpoch` + clock + anchor on resume |
| **9** | **iOS Low Power / Wake Lock Failure** | Browser denies `navigator.wakeLock` or auto-locks screen | Feature-detect Wake Lock; show clear *"Keep screen on"* banner; native Android/iOS handles wake flags properly |
| **10** | **Camera Glare / Exposure Bloom / Focus Hunt** | Bright phone screens in dim hall blind ArUco | Lock focus & lower exposure on scanner phone; `4×4` ArUco + white border; reject duplicate/clipped detections |
| **11** | **Too Many Phones in 1080p Frame** | Markers drop `< 28 px` wide → unreadable | Hierarchical zone scanning (Block A, B, C) or 4K / multi-camera feeds into `T_global_zone` |
| **12** | **Axis Flip / `IPPE_SQUARE` / Stale AR Pose** | OpenCV vs. AR handedness; planar pose ambiguity; ARCore `PAUSED` | Explicit `diag(1,-1,-1)` flip; `solvePnPGeneric` + temporal filter; gate pose on `TRACKING`/`NONE` or `.normal` |
| **13** | **Local LAN Fallback Blocked** | Venue Wi-Fi client isolation + `http://` blocks camera/wake | Primary path always cloud HTTPS/WS; keep dedicated pocket router strictly as emergency small-demo backup |
| **14** | **Full-Page JS Overload on Slow 3G** | Large bundle takes 10 s to load during QR scan | Keep guest PWA first-load `<= 300 KB` gzipped; lazy-load Explore/Shop/Wallet; zero CV/ML inside guest bundle |

---

## 7. Sources
- AWS API Gateway WebSocket quotas & limits: https://docs.aws.amazon.com/apigateway/latest/developerguide/limits.html
- AWS API Gateway WebSocket overview & message routing: https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-websocket-api.html
