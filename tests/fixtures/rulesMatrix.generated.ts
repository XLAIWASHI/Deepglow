import type { AcceptanceRow, MatrixRow, RuleDesignSnapshot } from '../../src/config/buildFromDesign';

/** 由 scripts/run-pipeline.ts 从 docs/物品清单.xlsx 生成，请勿手改。 */
export const RULE_MATRIX: MatrixRow[] = [
  {
    "id": "fire_bottle",
    "cells": [
      "fire_bottle",
      "R02 点燃",
      "R07 热预算融冰；不使用R06（冻结）",
      "R02 点燃油膜",
      "R09 热载荷可被搬运",
      "R01 接触破碎",
      "R14 高热触发炸弹",
      "R23 加速/远距投放",
      "R02/R11 灼烧与碰撞",
      "瓶子破碎后火焰载荷可继续受力"
    ],
    "rule_ids": [
      "R01",
      "R02",
      "R06",
      "R07",
      "R09",
      "R11",
      "R14",
      "R23"
    ]
  },
  {
    "id": "ice_bottle",
    "cells": [
      "ice_bottle",
      "R03/R07 冷热抵消",
      "R03/R06 冻结水/湿物",
      "不直接把油变冰；水相独立冻结",
      "瓶体R11；破碎后冷区不随风整块移动",
      "R01 接触破碎",
      "R03 冷却；默认不拆弹建议",
      "R23 远距投放",
      "R03 冻结；R08 区内减速",
      "未冻住后进入冷区按减速处理"
    ],
    "rule_ids": [
      "R01",
      "R03",
      "R06",
      "R07",
      "R08",
      "R11",
      "R23"
    ]
  },
  {
    "id": "wind_bottle",
    "cells": [
      "wind_bottle",
      "R09 吹送热载荷/火焰",
      "R11 推表面物，冰保持低摩擦",
      "R11 推物；不移动整片油膜",
      "R11 合成有界冲量",
      "R01 接触破碎",
      "R11 推动炸弹→落地R15可能爆",
      "R23 保留原发射朝向释放",
      "R11 推玩家/敌人",
      "不是自动熄灭火；热量随风转移"
    ],
    "rule_ids": [
      "R01",
      "R09",
      "R11",
      "R15",
      "R23"
    ]
  },
  {
    "id": "oil_flask",
    "cells": [
      "oil_flask",
      "R02 油料可被点燃",
      "水油量并存；无浮油流体模拟",
      "R12 累积油量有上限",
      "R11 瓶体可被吹；不吹走整片地面",
      "R01 接触破碎",
      "建议给武装炸弹表面涂油但不凭空引爆",
      "R23 可发射",
      "R12 涂覆提供燃料/润滑建议",
      "油具体作用为本轮建议补充"
    ],
    "rule_ids": [
      "R01",
      "R02",
      "R11",
      "R12",
      "R23"
    ]
  },
  {
    "id": "water_bottle",
    "cells": [
      "water_bottle",
      "R04 弱火灭；R05 强火出烫汽",
      "R06 可冻结有限水量",
      "油不消失；热/湿独立",
      "R11 瓶体受力",
      "R01 接触破碎",
      "增加湿度；是否延迟引信待定",
      "R23 远距溅水",
      "R04 潮湿；R29 热汽伤玩家/敌",
      "蒸汽需要同时消耗水和热"
    ],
    "rule_ids": [
      "R01",
      "R04",
      "R05",
      "R06",
      "R11",
      "R23",
      "R29"
    ]
  },
  {
    "id": "bomb",
    "cells": [
      "bomb",
      "R14 点燃触发",
      "可湿可冷，默认不自动拆弹",
      "R02/R14 受燃烧热触发",
      "R11 被推/吸，碰撞走门槛",
      "R19/R20 弹射落地可引爆",
      "R16 连锁但自身只爆一次",
      "R23 发射→R15 落地冲击",
      "R16 范围伤害/击退含玩家",
      "普通放置不爆；投射落地过阈值才爆"
    ],
    "rule_ids": [
      "R02",
      "R11",
      "R14",
      "R15",
      "R16",
      "R19",
      "R20",
      "R23"
    ]
  },
  {
    "id": "magnet",
    "cells": [
      "magnet",
      "本体是否可燃待材质；默认不燃建议",
      "湿冷不会默认停止磁力",
      "涂层不自动关闭能力",
      "R17 以响应/质量吸引，不按金属ID",
      "作为保留道具可弹起为建议",
      "R17 吸炸弹→路径碰撞可能触发",
      "自身是否发射待定，不默认兼容",
      "角色是否受磁响应待定；飞行物可撞敌",
      "中心不隔墙收物，不吞掉未结算碰撞"
    ],
    "rule_ids": [
      "R17"
    ]
  },
  {
    "id": "spring_shroom",
    "cells": [
      "spring_shroom",
      "可燃性0.5为建议",
      "低温是否冻结机关待定",
      "油面减少接触对象耗散",
      "R11 本体可受力建议",
      "R19 可弹起保留对象，不弹完整瓶",
      "R19/R15 弹炸弹，落地冲击引爆",
      "R23 发射后落地恢复机关",
      "角色能否弹起为建议；敌人按springable",
      "触发对象过滤由能力而非名称"
    ],
    "rule_ids": [
      "R11",
      "R15",
      "R19",
      "R23"
    ]
  },
  {
    "id": "bowling_ball",
    "cells": [
      "bowling_ball",
      "R28 携热，撞击传热",
      "R13 低摩擦滑更远",
      "R13 低摩擦；涂油可燃预算",
      "R11 风/斥力；R17 磁吸",
      "R19/R20 弹起/落地",
      "R11/R15 足够撞击可触发炸弹",
      "R23 提高初速度/射程",
      "R11 运动冲击伤害；R28 携热灼烧",
      "无外能冰面不增速；可出界回收建议"
    ],
    "rule_ids": [
      "R11",
      "R13",
      "R15",
      "R17",
      "R19",
      "R20",
      "R23",
      "R28"
    ]
  },
  {
    "id": "grapple_hook",
    "cells": [
      "grapple_hook",
      "绳索不默认无限传火",
      "拉目标时仍受地形碰撞限制",
      "涂层不改变抓钩目标ID",
      "R22 受力端按质量/锚定决定",
      "可拉弹簧等grappleable对象",
      "可拉未爆炸弹；无攻击则不自动引爆",
      "R22 拉投射器时固定端拉玩家建议",
      "敌人停前2格；重物拉玩家",
      "不做自由摆荡；碰撞阻挡即截断/停拉"
    ],
    "rule_ids": [
      "R22"
    ]
  },
  {
    "id": "repulsion_ball",
    "cells": [
      "repulsion_ball",
      "本体受热触发与否待确认",
      "冰面延长滑行导致停止延迟起算更晚",
      "低摩擦改变停止时刻",
      "R21 径向脉冲推范围对象",
      "接触弹簧也算碰撞触发建议优先",
      "冲击可触发炸弹，链路去重",
      "R23 兼容建议；碰撞正常触发",
      "R21 玩家/敌人都受力；物体路径可伤",
      "不是持续力场；停止延迟默认1.5s建议"
    ],
    "rule_ids": [
      "R21",
      "R23"
    ]
  },
  {
    "id": "item_launcher",
    "cells": [
      "item_launcher",
      "材质与火损待确认",
      "水冰不默认永久封禁发射",
      "油膜不自动改变已锁定方向",
      "放置锁定anchored；避免被小风吹走建议",
      "不默认允许弹射投射器自身",
      "R23 可装炸弹，落地冲击引爆",
      "自身装自身禁止；方向由攻击R24改",
      "非自动索敌；武器攻击只改向规则",
      "第一次右键落座，第二次锁方向；装载键待定"
    ],
    "rule_ids": [
      "R23",
      "R24"
    ]
  },
  {
    "id": "pistol",
    "cells": [
      "pistol",
      "R10 扰动火焰；普通弹非火源",
      "命中冰层是否破坏按durability建议",
      "无热不点燃油；物理命中仍有效",
      "R11 子弹冲量推动物体",
      "武器装备不当场景弹射载荷",
      "R14 有效攻击激活炸弹",
      "R24 攻击传播方向调整炮筒",
      "R27 基础伤害与冲量独立",
      "弹药/换弹/射速待定"
    ],
    "rule_ids": [
      "R10",
      "R11",
      "R14",
      "R24",
      "R27"
    ]
  },
  {
    "id": "knife",
    "cells": [
      "knife",
      "R10 近战扰动松散火焰",
      "击冰是否破碎按结构阈值建议",
      "无热不点燃油",
      "R11 近战冲量",
      "武器装备不当场景弹射载荷",
      "R14 有效近战可激活炸弹",
      "R24 调方向",
      "R27 近战自保/冲量",
      "攻击范围/频率待定"
    ],
    "rule_ids": [
      "R10",
      "R11",
      "R14",
      "R24",
      "R27"
    ]
  },
  {
    "id": "yellow_peach",
    "cells": [
      "yellow_peach",
      "唯一物是否可烧毁待确认",
      "是否可冻住掉落物待确认",
      "不派生治疗/油料特效",
      "掉落物可推动/吸引为建议",
      "不默认可弹起/投射",
      "爆炸毁坏唯一奖励需保护策略待确认",
      "不默认可装载",
      "R25 唯一掉落；R26 食用变身改攻击",
      "变身攻击具体效果及持续时间待定"
    ],
    "rule_ids": [
      "R25",
      "R26"
    ]
  }
];

export const ACCEPTANCE_ROWS: AcceptanceRow[] = [
  {
    "id": "T01",
    "rule_ids": [
      "R01"
    ],
    "operation": "五种瓶子直投，命中墙/敌或到射程末端",
    "expected": "每瓶释放一次有限载荷，瓶体销毁；风保存方向",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T02",
    "rule_ids": [
      "R11"
    ],
    "operation": "同一冲量推动轻球与重箱；再测试anchored墙",
    "expected": "轻物变化更大，低于门槛重物不动，墙不动",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T03",
    "rule_ids": [
      "R17",
      "R11"
    ],
    "operation": "磁铁吸保龄球，球途中撞到敌人",
    "expected": "球不瞬移，路径碰撞有效，伤害随相对速度变化且限幅",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T04",
    "rule_ids": [
      "R17",
      "R18"
    ],
    "operation": "磁铁中心、隔墙道具和非金属响应物",
    "expected": "中心无震荡，不穿墙，非金属但响应>0仍可被吸",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T05",
    "rule_ids": [
      "R09",
      "R02"
    ],
    "operation": "定向风吹过火焰，前方放可燃植物",
    "expected": "有限热随风移动引燃；源扣热；植物本体未被搬运",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T06",
    "rule_ids": [
      "R10"
    ],
    "operation": "刀/子弹击打松散火焰与根植燃烧植物",
    "expected": "松散火被扰动/可击散；不足冲击不删除整块燃料",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T07",
    "rule_ids": [
      "R04"
    ],
    "operation": "同样水量浇弱火；换成高火势再测试",
    "expected": "弱火下降/熄灭；强火消耗水热形成可烫伤steam",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T08",
    "rule_ids": [
      "R05",
      "R29"
    ],
    "operation": "玩家敌人进入同一热蒸汽区；等蒸汽冷却",
    "expected": "两者按抗性及伤害间隔受烫伤；冷汽不再伤害；无无限产汽",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T09",
    "rule_ids": [
      "R03",
      "R08"
    ],
    "operation": "敌人在冷瓶爆发内；另一个敌人随后走入冷区",
    "expected": "首个满足阈值冻结；后入未满足冻结者减速",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T10",
    "rule_ids": [
      "R03",
      "R07"
    ],
    "operation": "冻结水面，强火融冰；玩家站在临融冰上",
    "expected": "恢复原水而非普通地；玩家占用暂留承载，离开恢复",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T11",
    "rule_ids": [
      "R13",
      "R11"
    ],
    "operation": "同速球分别在普通地/冰面滚动；再加风",
    "expected": "冰面滑更远但无外能不加速；风才提供新增速度",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T12",
    "rule_ids": [
      "R28"
    ],
    "operation": "非可燃球穿火后撞敌，再浇水/降温",
    "expected": "携热可传热，热预算减少；冷却/潮湿能清除，无永燃铁球",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T13",
    "rule_ids": [
      "R12",
      "R02"
    ],
    "operation": "油膜后加火/水，再测试油面滚动物",
    "expected": "油供燃料，水不直接删除油，摩擦下降不凭空造速度",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T14",
    "rule_ids": [
      "R19",
      "R20"
    ],
    "operation": "弹簧接触球/未爆炸弹/瓶子",
    "expected": "保留物做抛物线，瓶先碎；不会无限弹簧重触发",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T15",
    "rule_ids": [
      "R14",
      "R15"
    ],
    "operation": "手放炸弹；分别用子弹/刀/火/强落地冲击触发",
    "expected": "手放不爆；有效攻击/热/阈值冲击引爆一次",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T16",
    "rule_ids": [
      "R16"
    ],
    "operation": "一组炸弹同时被爆炸/火命中",
    "expected": "每炸弹只爆一次，连锁有预算，事件溯源不丢",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T17",
    "rule_ids": [
      "R21"
    ],
    "operation": "斥力球撞墙；另球平地滚停；计时中再吹动",
    "expected": "碰撞立即触发；停止后1～2s触发；被推动重置计时",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T18",
    "rule_ids": [
      "R21",
      "R11"
    ],
    "operation": "斥力推玩家/重物/球，球沿路撞敌",
    "expected": "玩家也受力，墙不动，球路径产生碰撞伤害",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T19",
    "rule_ids": [
      "R22"
    ],
    "operation": "抓轻物/敌人/重箱/固定墙；近端及隔墙情况",
    "expected": "拉轻物，敌停前2格，重固定拉玩家；不穿墙不重叠",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T20",
    "rule_ids": [
      "R23",
      "R24"
    ],
    "operation": "投射器放置两次右键、锁定、装载、武器改向",
    "expected": "右键状态正确，未确认不误用道具，武器按同一方向约定调向",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T21",
    "rule_ids": [
      "R23",
      "R20",
      "R15"
    ],
    "operation": "投射器依次发射五瓶/球/弹簧/炸弹",
    "expected": "距离变远；载荷本性不变；弹簧落地布置，炸弹冲击过阈值爆",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T22",
    "rule_ids": [
      "R27",
      "R14"
    ],
    "operation": "同子弹打敌人、普通木物、炸弹",
    "expected": "敌受基础伤害；木物不因普通子弹自动着火；炸弹被激活",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T23",
    "rule_ids": [
      "R25",
      "R26"
    ],
    "operation": "第一层击败唯一特殊怪，往返层间再尝试刷新",
    "expected": "每局只出一次；掉黄桃，食用只覆盖已定义形态/攻击",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T24",
    "rule_ids": [
      "R11",
      "R16",
      "R29"
    ],
    "operation": "30/60/144FPS重复同一初始场景",
    "expected": "相同固定tick下速度/热状态/伤害一致，误差在约定容差内",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T25",
    "rule_ids": [],
    "operation": "规则配置含未知效果/属性/重复ID；载荷装自身",
    "expected": "开发期明确拒绝非法配置；自装载无递归；正常规则正常运行",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T26",
    "rule_ids": [],
    "operation": "背包暂停中等候并换六快捷格；武器独立切换",
    "expected": "全部世界计时暂停、关闭不补算伤害；获得第七种道具不替换原格",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T27",
    "rule_ids": [],
    "operation": "第一层改变地图/放物/扣HP后换层再返回",
    "expected": "HP/资源/库存/敌人/Boss及地形状态保留；非活动层计时冻结",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T28",
    "rule_ids": [
      "R25",
      "R26"
    ],
    "operation": "同局来回换层后击败/重访特殊怪；再死亡新开局",
    "expected": "同局不能重刷黄桃；新局重置唯一标记、库存、地图；刷新不续玩",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T29",
    "rule_ids": [],
    "operation": "固定补给点用资源兑换瓶子/回血；第二层到探索终点",
    "expected": "兑换原子扣资源/补库存；关键通行有补给保障；终点通关无第二Boss",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T30",
    "rule_ids": [],
    "operation": "不同种子运行固定主线+随机白名单内容",
    "expected": "主线/教学/Boss/入口不变；随机对象不堵路；验证失败用固定布局",
    "status": "未运行（设计验收用例）"
  },
  {
    "id": "T31",
    "rule_ids": [
      "R11",
      "R15"
    ],
    "operation": "比较武器直接命中与物理球撞击、炸弹落地",
    "expected": "基础武器与碰撞伤害不重复；引爆查冲量，伤害查能量；单位不同",
    "status": "未运行（设计验收用例）"
  }
];

export const RULE_DESIGN_SNAPSHOT: RuleDesignSnapshot[] = [
  {
    "id": "r01_release_payload",
    "design_rule_id": "R01",
    "name": "release_payload",
    "design_events": "projectile_hit/range_end/landed",
    "design_source": "fragile + payload",
    "design_target": "可碰撞实体/地表",
    "design_conditions": "首次有效命中或射程结束",
    "design_result": "破碎→释放有限元素载荷→移除瓶体",
    "design_dedup": "不重复释放；风沿原投掷方向",
    "certainty": "confirmed",
    "tbd_refs": [
      "D10",
      "D24",
      "P11",
      "P12"
    ]
  },
  {
    "id": "r02_ignite_fuel",
    "design_rule_id": "R02",
    "name": "ignite_fuel",
    "design_events": "element_tick/contact",
    "design_source": "heat_source/heat_carrier",
    "design_target": "有可燃材料或油料的目标",
    "design_conditions": "温度和干燥度达点燃门槛、有燃料",
    "design_result": "进入burning并消耗fuel",
    "design_dedup": "无燃料不无限自燃",
    "certainty": "suggested",
    "tbd_refs": [
      "D10",
      "D24",
      "P11",
      "P12"
    ]
  },
  {
    "id": "r03_freeze_target",
    "design_rule_id": "R03",
    "name": "freeze_target",
    "design_events": "element_tick",
    "design_source": "cold_source",
    "design_target": "freezable/水面/活体",
    "design_conditions": "冷量足够、温度低于冻结阈值、扣除抗性",
    "design_result": "冻结敌人；水面保存底层并改可通行冰",
    "design_dedup": "晚进入未冻结对象走R08；Boss抗冻建议",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P12",
      "P17"
    ]
  },
  {
    "id": "r04_wet_suppresses_fire",
    "design_rule_id": "R04",
    "name": "wet_suppresses_fire",
    "design_events": "element_tick",
    "design_source": "water_source",
    "design_target": "burning/可湿目标",
    "design_conditions": "同tick水量与热量收支",
    "design_result": "增加wetness、消耗热量、降低火势；足量熄火",
    "design_dedup": "先汇总再结算；油料不直接消失",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P11",
      "P12"
    ]
  },
  {
    "id": "r05_hot_water_steam",
    "design_rule_id": "R05",
    "name": "hot_water_steam",
    "design_events": "element_tick",
    "design_source": "water_source",
    "design_target": "高热/强火区域",
    "design_conditions": "同tick有water_dose、高温和available_heat；火势70只是建议筛选",
    "design_result": "扣热和水预算后生成有限热蒸汽；烫伤由R29结算",
    "design_dedup": "汽化、冷却、蒸汽携热共享预算，不重复扣血",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P11",
      "P12"
    ]
  },
  {
    "id": "r06_freeze_water",
    "design_rule_id": "R06",
    "name": "freeze_water",
    "design_events": "element_tick",
    "design_source": "cold_source",
    "design_target": "water_dose/湿润地表",
    "design_conditions": "冷量及水量足够",
    "design_result": "形成有限冰层、低摩擦表面",
    "design_dedup": "保存底层；湿物冻结阈值单独配置",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P11",
      "P12"
    ]
  },
  {
    "id": "r07_melt_ice",
    "design_rule_id": "R07",
    "name": "melt_ice",
    "design_events": "element_tick",
    "design_source": "heat_source/heat_carrier",
    "design_target": "frozen",
    "design_conditions": "热量消耗ice_reserve至0或安全到期",
    "design_result": "恢复底层地形；对象退回正常热状态并可湿",
    "design_dedup": "玩家占用融冰格时暂留承载，离开后恢复",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P12"
    ]
  },
  {
    "id": "r08_cold_area_slow",
    "design_rule_id": "R08",
    "name": "cold_area_slow",
    "design_events": "entered_area/area_tick",
    "design_source": "低温区/冰面",
    "design_target": "未冻结活体",
    "design_conditions": "处于低温区但未满足冻结阈值",
    "design_result": "区域性减速，离开后结束",
    "design_dedup": "不假定在冰上所有物体都减速",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P12",
      "P17"
    ]
  },
  {
    "id": "r09_wind_transport_heat",
    "design_rule_id": "R09",
    "name": "wind_transport_heat",
    "design_events": "force_applied/area_tick",
    "design_source": "wind_source",
    "design_target": "松散热载荷/火星",
    "design_conditions": "风超过搬运门槛且源热量>0",
    "design_result": "沿风向搬运热，碰到燃料可点燃",
    "design_dedup": "源扣除热；不搬走整棵燃烧植物",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P11"
    ]
  },
  {
    "id": "r10_disperse_flame",
    "design_rule_id": "R10",
    "name": "disperse_flame",
    "design_events": "melee_hit/projectile_hit/collision",
    "design_source": "impact_source/运动实体",
    "design_target": "松散火焰",
    "design_conditions": "机械扰动超过聚集门槛",
    "design_result": "降低局部火势，有限热粒子散开",
    "design_dedup": "不能用一击删除全部地表燃料",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P11"
    ]
  },
  {
    "id": "r11_impulse_and_collision",
    "design_rule_id": "R11",
    "name": "impulse_and_collision",
    "design_events": "force_applied/collision",
    "design_source": "wind/repulsion/impact/运动实体",
    "design_target": "pushable能力/可受击目标/固定碰撞面",
    "design_conditions": "移动需非anchored且冲量门槛满足；伤害另查能量门槛",
    "design_result": "一次合成冲量按质量改速度；相对速度/有效质量换算伤害",
    "design_dedup": "固定墙不动但仍参与冲击；武器一次命中不双算",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P11",
      "P12"
    ]
  },
  {
    "id": "r12_coat_oil",
    "design_rule_id": "R12",
    "name": "coat_oil",
    "design_events": "payload_release",
    "design_source": "oil_source",
    "design_target": "地表/可涂覆实体",
    "design_conditions": "在作用半径内、可到达",
    "design_result": "增加oil_amount并降低摩擦；fuel从油量派生并同步消耗",
    "design_dedup": "水油独立有限；fuel不是额外复制的一份油燃料",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P01",
      "P11"
    ]
  },
  {
    "id": "r13_surface_friction",
    "design_rule_id": "R13",
    "name": "surface_friction",
    "design_events": "contact_tick",
    "design_source": "低摩擦地表：ice/oil",
    "design_target": "地面移动实体",
    "design_conditions": "接触该地表",
    "design_result": "减少速度衰减，保持更长滑行",
    "design_dedup": "不加速；与角色主动移动控制分开",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P12"
    ]
  },
  {
    "id": "r14_activate_detonatable",
    "design_rule_id": "R14",
    "name": "activate_detonatable",
    "design_events": "melee_hit/projectile_hit/element_tick",
    "design_source": "攻击/高热",
    "design_target": "armed+detonatable",
    "design_conditions": "有效攻击激活或热达到门槛",
    "design_result": "设置triggered锁→排队爆炸",
    "design_dedup": "普通子弹不因此成为通用火源",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P07"
    ]
  },
  {
    "id": "r15_impact_trigger",
    "design_rule_id": "R15",
    "name": "impact_trigger",
    "design_events": "landed/collision",
    "design_source": "足够冲击",
    "design_target": "armed+detonatable",
    "design_conditions": "impact_impulse>=impact_threshold；落地impulse=mass*abs(vertical_velocity)",
    "design_result": "原子锁定后引爆",
    "design_dedup": "普通手放无landed冲击；炸弹2×120=240>门槛180（建议初值）",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P07"
    ]
  },
  {
    "id": "r16_blast_area",
    "design_rule_id": "R16",
    "name": "blast_area",
    "design_events": "triggered",
    "design_source": "explosive",
    "design_target": "范围内可受力/可伤/可燃实体",
    "design_conditions": "半径内、阻挡允许、首次结算",
    "design_result": "距离衰减伤害/径向冲量/有限热；可连锁",
    "design_dedup": "先标已触发；每tick最多32连锁建议",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P07",
      "P11"
    ]
  },
  {
    "id": "r17_attract_responsive",
    "design_rule_id": "R17",
    "name": "attract_responsive",
    "design_events": "area_tick",
    "design_source": "attraction_source",
    "design_target": "magnetic_response>0的场景对象",
    "design_conditions": "半径内/非固定/不隔墙/可起动",
    "design_result": "按距离衰减、响应系数、质量施力",
    "design_dedup": "默认支持道具而非仅金属；中心捕获不震荡",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P13"
    ]
  },
  {
    "id": "r18_magnet_capture",
    "design_rule_id": "R18",
    "name": "magnet_capture",
    "design_events": "collision/near_center",
    "design_source": "吸引中的对象",
    "design_target": "吸引中心",
    "design_conditions": "距离<capture_radius且无阻挡",
    "design_result": "停止中心加速；碰撞先结算后暂存",
    "design_dedup": "是否自动入背包待确认；不强制吞球",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P13"
    ]
  },
  {
    "id": "r19_spring_launch",
    "design_rule_id": "R19",
    "name": "spring_launch",
    "design_events": "contact",
    "design_source": "spring",
    "design_target": "springable能力且使用后保留的对象",
    "design_conditions": "未在重触发冷却内",
    "design_result": "按质量/弹簧强度施加XY及竖向速度",
    "design_dedup": "瓶子先碎；同对象弹射冷却；场景弹簧/磁铁是否可弹为建议",
    "certainty": "confirmed",
    "tbd_refs": [
      "D10",
      "D24",
      "P05",
      "P12"
    ]
  },
  {
    "id": "r20_resolve_landing",
    "design_rule_id": "R20",
    "name": "resolve_landing",
    "design_events": "landed",
    "design_source": "airborne",
    "design_target": "地面/落点",
    "design_conditions": "高度归零，达到安全可放置位置",
    "design_result": "计算竖向冲击，保留物恢复自身用途",
    "design_dedup": "炸弹是否炸由R15；弹簧落地恢复机关",
    "certainty": "confirmed",
    "tbd_refs": [
      "D10",
      "D24",
      "P12"
    ]
  },
  {
    "id": "r21_repulsion_trigger",
    "design_rule_id": "R21",
    "name": "repulsion_trigger",
    "design_events": "collision/rest_timer",
    "design_source": "repulsion_source",
    "design_target": "周围实体含玩家",
    "design_conditions": "碰撞立即；否则停止1～2s",
    "design_result": "一次径向冲量→自身消耗建议",
    "design_dedup": "移动重置停止计时；不是持续护盾",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P13"
    ]
  },
  {
    "id": "r22_tether_pull",
    "design_rule_id": "R22",
    "name": "tether_pull",
    "design_events": "hook_hit/tether_tick",
    "design_source": "tether_source",
    "design_target": "grappleable对象/固定端",
    "design_conditions": "比较拉力、质量、阻力、锚定",
    "design_result": "轻目标拉近，重/固定目标拉玩家",
    "design_dedup": "敌人停玩家前2格；避墙且不拉远近端目标",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P05"
    ]
  },
  {
    "id": "r23_launch_payload",
    "design_rule_id": "R23",
    "name": "launch_payload",
    "design_events": "load/fire",
    "design_source": "launcher",
    "design_target": "launchable能力且非投射器自身",
    "design_conditions": "空膛/方向锁定/装载成功",
    "design_result": "给载荷发射速度与可选高度；沿墙碰撞",
    "design_dedup": "同一库存/场景实例，发射失败回滚；禁止复制载荷；输入状态隔离",
    "certainty": "tbd",
    "tbd_refs": [
      "D25",
      "P06"
    ]
  },
  {
    "id": "r24_rotate_by_attack",
    "design_rule_id": "R24",
    "name": "rotate_by_attack",
    "design_events": "melee_hit/projectile_hit",
    "design_source": "带方向的攻击",
    "design_target": "rotatable",
    "design_conditions": "命中可旋转部件",
    "design_result": "按攻击传播方向设置角度",
    "design_dedup": "攻击旋转不默认摧毁/引爆；方向符号待定",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P06"
    ]
  },
  {
    "id": "r25_unique_special_drop",
    "design_rule_id": "R25",
    "name": "unique_special_drop",
    "design_events": "enemy_death",
    "design_source": "第一层特殊怪",
    "design_target": "本局掉落记录",
    "design_conditions": "本局尚未生成/掉落该唯一奖励",
    "design_result": "掉黄桃并锁定本局唯一记录",
    "design_dedup": "换层再回来不能重复刷",
    "certainty": "confirmed",
    "tbd_refs": [
      "D10",
      "D25",
      "P10"
    ]
  },
  {
    "id": "r26_form_override",
    "design_rule_id": "R26",
    "name": "form_override",
    "design_events": "consume",
    "design_source": "form_source",
    "design_target": "player",
    "design_conditions": "拥有并成功食用黄桃",
    "design_result": "复用玩家实体、覆盖形态及攻击配置",
    "design_dedup": "攻击变化/时长/恢复条件待确认",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P10"
    ]
  },
  {
    "id": "r27_weapon_attack",
    "design_rule_id": "R27",
    "name": "weapon_attack",
    "design_events": "melee_hit/projectile_hit",
    "design_source": "weapon",
    "design_target": "可受击敌人/对象",
    "design_conditions": "有效命中",
    "design_result": "基础攻击伤害+单独冲量+能力激活",
    "design_dedup": "伤害与碰撞能量不双算；装备不当场景实体",
    "certainty": "confirmed",
    "tbd_refs": [
      "D25",
      "P12"
    ]
  },
  {
    "id": "r28_carry_heat",
    "design_rule_id": "R28",
    "name": "carry_heat",
    "design_events": "contact/element_tick",
    "design_source": "高热来源",
    "design_target": "heat_carrier",
    "design_conditions": "源有可转移热量且目标未饱和",
    "design_result": "有限surface_heat附着；接触传热消耗",
    "design_dedup": "不要求本体可燃；湿度/冷量可清除热",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P11"
    ]
  },
  {
    "id": "r29_steam_damage",
    "design_rule_id": "R29",
    "name": "steam_damage",
    "design_events": "area_tick",
    "design_source": "有剩余热量steam",
    "design_target": "damageable（含玩家/敌人）",
    "design_conditions": "温度够高/范围有效/目标伤害间隔到期",
    "design_result": "结算烫伤并消耗蒸汽热量",
    "design_dedup": "建议每目标500ms一次；不重复叠一份scalded伤害",
    "certainty": "suggested",
    "tbd_refs": [
      "D25",
      "P12"
    ]
  }
];
