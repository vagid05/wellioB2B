'use strict';
// Денежные суммы хранятся в целых рублях, ставки — в сотых долях процента.
globalThis.WellioPricing = (() => {
  function defaults(p){
    return {discount:{unit:'rub',value:p.retail-p.price}, reward:{unit:'rub',value:p.reward}};
  }
  function amount(rule, base, title){
    if(!rule || !['rub','pct'].includes(rule.unit) || !Number.isSafeInteger(rule.value) || rule.value<0)
      throw Error(title+' — укажите неотрицательное число.');
    if(rule.unit==='pct'){
      if(rule.value>10000) throw Error(title+' не может превышать 100%.');
      return Math.floor((base*rule.value+5000)/10000);
    }
    if(rule.value>base) throw Error(title+' не может превышать '+base.toLocaleString('ru-RU')+' ₽.');
    return rule.value;
  }
  function calculate(p,rules){
    const discount=amount(rules.discount,p.retail,'Скидка');
    const price=p.retail-discount;
    const reward=amount(rules.reward,price,'Вознаграждение');
    return {price,reward};
  }
  function apply(products,overrides){
    return products.map(p=>overrides[p.id]?{...p,...calculate(p,overrides[p.id])}:p);
  }
  return {calculate,defaults,apply};
})();
