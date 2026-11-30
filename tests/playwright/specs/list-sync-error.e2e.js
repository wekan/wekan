'use strict';
const {test,expect}=require('../fixtures');const db=require('../helpers/db');
const {loginWithToken,openBoard}=require('../helpers/auth');
for(const message of ['Sync archive conflict: an active subtask is not in the source archive plan.','Invalid jira import document shape','Sync text conflict: KEY-1 (title). Align local and source text before retrying.'])
test(`list Sync displays ${message} without changing existing cards`,async({page,user,board})=>{
 const card=db.find('cards',{boardId:board.boardId})[0];
 db.updateOne('lists',{_id:card.listId},{$set:{syncSource:{type:'jira',url:'https://example.invalid',projectKey:'TEST',enabled:false,lastSyncError:message}}});
 const list=db.findOne('lists',{_id:card.listId});
 await loginWithToken(page,user.id,user.token);await openBoard(page,board.boardId,board.slug);
 await page.evaluate(list=>{Popup.close();Popup.open('listSync',{dataContext:list})({currentTarget:document.body,target:document.body,preventDefault(){},stopPropagation(){}});},list);
 await expect(page.locator('.list-sync-error')).toContainText(message);
 // Simulate the method's structured failure, not a transport exception.
 await page.evaluate(message=>{
  const original=Meteor.call;
  Meteor.call=function(name,...args){
   if(name==='syncListNow'){args[args.length-1](null,{error:message});return;}
   return original.apply(this,[name,...args]);
  };
 },message);
 await page.locator('.js-list-sync-now').click();
 await expect(page.locator('.pop-over .list-sync-now-error')).toContainText(message);
 expect(db.findOne('cards',{_id:card._id}).archived).not.toBe(true);
 expect(db.findOne('cards',{_id:card._id}).title).toBe(card.title);
});

test('Sync field selection saves, reopens and rejects unsupported field names',async({page,user,board})=>{
 const card=db.find('cards',{boardId:board.boardId})[0];
 db.updateOne('lists',{_id:card.listId},{$set:{syncSource:{type:'jira',url:'https://example.invalid',projectKey:'TEST',enabled:false}}});
 await loginWithToken(page,user.id,user.token);await openBoard(page,board.boardId,board.slug);
 const open=async()=>page.evaluate(list=>{Popup.close();Popup.open('listSync',{dataContext:list})({currentTarget:document.body,target:document.body,preventDefault(){},stopPropagation(){}});},db.findOne('lists',{_id:card.listId}));
 await open();
 await expect(page.locator('.js-toggle-sync-operation .is-checked')).toHaveCount(2);
 await page.locator('.js-toggle-sync-operation[data-operation="createCards"]').click();
 await page.locator('.js-toggle-sync-operation[data-operation="archiveCards"]').click();
 await expect(page.locator('.js-toggle-sync-field .is-checked')).toHaveCount(2);
 await expect(page.locator('.js-toggle-sync-field[data-field="spentTime"] .is-checked')).toHaveCount(0);
 await page.locator('.js-toggle-sync-field[data-field="description"]').click();
 await page.locator('.js-toggle-sync-field[data-field="spentTime"]').click();
 await page.locator('.js-list-sync-save').click();
 await expect.poll(()=>db.findOne('lists',{_id:card.listId}).syncSource.fields).toEqual(['title','spentTime']);
 expect(db.findOne('lists',{_id:card.listId}).syncSource.createCards).toBe(false);
 expect(db.findOne('lists',{_id:card.listId}).syncSource.archiveCards).toBe(false);
 await open();
 await expect(page.locator('.js-toggle-sync-operation .is-checked')).toHaveCount(0);
 await expect(page.locator('.js-toggle-sync-field[data-field="title"] .is-checked')).toHaveCount(1);
 await expect(page.locator('.js-toggle-sync-field[data-field="spentTime"] .is-checked')).toHaveCount(1);
 await expect(page.locator('.js-toggle-sync-field[data-field="description"] .is-checked')).toHaveCount(0);
 const result=await page.evaluate(async id=>{try{await Meteor.callAsync('setListSyncSource',id,{type:'jira',projectKey:'TEST',fields:['members']});return 'accepted';}catch(error){return 'rejected';}},card.listId);
 expect(result).toBe('rejected');
 expect(db.findOne('lists',{_id:card.listId}).syncSource.fields).toEqual(['title','spentTime']);
 const invalidOperation=await page.evaluate(async id=>{try{await Meteor.callAsync('setListSyncSource',id,{type:'jira',projectKey:'TEST',createCards:'false'});return 'accepted';}catch(error){return 'rejected';}},card.listId);
 expect(invalidOperation).toBe('rejected');
 expect(db.findOne('lists',{_id:card.listId}).syncSource.createCards).toBe(false);
});

test('nonmembers cannot change Sync creation or archival settings',async({page,user2,board})=>{
 const list=db.find('lists',{boardId:board.boardId})[0];
 const original={type:'jira',url:'https://example.invalid',projectKey:'TEST',enabled:false,createCards:false,archiveCards:false};
 db.updateOne('lists',{_id:list._id},{$set:{syncSource:original}});
 await loginWithToken(page,user2.id,user2.token);
 const result=await page.evaluate(async id=>{
  try{await Meteor.callAsync('setListSyncSource',id,{type:'jira',projectKey:'TEST',createCards:true,archiveCards:true});return 'accepted';}
  catch(error){return error.error;}
 },list._id);
 expect(result).toBe('not-authorized');
 expect(db.findOne('lists',{_id:list._id}).syncSource).toEqual(original);
});

// OpenProject as a Sync source (2026-11-28): the list menu's Sync offers it,
// with title and description to sync (no Sync planning for it), and saves it.
test('list Sync offers OpenProject and saves it with its project identifier',async({page,user,board})=>{
 const card=db.find('cards',{boardId:board.boardId})[0];
 await loginWithToken(page,user.id,user.token);await openBoard(page,board.boardId,board.slug);
 await page.evaluate(list=>{Popup.close();Popup.open('listSync',{dataContext:list})({currentTarget:document.body,target:document.body,preventDefault(){},stopPropagation(){}});},db.findOne('lists',{_id:card.listId}));
 const picker=page.locator('.pop-over .js-list-sync-type');
 await expect(picker.locator('option[value="openproject"]')).toHaveText('OpenProject');
 await picker.selectOption('openproject');
 for (const field of ['releases', 'timeEntries', 'derivedDueDate']) {
  await expect(page.locator(`.js-toggle-sync-field[data-field="${field}"]`)).toHaveCount(1);
 }
 await expect(page.locator('.js-toggle-sync-field[data-field="labels"]')).toHaveCount(0);
 await page.locator('.js-list-sync-url').fill('https://example.invalid');
 await page.locator('.js-list-sync-project-key').fill('demo-project');
 await page.locator('.js-list-sync-status-id').fill('22');
 await page.locator('.js-list-sync-save').click();
 await expect.poll(()=>(db.findOne('lists',{_id:card.listId}).syncSource||{}).type).toBe('openproject');
 expect(db.findOne('lists',{_id:card.listId}).syncSource.projectKey).toBe('demo-project');
 expect(db.findOne('lists',{_id:card.listId}).syncSource.statusId).toBe('22');
 // Negative: a malformed status id is refused.
 const result=await page.evaluate(async id=>{try{await Meteor.callAsync('setListSyncSource',id,{type:'openproject',url:'https://example.invalid',projectKey:'demo-project',fields:['title','releases'],statusId:'invalid'});return 'accepted';}catch(error){return 'rejected';}},card.listId);
 expect(result).toBe('rejected');
});

// The services WeKan imports from through their API are Sync sources too
// (models/lib/apiSyncSources.js, 2026-11-28): a hosted one has no address to
// type, and the list button lists what there is with the typed sign-in.
test('list Sync offers Microsoft To Do: the list button fills in the To Do list, and its own address is saved',async({page,user,board})=>{
 const card=db.find('cards',{boardId:board.boardId})[0];
 await loginWithToken(page,user.id,user.token);await openBoard(page,board.boardId,board.slug);
 // The real apiImportList asks Microsoft Graph; here it answers what Graph would.
 await page.evaluate(()=>{
  const original=Meteor.callAsync;
  window.__listCalls=[];
  Meteor.callAsync=function(name,...args){
   if(name==='apiImportList'){window.__listCalls.push(args);return Promise.resolve([{id:'AAMk-errands',name:'Errands'},{id:'AAMk-work',name:'Work'}]);}
   return original.apply(this,[name,...args]);
  };
 });
 await page.evaluate(list=>{Popup.close();Popup.open('listSync',{dataContext:list})({currentTarget:document.body,target:document.body,preventDefault(){},stopPropagation(){}});},db.findOne('lists',{_id:card.listId}));
 await page.locator('.pop-over .js-list-sync-type').selectOption('mstodo');
 await expect(page.locator('.pop-over .js-list-sync-url')).toHaveCount(0);
 await expect(page.locator('.js-toggle-sync-field')).toHaveCount(3);
 await expect(page.locator('.js-toggle-sync-field[data-field="dueDate"]')).toHaveCount(1);
 await page.locator('.js-list-sync-token').fill('graph-token');
 await page.locator('.js-list-sync-find').click();
 await expect(page.locator('.js-list-sync-found option')).toHaveText(['Errands','Work']);
 await expect(page.locator('.js-list-sync-project-key')).toHaveValue('AAMk-errands');
 expect(await page.evaluate(()=>window.__listCalls)).toEqual([['mstodo',{token:'graph-token'}]]);
 await page.locator('.js-list-sync-found').selectOption('AAMk-work');
 await expect(page.locator('.js-list-sync-project-key')).toHaveValue('AAMk-work');
 await page.locator('.js-list-sync-save').click();
 await expect.poll(()=>(db.findOne('lists',{_id:card.listId}).syncSource||{}).type).toBe('mstodo');
 const source=db.findOne('lists',{_id:card.listId}).syncSource;
 expect([source.url,source.projectKey]).toEqual(['https://graph.microsoft.com','AAMk-work']);
 // The token is stored server-only, never on the list.
 expect(JSON.stringify(db.findOne('lists',{_id:card.listId}))).not.toContain('graph-token');
 // Negative: an address typed for a hosted service is not the one stored.
 await page.evaluate(async id=>Meteor.callAsync('setListSyncSource',id,{type:'mstodo',url:'https://attacker.example',projectKey:'AAMk-work',token:null,fields:['title','spentTime','dueDate']}),card.listId);
 expect(db.findOne('lists',{_id:card.listId}).syncSource.url).toBe('https://graph.microsoft.com');
 expect(db.findOne('lists',{_id:card.listId}).syncSource.fields).toEqual(['title','dueDate']);
});

// A Trello list as a Sync source: the API key in the username field, the
// token as the credential, both sent only to list what there is.
test('list Sync offers a Trello list: the list button sends the key and the token',async({page,user,board})=>{
 const card=db.find('cards',{boardId:board.boardId})[0];
 await loginWithToken(page,user.id,user.token);await openBoard(page,board.boardId,board.slug);
 await page.evaluate(()=>{
  const original=Meteor.callAsync;
  window.__listCalls=[];
  Meteor.callAsync=function(name,...args){
   if(name==='apiImportList'){window.__listCalls.push(args);return Promise.resolve([{id:'a'.repeat(24),name:'Home / Doing'}]);}
   return original.apply(this,[name,...args]);
  };
 });
 await page.evaluate(list=>{Popup.close();Popup.open('listSync',{dataContext:list})({currentTarget:document.body,target:document.body,preventDefault(){},stopPropagation(){}});},db.findOne('lists',{_id:card.listId}));
 await page.locator('.pop-over .js-list-sync-type').selectOption('trellolist');
 await expect(page.locator('.pop-over .js-list-sync-type option[value="trellolist"]')).toHaveText('Trello');
 await expect(page.locator('.pop-over .js-list-sync-url')).toHaveCount(0);
 await page.locator('.js-list-sync-username').fill('trello-key');
 await page.locator('.js-list-sync-token').fill('trello-token');
 await page.locator('.js-list-sync-find').click();
 await expect(page.locator('.js-list-sync-project-key')).toHaveValue('a'.repeat(24));
 expect(await page.evaluate(()=>window.__listCalls)).toEqual([['trellolist',{key:'trello-key',token:'trello-token'}]]);
 await page.locator('.js-list-sync-save').click();
 await expect.poll(()=>(db.findOne('lists',{_id:card.listId}).syncSource||{}).url).toBe('https://api.trello.com');
});

test('Jira and OpenProject List Sync can look up projects using the supplied credentials', async ({ page, user, board }) => {
  const card = db.find('cards', { boardId: board.boardId })[0];
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await page.evaluate(() => {
    const call = Meteor.callAsync;
    window.__projectLookups = [];
    Meteor.callAsync = function (name, ...args) {
      if (name !== 'apiImportList') return call.call(this, name, ...args);
      window.__projectLookups.push(args);
      return Promise.resolve([{ id: '1', name: 'First' }, { id: '2', name: 'Second' }]);
    };
  });
  await page.evaluate(list => {
    Popup.close();
    Popup.open('listSync', { dataContext: list })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, db.findOne('lists', { _id: card.listId }));
  for (const type of ['jira', 'openproject']) {
    await page.locator('.js-list-sync-type').selectOption(type);
    await page.locator('.js-list-sync-url').fill('https://tracker.example.test');
    await page.locator('.js-list-sync-token').fill('fixture-token');
    if (type === 'jira') await page.locator('.js-list-sync-username').fill('member@example.test');
    await page.locator('.js-list-sync-find').click();
    await page.locator('.js-list-sync-found').selectOption('2');
    await expect(page.locator('.js-list-sync-project-key')).toHaveValue('2');
  }
  expect(await page.evaluate(() => window.__projectLookups)).toEqual([
    ['jira', { url: 'https://tracker.example.test', token: 'fixture-token', username: 'member@example.test' }],
    ['openproject', { url: 'https://tracker.example.test', token: 'fixture-token' }],
  ]);
});
