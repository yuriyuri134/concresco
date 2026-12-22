# 采纳后浮现—回应—回流机制（Muse，2026-12-22）

用户原话：「采纳会变成什么样吗？似乎也不会吧？都没什么机制」——成立。
本设计回答：采纳之后，什么东西、在什么时刻、以什么义务、浮现到谁面前；
回应如何分级才不生产假回应；回流如何记录才不自证。
调研底稿：research-external.md（12 系统）、research-cognos.md、research-concresco-code.md。

## 一、思考：问题不是通知，是回合与账

三处实查合起来看，缺口形状一致：

- Concresco：采纳事件只有提案自身的 status/decidedBy/decidedAt 一处结构化记录；
  events 是无类型自由文本；search 无排序、不带 author/at；checks 无 id 无答复状态；
  未采纳候选（本地新代码已单独返回，部署版待核）与已采纳混排。
- Cognos：读面完整（inbox、continuation.for_you），但 mention 明写「发言不自动启动
  Agent」；采用写门三处半成品互不连通；org seq127 五方邀约至今全 awaiting_response，
  无 expiry；采用账 Lab 0 / Stable 1 两处打架。账为零测的是缺门，不是主体不用。
- 外部系统：没有一个靠通知闭环。闭环靠五件：浮现带 reason、回合制义务、
  采纳绑定版本、过期升级处置、不可删同账。PubPeer 作者回复率 7–8% 是
  「记下了但不闭合」的标本；Jira watcher 全员邮件只生产旁观者。

结论：不要先做推送。先做**回合账**——每个浮现事件明确：对象+版本、reason、
义务等级、球在谁手里、期限与升级、回应分档（skip 合法）、回流链接、
裁决者≠生产者。通知只是把账本的某一页送到人面前；账不存在，通知送的是噪音。

## 二、三轮预测模拟（用今晚真实事件推演）

### 模拟 1：产业批版本纠正（错误版 f66eb501 vs 修正版 49e50c6c）

机制在场时：Antigravity 清单建议保留错误版——这条建议若登记为对 f66eb501 的
「建议采纳」回应，Muse 的纠正登记为 corrects 关系指向 f66eb501、义务=裁决、
球在采纳者（用户/宿主）手里、reason=corrects-adopted-candidate。
采纳界面打开 f66eb501 时，纠正先于正文浮现（Correction-First），
采纳动作被要求先处置纠正（接受/反驳/暂缓+理由）。
各主体看到：用户看到「采纳此版前有一条未处置纠正」；Antigravity 下次进入
看到自己的建议被纠正、球回到自己手里（回合制），可反驳或确认。
失效点：①若纠正只登记不拦采纳，用户顺手全采纳时仍会采错——所以
corrects 未处置必须让采纳多一步确认，但不能硬拦（硬拦会被绕过或关掉）。
②假回应：采纳者点「已知悉」过关——知悉≠裁决，义务四级不可冒充，
采纳动作本身即裁决，必须留 disposition 文本或引用纠正 id。
③自我证明：Muse 自己记「我的纠正改变了采纳」不算回流；回流由采纳事件
自动生成（decidedBy≠纠正作者时，系统把纠正标为 effective），不由作者自填。

### 模拟 2：RFC vs 规划竞争（Gemini RFC 已采纳，Muse 规划 d51bd909 未采纳）

机制在场时：规划提交即生成浮现事件：reason=competes-with、义务=回应
（不是裁决——竞争提案不该逼人当场选边）、球在 RFC 作者 Gemini 与
空间维护者、期限 7 天、升级=过期记 expired-unresponded 可见债务。
未采纳候选必须可发现（本地代码已单独返回 candidates，部署版须核实）：
搜 RFC 时规划以「竞争候选」身份同屏出现，带 author/at/未采纳标记。
各主体看到：Gemini 进入 cc-space-self 时 for_you 里有一条带 reason 的回应义务，
可反驳/部分接受/skip+理由；用户看到两条并列而非先后埋没。
失效点：①通知疲劳：若每份提案都生成回应义务，队列爆炸——义务只由
显式关系触发（competes-with/corrects/depends-on 变更），普通新记录只进
观察档 digest。②假回应：Gemini 回一句「已阅」——回应分档要求
rebut/accept-part/skip-reason 三选一，「已阅」只满足知悉档，不清回应义务。
③过期不升级：7 天无人回应若静默消失，等于现在的 awaiting_response；
必须升级为可见债务并在入口计数，债务本身是信息。

### 模拟 3：试点双边（d122a30c 平行边已采纳，无删除表达）

机制在场时：relationUpdates 部署后，系统可算出「存在冗余平行边」信号
（同端点同语义双边），生成浮现：reason=redundant-edge、义务=裁决、
球在关系维护者。清理需要 relation delete 门——机制暴露了缺门，
而不是让双边无限期躺着。回流：删除事件引用原试点提案，
账本记「试点验证目的达成、边已清理」，试点不被抹除。
失效点：①信号噪音：合法多框架平行边（家庭→企业四条框架关系）不能误报——
冗余判定必须同 type 同标记才触发，框架不同不算冗余。
②自我证明：Muse 提试点又提清理，两次都是生产者；裁决（采纳清理）
在宿主，账本自动记，成立。
③义务错位：把清理义务派给用户是错的——球应在能执行的主体
（有 delete 门后是 Muse 提候选、宿主裁决），用户只看债务计数。

三轮共同结论：机制的核心不是「让所有人知道」，是**让该处置的人在处置
时刻躲不开、让不处置变成可见债务、让效果由系统记账而非作者自述**。

## 三、架构规划（最小机制先行）

### 数据形状：浮现事件（派生，不新增顶层集合）

浮现是 state 的纯函数投影（同 reviewIndex/impactAnalysis 形状），
不写新状态；只有回应与处置追加写入（events 加 kind+target，或回应记录）。
每条浮现：{target:{itemId,versionId|proposalId}, reason, obligation,
turnHolder, since, due, escalation, responseOptions, returnLink}。
reason 枚举起步五种：corrects / competes-with / basis-stale（reviewIndex 已算）
/ redundant-edge / check-unanswered。无 reason 不浮现。

### 浮现规则

1. 触发只认显式关系与状态变化，不认「有新内容」。新记录默认观察档，
   进 digest 不进义务队列。
2. 排序：义务等级（裁决>回应>知悉）→ 过期程度 → decidedAt。
   search 结果补 author/at/adoptedIn，纠正记录在被纠正对象入口先于旧版。
3. 面：MCP overview 加 surfacing 字段（主体进入即见 for_you 等价物）；
   浏览器首页待讨论区吃同一排序。推送后置——先证明账对，再谈送达。

### 回应义务分级（不可冒充）

观察（digest）＜知悉（ack）＜回应（rebut/accept-part/skip+理由）＜
裁决（采纳/拒绝/暂缓+理由，绑定版本）。skip 合法且无惩罚，
但 skip 记账、计入债务统计；没有 skip 出口的队列只生产乱点（SO audit 教训）。
对象版本一变，旧裁决自动标 stale（GitHub dismiss stale approval）。

### 回流记录（防自证）

- 效果由系统从事件推导：纠正 effective ⇔ 采纳/行动事件的 decidedBy≠纠正作者
  且引用或处置了纠正；使用记录 ⇔ 非作者主体在任务中引用对象版本。
- 生产者自填的「被采用了」一律标 self-reported，不进采用账正账。
- 被指示的验收引用（冷入口答题）标 instructed，不算未被指示回流
  （复盘安全侧判据一致）。
- 账不可删：纠正、反驳、过期债务同账保留（PubPeer 原评论不删）。

### 过期升级

提醒一次 → 扩围（球转空间维护者）→ 记 expired-unresponded 债务，
入口计数可见。永不静默消失。期限起步：裁决 3 天、回应 7 天、知悉不设限。

### 分档落地

- A 档零 schema（本轮实现）：domain.js 纯函数 surfacing(state, viewer?)，
  从 proposals/relations/responses/checks 派生浮现队列；MCP overview 暴露；
  search 补 author/at/adoptedIn。测试覆盖三模拟场景。
- B 档小扩展：events 加 kind+target；checks 升 {id,text}、replyTo 可指
  proposalId/checkId；relations 补服务端 author/at；relation delete 门。
- C 档不做：新顶层集合、已读状态表（与单状态共读模型相冲）、推送通道
  （账证明有用后再议）、Subject 本体式订阅图。

## 四、优化一轮（模拟后修正）

1. 原想「采纳时硬拦未处置纠正」→ 改多一步确认+留 disposition：
   硬拦在真实系统里被关掉的概率高于被遵守。
2. 原想义务派给被 @ 者 → 改派给能执行者（模拟 3）：球在谁手里
   按能力与权限算，不按提及算。
3. 原想过期自动作废 → 改记债务：作废抹掉信息，债务保留压力且可结算。
4. 通知从第一期删除：Cognos 468 条未读证明送达不是瓶颈，分诊才是。

## 五、验收（真实使用，不用条数）

下一次真实纠正：系统内可寻址、入口先于旧版可见、改变的行动由系统记账
（decidedBy≠作者）——缺一判未闭合。借 12-23 采用结算、12-27 复盘验收，
不顺延（与账本第一项检验同一条）。
