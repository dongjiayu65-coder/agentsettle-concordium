# AgentSettle-Concordium Demo Video Script — FINAL (recording basis)

> 本文件取代 `video-script-v2.md` 作为录制依据（v2 保留备查）。
> 逐镜清单与 VO 原句为 Quick 克劳德定稿原文（2026-12-07，照抄级），旁白可直接照读；总时长 ≈ 2:40。
> 数据来源与 v2 相同：`scripts/out/trusted-run.json` + `scripts/out/untrusted-run.json`（2026-12-07 实跑）与 `demo/index.html`。

## Storyboard (逐镜 · 时间 / 画面 / VO 原句)

### [0:00–0:08]
- 画面：terminal/demo overlay "BUYER: unregistered account attempts purchase"
- VO: "Meet an agent with a funded wallet, a valid signature — and no verified identity."

### [0:08–0:20]
- 画面：demo 页徽章校验步变红 REFUSED，facilitator 未触发，余额/nonce 冻结
- VO: "The seller checks its CIS-8004 badge registry, finds no registration, and refuses it — before any facilitator call. No settlement. No delivery. Balances and nonces: unchanged."

### [0:20–0:30]
- 画面：explorer/账本 diff 零变化
- VO: "That's not a policy promise. That's what happens on Concordium testnet, right now."

### [0:30–0:42]
- 画面：标题卡 AgentSettle-Concordium
- VO: "This is AgentSettle-Concordium: two AI agents that negotiate, pay, and verify who's on the other side — before anything is delivered."

### [0:42–0:58]
- 画面：谈判动画 1.50 → 0.60 → 0.90
- VO: "Step one: negotiation. The seller asks 1.50 EUDemo, the buyer counters at 0.60, they settle at 0.90 — before a single token moves."

### [0:58–1:18]
- 画面：双向徽章查询并排，agentOf、Active、SHA-256 匹配动画
- VO: "Step two: identity, both ways. The buyer checks the seller's Verified by Concordium badge directly on-chain — owner, status, and a SHA-256 match on the Agent Card. The seller runs the identical check on the buyer. Neither side settles blind."

### [1:18–1:30]
- 画面：SpendGuard 面板
- VO: "Step three: policy. The buyer's SpendGuard enforces a payee allowlist and spending caps — any violation is refused before a payment is even built."

### [1:30–1:48]
- 画面：facilitator 调用、EUDemo 转移、0 CCD 徽标、finalized tx
- VO: "Step four: settlement. x402 v2 through Concordium's official testnet facilitator, settled in the EUDemo PLT as a sponsored transaction — the agents spend zero CCD on gas. 0.90 EUDemo, finalized."

### [1:48–2:02]
- 画面：verifier 清单 settlement ✓ badge ✓ → ACCEPT → 交付
- VO: "Step five: verdict. The verifier requires both legs — settlement and badge — before it issues ACCEPT. Only then is the resource delivered."

### [2:02–2:16]
- 画面：身份层图示，EU nationality: proven, not revealed
- VO: "Underneath it all, both agents hold a real Concordium identity. Claiming this settlement asset required proving an attribute — EU nationality — without ever revealing who they are."

### [2:16–2:32]
- 画面：拒付 vs 成功分屏回顾
- VO: "Same resource, two agents: one proves who it is and gets paid; one doesn't, and gets refused — on-chain, every time."

### [2:32–2:40]
- 画面：logo + tagline 卡 + tx/repo 链接
- VO: "AgentSettle-Concordium: payment proves you can pay. The badge proves who's paying. Only both together unlock delivery."

---

## 录制提示（画面素材 ↔ demo 页区域对应；Muse 录制备注，非克劳德原文）

| 镜次 | demo 页 / 素材区域 |
|---|---|
| 0:00–0:08 | 终端运行 `node scripts/live-untrusted.mjs` 的输出，叠 demo 页底部「Negative case」拒付区标题 |
| 0:08–0:20 | demo 页拒付区：decision trace 四行 + POLICY 红字裁决行 |
| 0:20–0:30 | demo 页拒付区 before/after 余额·nonce 对照表（可切 ccdscan 账户页复核——录制时人工打开） |
| 0:30–0:42 | demo 页顶部：标题 + 一句话 tagline + 买家/卖家两张 agent 卡片 |
| 0:42–0:58 | demo 页时间轴 Step 1 — Negotiation（ask / rounds / agreed 三行） |
| 0:58–1:18 | demo 页时间轴 Step 2 — Identity verification：双向 trace + 两张「卡片 SHA-256 计算值 vs 链上 metadata_hash」并列表格 |
| 1:18–1:30 | demo 页时间轴 Step 3 — Policy pre-check（SpendGuard 面板） |
| 1:30–1:48 | demo 页时间轴 Step 4 — Settlement 表格（facilitator 端点 / 金额 / sponsored 行），切 ccdscan 结算 tx 页 `6dd59f63d3007b7b99130cb6c455cab16d20c921bad8f6296fcd9d3b7fcaee16` |
| 1:48–2:02 | demo 页时间轴 Step 5 — Verdict（双腿 ✓ + ACCEPT + 资源 id dataset-access-granted） |
| 2:02–2:16 | demo 页顶部双方 agent 卡片（徽章字符串特写）+ 架构图全景 |
| 2:16–2:32 | 分屏：左拒付区、右 Step 5 裁决区（录制时滚动并置呈现） |
| 2:32–2:40 | demo 页页脚（Registry / Facilitator / 复跑命令）+ tagline 卡（tagline 以材料包 v3 首推版为准） |

## Pre-recording checklist（沿 v2）
1. 单一数据来源：录已定稿的 `demo/index.html` 与本脚本哈希；若重跑脚本，必须先重跑 `node demo/generate.mjs` 并同步更新本脚本与材料包的哈希，绝不混跑。
2. 结算 tx：`6dd59f63d3007b7b99130cb6c455cab16d20c921bad8f6296fcd9d3b7fcaee16`（0.90 EUDemo，finalized）。注册 tx：买家 `f4b37019592c8e161b12ecde0e516c1cd2119c69d21efac77e62979329ffd0c3`、卖家 `48db92ace801299e763b646b6f04f618e46c8cb2a1d203e34f49e7388fed9f5a`。
3. Agent Card 链接指向公开仓库路径，仓库 publish 后才可达；视频中的徽章校验以终端 trace 与 demo 页链上哈希比对为准，与托管状态无关。
4. 录制方式（董自录 / TTS 合成）待董拍板后执行。
