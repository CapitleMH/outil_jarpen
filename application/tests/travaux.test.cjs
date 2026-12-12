const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = ['scripts/myhordes.js', 'donnees/objets.js', 'scripts/travaux.js'].map(file =>
  fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8')).join('\n');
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

const defensePlan = {
  max:200,min:160,margin:.5,redSouls:0,purify:0,currentPurifierLevel:0,purifierLevel:0,allowance:0,
  base:10,buildings:70,items:12,guards:5,houses:22,other:0,souls:1,voteGain:0,reactorLoss:0,
  scale:1,beforeVoteScale:1
};

test('pre-attack raw target follows the game rounding and current AD', () => {
  for (const scale of [1,1.10,1.11,1.12,1.13]) {
    const input = {...defensePlan,scale,beforeVoteScale:scale};
    const result = MH.forecast(input);
    assert.equal(result.net,180);
    assert.equal(result.displayedTarget,180);
    assert.equal(MH.forecast({...input,other:result.required}).required,0);
    assert.equal(MH.forecast({...input,other:result.required-1}).required,1);
  }
  assert.equal(MH.houseContribution(33,false),13);
  assert.equal(MH.houseContribution(33,true),26);
});

test('apply purifications to a reading that already includes all assumed red souls', () => {
  for (const [souls, level, factor] of [[0,0,100],[1,1,104],[3,1,112],[8,1,120],[3,2,106],[10,2,120],[15,3,120]]) {
    assert.equal(MH.redSoulPercent(souls, level), factor);
  }
  const estimate = {...defensePlan,max:216,min:undefined,redSouls:2};
  assert.equal(MH.forecast(estimate).attack,216);
  assert.equal(MH.forecast({...estimate,purify:1}).attack,208);
  const allPurified = MH.forecast({...estimate,purify:12});
  assert.equal(allPurified.attack,200);
  assert.equal(allPurified.purified,2);
  assert.equal(allPurified.remainingSouls,0);
  assert.equal(MH.forecast({...estimate,max:240,redSouls:8,purify:2}).attack,240);
  assert.equal(MH.forecast({...estimate,max:126,redSouls:3,purify:3}).attack,113);
  assert.equal(MH.forecast({...estimate,purifierLevel:2}).attack,208);
  assert.equal(MH.forecast({...estimate,max:200,min:160,margin:.5}).attack,180);
});

test('subtract one chosen allowance and floor the number of zombies to defend at zero', () => {
  const withMinimum = MH.forecast({...defensePlan,allowance:30});
  assert.equal(withMinimum.net,150);
  assert.equal(withMinimum.required,30);
  const withOverflow = MH.forecast({...defensePlan,allowance:200});
  assert.equal(withOverflow.net,0);
  assert.equal(withOverflow.allowance,180);
  assert.equal(withOverflow.required,0);
  assert.equal(withOverflow.displayedTarget,0);
});

test('the displayed target uses pre-vote AD and removes projected vote gains', () => {
  const estimate = {...defensePlan,max:200,min:undefined,beforeVoteScale:1.10,scale:1.11};
  const ad = MH.forecast(estimate);
  assert.equal(ad.required,60);
  assert.equal(ad.displayedTarget,198);
  const defenseVote = MH.forecast({...estimate,scale:1.10,voteGain:25});
  assert.equal(defenseVote.required,37);
  assert.equal(defenseVote.displayedTarget,173);
  const alreadyEnough = MH.forecast({...estimate,other:100});
  assert.equal(alreadyEnough.required,0);
  assert.equal(alreadyEnough.displayedTarget,198);
  const reactorLoss = MH.forecast({...defensePlan,max:200,min:undefined,reactorLoss:140});
  assert.equal(reactorLoss.required,220);
  assert.equal(reactorLoss.displayedTarget,340);
  const ruined = MH.forecast({...estimate,devastated:true});
  assert.equal(ruined.net,200);
  assert.equal(ruined.required,null);
  assert.equal(ruined.displayedTarget,null);
});

test('read the actual JSON wall contribution, detect the XML wall and preserve the soul breakdown', () => {
  const town = {id:1,days:2, city:{buildings:[{id:28,name:{fr:'Muraille'},def:26},{id:157,name:{fr:'Source purificatrice d’âme'},hasLevels:2}],
    defense:{base:10,buildings:60,items:0,total:92,souls:12,citizenHomes:4,citizenGuardians:0}}};
  const json = MH.read(town);
  assert.deepEqual(MH.wallReading(json), {built:true, defense:26});
  assert.equal(json.levels.spa, 3);
  assert.equal(json.souls, 12);
  assert.equal(MH.unallocatedDefense(json, 1, 1, 18), 6);
  assert.equal(MH.read({city:{buildings:[],defense:{total:10}}}).souls, 0);
  const xml = MH.read({source:'MyHordes XML v2',data:{children:{city:[{children:{
    building:[{attributes:{id:'28'}}],
    defense:[{attributes:{base:'10',buildings:'60',total:'92',citizen_homes:'4'}}]
  }}]}}});
  assert.deepEqual(MH.wallReading(xml), {built:true, defense:30});
  assert.equal(xml.souls, undefined);
  assert.equal(MH.unallocatedDefense(xml, 1, 1, 0), 18);
  assert.equal(MH.unallocatedDefense(xml, 1, 1, 12), 6);
});

test('the SPA credits defense for every soul purified with the level active during the day', () => {
  for (const [level, perSoul] of [[-1,0],[0,5],[1,10],[2,10],[3,20]]) {
    assert.equal(MH.purificationDefense(3, level), 3 * perSoul);
  }
  assert.equal(MH.purificationDefense(0, 3), 0);
  assert.equal(MH.purificationDefense(-1, 3), 0);
  const plan = {...defensePlan, redSouls:2, purify:3, currentPurifierLevel:1, purifierLevel:2,
    souls:12 + MH.purificationDefense(3, 1)};
  const result = MH.forecast(plan);
  assert.equal(result.purified, 2);
  assert.equal(result.required, 6);
});

test('detect a completed reactor by prototype or sprite in town data', () => {
  const town = MH.read({city:{buildings:[{id:126,name:{en:'Reactor'}}]}});
  const unfinished = MH.read({city:{buildings:[],chantiers:[{id:126}]}});
  const xml = MH.read({source:'MyHordes XML v2',data:{children:{city:[{children:{
    building:[{attributes:{img:'/build/images/building/small_arma.4c5859fb.gif'}}]
  }}]}}});
  assert.equal(MH.reactorBuilt(town), true);
  assert.equal(MH.reactorBuilt(unfinished), false);
  assert.equal(MH.reactorBuilt(xml), true);
  assert.equal(MH.reactorBuilt({builtIds:['126']}), true);
});
