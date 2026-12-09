const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = ['myhordes.js', 'objets.js', 'travaux.js'].map(file =>
  fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).join('\n');
const { MH, TRAVAUX } = vm.runInThisContext(source + '\n;({ MH, TRAVAUX })');

test('reserve the recipe as a whole before using the surplus for transformations', () => {
  const result = TRAVAUX.allocate({wood2:2, wood_beam:2}, {wood2:3, wood_bad:1}, {}, 2);
  assert.deepEqual(result.direct, {wood2:2, wood_beam:0});
  assert.deepEqual(result.recipes, {'wood_bad>wood2':1, 'wood2>wood_beam':2});
  assert.deepEqual(result.usedBank, {wood2:3, wood_bad:1});
  assert.deepEqual(result.missing, {});
  assert.equal(result.transformations, 6);
});

test('share finished and raw inventory, exclude broken objects and use expected supplies once', () => {
  const { good, broken } = TRAVAUX.stock([
    {uid:'metal',count:1,broken:'0'}, {uid:'metal',count:10,broken:'1'}, {uid:'metal_bad',count:1}
  ]);
  assert.deepEqual(broken,{metal:10});
  const context = {bank:good, arrivals:{metal_beam:1}, cost:3};
  const result = TRAVAUX.plan([
    {nom:'Palissade',pa:20,def:10,needs:{metal:1,metal_beam:1}},
    {nom:'Rempart',pa:10,def:20,needs:{metal:2}}
  ], context, true);
  assert.deepEqual(result.required,{metal:3,metal_beam:1});
  assert.deepEqual(result.usedArrivals,{metal_beam:1});
  assert.deepEqual(result.missing,{metal_bad:1});
  assert.equal(result.transformations,6);
  assert.equal(result.total,36);
  assert.equal(result.ratio,30/36);
  assert.deepEqual(result.reservations,{palissade:20,rempart:16});
});

test('dismantle only surplus beams and avoid crafting fragments of sheet metal', () => {
  const result = TRAVAUX.allocate({wood2:2,wood_beam:1,plate:2,plate_raw:1}, {wood_beam:2,plate_raw:2}, {}, 1);
  assert.deepEqual(result.recipes, {'wood_beam>wood2':1,'wood_bad>wood2':1,'plate_raw>plate':2});
  assert.deepEqual(result.missing, {wood_bad:1,plate_raw:1});
  assert.equal(result.operations,4);
});

test('keep different XML items with the same translated name separate', () => {
  const { good } = TRAVAUX.stock([
    {id:240,name:'Plan de chantier (inhabituel)',count:2},
    {id:256,name:'Plan de chantier (inhabituel)',count:3}
  ]);
  assert.deepEqual(good, {bplan_u:2,hbplan_u:3});
});

test('on refresh count the observed stock gain against projected deliveries', () => {
  assert.deepEqual(TRAVAUX.arrivalsAfterRefresh({wood2:10,metal:4,water:3}, {wood2:5,metal:5}, {wood2:12,metal:1,water:3}), {wood2:3,metal:4});
  assert.deepEqual(TRAVAUX.arrivalsAfterRefresh({wood2:10}, undefined, {wood2:8}), {wood2:10});
});

test('construction rounds the workshop discount before deducting the current progress', () => {
  for (const [level,percent] of [100,94,88,82,75,65].entries()) {
    for (let base=1; base<=250; base++) {
      const expected = Math.floor((base * percent + 50) / 100);
      assert.equal(MH.constructionPA(base, 0, level), expected, 'base '+base+' and workshop '+level);
      assert.equal(MH.constructionPA(base, expected+1, level), 0);
    }
  }
});

test('closed gate attack differential and defense adjustment round as in the game', () => {
  for (const scale of [1,1.10,1.11,1.12,1.13]) {
    const input = {max:200,min:160,margin:.5,redSouls:0,soulCap:1.2,purifierLevel:0,
      base:10,buildings:70,items:12,guards:5,houses:22,other:0,souls:1,reactorLoss:0,scale,open:false};
    const result = MH.forecast(input);
    assert.equal(result.attack,180);
    assert.equal(result.defense,Math.floor((120 * Math.round(scale*100) + 50) / 100));
    assert.equal(result.overflow,180-result.defense);
    assert.equal(MH.forecast({...input,other:result.required}).overflow,0);
    assert.equal(MH.forecast({...input,other:result.required-1}).overflow,1);
  }
  assert.equal(MH.houseContribution(33,false),13);
  assert.equal(MH.houseContribution(33,true),26);
});
