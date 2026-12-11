export const accountInput={
  itemId:'product',spaceId:'concresco',base:'product-v1',title:'从研究到实践',body:'一段发展历史',reason:'重访起点',
  journey:{now:'正在尝试第二种方案。',open:'是否有用？',steps:[
    {id:'origin',when:'第一周',title:'找到问题',before:'原先只看平均数',insight:'分布更重要',after:'补充了分布图',
      people:[{name:'甲',action:'发现异常'}],basis:'documented',parents:[],
      sources:[{kind:'excerpt',label:'第一封信',text:'<img src=x> 观察分布',locator:'L1'},
        {kind:'record',label:'旧方案',itemId:'architecture',versionId:'architecture-v2'}]},
    {id:'trial',when:'第二周',title:'尝试新图表',before:'图太密',insight:'可以抽样',after:'尚未审阅',
      people:[{name:'乙',action:'提出分层抽样'}],basis:'open',parents:['origin'],
      sources:[{kind:'observation',label:'复查',text:'看过第二版',locator:'第二周会议'}]}
  ]}
};
