'use strict';
const {test,expect}=require('../fixtures');
const db=require('../helpers/db');
const {navigateInApp}=require('../helpers/auth');
const { waitForImportedBoard } = require('../helpers/import');
test('Jira time import reuses spent hours and hidden numeric estimates, retaining them in native export',async({loggedInPage:page,request,user})=>{
 let boardId, roundTrip;
 const nativeCopies=[];
 const source={board:{name:`Jira time ${db.uniqueSuffix()}`},issues:[
  {key:'TIME-1',fields:{summary:'Tracked issue',status:{name:'Open'},timetracking:{originalEstimateSeconds:7200,remainingEstimateSeconds:0,timeSpentSeconds:1800}}},
  {key:'TIME-2',fields:{summary:'No estimates',status:{name:'Open'}}},
 ]};
 try{
  await navigateInApp(page,'/import/jira');
  await page.locator('.js-jira-file').check();
  await page.locator('#import-textarea').fill(JSON.stringify(source));
  await page.locator('.js-import-without-mapping').click();
  await waitForImportedBoard(page);boardId=page.url().match(/\/b\/([^/]+)/)[1];
  const fields=db.find('customFields',{boardIds:boardId,'settings.jiraTimeField':{$exists:true}});
  expect(fields).toHaveLength(2);
  expect(fields.every(field=>field.type==='number'&&field.showOnCard===false&&field.alwaysOnCard===false)).toBe(true);
  const original=fields.find(field=>field.name==='Jira original estimate (hours)');
  const remaining=fields.find(field=>field.name==='Jira remaining estimate (hours)');
  const cards=db.find('cards',{boardId});const tracked=cards.find(card=>card.title.includes('TIME-1'));
  expect(tracked.spentTime).toBe(.5);
  db.insertOne('timeEntries', { _id: db.uid('jira-worklog'), boardId, cardId: tracked._id,
    date: '2028-02-29', hours: .5, userId: user.id, note: 'Verification', source: 'manual' });
  const estimates=card=>card.customFields.filter(field=>fields.some(estimate=>estimate._id===field._id));
  expect(estimates(tracked)).toEqual([{_id:original._id,value:2},{_id:remaining._id,value:0}]);
  expect(estimates(cards.find(card=>card.title.includes('TIME-2')))).toEqual([]);
  await expect(page.locator('.minicard-title').filter({hasText:'Tracked issue'})).toBeVisible();
  await expect(page.locator('.minicard').filter({hasText:'Jira original estimate'})).toHaveCount(0);
  const response=await request.get(`/api/boards/${boardId}/export?authToken=${encodeURIComponent(user.token)}`);expect(response.status()).toBe(200);
  const exported=await response.json();const exportedCard=exported.cards.find(card=>card._id===tracked._id);
  expect(exportedCard.spentTime).toBe(.5);expect(exportedCard.customFields).toEqual(tracked.customFields);
  await page.evaluate(field=>{
    Popup.close();
    Popup.open('editCustomField',{dataContext:field})({currentTarget:document.body,target:document.body,preventDefault(){},stopPropagation(){}});
  },original);
  const editor=page.locator('.pop-over .js-field-name');
  await editor.fill('Renamed original estimate');
  await page.locator('.pop-over .primary').click();
  await expect.poll(()=>db.findOne('customFields',{_id:original._id}).name).toBe('Renamed original estimate');
  expect(db.findOne('customFields',{_id:original._id}).settings.jiraTimeField).toBe('original');
  const jiraUrl=`/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}`;
  const jiraResponse=await request.get(jiraUrl);expect(jiraResponse.status()).toBe(200);
  const jira=await jiraResponse.json();
  const issue=jira.issues.find(issue=>issue.fields.summary.includes('TIME-1'));
  expect(issue.fields.timetracking).toEqual({originalEstimateSeconds:7200,remainingEstimateSeconds:0,timeSpentSeconds:1800});
  expect(issue.fields.worklog).toEqual({ startAt: 0, total: 1, maxResults: 1, worklogs: [{
    started: '2028-02-29T00:00:00.000+0000', timeSpentSeconds: 1800,
    author: { name: user.username }, comment: 'Verification',
  }] });
  for(const [fields,expected] of [['dates',{timeSpentSeconds:1800}],['custom-fields',{originalEstimateSeconds:7200,remainingEstimateSeconds:0}],['description',undefined]]){
    const response=await request.get(`${jiraUrl}&fields=${fields}`);expect(response.status()).toBe(200);
    const body=await response.json();
    const { timetracking, worklog } = body.issues.find(issue=>issue.fields.summary.includes('TIME-1')).fields;
    expect(timetracking).toEqual(expected);
    if (fields === 'dates') expect(worklog.worklogs).toEqual([{
      started: '2028-02-29T00:00:00.000+0000', timeSpentSeconds: 1800,
    }]);
    else expect(worklog).toBeUndefined();
  }
  roundTrip=await page.evaluate(input=>Meteor.callAsync('importBoard',input,{},'jira'),jira);
  const restored=db.find('cards',{boardId:roundTrip}).find(card=>card.title.includes('TIME-1'));
  expect(restored.spentTime).toBe(.5);
  expect(db.find('timeEntries', { boardId: roundTrip, cardId: restored._id })).toEqual([
    expect.objectContaining({ date: '2028-02-29', hours: .5, note: expect.stringContaining('Verification') }),
  ]);
  const restoredEstimateIds=db.find('customFields',{boardIds:roundTrip,'settings.jiraTimeField':{$exists:true}}).map(field=>field._id);
  expect(restored.customFields.filter(field=>restoredEstimateIds.includes(field._id)).map(field=>field.value)).toEqual([2,0]);
  await page.evaluate(({boardId,id})=>Meteor.callAsync('scrum.configure',boardId,{estimateSource:'customField',estimateCustomFieldId:id,estimateUnit:'hours'},0),{boardId,id:original._id});
  expect(db.findOne('boards',{_id:boardId}).scrum.estimateCustomFieldId).toBe(original._id);
  const nativeResponse=await request.get(`/api/boards/${boardId}/export?authToken=${encodeURIComponent(user.token)}`);
  expect(nativeResponse.status()).toBe(200);
  const native=await nativeResponse.json();
  expect(native.customFields.find(field=>field._id===original._id).settings.jiraTimeField).toBe('original');
  const imported=await page.evaluate(input=>Meteor.callAsync('importBoard',input,{},'wekan'),native);nativeCopies.push(imported);
  const copied=await page.evaluate(id=>Meteor.callAsync('copyBoard',id,{}),boardId);nativeCopies.push(copied);
  for(const id of nativeCopies){
    const field=db.findOne('customFields',{boardIds:id,'settings.jiraTimeField':'original'});
    expect(field._id).not.toBe(original._id);expect(field.name).toBe('Renamed original estimate');
    expect(db.findOne('boards',{_id:id}).scrum.estimateCustomFieldId).toBe(field._id);
    const card=db.find('cards',{boardId:id}).find(card=>card.title.includes('TIME-1'));
    expect(card.customFields).toContainEqual({_id:field._id,value:2});
    const response=await request.get(`/api/boards/${id}/export/jira?authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const body=await response.json();
    expect(body.issues.find(issue=>issue.fields.summary.includes('TIME-1')).fields.timetracking).toEqual(issue.fields.timetracking);
  }
  const invalid={...source,board:{name:`Invalid ${source.board.name}`},issues:[{key:'BAD-1',fields:{summary:'Invalid',timespent:-1}}]};
  const error=await page.evaluate(async input=>{try{await Meteor.callAsync('importBoard',input,{},'jira');return null;}catch(error){return error.error;}},invalid);
  expect(error).toBe('invalid-jira-time');expect(db.find('boards',{title:invalid.board.name})).toHaveLength(0);
 }finally{for(const id of [boardId,roundTrip,...nativeCopies].filter(Boolean)){db.deleteMany('customFields',{boardIds:id});db.deleteMany('timeEntries',{boardId:id});db.cleanup({boardIds:[id]});}}
});

test('Jira import section controls exclude estimates and spent time independently',async({loggedInPage:page})=>{
 const ids=[];
 try{
  for(const selected of ['dates','custom-fields']){
   await navigateInApp(page,'/import/jira');
   await page.locator('.js-jira-file').check();
   for(const toggle of await page.locator('.js-import-part-toggle').all()){
    const wanted=(await toggle.getAttribute('data-field'))===selected;
    const checked=await toggle.locator('.materialCheckBox').evaluate(el=>el.classList.contains('is-checked'));
    if(wanted!==checked)await toggle.click();
   }
   await page.locator('#import-textarea').fill(JSON.stringify({board:{name:`Selected Jira ${selected}`},issues:[{key:'SELECT-1',fields:{summary:'Selected time',timespent:1800,timeoriginalestimate:7200,timeestimate:0,timetracking:{timeSpentSeconds:1800,originalEstimateSeconds:7200,remainingEstimateSeconds:0}}}]}));
   await page.locator('.js-import-without-mapping').click();await waitForImportedBoard(page);
   const id=page.url().match(/\/b\/([^/]+)/)[1];ids.push(id);
   const card=db.findOne('cards',{boardId:id});
   if(selected==='dates'){
    expect(card.spentTime).toBe(.5);
    expect(card.customFields).toEqual([]);expect(db.find('customFields',{boardIds:id})).toHaveLength(0);
   }else{
    expect(card.spentTime||0).toBe(0);
    expect(card.customFields.map(field=>field.value)).toEqual([2,0]);
   }
  }
 }finally{for(const id of ids){db.deleteMany('customFields',{boardIds:id});db.cleanup({boardIds:[id]});}}
});

test('Jira worklog start time is displayed and round-trips until its day changes', async ({ loggedInPage: page, request, user }) => {
  const started = '2028-02-29T23:15:40.123+0530';
  const source = { issues: [{ key: 'TIME-1', fields: {
    summary: 'Worklog timestamp', status: { name: 'Open' }, timespent: 3600,
    worklog: { total: 1, worklogs: [{ started, timeSpentSeconds: 3600, author: { name: user.username } }] },
  } }] };
  let boardId;
  try {
    boardId = await page.evaluate(input => Meteor.callAsync('importBoard', input, { membersMode: 'me' }, 'jira'), source);
    const board = db.findOne('boards', { _id: boardId });
    const card = db.findOne('cards', { boardId });
    const entry = db.findOne('timeEntries', { boardId, cardId: card._id });
    expect(entry.jiraStartedAt).toBe(started);
    db.updateOne('boards', { _id: boardId }, { $set: { allowsSpentTime: true } });
    await navigateInApp(page, `/b/${boardId}/${board.slug}/${card._id}`);
    const section = page.locator('[data-card-section="time"]');
    await expect(section).toBeVisible();
    const menu = page.locator('.js-section-spent-time');
    if (!await menu.isVisible() && await section.locator('.js-toggle-card-section').getAttribute('aria-expanded') === 'false') {
      await section.locator('.js-toggle-card-section').click();
    }
    await menu.click();
    await expect(page.locator('.time-entry-source-timestamp')).toHaveText(started);
    const jiraUrl = `/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}`;
    const exported = async () => {
      const response = await request.get(jiraUrl);
      expect(response.status()).toBe(200);
      return (await response.json()).issues[0].fields.worklog.worklogs[0].started;
    };
    expect(await exported()).toBe(started);
    await page.locator(`.js-time-entry-edit[data-id="${entry._id}"]`).click();
    const form = page.locator('.js-time-entry-add');
    await form.locator('[name="hours"]').fill('2');
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => db.findOne('timeEntries', { _id: entry._id }).hours).toBe(2);
    expect(await exported()).toBe(started);
    await page.locator(`.js-time-entry-edit[data-id="${entry._id}"]`).click();
    await form.locator('[name="date"]').fill('2028-03-01');
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => db.findOne('timeEntries', { _id: entry._id }).date).toBe('2028-03-01');
    expect(db.findOne('timeEntries', { _id: entry._id }).jiraStartedAt).toBeUndefined();
    expect(await exported()).toBe('2028-03-01T00:00:00.000+0000');
  } finally {
    if (boardId) {
      db.deleteMany('timeEntries', { boardId });
      db.deleteMany('customFields', { boardIds: boardId });
      db.cleanup({ boardIds: [boardId] });
    }
  }
});


test('Jira keeps votes and affected versions in their original JSON fields', async ({ loggedInPage: page, request, user }) => {
  const ids = [];
  try {
    const input = { issues: [{ key: 'META-1', fields: {
      summary: 'Issue with metadata', status: { name: 'Open' },
      labels: ['review'], versions: [{ name: '2.4' }], votes: { votes: 3 },
    } }] };
    const id = await page.evaluate(doc => Meteor.callAsync('importBoard', doc, {}, 'jira'), input);
    ids.push(id);
    const url = `/api/boards/${id}/export/jira?authToken=${encodeURIComponent(user.token)}`;
    const response = await request.get(url);
    expect(response.status()).toBe(200);
    const payload = await response.json();
    expect(payload.issues[0].fields).toMatchObject({
      labels: ['review'], versions: [{ name: '2.4' }], votes: { votes: 3 },
    });
    expect(Object.values(payload.names || {})).not.toContain('Jira votes');
    const selected = await request.get(`${url}&fields=description`);
    expect((await selected.json()).issues[0].fields.votes).toBeUndefined();
    const restored = await page.evaluate(doc => Meteor.callAsync('importBoard', doc, {}, 'jira'), payload);
    ids.push(restored);
    const voteField = db.findOne('customFields', { boardIds: restored, name: 'Jira votes' });
    const card = db.findOne('cards', { boardId: restored });
    expect(card.customFields).toContainEqual({ _id: voteField._id, value: 3 });
    expect(db.findOne('boards', { _id: restored }).labels.filter(label => card.labelIds.includes(label._id))
      .map(label => label.name)).toEqual(expect.arrayContaining(['review', 'affects:2.4']));
  } finally {
    db.deleteMany('customFields', { boardIds: { $in: ids } });
    db.cleanup({ boardIds: ids });
  }
});
