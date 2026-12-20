(function () {
  'use strict';
  const Z1_BASE = 'https://www.federalreserve.gov/releases/z1/20260611/html/';
  const AT = '2026-06-11T00:00:00.000Z';
  const AUTHOR = '示例世界包';

  const Z1_DATA = {
  "entities": [
    {
      "id": "households",
      "name": "家庭与非营利机构",
      "role": "家庭消费、住房和储蓄，含服务家庭的非营利机构。",
      "x": 126,
      "y": 104,
      "values": {
        "capital": [
          677.7,
          855.7,
          2311.9,
          1763.6,
          229.2,
          928.1,
          860.6,
          673.2
        ],
        "financial": [
          818.1,
          1939.1,
          2889,
          1582.5,
          656,
          1744.8,
          1928.9,
          1400.5
        ],
        "production": [
          2539.1,
          2657.2,
          2782.9,
          2920.7,
          3192.5,
          3460.1,
          3700.2,
          3897.1
        ],
        "investment": [
          909.8,
          935.5,
          1008.5,
          1191.2,
          1233.9,
          1195.8,
          1277.3,
          1311.3
        ],
        "worth": [
          103978.6,
          115671,
          130656.5,
          151597.9,
          143702,
          156278.8,
          169760.7,
          182866.8
        ]
      },
      "seriesCodes": {
        "capital": "FA155000905",
        "financial": "FA155000005",
        "production": "FA156902505",
        "investment": "FA155019005",
        "worth": "FL152090005"
      }
    },
    {
      "id": "unincorporated",
      "name": "非公司制企业",
      "role": "独资、合伙等非公司制非金融企业。与非金融公司合起来才是商业信用研究范围。",
      "x": 130,
      "y": 353,
      "values": {
        "capital": [
          -69.5,
          -99.9,
          -66.3,
          -86,
          -125.4,
          -140.9,
          -124.4,
          -109.2
        ],
        "financial": [
          -69.5,
          -99.9,
          -66.3,
          -86,
          -125.4,
          -140.9,
          -124.4,
          -97.5
        ],
        "production": [
          3614.2,
          3767.5,
          3557.8,
          4015.7,
          4499.9,
          4719.9,
          4975.3,
          5224.7
        ],
        "investment": [
          411.7,
          456.9,
          449,
          489,
          562.1,
          604.7,
          620.2,
          627.7
        ],
        "worth": [
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0
        ]
      },
      "seriesCodes": {
        "capital": "FA115000905",
        "financial": "FA115000005",
        "production": "FA116902505",
        "investment": "FA115019085",
        "worth": "FL112090095"
      }
    },
    {
      "id": "corporations",
      "name": "非金融公司",
      "role": "公司制非金融企业。扩大到所有非金融企业时，需加上非公司制企业。",
      "x": 398,
      "y": 220,
      "values": {
        "capital": [
          16.5,
          57.5,
          238,
          211.1,
          -215.5,
          35.7,
          -13.6,
          33.2
        ],
        "financial": [
          -63.3,
          204.4,
          100.1,
          13.2,
          -40,
          74.6,
          -37.7,
          -99
        ],
        "production": [
          10337.8,
          10799.8,
          10498.7,
          12072.7,
          13445.4,
          14163.4,
          14849.2,
          15602
        ],
        "investment": [
          2080.2,
          2127,
          2051.3,
          2236.9,
          2548.8,
          2810.2,
          2914.3,
          3061.1
        ],
        "worth": [
          -12556.7,
          -18259.3,
          -26031.1,
          -33651.4,
          -21122.8,
          -31666.4,
          -43636,
          -50862.7
        ]
      },
      "seriesCodes": {
        "capital": "FA105000905",
        "financial": "FA105000005",
        "production": "FA106902501",
        "investment": "FA105019085",
        "worth": "FL102090095"
      }
    },
    {
      "id": "finance",
      "name": "金融机构",
      "role": "提供支付、融资、保险和资产管理等服务。部门净额不显示机构间的风险集中。",
      "x": 665,
      "y": 105,
      "values": {
        "capital": [
          130,
          119.8,
          25.6,
          28.8,
          78.5,
          128.5,
          170.4,
          332.3
        ],
        "financial": [
          81.2,
          60.8,
          20.8,
          415.3,
          371.1,
          87.7,
          196.2,
          491
        ],
        "production": [
          1516.4,
          1600.6,
          1658.1,
          1822.3,
          1931.5,
          1996.6,
          2135.2,
          2316.5
        ],
        "investment": [
          266.7,
          301.3,
          285,
          302.6,
          318.3,
          359.3,
          394,
          443.3
        ],
        "worth": [
          -72.5,
          -340.9,
          231.4,
          -1820.8,
          -2907.2,
          -2838.8,
          -4584.6,
          -4520.4
        ]
      },
      "seriesCodes": {
        "capital": "FA795000995",
        "financial": "FA795000005",
        "production": "FA796902505",
        "investment": "FA795013005",
        "worth": "FL792090095"
      }
    },
    {
      "id": "federal",
      "name": "联邦政府",
      "role": "联邦层面的收入与支出。这里的净借入与预算赤字统计口径不同。",
      "x": 396,
      "y": 444,
      "values": {
        "capital": [
          -987.2,
          -1154.3,
          -3075,
          -3014.9,
          -1161.2,
          -2017.7,
          -2106.2,
          -1979.2
        ],
        "financial": [
          -970.6,
          -1112.7,
          -3295.8,
          -2635.1,
          -1165.5,
          -2307,
          -1994.3,
          -1780.6
        ],
        "production": [
          803.1,
          823.8,
          867.5,
          911.1,
          957.5,
          1010,
          1071.7,
          1117.6
        ],
        "investment": [
          311.9,
          332.3,
          365.9,
          380.8,
          410,
          426,
          450.9,
          470.9
        ],
        "worth": [
          -13740.4,
          -14800.4,
          -17788.7,
          -19850.3,
          -20634.1,
          -22772.5,
          -24330.1,
          -25298.6
        ]
      },
      "seriesCodes": {
        "capital": "FA315000995",
        "financial": "FA315000005",
        "production": "FA316902505",
        "investment": "FA315019001",
        "worth": "FL312090095"
      }
    },
    {
      "id": "local",
      "name": "州与地方政府",
      "role": "州政府、地方政府及所属机构，在国内投资中单独列示。",
      "x": 669,
      "y": 365,
      "values": {
        "capital": [
          -276.8,
          -290,
          -125.5,
          183.1,
          192.4,
          -205,
          -260.1,
          -314.3
        ],
        "financial": [
          -128.8,
          -302.8,
          -124.4,
          204.4,
          161.9,
          -235.8,
          -273.6,
          -344.3
        ],
        "production": [
          1782.5,
          1834,
          1889.8,
          1945.3,
          2028.2,
          2135.7,
          2270.1,
          2374.6
        ],
        "investment": [
          418.8,
          441.7,
          453.1,
          451.5,
          484.7,
          549.3,
          598.4,
          638.9
        ],
        "worth": [
          6247.9,
          7095,
          7976.2,
          10253.9,
          12254,
          12810,
          13514,
          14890
        ]
      },
      "seriesCodes": {
        "capital": "FA215000995",
        "financial": "FA215000005",
        "production": "FA216902505",
        "investment": "FA215019001",
        "worth": "FL212090095"
      }
    },
    {
      "id": "world",
      "name": "海外部门",
      "role": "从海外部门一侧计量与美国的往来。它不在美国国内总量之内。",
      "x": 395,
      "y": 58,
      "values": {
        "capital": [
          445.8,
          454.1,
          570.7,
          876.5,
          1002.2,
          945.3,
          1177.1,
          1134.4
        ],
        "financial": [
          223.8,
          351,
          522.3,
          537,
          483,
          1045.6,
          910.1,
          802.4
        ],
        "production": [
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null
        ],
        "investment": [
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null
        ],
        "worth": [
          9227,
          11006.5,
          14000.1,
          17945.4,
          15009,
          19223.8,
          24953.4,
          25693.5
        ]
      },
      "seriesCodes": {
        "capital": "FA265000905",
        "financial": "FA265000005",
        "worth": "FL262090095"
      }
    }
  ],
  "income_rows": [
    [
      "国内生产总值 · 支出法",
      "FA086902005",
      20656.5,
      21540,
      21375.3,
      23725.6,
      26054.6,
      27811.5,
      29298,
      30762.1
    ],
    [
      "统计差额",
      "FA087005995",
      63.4,
      57,
      120.6,
      37.8,
      -0.4,
      325.9,
      296.3,
      229.6
    ],
    [
      "增加值 · 收入法",
      "FA896902505",
      20593.1,
      21483,
      21254.7,
      23687.8,
      26055,
      27485.7,
      29001.7,
      30532.5
    ],
    [
      "固定资本消耗",
      "FA886300091",
      3312.6,
      3477.5,
      3622.8,
      3870.8,
      4307.4,
      4570.7,
      4796.7,
      5065
    ],
    [
      "净增加值",
      "FA896902601",
      17280.5,
      18005.4,
      17631.8,
      19817,
      21747.6,
      22914.9,
      24205,
      25467.4
    ],
    [
      "雇员报酬",
      "FA896025001",
      10967.7,
      11458.5,
      11605.7,
      12569.6,
      13462.2,
      14228.4,
      15049.1,
      15749.6
    ],
    [
      "其中工资薪金",
      "FA896020001",
      8910.1,
      9337,
      9472.9,
      10326.2,
      11141.6,
      11753.4,
      12410,
      12981.4
    ],
    [
      "生产及进口税净额",
      "FA896240101",
      1393.8,
      1460.7,
      822.8,
      1074,
      1706.5,
      1758.8,
      1860.4,
      2101.7
    ],
    [
      "净营业盈余",
      "FA896402101",
      4919,
      5086.3,
      5203.3,
      6173.5,
      6578.9,
      6927.8,
      7295.4,
      7616.1
    ],
    [
      "来自海外的收入",
      "FA266904095",
      1138.7,
      1174.7,
      989.1,
      1083.3,
      1219.8,
      1397.9,
      1485.6,
      1556.4
    ],
    [
      "支付海外的收入",
      "FA266904195",
      848.4,
      892.8,
      777.5,
      932.5,
      1067.7,
      1312.2,
      1493.9,
      1521.3
    ],
    [
      "国民净收入",
      "FA896140001",
      17570.8,
      18287.3,
      17843.4,
      19967.9,
      21899.7,
      23000.6,
      24196.7,
      25502.6
    ],
    [
      "可支配净收入",
      "FA896012005",
      17432.4,
      18135.5,
      17685.8,
      19797,
      21684.3,
      22763.6,
      23923.6,
      25259.2
    ],
    [
      "最终消费",
      "FA896901001",
      16794.2,
      17449.6,
      17411.5,
      19496.1,
      21253.5,
      22599,
      23887.8,
      25120.2
    ],
    [
      "净储蓄",
      "FA896006001",
      638.2,
      685.9,
      274.3,
      300.9,
      430.8,
      164.6,
      35.8,
      139
    ]
  ],
  "trade_periods": [
    {
      "label": "2024",
      "outflow": 4778.8,
      "inflow": 6708.2,
      "total": 8931.9,
      "knownExtra": 215.468
    },
    {
      "label": "2025",
      "outflow": 5212.1,
      "inflow": 7210.1,
      "total": 9521.4,
      "knownExtra": 229.238
    }
  ]
};

  function makeStruct(spaceId, parts, reason) {
    const revId = spaceId + '-structure-v1';
    return {
      head: revId,
      revisions: [{ id: revId, parent: null, parts, reason, author: AUTHOR, at: AT }],
      proposals: []
    };
  }

  function item(id, kind, title, body, payload) {
    const v = { id: id + '-v1', parent: null, title, body, author: AUTHOR, at: AT };
    if (payload !== undefined) v.payload = payload;
    return { id, kind, versions: [v] };
  }

  function usEconomyPack() {
    const items = [
      item(
        'us-econ-overview',
        'object',
        '美国经济 · 多视角研究对象',
        '以美联储综合宏观经济账户（Z.1，2026 年 6 月 11 日版）为固定历史截面构建的示例世界。\n\n同一个对象可以同时拥有部门账户、边界对照、国民收入表与商业信用约束流等多种构造；切换边界或借用方法本身都会改变结论。\n\n注意：数据为外部静态快照，并非联网实时序列；跨部门净额加总不显示机构间双边交易。'
      ),
      item(
        'us-econ-sectors',
        'tool',
        '美国经济七部门账户（自由边界模型）',
        '涵盖家庭与非营利机构、非公司制企业、非金融公司、金融机构、联邦政府、州与地方政府、海外部门（2018–2025，十亿美元）。\n\n默认对照「资本账户」与「金融账户」净贷出（正为净贷出，负为净借入），并支持自由组合 A/B 边界与单步翻转探测。来源：' + Z1_BASE + 'S1_2_i_a.htm',
        {
          type: 'boundary-model',
          title: '美国经济七部门账户',
          unit: '十亿美元',
          source: Z1_BASE + 'S1_2_i_a.htm',
          edition: '2026-06-11',
          note: '部门净额可相加，不能据此推出谁向谁放贷。海外部门按海外一侧计量，不在美国国内总量之内。',
          years: [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025],
          metrics: [
            { id: 'capital', label: '资本账户', compareSign: true, sourceRef: 'S1.2.i.a 第 39–44、46 行' },
            { id: 'financial', label: '金融账户', compareSign: true, sourceRef: 'S1.2.i.a 第 48–54 行' },
            { id: 'production', label: '增加值', sourceRef: 'S1.2.i.a 第 2–7 行' },
            { id: 'investment', label: '固定投资', sourceRef: 'S1.2.i.a 第 22–27 行' },
            { id: 'worth', label: '年末净值', sourceRef: 'S1.2.i.a 第 76–82 行' }
          ],
          entities: structuredClone(Z1_DATA.entities),
          links: [
            { from: 'households', to: 'corporations', label: '劳动与消费' },
            { from: 'unincorporated', to: 'corporations', label: '账期' },
            { from: 'corporations', to: 'finance', label: '贷款与存款' },
            { from: 'corporations', to: 'federal', label: '联邦采购' },
            { from: 'corporations', to: 'local', label: '地方投资' },
            { from: 'finance', to: 'world', label: '跨境资本' },
            { from: 'world', to: 'households', label: '进口' },
            { from: 'unincorporated', to: 'households', label: '经营所得' },
            { from: 'federal', to: 'unincorporated', label: '税收' },
            { from: 'federal', to: 'local', label: '转移支付' },
            { from: 'finance', to: 'local', label: '地方融资' }
          ],
          base: ['corporations'],
          scope: ['unincorporated', 'corporations'],
          year: 2025,
          metric: 'capital'
        }
      ),
      item(
        'us-econ-income',
        'dataset',
        '美国国民生产、收入与储蓄（S1.1.i.a）',
        '当年价，单位十亿美元。行间存在包含关系，不可整列相加。收入法增加值 + 统计差额 ≈ GDP；净储蓄 ≈ 可支配净收入 − 最终消费。来源：' + Z1_BASE + 'S1_1_i_a.htm',
        {
          type: 'table',
          columns: [
            { name: '项目', type: 'text' },
            { name: '序列号', type: 'text' },
            ...[2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map(y => ({ name: String(y), type: 'number' }))
          ],
          rows: structuredClone(Z1_DATA.income_rows)
        }
      ),
      item(
        'us-econ-trade-flow',
        'tool',
        '美国非金融企业商业信用约束流（F81.s）',
        '将「非金融企业」（公司制 + 非公司制）与「其他及差额」视为两端总量已知的节点，推演企业彼此之间未知的贸易欠款余额可行范围。\n\n已知外部约束取自 FRED 序列 BOGZ1FL263070313A（海外对联邦政府的贸易应收款：2024 年 215.468，2025 年 229.238 十亿美元）。来源：' + Z1_BASE + 'F81_s.htm',
        {
          type: 'constraint-flow',
          title: '非金融企业之间的贸易欠款',
          unit: '十亿美元',
          displayScale: 1000,
          displayUnit: '万亿美元',
          source: Z1_BASE + 'F81_s.htm',
          edition: '2026-06-11',
          note: '只约束汇总金额，未加合同、期限与跨年连续性。差额另设平衡行，不归因于任何具体主体。',
          sideLabels: ['欠款方', '持有方'],
          groupLabels: ['非金融企业', '其他及差额', '其他部门'],
          edgeLabels: ['企业彼此欠款', '企业欠其他部门', '其他及平衡项对企业', '其他及平衡项对其他部门'],
          knownLabel: '纳入联邦政府对海外的已知欠款（FRED BOGZ1FL263070313A），收紧可行范围',
          periods: structuredClone(Z1_DATA.trade_periods),
          assumptions: [4000, 4100],
          useKnown: true,
          selectedEdge: 0
        }
      ),
      item(
        'us-econ-logistics-mapping',
        'design',
        '跨世界映射 · 物流网络流 → 美国商业信用',
        '把物流世界「已知仓库发货总量与商店收货总量，求某组未知运输路线上下界」的方法借用到美国企业商业信用研究中。\n\n该映射本身可被质疑与分支：金融信用与物理货物存在根本差异（例如银行放贷会创造新存款，且参与者预期会动态改变信用关系）。',
        {
          type: 'mapping',
          sourceWorld: '物流运输网络流',
          targetWorld: '美国企业商业信用',
          modelRef: { itemId: 'us-econ-trade-flow', versionId: 'us-econ-trade-flow-v1' },
          targetRef: { itemId: 'us-econ-overview', versionId: 'us-econ-overview-v1' },
          correspondences: [
            { from: '发货方', to: '欠款方（应付主体）', note: '按期末存量对应', status: 'aligned' },
            { from: '收货方', to: '债权方（持有主体）', note: '按期末存量对应', status: 'aligned' },
            { from: '发货总量', to: '贸易应付款总额 D', status: 'aligned' },
            { from: '收货总量', to: '贸易应收款总额 R', status: 'aligned' },
            { from: '未知运输路线', to: '未知债权债务关系', status: 'approximate', note: '不含双边合同期限与坏账核销' },
            { from: '某组路线流量上下限', to: '企业彼此欠款余额上下限', status: 'aligned' },
            { from: '物理货物守恒', to: '信用余额守恒', status: 'challenged', note: '银行放贷创造新存款、统计差额需另设平衡项' }
          ],
          assumptions: '每一格流量非负；统计差额作为单独的平衡行置于目标部门之外；仅考察静态年末存量约束。',
          limits: '无法识别跨期合同连续性、主体偿付能力集中度、以及参与者预期改变引起的信用收缩。'
        }
      )
    ];

    const refs = items.map(i => ({ itemId: i.id, versionId: i.versions[0].id }));
    const spaces = [{
      id: 'us-economy',
      name: '美国经济 · 模型与数据截面（Z.1）',
      description: '以美联储 Z.1 2026-06-11 真实截面数据承载自由边界、双口径对照、约束流推演与跨世界映射的示例世界包。',
      refs,
      view: 'cards',
      createdAt: AT,
      structure: makeStruct('us-economy', [
        { id: 'us-part-boundary', name: '部门与边界', note: '同一部门的多口径测量与 A/B 自由边界对照。', members: ['us-econ-overview', 'us-econ-sectors'], children: [] },
        { id: 'us-part-macro', name: '宏观与商业信用', note: '国民收入账户与非金融企业商业信用可行域推演。', members: ['us-econ-income', 'us-econ-trade-flow'], children: [] },
        { id: 'us-part-bridges', name: '跨世界映射', note: '从物流网络流借用约束上下界方法及其失效边界。', members: ['us-econ-logistics-mapping'], children: [] }
      ], '初始化美国经济示例世界包结构')
    }];

    const relations = [
      { id: 'us-r1', from: 'us-econ-sectors', to: 'us-econ-overview', type: '描述' },
      { id: 'us-r2', from: 'us-econ-income', to: 'us-econ-overview', type: '数据' },
      { id: 'us-r3', from: 'us-econ-trade-flow', to: 'us-econ-overview', type: '依赖' },
      { id: 'us-r4', from: 'us-econ-trade-flow', to: 'us-econ-sectors', type: '细化' },
      { id: 'us-r5', from: 'us-econ-logistics-mapping', to: 'us-econ-trade-flow', type: '借用模型' }
    ];

    return {
      format: 'concresco-local-v3',
      items,
      spaces,
      relations,
      proposals: [],
      events: [{ id: 'ev-us-pack', spaceId: 'us-economy', at: AT, text: '载入示例世界包「美国经济 · 模型与数据截面（Z.1）」（2026-06-11）。', author: AUTHOR }],
      sim: { mpc: 0.65, spend: 10 },
      author: AUTHOR
    };
  }

  function inquiryLabPack() {
    const lamps = globalThis.ConcrescoModels.lampsTemplate();
    const spacesModel = globalThis.ConcrescoModels.spacesTemplate();
    const items = [
      item(
        'inq-ignore-diff',
        'question',
        '哪些差异可以忽略？',
        '假如我们只记录亮灯的总数，01 和 10 都可以写成 1。\n\n现在让这个记录参与下一次计算。我们能否只凭这个 1，推算出操作之后还有几盏灯亮着？'
      ),
      item(
        'inq-ops-boundary',
        'observation',
        '操作改变了信息的边界',
        '如果只允许交换两盏灯的位置，两种状态始终亮着一盏灯。允许单独关掉 A，差别才显现出来。\n\n所以，判断两个状态能不能合并时，至少还需要说明允许做什么、打算观察什么。'
      ),
      item(
        'inq-model-only',
        'question',
        '只想采用其中一个模型，怎么办？',
        '假设一页里包含模型 M 和解释 H。两个人都复现了 M 的结果，却对 H 持相反判断。\n\n此时整页采用和整页拒绝都不能表达共识。我们需要能单独引用、修改、比较和采用模型的办法。'
      ),
      item(
        'model-lamps',
        'tool',
        '两盏灯的可区分性实验',
        '有限状态反例模型：开关「交换位置」与「关掉 A」，用广度优先搜索在乘积图上找最短反例路径。',
        lamps
      ),
      item(
        'model-bookmark-spaces',
        'tool',
        '两个空间的书签实验',
        '同一条记录在甲、乙两个空间里都采用了 v1。如果书签只存记录和版本，不记住进入空间，在甲采用新版后会出现什么差异？',
        spacesModel
      ),
      item(
        'model-multiplier-formula',
        'tool',
        '支出乘数公式模型 · 可自由编辑',
        '将原先写死在程序里的教学公式 ΔY = ΔG / (1 − c) 提升为可自由编辑、版本化、可保存运行快照的工作区公式模型。',
        {
          type: 'formula-model',
          title: '简单支出乘数公式模型',
          description: '受控表达式实时计算：修改参数或编辑公式即可产生新版本，旧运行快照自动标待复核。',
          unit: '单位',
          assumptions: '价格固定、存在闲置产能、无税收、无进口、无利率反应。仅作教学演示，不是现实经济预测。',
          inputs: [
            { id: 'dG', label: '额外支出 ΔG', value: 10, min: 0, max: 100, step: 1, unit: '单位' },
            { id: 'c', label: '边际消费倾向 c', value: 0.65, min: 0, max: 0.95, step: 0.05, unit: '' }
          ],
          formulas: [
            { id: 'k', label: '支出乘数 k', expr: '1 / (1 - c)', unit: '倍' },
            { id: 'dY', label: '产出变化 ΔY', expr: 'dG * k', unit: '单位' }
          ]
        }
      ),
      item(
        'query-dependents',
        'tool',
        '查询 · 哪些方案依赖它？',
        '沿「依赖」关系反向追溯所有下游依赖对象。',
        { type: 'query-tool', title: '哪些方案依赖它？', steps: ['反依赖'], description: '从被依赖的对象反向查找所有依赖它的记录。' }
      ),
      item(
        'query-challenged-basis',
        'tool',
        '查询 · 判断的依据受到了哪些质疑？',
        '先沿「依据」找到支撑证据，再反向沿「质疑」查找所有对这些证据的挑战。',
        { type: 'query-tool', title: '判断的依据受到了哪些质疑？', steps: ['正依据', '反质疑'], description: '检查支撑某项判断的依据链上是否存在未解反例。' }
      ),
      item(
        'query-outputs',
        'tool',
        '查询 · 组成部分产出了什么？',
        '沿「组成」进入子部分，再沿「产出」查找实际成果。',
        { type: 'query-tool', title: '组成部分产出了什么？', steps: ['正组成', '正产出'], description: '从整体结构追踪到已产出的研究或工具。' }
      ),
      item(
        'mapping-lamps-to-spaces',
        'design',
        '跨世界映射 · 两盏灯 → 跨空间书签 / 两座桥',
        '同一套确定性有限状态反例搜索器，不改算法即可在「灯泡开关」「跨空间书签」「城市双桥维护」之间迁移。',
        {
          type: 'mapping',
          sourceWorld: '两盏灯的状态',
          targetWorld: '跨空间书签与城市维护',
          modelRef: { itemId: 'model-lamps', versionId: 'model-lamps-v1' },
          targetRef: { itemId: 'model-bookmark-spaces', versionId: 'model-bookmark-spaces-v1' },
          correspondences: [
            { from: '左亮右灭 (01) / 左灭右亮 (10)', to: '从甲进入 / 从乙进入', status: 'aligned' },
            { from: '亮灯数量（观察值）', to: '当前读到的原文版本（观察值）', status: 'aligned' },
            { from: '交换位置（对称操作）', to: '甲采用新版（局部改变）', status: 'approximate', note: '书签中须再叠加“查看所处空间”才显露差异' },
            { from: '关掉 A（破缺操作）', to: '查看所处空间 / 东桥电梯故障', status: 'aligned' }
          ],
          assumptions: '状态集合有限、操作确定、观察值可精确比对相等。',
          limits: '若存在未建模的操作、时间等待成本（如绕路错过末班车）或概率行为，未找到反例不代表可以安全合并。'
        }
      )
    ];

    const refs = items.map(i => ({ itemId: i.id, versionId: i.versions[0].id }));
    const spaces = [{
      id: 'inquiry-lab',
      name: '状态实验与查询台',
      description: '从旧研究台迁出的通用反例模型、关系查询工具与跨世界映射示例包。',
      refs,
      view: 'cards',
      createdAt: AT,
      structure: makeStruct('inquiry-lab', [
        { id: 'inq-part-models', name: '可运行实验', note: '可自由编辑规则并保存运行快照的状态反例与公式模型。', members: ['model-lamps', 'model-bookmark-spaces', 'model-multiplier-formula'], children: [] },
        { id: 'inq-part-queries', name: '关系查询工具', note: '可组合、可另存、可复用的多步关系查询。', members: ['query-dependents', 'query-challenged-basis', 'query-outputs'], children: [] },
        { id: 'inq-part-notes', name: '问题与映射', note: '核心认识问题与跨世界方法迁移。', members: ['inq-ignore-diff', 'inq-ops-boundary', 'inq-model-only', 'mapping-lamps-to-spaces'], children: [] }
      ], '初始化状态实验与查询示例包结构')
    }];

    const relations = [
      { id: 'inq-r1', from: 'inq-ops-boundary', to: 'inq-ignore-diff', type: '依据' },
      { id: 'inq-r2', from: 'inq-ignore-diff', to: 'model-lamps', type: '依赖' },
      { id: 'inq-r3', from: 'inq-model-only', to: 'model-bookmark-spaces', type: '质疑' },
      { id: 'inq-r4', from: 'mapping-lamps-to-spaces', to: 'model-lamps', type: '借用模型' },
      { id: 'inq-r5', from: 'mapping-lamps-to-spaces', to: 'model-bookmark-spaces', type: '映射目标' },
      { id: 'inq-r6', from: 'inq-ignore-diff', to: 'inq-ops-boundary', type: '组成' },
      { id: 'inq-r7', from: 'inq-ops-boundary', to: 'model-lamps', type: '产出' },
      { id: 'inq-r8', from: 'model-multiplier-formula', to: 'inq-model-only', type: '示例' }
    ];

    return {
      format: 'concresco-local-v3',
      items,
      spaces,
      relations,
      proposals: [],
      events: [{ id: 'ev-inq-pack', spaceId: 'inquiry-lab', at: AT, text: '载入示例世界包「状态实验与查询台」。', author: AUTHOR }],
      sim: { mpc: 0.65, spend: 10 },
      author: AUTHOR
    };
  }

  const allPacks = () => [
    { id: 'us-economy', name: '美国经济世界包（Z.1 2026-06-11）', description: '七部门八年五口径自由边界模型、国民收入表、商业信用约束流与物流→信用跨世界映射。', build: usEconomyPack },
    { id: 'inquiry-lab', name: '状态实验与查询包', description: '两盏灯与跨空间书签反例模型、3 个组合关系查询工具及跨世界映射。', build: inquiryLabPack }
  ];

  globalThis.ConcrescoPacks = Object.freeze({ usEconomyPack, inquiryLabPack, allPacks });
})();
