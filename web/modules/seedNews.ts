/**
 * 离线保底新闻：50 条真实报道快照（2026-12-02 从 360 新闻搜索抓取）。
 * 仅当实时接口 /news-search 抓不到新闻时使用；实时源可用时不参与播放。
 */
export type SeedNewsItem = {
  title: string;
  source: string;
  date: string;
  summary: string;
  domain: string;
  url: string;
};

export const SEED_NEWS: SeedNewsItem[] = [
  {
    "title": "黄仁勋联手 SpaceX，把超算送上太空",
    "source": "腾讯新闻",
    "date": "12-01",
    "summary": "Kyber Galaxy 太空超算：72 颗 Rubin GPU，0.5 吨重，2027 年随 SpaceX 入轨。",
    "domain": "news.qq.com",
    "url": "https://news.qq.com/rain/a/20261201A0EUF200"
  },
  {
    "title": "黄仁勋结束近12小时国会拷问，英伟达回应",
    "source": "凤凰网",
    "date": "32分钟前",
    "summary": "这场异常漫长的质询凸显了黄仁勋面临的问题之多。此前，他承认存在婚外情。在周二的质询开始前, 黄仁勋在一份书面声明…",
    "domain": "tech.ifeng.com",
    "url": "https://tech.ifeng.com/c/8yWV2uzsV4N"
  },
  {
    "title": "黄仁勋否认英伟达对美国国家安全构成威胁，特朗普再次力挺黄仁勋",
    "source": "东方财富网",
    "date": "37分钟前",
    "summary": "黄仁勋坦言在个人生活中犯下严重错误，他希望家人走出阴影并称正在努力弥补。英伟达公司在其首席执行官黄仁勋接受国会闭…",
    "domain": "finance.eastmoney.com",
    "url": "https://finance.eastmoney.com/a/202612023945211378.html"
  },
  {
    "title": "黄仁勋听证会书面开场声明披露",
    "source": "同花顺",
    "date": "47分钟前",
    "summary": "1、当地时间12月1日，美国芯片制造商英伟达公司首席执行官黄仁勋赴美国国会参加众议院相关委员会闭门听证会。美国多…",
    "domain": "news.10jqka.com.cn",
    "url": "http://news.10jqka.com.cn/20261202/c682446604.shtml"
  },
  {
    "title": "黄仁勋:过度限制美方芯片供应，或将给对手企业创造本土市场成长空间",
    "source": "同花顺",
    "date": "48分钟前",
    "summary": "当地时间12月1日，英伟达(NVDA)(NVDA.US)CEO 黄仁勋赴美国国会参加众议院相关委员会闭门听证会…",
    "domain": "news.10jqka.com.cn",
    "url": "http://news.10jqka.com.cn/20261202/c682446539.shtml"
  },
  {
    "title": "黄仁勋结束12小时闭门质询，开场声明曝光:回顾始于洗碗工的创业经历,...",
    "source": "新浪新闻",
    "date": "50分钟前",
    "summary": "据美国《财富》杂志12月1日报道，除英伟达先进人工智能芯片出口问题外，部分民主党议员还将重点追问黄仁勋与特朗普之…",
    "domain": "news.sina.com.cn",
    "url": "https://news.sina.com.cn/w/2026-12-02/doc-inkatexq9661869.shtml"
  },
  {
    "title": "黄仁勋结束近12小时质询,\"不相信\"自己曾泄露任何机密",
    "source": "观察者网",
    "date": "59分钟前",
    "summary": "就在黄仁勋赴国会\"闯关\"同时，美国总统特朗普在白宫会见阿塞拜疆总统阿利耶夫时被记者问及此事，继续表示力挺态度。特…",
    "domain": "guancha.cn",
    "url": "https://www.guancha.cn/GuoJi2%B7ZhanLue/2026_12_02_910747.shtml"
  },
  {
    "title": "黄仁勋接受美国国会质询，开场陈述公布",
    "source": "凤凰网",
    "date": "1小时前",
    "summary": "当地时间12月1日，英伟达首席执行官黄仁勋接受美国国会闭门质询。 黄仁勋事先公布了一份长达5页的开场陈述，回顾自…",
    "domain": "news.ifeng.com",
    "url": "https://news.ifeng.com/c/8yWZle6nSqp"
  },
  {
    "title": "黄仁勋已离开,5页声明公布",
    "source": "上游新闻",
    "date": "1小时前",
    "summary": "此前，美国总统特朗普在支持黄仁勋复职时，也曾公开表示没有证据显示黄仁勋存在危害国家安全问题。起初拿着所谓的\"匿名…",
    "domain": "cqcb.com",
    "url": "https://www.cqcb.com/news/56/2026-12-02/6267028.html"
  },
  {
    "title": "黄仁勋接受超8小时质询特朗普:应该让他回到正事上",
    "source": "中国新闻网",
    "date": "2小时前",
    "summary": "据美国有线电视新闻网(CNN)报道，当地时间12月1日上午，特朗普在椭圆形办公室接受记者提问时说:\"他( 黄仁勋…",
    "domain": "chinanews.com",
    "url": "https://www.chinanews.com/gj/2026/12-02/10741133.shtml"
  },
  {
    "title": "黄仁勋最新声明",
    "source": "凤凰网",
    "date": "3小时前",
    "summary": "黄仁勋首先回顾了英伟达从游戏图形芯片起家，逐步拓展至高性能计算、人工智能赛道的发展历程，将英伟达塑造为美国本土科…",
    "domain": "news.ifeng.com",
    "url": "https://news.ifeng.com/c/8yWRt9jQ8RI"
  },
  {
    "title": "黄仁勋好赌",
    "source": "360kuai.com",
    "date": "2025-08-29 18:51",
    "summary": "英伟达CEO 黄仁勋在业绩电话会议上，对中国市场描绘了一幅高达500亿美元商机、年增长率50%的宏伟蓝图，这与财…",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/9947c6ca280be3a2d?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "黄仁勋称AI繁荣远未结束:未来五年AI基础设施支出或达4万亿美元",
    "source": "360kuai.com",
    "date": "2025-08-28 13:25",
    "summary": "英伟达CEO 黄仁勋周三驳斥了人们对人工智能芯片支出热潮结束的担忧，并预计未来五年人工智能芯片的市场规模将扩大到…",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/970dee0122dc5d3eb?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "黄仁勋:Blackwell芯片\"确实有可能\"入华，看好中国AI市场明年增50%",
    "source": "360kuai.com",
    "date": "2025-08-28 10:13",
    "summary": "英伟达首席执行官黄仁勋表示，公司\"确实有可能\"将其先进的Blackwell处理器引入中国市场。同时，他呼吁美国政…",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/9a17beefb0de06d69?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "黄仁勋第二财季电话会议:H20收入分成尚未敲定Blackwell芯片有可能入...",
    "source": "360kuai.com",
    "date": "2025-08-28 07:31",
    "summary": "黄仁勋 [br]凤凰网科技讯北京时间8月28日,AI芯片巨头英伟达今天发布了2026财年第二季度财报。随后，英伟…",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/92d30ec83b8d9ac7a?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "黄仁勋的\"新大脑\":一场关于未来霸权的隐秘战争!",
    "source": "360kuai.com",
    "date": "2025-08-24 10:00",
    "summary": "我至今记得，那些科幻电影里机器人觉醒的瞬间。当时，我们总觉得那离现实很遥远，只是银幕上的幻想。可谁能想到，就在我…",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/97a1db03445789e89?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "黄仁勋闪现台北透露英伟达(NVDA.US)下一个\"AI蓝图\"关键词:Rubin...",
    "source": "360kuai.com",
    "date": "2025-08-22 15:47",
    "summary": "智通财经APP获悉，英伟达(NVDA.US)首席执行官黄仁勋周五抵达中国台北，拜访该芯片巨头长期以来的芯片代工合…",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/95d9c9209dfea0b01?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "英伟达CEO 黄仁勋套现2710 万美元",
    "source": "360kuai.com",
    "date": "2025-08-18 23:59",
    "summary": "IT之家 8月 19日消息，英伟达公司 CEO 黄仁勋在 8月 14日至 15日期间，通过八笔交易减持了 15万…",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/91b5c2c96dc6985af?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "黄仁勋谈中国市场独一无二:\"对中国创新能力充满信心\"",
    "source": "360kuai.com",
    "date": "最新",
    "summary": "黄仁勋谈中国市场独一无二:\"对中国创新能力充满信心\"",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/983211de8321e7051?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "黄仁勋表态中国市场独一无二",
    "source": "360kuai.com",
    "date": "2025-07-20 23:59",
    "summary": "IT之家 7月 21日消息，据央视财经报道，公司市值突破 4万亿美元后，美国英伟达公司创始人兼首席执行官黄仁勋亮…",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/9ee19f96416f09170?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "黄仁勋北京演讲完整版!点名11家中国公司，预言AI下一波浪潮",
    "source": "360kuai.com",
    "date": "2025-07-16 15:43",
    "summary": "今日，英伟达创始人兼CEO 黄仁勋亮相第三届中国供应链博览会开幕式并发表演讲。这是他年内第三次到访中国，也是首次…",
    "domain": "360kuai.com",
    "url": "https://www.360kuai.com/pc/9ccd4e17ef3518f25?cota=3&kuai_so=1&refer_scene=so_3&sign=360_da20e874"
  },
  {
    "title": "黄仁勋听证会5页声明公布:不相信自己曾泄露过任何敏感或机密信息",
    "source": "中华网",
    "date": "50分钟前",
    "summary": "当地时间12月1日，英伟达首席执行官黄仁勋赴美国国会参加众议院相关委员会闭门听证会。美国多家媒体披露了他为听证会…",
    "domain": "kan.china.com",
    "url": "https://kan.china.com/article/6991357.html"
  },
  {
    "title": "特朗普再谈黄仁勋回归:我避免了一场市场崩盘!",
    "source": "中金网",
    "date": "57分钟前",
    "summary": "特朗普指出, 黄仁勋回归后市场近期有所上涨，并再次将这位英伟达联合创始人比作棒球传奇人物贝比·鲁斯(Babe R…",
    "domain": "3g.cnfol.com",
    "url": "http://3g.cnfol.com/fund/jijindongtai/20261202/32437422.shtml"
  },
  {
    "title": "黄仁勋开场陈述公布:坚决否认泄密感谢国会议员就婚外情道歉",
    "source": "东方财富网",
    "date": "1小时前",
    "summary": "当地时间12月1日，英伟达首席执行官黄仁勋接受美国国会闭门质询。 黄仁勋事先公布了一份长达5页的开场陈述，回顾自…",
    "domain": "finance.eastmoney.com",
    "url": "https://finance.eastmoney.com/a/202612023945192334.html"
  },
  {
    "title": "黄仁勋结束近12小时国会质询，特朗普公开力挺:非常诚实，若没有问题...",
    "source": "东方财富网",
    "date": "1小时前",
    "summary": "据财联社报道，美东时间周二，在英伟达CEO赴国会山接受众议院议员闭门问询的同时，英伟达首席财务官科莱特·克雷斯也…",
    "domain": "finance.eastmoney.com",
    "url": "https://finance.eastmoney.com/a/202612023945194073.html"
  },
  {
    "title": "黄仁勋穿西装接受闭门质询首次面对议员问询",
    "source": "中华网",
    "date": "1小时前",
    "summary": "黄仁勋穿西装接受闭门质询首次面对议员问询。当地时间12月1日上午，英伟达首席执行官黄仁勋穿着西装打领带抵达美国国…",
    "domain": "military.china.com",
    "url": "https://military.china.com/news/13004177/20261202/49927894.html"
  },
  {
    "title": "黄仁勋国会闭门问询结束，持续近12小时!后续还有两场国会活动",
    "source": "新浪财经",
    "date": "2小时前",
    "summary": "英伟达CEO 黄仁勋在美国国会的闭门问询已经结束。这场问询于美国东部时间12月1日上午9时左右(北京时间12月1…",
    "domain": "finance.sina.com.cn",
    "url": "https://finance.sina.com.cn/stock/usstock/c/2026-12-02/doc-inkatexq9611451.shtml"
  },
  {
    "title": "黄仁勋缺席的GTC讲了哪些新故事?",
    "source": "东方财富网",
    "date": "2小时前",
    "summary": "当地时间12月1日，在英伟达GTC华盛顿大会上，原定由黄仁勋发表的主题演讲被拆分为四场，涵盖算力基础设施、智能体…",
    "domain": "finance.eastmoney.com",
    "url": "https://finance.eastmoney.com/a/202612023945172854.html"
  },
  {
    "title": "黄仁勋国会听证会结束共持续约12小时",
    "source": "东方财富网",
    "date": "2小时前",
    "summary": "方便，快捷手机查看财经快讯专业，丰富一手掌握市场脉搏 12月2日, 黄仁勋在美国国会的闭门听证会结束，该听证会于…",
    "domain": "finance.eastmoney.com",
    "url": "https://finance.eastmoney.com/a/202612023945131172.html"
  },
  {
    "title": "黄仁勋否认泄密",
    "source": "上游新闻",
    "date": "3小时前",
    "summary": "黄仁勋首先回顾了英伟达从游戏图形芯片起家，逐步拓展至高性能计算、人工智能赛道的发展历程，将英伟达塑造为美国本土科…",
    "domain": "cqcb.com",
    "url": "https://www.cqcb.com/news/56/2026-12-02/6266983.html"
  },
  {
    "title": "黄仁勋接受闭门质询，英伟达GTC大会前连发15条公告;OpenAI今年现金...",
    "source": "每经网",
    "date": "4小时前",
    "summary": "当地时间12月1日，英伟达CEO 黄仁勋走进美国国会山，接受美国众议院三个委员会的闭门问询。除英伟达先进人工智能…",
    "domain": "nbd.com.cn",
    "url": "https://www.nbd.com.cn/articles/2026-12-02/4665172.html"
  },
  {
    "title": "黄仁勋:不曾向中国走私半导体，不认为爱丽丝·黄是间谍",
    "source": "网易",
    "date": "30分钟前",
    "summary": "当地时间12月1日，英伟达(NVDA.US)CEO 黄仁勋出席美国国会，接受了高强度质询。在黄仁勋提交给国会的事…",
    "domain": "163.com",
    "url": "https://www.163.com/dy/article/LD52RV200550WHYR.html"
  },
  {
    "title": "黄仁勋国会闭门作证:否认芯片转运，不认为她是间谍!",
    "source": "网易",
    "date": "38分钟前",
    "summary": "在提前提交的5页书面声明中, 黄仁勋强调，英伟达遵守美国所有适用的出口管制和国家安全法律，从未向其认为正在或可能…",
    "domain": "163.com",
    "url": "https://www.163.com/dy/article/LD532B560511838M.html"
  },
  {
    "title": "黄仁勋接受近12小时质询，中间吃了披萨，现场就婚外情道歉",
    "source": "网易",
    "date": "38分钟前",
    "summary": "据美联社报道, 黄仁勋就婚外情向议员致歉，承认这些事件\"给我和同事们倾注大量心血建立起来的公司带来了动荡\"。 就…",
    "domain": "163.com",
    "url": "https://www.163.com/dy/article/LD5321TN051492LM.html"
  },
  {
    "title": "3秒钟直线涨停!黄仁勋重磅表态!算力赛道集体爆发",
    "source": "东方财富网",
    "date": "58分钟前",
    "summary": "此外，英伟达CEO 黄仁勋的最新讲话也提振了全球AI概念股的市场情绪。日前，美国多家媒体披露了黄仁勋为听证会准备…",
    "domain": "finance.eastmoney.com",
    "url": "https://finance.eastmoney.com/a/202612023945204332.html"
  },
  {
    "title": "英伟达首席合规官要向黄仁勋汇报强化安全与合规部门地位",
    "source": "中华网",
    "date": "1小时前",
    "summary": "英伟达首席合规官要向黄仁勋汇报强化安全与合规部门地位。当地时间30日，英伟达在官网宣布调整公司管理架构，进一步强…",
    "domain": "military.china.com",
    "url": "https://military.china.com/news/13004177/20261202/49928212.html"
  },
  {
    "title": "近12小时闭门听证后，黄仁勋在安保人员护送下沉默离场",
    "source": "凤凰网",
    "date": "1小时前",
    "summary": "当地时间12月1日，英伟达首席执行官黄仁勋赴美国国会参加众议院相关委员会闭门听证会。 自动播放美媒记者拍摄的画面…",
    "domain": "news.ifeng.com",
    "url": "https://news.ifeng.com/c/8yWXZiZyPCu"
  },
  {
    "title": "黄仁勋恢复CEO后首次国会问询!回应芯片管制观点,CFO称下财年营收...",
    "source": "同花顺",
    "date": "1小时前",
    "summary": "1、当地时间12月1日上午，英伟达首席执行官黄仁勋接受美国国会闭门质询，回答4名议员的提问。 黄仁勋在开场声明中…",
    "domain": "stock.10jqka.com.cn",
    "url": "http://stock.10jqka.com.cn/usstock/20261202/c682444535.shtml"
  },
  {
    "title": "黄仁勋最新声明:过度限制美方芯片供应，或将给对手企业创造本土市场...",
    "source": "finance.sina.com.cn",
    "date": "最新",
    "summary": "黄仁勋最新声明:过度限制美方芯片供应，或将给对手企业创造本土市场",
    "domain": "finance.sina.com.cn",
    "url": "https://finance.sina.com.cn/roll/2026-12-02/doc-inkatexq9598997.shtml"
  },
  {
    "title": "国际|黄仁勋穿西装打领带抵达听证会现场:面对记者三连问沉默",
    "source": "新京报",
    "date": "4小时前",
    "summary": "12月1日，英伟达首席执行官黄仁勋在美国国会接受两个众议院委员会的闭门质询。在事先准备好的开场声明中, 黄仁勋否…",
    "domain": "bjnews.com.cn",
    "url": "https://www.bjnews.com.cn/detail/1796169613129038.html"
  },
  {
    "title": "黄仁勋事件冲击台企信心 11月台湾PMI与NMI双双下滑",
    "source": "中国新闻网",
    "date": "14小时前",
    "summary": "中新社台北12月1日电 (记者路梅)最新调查显示，台湾11月制造业采购经理人指数(PMI)下滑3.9个百分点，制…",
    "domain": "chinanews.com",
    "url": "https://www.chinanews.com/gn/2026/12-01/10740940.shtml"
  },
  {
    "title": "黄仁勋结束\"马拉松式\"闭门质询，时间持续近12小时;特朗普再次力挺...",
    "source": "网易",
    "date": "2小时前",
    "summary": "按照流程, 黄仁勋接受4名议员的质询。预计听证会的逐字记录稿会在黄仁勋团队获得审阅机会后，于约24小时后对外公布…",
    "domain": "163.com",
    "url": "https://www.163.com/dy/article/LD4TO5OA053469LG.html"
  },
  {
    "title": "黄仁勋出席国会听证会:英伟达已遵守所有适用的出口管制和国家安全...",
    "source": "网易",
    "date": "2小时前",
    "summary": "当地时间12月1日，英伟达首席执行官黄仁勋赴美国国会参加众议院相关委员会闭门听证会。美国多家媒体披露了他为听证会…",
    "domain": "163.com",
    "url": "https://www.163.com/dy/article/LD4SIO400514R9P4.html"
  },
  {
    "title": "黄仁勋最新声明:过度限制美方芯片供应，或将给对手企业创造本土市场...",
    "source": "163.com",
    "date": "最新",
    "summary": "黄仁勋最新声明:过度限制美方芯片供应，或将给对手企业创造本土市场",
    "domain": "163.com",
    "url": "https://www.163.com/dy/article/LD4SBPFT051482MP.html"
  },
  {
    "title": "黄仁勋的红果剧本，只是大模型路线之争的预告片",
    "source": "163.com",
    "date": "最新",
    "summary": "黄仁勋的红果剧本，只是大模型路线之争的预告片",
    "domain": "163.com",
    "url": "https://www.163.com/dy/article/LD4R8QC305118O92.html"
  },
  {
    "title": "黄仁勋在闭门问询中错过GTC",
    "source": "新浪财经",
    "date": "4小时前",
    "summary": "英伟达做法与往常不同，演讲前就发出主要产品的新闻稿，主要引用业务负责人的评论，而不是黄仁勋 。在一些公开表达中…",
    "domain": "finance.sina.com.cn",
    "url": "https://finance.sina.com.cn/wm/2026-12-02/doc-inkasyrq9377654.shtml"
  },
  {
    "title": "黄仁勋缺席华盛顿GTC,英伟达高管力推\"14天建成数据中心\"",
    "source": "东方财富网",
    "date": "4小时前",
    "summary": "当地时间周二(12月1日),英伟达GTC华盛顿大会举行主旨演讲。首席执行官黄仁勋当天在美国国会接受闭门问询，没有…",
    "domain": "finance.eastmoney.com",
    "url": "https://finance.eastmoney.com/a/202612023944888244.html"
  },
  {
    "title": "黄仁勋在闭门问询中错过GTC,英伟达收涨2.7%",
    "source": "新浪财经",
    "date": "4小时前",
    "summary": "英伟达做法与往常不同，演讲前就发出主要产品的新闻稿，主要引用业务负责人的评论，而不是黄仁勋 。在一些公开表达中…",
    "domain": "finance.sina.com.cn",
    "url": "https://finance.sina.com.cn/tech/roll/2026-12-02/doc-inkasuin7084992.shtml"
  },
  {
    "title": "黄仁勋被\"拷问\"、特朗普喊话国会:快让他回归工作，干预英伟达\"...",
    "source": "finance.sina.com.cn",
    "date": "最新",
    "summary": "黄仁勋被\"拷问\"、特朗普喊话国会:快让他回归工作，干预英伟达\"",
    "domain": "finance.sina.com.cn",
    "url": "https://finance.sina.com.cn/roll/2026-12-02/doc-inkasuir2692997.shtml"
  },
  {
    "title": "黄仁勋抵达美国国会准备出席听证会:穿西装打领带，神情略显凝重",
    "source": "上游新闻",
    "date": "14小时前",
    "summary": "中国侨网消息，当地时间12月1日，英伟达首席执行官黄仁勋抵达美国国会，准备出席闭门听证会。美国媒体报道称，这场听…",
    "domain": "cqcb.com",
    "url": "https://www.cqcb.com/news/56/2026-12-01/6266795.html"
  }
];
