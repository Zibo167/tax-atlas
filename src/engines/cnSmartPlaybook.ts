import type { CnRules } from '../data'
import type { SmartAssessment, SmartDiagnosticInput } from './cnSmartDiagnosticEngine'

export interface Strategy {
  id: string
  title: string
  saving: number
  condition: string
  citation: string
  dimensions: string
  risk: 'safe' | 'conditional' | 'redline'
}

const amount = (v: number) => v.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 元'
const pct = (rate: number) => Number((100 * rate).toFixed(3)) + '%'

export function buildPlaybook(v: SmartDiagnosticInput, cn: CnRules, result: SmartAssessment) {
  const { personal: p, effects: e, deductions: d, settlement, sole, company, optimized } = result
  const { smartPlanning: s, smallLowProfitEnterprise: cit, specialAdditionalDeductions: special } = cn
  const items: Strategy[] = []
  function add(id: string, title: string, saving: number, condition: string, citation: string,
    risk: Strategy['risk'] = 'safe') {
    const business = id==='company' ? company?.plan : id==='sole' ? sole?.plan : null
    const paid:Record<string,number> = { pension:p.pension, fund:d.fund, health:d.health, annuity:d.annuity }
    const outlay = business ? amount(business.maintenance + business.payments - optimized.payments) + '（相对 B）'
      : ['car','office','charity','housing','medical'].includes(id) ? '已计共同支出' : amount(paid[id]??0)
    const future = id==='annuity' || business ? '另核' : amount(id==='pension'?p.withdrawalTax:0)
    const dimensions = '当期减税 ' + amount(id==='pension'?p.pensionSaving:saving) + ' · 现金占用 ' + outlay +
      ' · 未来领取税 ' + future + ' · 公司留存 ' + (id==='company'?'按全分配假设为零':'不涉及') +
      ' · 一次性成本 ' + (business || id==='car'?'设立或购置另核':'未另计')
    items.push({ id, title, saving: Math.round(saving * 100) / 100, condition, citation, risk, dimensions })
  }
  const law = '《个人所得税专项附加扣除暂行办法》'
  const mortgage = d.housing === 'mortgage'
  if (d.housing !== 'none') {
    const compare = v.housingMode === 'both' ? '较另一项' + (e.housingAdvantage < 0 ? '多缴' : '少缴')
      + amount(Math.abs(e.housingAdvantage)) + '。' : ''
    add('housing', mortgage ? '申报首套住房贷款利息' : '申报住房租金', e.housing,
      '全年定额扣除 ' + amount(mortgage ? d.loan : d.rent) + '。' + compare
      + '夫妻同年不可兼报房贷与租金，须满足对应的贷款或无房租住条件。', law + '第十四至二十条')
  }
  if (v.childrenCount) add('children', '按年龄申报子女教育与婴幼儿照护', e.children,
    '教育 ' + (v.childrenCount - (v.infantsCount ?? 0)) + ' 人，未满三岁 ' + (v.infantsCount ?? 0)
    + ' 人。同一个孩子同月只能申报一项。', special.docNumber)
  if (d.elderly) add('elderly', '核对赡养老人分摊额', e.elderly,
    '按全年 ' + amount(d.elderly) + ' 测算。父母一方年满 60 岁即可，非独生子女须按约定或指定份额申报。', special.docNumber)
  if (d.education) add('education', '补录继续教育', e.education,
    '符合条件的' + (v.continuingEduMode === 'degree' ? '在读学历教育' : '取证当年职业资格教育') + '可扣除 ' + amount(d.education) + '。', law + '第八条')
  if (v.medicalOutOfPocket) add('medical', '汇算时申报大病医疗', e.medical,
    '一名患者医保目录内自付超过 ' + amount(special.seriousIllnessDeductible) + ' 的部分，最高扣除 '
    + amount(special.seriousIllnessCap) + '。请保留结算单。', law + '第十一、十二条')
  if (v.spouseTaxableBase && d.allocation.length) add('couple', '安排夫妻扣除份额', p.coupleSaving,
    '相对本人全扣，按下列比例分配。' + d.allocation.map(item => item.name + '本人 ' + pct(item.shareA)
      + '、配偶 ' + pct(1 - item.shareA)).join('，') + '。年度内按规定保持一致。', law)
  if (v.charityDonation) add('charity', '留存合规公益捐赠票据', e.charity,
    '本次综合所得可扣 ' + amount(p.charity) + '，按捐赠前应纳税所得额的 ' + pct(s.charityDeductionIncomeRatio)
    + ' 限额测算。', '《个人所得税法》第六条')
  if (cn.annualBonusSeparate.enabled && v.annualSalary + v.annualBonus > 0) {
    add('bonus', p.bonus ? '与单位确认年终奖拆分' : '年终奖并入综合所得', e.bonus,
      '工资 ' + amount(p.salary) + '，单独计税奖金 ' + amount(p.bonus)
      + '。全年限用一次，须事前约定真实薪酬，不可自行改写已发工资。', cn.annualBonusSeparate.docNumber)
  }
  if (v.considerPersonalPension || p.marginalRate <= cn.personalPension.withdrawalTaxRate) {
    const pension = cn.personalPension
    add('pension', p.pension ? '评估个人养老金净收益' : '暂缓个人养老金缴存', p.netPensionSaving,
      p.pension ? '缴存 ' + amount(p.pension) + '，当期省税 ' + amount(p.pensionSaving)
        + '，扣除本金预计领取税 ' + amount(p.withdrawalTax) + ' 后列示净额。未计收益、锁定期及时间价值。'
        : '当前边际税率 ' + pct(p.marginalRate) + '，领取时按 ' + pct(pension.withdrawalTaxRate)
          + ' 计税。当前档位存入倒亏或无利差，不建议盲存。', pension.docNumber)
  }
  if (d.fund) add('fund', '核对住房公积金提缴空间', e.fund,
    '如当地限额与单位政策允许，提高至 ' + pct(s.housingFundMaxRate) + ' 可增加个人缴存 '
    + amount(d.fund) + '，当年可用现金相应减少。', '财税〔2006〕10号', 'conditional')
  if (d.health) add('health', '核验健康险税优识别码', e.health,
    '仅限合格产品，据实扣除，上限 ' + amount(d.health) + '。保费是实际支出，请按保障需求选择。', s.taxAdvHealthDocNumber)
  if (d.annuity) add('annuity', '确认单位企业年金方案', e.annuity,
    '以填报的缴存基数为参考，个人按 ' + pct(s.enterpriseAnnuityIndividualRateCap)
    + ' 递延 ' + amount(d.annuity) + '，领取时仍需计税。', s.enterpriseAnnuityDocNumber, 'conditional')
  if (v.hainanEligible) add('hainan', '核验海南人才优惠资格', p.hainanSaving,
    '按本人符合条件的所得均源自海南、收入达到 ' + amount(s.hainanMinIncome) + ' 测算。综合所得超 '
    + pct(s.hainanCapRate) + ' 部分减免，须符合人才清单、居住和实质运营要求。', s.hainanDocNumber, 'conditional')
  if (v.sideBusinessIncome && settlement.refund > 0) add('refund', '复核劳务报酬预扣税', 0,
    '假设全年一次收款，按方案 A 预计可退 ' + amount(settlement.refund)
    + '。退回预缴款不增加节税额，实际按收款次数复核。', '《个人所得税法》第十一条')
  if (sole) add('sole', '比较个体户查账征收', optimized.tax - sole.plan.tax,
    '只计真实独立业务，须留存合同、履约、收款与发票记录。减免 ' + amount(sole.relief)
    + '，年维护费 ' + amount(sole.plan.maintenance) + '。', cn.individualBusiness.docNumber, 'conditional')
  if (company) {
    add('company', '比较公司薪酬与分红', optimized.tax - company.plan.tax,
      '须有实际任职、合理薪酬与真实业务，合同、服务、资金、发票四流一致。公司薪酬 '
      + amount(company.pay) + '，税后利润分红 ' + amount(company.dividend) + '。', cit.docNumber + '、《个人所得税法》第三条', 'conditional')
    if (v.annualBusinessOfficeExpense) add('office', '由公司承租真实办公场所', company.officeSaving,
      'D 方案按实际办公支出 ' + amount(v.annualBusinessOfficeExpense) + ' 重算薪红组合。保留租约、发票、付款凭证和实际使用记录，剔除家庭支出。',
      '《企业所得税法》第八条', 'conditional')
    if (v.annualBusinessCarExpense && v.carStrategy !== 'personal') {
      const leased = v.carStrategy === 'privateCarForBusiness'
      add('car', leased ? '签订私车公用租赁合同' : '留存公务车辆使用记录', company.carSaving,
        'D 方案扣除办公支出后再计车辆成本。' + (leased
          ? '按月收取公允租金，已扣除个人财产租赁税 ' + amount(company.leaseTax) + '。油费、路费按业务凭证分开报销。'
          : '产权归公司，按经营用途列支折旧和运维，留存发票、行程和业务记录。'),
        leased ? '《个人所得税法》第三、六条' : '《企业所得税法实施条例》第六十条', 'conditional')
    }
    if (company.cliff) add('cliff', '复核小微企业所得税临界点', 0,
      '发薪前利润超 ' + amount(cit.taxableIncomeCap) + '。应纳税所得额超限时，全额按 '
      + pct(cit.standardCitRate) + ' 计税。不可虚列人员或拆分业务。', cit.docNumber, 'conditional')
  }
  if (!v.hasIndependentBusiness || !v.sideBusinessIncome) add('employee', '保留真实劳动关系', 0, result.soleReason,
    '《个人所得税法实施条例》第六条', 'redline')
  add('redline', '公司出资购车购房不得隐匿个人分配', 0,
    '严禁将公司出资的车、房登记在个人或家属名下冒充经营支出。股东或家属取得财产可能被按分红等补征个税，借款跨年未还也有风险。',
    s.companyPurchaseRedlineDoc, 'redline')
  return items.sort((a, b) => b.saving - a.saving)
}
