# opencielo 实时监控选型

本文为 0.3 版的选型测算。0.4 已实现 Alchemy WebSocket 和可选地址回调、Helius 订阅与每日用量保护，见 [最新配置](SUBSCRIPTIONS.md)。原有成本模型用于对比直接将自定义节点用于扫块时的消耗。

按 2026-12-24 查询到的官方公开价，美元月付，未计税、汇率、另购服务和促销。用例为 1,000 个以内钱包、四条 EVM 链和 Solana、团队网页与一个 Telegram 群。按带独立 API Key 的托管 RPC 做预算。物理独享节点另计，入门档通常共享底层资源。

## 最省钱的顺序

1. **先试每月 0 美元。** 能申请到 Oracle A1 免费容量时，装 Linux 和 Docker。先用一组测试地址核实 Chainnodes Core 能在账户里开 BSC，再把 BSC 迁过去。Ethereum 单独用 Chainstack Developer。Base 和 Arbitrum 暂留现有双公共节点。Solana 有钱包后再开 Helius Free。四条 EVM 链仍采用原有扫描逻辑。这条混合路线保留两条公共链，公共节点和免费服务均可能限速。
2. **希望少维护，先付主机费。** 若团队主要在东亚，建议试 DigitalOcean 新加坡 1 GiB，每月 6 美元。当前小名单可以试跑，内存不足、频繁重启或有大量交易时升至 2 GiB。若美国区域合适，优先对比 OVHcloud 美国站 VPS-1 的 4 GB 配置和结算价格。先月付，测出延迟和流量再长期购买。
3. **全链都要带 Key，又要尽量免费。** 建议把四条 EVM 链改为 Alchemy Address Activity 按地址推送，Solana 用 Helius。需要额外开发接收器和断线补偿。转账触发后可按需取回执，核对已监控钱包的净变化。保留少量抽样比对，确认没有遗漏后再停逐块扫描。当前部署包的 Cloudflare 入口只支持 Moralis 并只发群消息，无法直接接收 Alchemy 格式。
4. **保持扫描架构，四条 EVM 都需要付费节点。** 在下文用量下，比较 Chainstack Pro 和 dRPC Scale。两者都在每月 199 美元档，前者配额余量较大。小团队不建议直接购买年付或物理独占节点。

## 实时究竟要等多久

下表按两次本机 /api/status 采样计算。两个时间点都已跟上各链设定的确认目标，样本约 14 分 44 秒。采用各链实际 checkedAt 差值。这里的速度指本机看到的高度变化，随网络和节点而变。不能把几分钟的观察当成长期出块承诺。

| 链 | 样本新增高度 | 默认额外等待 | 粗估只等确认耗时 | 每月基础请求量 |
| --- | ---: | ---: | ---: | ---: |
| Ethereum | 74 | 2 块 | 约 24 秒 | 130 万 |
| BSC | 1,968 | 5 块 | 约 2.3 秒 | 1,008 万 |
| Base | 4,415 | 4 块 | 约 0.8 秒 | 1,728 万 |
| Arbitrum One | 3,318 | 10 块 | 约 2.7 秒 | 1,404 万 |

本机网页靠 SSE 推送。额外时间包括轮询、解析、估价和网络，Ethereum 每轮结束等 4 秒，其他 EVM 等 1.8 秒。Telegram 每轮处理一条后等 3.1 秒，即使发送很快也不到 20 条/分钟，密集消息会排队。默认没有监听内存池或承诺最终确定性。Solana 用 confirmed 级别的日志订阅，断线后另做历史补扫。普通模式可能遗漏只涉及关联代币账户的交易。

**对秒级预警的建议** 先明确是从发交易、首次入块还是达到确认数开始计时。优先看从入块到网页、入块到群消息两项的中位数和第 95 百分位。若要求入块后 5 秒内提醒，当前 Ethereum 默认设置达不到。ETH_DEPTH=0 可去掉额外两块等待，但不会消除轮询、数据源和队列延迟，而且重组后已发送的群消息无法自动撤销。保留默认设置，待有初报与确认分开的流程后再考虑降深度。地址转账通知也不覆盖单独的授权事件。

## 每月 RPC 用量怎么算

按 30 天、NATIVE=1、每条链的 EVM 地址在一批内、使用自定义 URL 的默认日志模式估算。只要有活跃 EVM 钱包，开着的四条链都会扫描。每条链基础请求包括以下三项。

- 每个块调用一次 eth_getBlockByNumber。样本速度外推约 2,865 万次。
- 每轮一次 eth_blockNumber。暂略单轮处理耗时，四链合计约 497 万次。
- 有新区块的轮次分别查转入和转出日志。按每链两倍的较小值计算，取区块数与轮次数中的较小值，合计约 907 万次 eth_getLogs。

合计约 **4,270 万次 HTTP 调用/月**。低延迟时轮次更多。处理耗时和一次查多块会减少轮次。分批、回执、代币信息、重试或补扫会增加请求。服务商限制 topics 数量时，降低 TOPIC_BATCH 也会增加请求。公共节点默认通过本地 bloom 预筛和整块回执匹配，计费模式与上述自定义 RPC 模型不同。仅关闭 NATIVE 会失去独立原生币转账，日志模式还需要校验边界区块，不能直接减去所有区块请求。

## RPC 供应商

| 供应商 | 免费档 | 付费参考 | 在 opencielo 中怎么选 |
| --- | --- | --- | --- |
| [Chainnodes](https://www.chainnodes.org/pricing) | Core 每月 1,250 万请求，25 RPS | Developer 50 美元含 2,500 万次，Team 250 美元含 1.25 亿次 | [支持 BSC](https://www.chainnodes.org/chains/bsc)。单跑 BSC 的模型约占 81%。[免费限速无保证](https://www.chainnodes.org/docs/FAQs/rate_limits)，先确认账户可用网络和实际方法。 |
| [Chainstack](https://chainstack.com/pricing/) | 300 万 RU，25 RPS，1 个节点 | Growth 49 美元含 2,000 万 RU，Pro 199 美元含 8,000 万 RU | 免费档给 ETH。按每次 1 RU 粗算，Pro 有余量。Growth 超额每百万 RU 15 美元，跑满四链可能比 Pro 贵。[日志范围有上限](https://docs.chainstack.com/docs/understanding-eth-getlogs-limitations)。 |
| [dRPC](https://drpc.org/docs/pricing/plans) | 5,000 万 CU，约 250 万普通请求，免费档无 WebSocket | 按量每百万次 6 美元，Pro 49 美元约 1,020 万次，Scale 199 美元约 4,700 万次 | [常用方法均按标准档](https://drpc.org/docs/pricing/compute-units)。全量按量约 256 美元，Scale 余量约 10%。 |
| [Alchemy](https://www.alchemy.com/pricing) | 3,000 万 CU，5 个 webhook | 前 3 亿 CU 每百万 0.50 美元，之后 0.45 美元 | [三种主要方法](https://www.alchemy.com/docs/reference/compute-unit-costs)各按 20、10、60 CU，模型约 11.67 亿 CU，约 540 美元。[升级后从首个 CU 付费](https://support.alchemy.com/articles/2300474614-understanding-alchemy-s-pay-as-you-go-billing-model)。更适合地址推送。 |
| [QuickNode](https://www.quicknode.com/pricing) | 1 个月试用，1,000 万 credits | Build 月付 49 美元含 8,000 万 credits，超额每百万 0.62 美元 | [四链普通方法每次 20 credits](https://www.quicknode.com/api-credits/base)，Build 约含 400 万次。这档开通超额后全量约 529 美元。 |
| [Helius](https://www.helius.dev/pricing) | 100 万 credits，10 RPS | Developer 49 美元含 1,000 万 credits，50 RPS | 只给 Solana 用。按实际地址数量和流量升级。[查询与推送分别计费](https://www.helius.dev/docs/billing/credits)。 |

**Alchemy 推送的成本差异** 一条 [Address Activity Webhook](https://www.alchemy.com/docs/reference/address-activity-webhook) 可跟踪最多 10 万地址。四条 EVM 链各一个，数量在免费档内。按[每字节 0.04 CU](https://support.alchemy.com/articles/1890990699-how-are-webhooks-priced)，每次平均 2,000 字节，每天 1,000 次，30 天约 240 万 CU。平均 10,000 字节则约 1,200 万 CU。另计回执、补扫和其他调用。需要对外提供能验证签名的 HTTPS 接收地址。提供商会知道监控名单。真实延迟要在账户中实测，不能保证与当前交易解码完全等价。

**Solana 预算** 默认 SOL_REPAIR_SECONDS=45，假设理想情况下每个地址每轮补扫一页，每月约 57,600 次 getSignaturesForAddress。10 个地址约 57.6 万次，100 个约 576 万次，另加交易详情和订阅流量。默认 SOL_RPS=2 和实际处理时间会拉长间隔。100 个地址可先试 SOL_REPAIR_SECONDS=600，理论约 43.2 万次/月，在线 WebSocket 仍实时接收，断线补扫更慢。1,000 个 Solana 地址即使设置 600 秒仍约 432 万次，且要检查订阅限制。启用索引补扫后按另外的费率核算。

## 常开 VPS

| 方案 | 月费 | 配置和限制 |
| --- | ---: | --- |
| [Oracle Cloud Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | 0 美元 | A1 Arm 免费池每月 1,500 OCPU 小时、9,000 GB 小时，约等于常开 2 OCPU 和 12 GB。受主区域库存限制，低使用率实例有回收风险。要另做异地备份。 |
| [OVHcloud 美国站 VPS-1](https://us.ovhcloud.com/vps/) | 4.54 美元起 | 官网标示 2 vCore、4 GB、40 GB NVMe、每周备份、500 Mbps。以可选地区、合同期和结算续费为准，其他地区价格不同。 |
| [DigitalOcean Basic](https://www.digitalocean.com/pricing/droplets) | 6 / 12 美元 | 1 vCPU，1 GiB 配 25 GiB 或 2 GiB 配 50 GiB。[新加坡 SGP1](https://docs.digitalocean.com/platform/regional-availability/) 可候选。[入站免费](https://docs.digitalocean.com/products/droplets/details/pricing/)，适合读取大量区块，留意对外请求体和网页出站量。 |
| [AWS Lightsail Linux IPv4](https://aws.amazon.com/lightsail/pricing/) | 7 / 12 美元 | 2 vCPU，1 GB 配 40 GB 或 2 GB 配 60 GB，标称 2 / 3 TB。双向都占流量额度，超额仅对出站收费。部分区域额度不同。 |

## 上线验收

1. 使用 [部署说明](DEPLOY.md) 迁移快照，服务器仅绑定回环地址，经 SSH 隧道访问。迁移后只保留一个正式采集实例，避免重复通知。
2. 在服务器 .env 填 ETH_RPC、BSC_RPC。BASE_RPC、ARB_RPC 留空时仍用公共节点。需要 Solana 时填 SOL_RPC 与 SOL_WS。自定义 URL 会取消该链的公共后备，可在 EVM 配置里以逗号分隔多个同链 URL。监控地址会出现在自定义日志查询中。不要把密钥放进网页、仓库或聊天。
3. 先选很少的钱包观察一整天。补扫完成后分别记录采集状态里的各链 HTTP 次数，24 小时后取差值乘 30。期间不要重启。HTTP 总数含失败重试，无法替代服务商 CU 或流量账单。先关闭自动充值，能设置限额时设置限额，关注 429、积分余量和积压块数。
4. 记录一组自然发生的交易，核对区块时间、网页首次出现时间、Telegram 群收到时间和重复率。延迟过高时先区分确认等待、节点、估价和群消息排队，再决定是否换区域或升级。不要仅凭到服务器的 ping 选机房。

